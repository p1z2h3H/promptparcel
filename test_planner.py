"""End-to-end checks for selection, output accounting and no-overwrite behavior."""

import importlib.util
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from promptparcel import block_for, plan, tokenizer

CLI = Path(__file__).with_name("promptparcel.py").resolve()


class TestPlanning(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        self.one = self.root / "one.py"
        self.two = self.root / "two.txt"
        self.one.write_bytes("print('Hello 世界')\r\n".encode())
        self.two.write_bytes(("abc" + "\x60" * 4 + "x\n").encode())

    def cli(self, *args):
        return subprocess.run(
            [sys.executable, CLI, *args], cwd=self.root, capture_output=True, check=False
        )

    def test_byte_cap_includes_markdown(self):
        result = self.cli("one.py", "two.txt")
        self.assertEqual(result.returncode, 0)
        self.assertIn(self.one.read_bytes(), result.stdout)
        self.assertIn(b"\x60" * 5, result.stdout)
        n = len(result.stdout)
        self.assertEqual(self.cli("--bytes", str(n), "one.py", "two.txt").stdout, result.stdout)
        smaller = self.cli("--bytes", str(n - 1), "one.py", "two.txt")
        self.assertLess(len(smaller.stdout), n)
        self.assertIn(b"over budget", smaller.stderr)

    def test_sequential_bundles(self):
        proc = self.cli("--parts", "out", "--bytes", "50", "one.py", "two.txt")
        self.assertEqual(proc.returncode, 0, proc.stderr)
        report = json.loads((self.root / "out" / "manifest.json").read_bytes())
        self.assertEqual([f["part"] for f in report["files"]], [1, 2])
        for i, actual in enumerate(report["parts"], 1):
            self.assertLessEqual(actual, 50)
            self.assertEqual(actual, (self.root / "out" / f"part-{i:03}.md").stat().st_size)
        self.assertEqual(self.cli("--parts", "out", "one.py").returncode, 2)

    def test_plan_is_metadata_only(self):
        result = self.cli("--plan", "--parts", "out", "one.py", "two.txt")
        self.assertEqual(result.returncode, 0)
        self.assertEqual(len(json.loads(result.stdout)["parts"]), 1)
        self.assertNotIn(b"print", result.stdout)
        self.assertFalse((self.root / "out").exists())

    def test_strict(self):
        proc = self.cli("--strict", "--parts", "out", "one.py", "does-not-exist")
        self.assertEqual(proc.returncode, 1)
        self.assertFalse(proc.stdout)
        self.assertFalse((self.root / "out").exists())

    def test_unsafe_files(self):
        cases = {
            "config.toml": b"-----BEGIN OPENSSH PRIVATE KEY-----",
            "test.txt": b"ghp_" + b"x" * 36,
            "broken.txt": b"\xff",
            ".env.local": b"x",
            ".npmrc": b"x",
            "private.PEM": b"x",
            "data.dat": b"\0",
        }
        for name, data in cases.items():
            (self.root / name).write_bytes(data)
        result = self.cli("--plan", *cases.keys())
        self.assertEqual(result.returncode, 1)
        statuses = [f["status"] for f in json.loads(result.stdout)["files"]]
        self.assertEqual(
            statuses,
            [
                "sensitive-pattern",
                "sensitive-pattern",
                "invalid-utf8",
                "blocked",
                "blocked",
                "blocked",
                "binary",
            ],
        )

    def test_path_and_duplicates(self):
        report, _ = plan(
            [self.one, self.one, self.root.parent, self.root / ".." / "x"], 1000, self.root
        )
        self.assertEqual(
            [f["status"] for f in report["files"]],
            ["included", "duplicate", "outside-root", "outside-or-parent"],
        )

    @unittest.skipIf(os.name == "nt", "Symlinks require separate permission on Windows")
    def test_links(self):
        (self.root / "link").symlink_to(self.one)
        self.assertIn(b"symlink", self.cli("link").stderr)
        (self.root / "alias").symlink_to(self.root, target_is_directory=True)
        self.assertIn(b"symlink", self.cli("alias/one.py").stderr)

    def test_untrusted_heading(self):
        text = block_for("x\n\x60\x60<img>", "\x60\x60\x60")
        self.assertIn("\\n", text.splitlines()[0])
        self.assertTrue(text.startswith("## " + "\x60" * 3))
        self.assertIn("\x60" * 4, text)

    @unittest.skipUnless(shutil.which("git"), "Git required")
    def test_git(self):
        subprocess.run(["git", "init", "-q"], cwd=self.root, check=True)
        subprocess.run(["git", "add", "one.py"], cwd=self.root, check=True)
        self.one.write_text("changed", encoding="utf-8")
        result = self.cli("--git")
        self.assertIn(b"changed", result.stdout)
        self.assertNotIn(b"two.txt", result.stdout)

    @unittest.skipUnless(shutil.which("git"), "Git required")
    def test_previous_outputs_are_not_repacked_in_git_modes(self):
        def git(*args):
            subprocess.run(["git", *args], cwd=self.root, check=True, capture_output=True)

        git("init", "-q")
        self.assertEqual(self.cli("--parts", "bundles", "one.py").returncode, 0)
        (self.root / "bundles" / "note.md").write_text("keep this")
        (self.root / "part-001.md").write_text("not generated")
        (self.root / "manifest.json").write_text('{"name":"unrelated"}')
        git("add", ".")
        git("-c", "user.name=Example", "-c", "user.email=a@example.invalid", "commit", "-m", "base")
        result = self.cli("--git", "--plan")
        files = {row["path"]: row["status"] for row in json.loads(result.stdout)["files"]}
        for name in ("bundles/manifest.json", "bundles/part-001.md"):
            self.assertEqual(files[name], "previous")
        for name in ("part-001.md", "manifest.json", "bundles/note.md"):
            self.assertEqual(files[name], "included")
        (self.root / "bundles" / "part-001.md").write_text("changed export")
        changed = self.cli("--changed", "HEAD", "--plan")
        self.assertEqual(changed.returncode, 1)
        self.assertEqual(json.loads(changed.stdout)["files"][0]["status"], "previous")
        self.assertIn(b"changed export", self.cli("bundles/part-001.md").stdout)

    @unittest.skipIf(os.name == "nt", "Symlinks require separate permission on Windows")
    def test_prior_export_check_does_not_follow_manifest_links(self):
        (self.root / "manifest.json").symlink_to(self.one)
        part = self.root / "part-001.md"
        part.write_text("ordinary")
        self.one.write_text('{"generator":"PromptParcel","parts":[1]}')
        report, _ = plan([part], 500, self.root, skip_exports=True)
        self.assertEqual(report["files"][0]["status"], "included")

    @unittest.skipUnless(shutil.which("git"), "Git required")
    def test_changed(self):
        def git(*args):
            subprocess.run(["git", *args], cwd=self.root, check=True, capture_output=True)

        git("init", "-q")
        git("add", "one.py", "two.txt")
        git(
            "-c",
            "user.name=Example",
            "-c",
            "user.email=example@example.invalid",
            "commit",
            "-m",
            "base",
        )
        self.one.write_text("new version", encoding="utf-8")
        self.two.unlink()
        (self.root / "untracked.md").touch()
        (self.root / "new.txt").write_text("new")
        git("add", "new.txt")
        result = self.cli("--changed", "HEAD", "--plan")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(
            [f["path"] for f in json.loads(result.stdout)["files"]], ["new.txt", "one.py"]
        )
        self.assertIn(b"new version", self.cli("--changed", "HEAD").stdout)
        self.assertEqual(self.cli("--changed", "missing").returncode, 2)
        self.assertEqual(self.cli("--changed=--help").returncode, 2)

    def test_shared_manifest_omits_skipped_paths(self):
        (self.root / ".env.customer").touch()
        proc = self.cli("--parts", "shared", "one.py", ".env.customer")
        self.assertEqual(proc.returncode, 0)
        report = (self.root / "shared" / "manifest.json").read_bytes()
        self.assertNotIn(b".env.customer", report)
        self.assertEqual(json.loads(report)["skipped"], 1)

    def test_invalid_flags(self):
        for args in [
            [],
            ["--git", "one.py"],
            ["--tokens", "0", "one.py"],
            ["--bytes", "-1", "one.py"],
        ]:
            self.assertEqual(self.cli(*args).returncode, 2)

    @unittest.skipUnless(importlib.util.find_spec("tiktoken"), "Optional tokenizer")
    def test_token_cap(self):
        self.one.write_bytes("🧑🏻‍💻<|endoftext|>\r\n中英".encode())
        count = tokenizer()
        paths = [self.one, self.two]
        report, bundles = plan(paths, 150, self.root, count, True)
        self.assertEqual(len(bundles), 1)
        self.assertEqual(report["parts"], [count(bundles[0])])
        steps = max(x["size"] for x in report["files"])
        report, bundles = plan(paths, steps, self.root, count, True)
        self.assertEqual(len(bundles), 2)
        self.assertTrue(all(0 < count(s) <= steps for s in bundles))
        self.assertEqual(report["unit"], "o200k_base")
