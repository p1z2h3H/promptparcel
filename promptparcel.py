#!/usr/bin/env python3
"""Pack local UTF-8 files into whole-file Markdown bundles under a byte or token cap."""

import argparse
import json
import os
import re
import subprocess
import sys
from pathlib import Path

__version__ = "0.2.1"
BLOCKED = frozenset(
    {
        ".git",
        ".svn",
        ".hg",
        ".aws",
        ".ssh",
        ".gnupg",
        ".npmrc",
        ".netrc",
        ".pypirc",
        ".docker",
        ".kube",
        ".git-credentials",
        "credentials.json",
        "id_rsa",
        "id_ecdsa",
        "id_ed25519",
        "id_dsa",
        "secrets.json",
        "secrets.yaml",
        "secrets.yml",
        "node_modules",
        "__pycache__",
        ".venv",
        "venv",
        ".next",
        "dist",
        "build",
        "target",
        ".cache",
    }
)
PRIVATE = re.compile(
    r"-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----|(?:gh[pousr]_|github_pat_|sk-(?:proj-)?)[A-Za-z0-9_-]{24,}"
)
MAX_TOKEN_FILE = 8_000_000
MAX_RESULT = 100_000_000


def blocked(name):
    parts = name.lower().split("/")
    return any(p in BLOCKED or p.startswith(".env") for p in parts) or parts[-1].endswith(
        (".pem", ".key", ".p12", ".pfx", ".jks", ".keystore", ".kdbx")
    )


def block_for(name, body):
    """Quote untrusted paths as a code span and choose an unambiguous fence."""

    def marks(text, minimum):
        longest = max((len(m[0]) for m in re.finditer(r"\x60+", text)), default=0)
        return "\x60" * max(minimum, longest + 1)

    fence = marks(body, 3)
    quote = marks(name, 1)
    title = json.dumps(name, ensure_ascii=False)
    return f"## {quote}{title}{quote}\n\n{fence}\n{body}\n{fence}\n\n"


def utf8_size(text):
    return len(text.encode("utf-8"))


def tokenizer():
    try:
        import tiktoken
    except ImportError as exc:
        raise ValueError(
            "For --tokens, install tiktoken with python -m pip install tiktoken"
        ) from exc
    try:
        enc = tiktoken.get_encoding("o200k_base")
    except Exception as exc:
        raise ValueError(
            "Cannot load o200k_base. The first use needs the public vocabulary or a prefilled tiktoken cache."
        ) from exc
    return lambda text: len(enc.encode_ordinary(text))


def tracked(changed=None):
    def git(*arguments):
        return subprocess.run(
            ["git", *arguments],
            env={**os.environ, "GIT_OPTIONAL_LOCKS": "0"},
            capture_output=True,
            check=True,
        ).stdout

    try:
        if changed is None:
            data = git("ls-files", "-z", "--cached", "--", ".")
        else:
            if not changed or changed.startswith("-"):
                raise ValueError("Use a revision such as HEAD for --changed")
            ref = git("rev-parse", "--verify", "--end-of-options", changed + "^{tree}").strip()
            data = git(
                "diff",
                "--relative",
                "-z",
                "--name-only",
                "--no-ext-diff",
                "--no-textconv",
                "--diff-filter=ACMRTUXB",
                ref.decode("ascii"),
                "--",
                ".",
            )
    except (OSError, subprocess.CalledProcessError) as exc:
        raise ValueError(
            "Check that Git, the worktree and the requested revision are available"
        ) from exc
    return [Path(os.fsdecode(raw)) for raw in data.split(b"\0") if raw]


def previous_export(path, manifests):
    """Identify our own parts even if only the part changed since the Git revision."""
    if path.name != "manifest.json" and not re.fullmatch(r"part-[0-9]+\.md", path.name):
        return False
    manifest = path.with_name("manifest.json")
    if manifest not in manifests:
        manifests[manifest] = False
        try:
            # path.parent is already resolved and inside the project.
            if manifest.is_symlink() or not manifest.is_file() or manifest.resolve() != manifest:
                return False
            with manifest.open("rb") as stream:
                data = stream.read(1_000_001)
            if len(data) > 1_000_000:
                return False
            meta = json.loads(data)
            manifests[manifest] = (
                isinstance(meta, dict)
                and meta.get("generator") == "PromptParcel"
                and isinstance(meta.get("parts"), list)
            )
        except (OSError, ValueError, RuntimeError):
            # Unrelated or unreadable manifests cannot identify a previous export.
            return False
    return manifests[manifest]


def read_file(path, root, seen, maximum, manifests=None):
    """Return the displayed name, a Markdown block (or None) and a skip reason."""
    label = str(path)
    try:
        if ".." in path.parts:
            return label, None, "outside-or-parent"
        absolute = path.absolute()
        relative = absolute.relative_to(root)
        label = relative.as_posix()
        if blocked(label):
            return label, None, "blocked"
        current = root
        for component in relative.parts:
            current = current / component
            if current.is_symlink():
                return label, None, "symlink"
        resolved = absolute.resolve(strict=True)
        canonical = resolved.relative_to(root).as_posix()
        if blocked(canonical) or not resolved.is_file():
            return label, None, "blocked"
        if manifests is not None and previous_export(resolved, manifests):
            return label, None, "previous"
        if resolved in seen:
            return label, None, "duplicate"
        seen.add(resolved)
        with resolved.open("rb") as stream:
            raw = stream.read(maximum + 1)
        if len(raw) > maximum:
            return label, None, "too-large"
        if b"\0" in raw:
            return label, None, "binary"
        label.encode("utf-8")
        body = raw.decode("utf-8")
        if PRIVATE.search(body):
            return label, None, "sensitive-pattern"
        return label, block_for(label, body), ""
    except UnicodeError:
        return label, None, "invalid-utf8"
    except ValueError:
        return label, None, "outside-root"
    except (OSError, RuntimeError) as exc:
        return label, None, type(exc).__name__


def selections(paths, budget, root, measure=utf8_size, multi=False, *, skip_exports=False):
    used, part, total = 0, 1, 0
    seen = set()
    manifests = {} if skip_exports else None
    for path in paths:
        maximum = budget if measure == utf8_size else MAX_TOKEN_FILE
        name, block, reason = read_file(path, root, seen, maximum, manifests)
        if measure == utf8_size and reason == "too-large":
            reason = "over budget"
        count = measure(block) if block else None
        if block and count > budget:
            block, reason = None, "over budget"
        if block and total + utf8_size(block) > MAX_RESULT:
            block, reason = None, "total-size-cap"
        if block and used + count > budget:
            if multi:
                part += 1
                used = 0
            else:
                block, reason = None, "over budget"
        if block:
            used += count
            total += utf8_size(block)
        yield (
            {
                "path": name,
                "status": reason or "included",
                "size": count,
                "part": part if block else None,
            },
            block,
        )


def pack(paths, budget, root):
    """The original byte-oriented iterator API."""
    for item, block in selections(paths, budget, root):
        yield Path(item["path"]), block.encode() if block else None, item["status"]


def plan(paths, budget, root, measure=utf8_size, multi=False, *, skip_exports=False):
    files, groups = [], []
    for item, block in selections(paths, budget, root, measure, multi, skip_exports=skip_exports):
        files.append(item)
        if block:
            if item["part"] > len(groups):
                groups.append([])
            groups[-1].append(block)
    bundles = ["".join(group) for group in groups]
    # Verify final strings, including Markdown framing and cross-block token boundaries.
    sizes = [measure(text) for text in bundles]
    if any(n > budget for n in sizes):
        raise ValueError("A final bundle failed the budget check. No output was written.")
    return {
        "unit": "bytes" if measure == utf8_size else "o200k_base",
        "budget": budget,
        "parts": sizes,
        "files": files,
    }, bundles


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    cap = parser.add_mutually_exclusive_group()
    cap.add_argument("--bytes", type=int, metavar="N", help="UTF-8 bytes per part (default: 32000)")
    cap.add_argument(
        "--tokens",
        type=int,
        metavar="N",
        help="o200k_base text tokens per part (requires tiktoken)",
    )
    source = parser.add_mutually_exclusive_group()
    source.add_argument(
        "--git", action="store_true", help="Read tracked working files below the current directory"
    )
    source.add_argument(
        "--changed", metavar="REV", help="Pack current tracked files changed since a Git revision"
    )
    parser.add_argument(
        "--parts",
        type=Path,
        metavar="NEW_DIR",
        help="Split whole files into consecutive parts under a new directory",
    )
    parser.add_argument(
        "--plan", action="store_true", help="Only print JSON metadata, without creating any files"
    )
    parser.add_argument(
        "--strict",
        action="store_true",
        help="Return 1 and withhold Markdown if any file is skipped",
    )
    parser.add_argument("--version", action="version", version=__version__)
    parser.add_argument("files", type=Path, nargs="*")
    args = parser.parse_args(argv)
    if (args.git or args.changed is not None) == bool(args.files):
        parser.error("choose one source: explicit files, --git or --changed REV")
    budget = args.tokens if args.tokens is not None else args.bytes
    if budget is None:
        budget = 32000
    if not 0 < budget <= MAX_RESULT:
        parser.error("budget must be 1 to 100000000")
    try:
        if args.parts and not args.plan and args.parts.exists():
            parser.error("--parts needs a new directory; nothing will be overwritten")
        measure = tokenizer() if args.tokens is not None else utf8_size
        report, bundles = plan(
            args.files or tracked(args.changed),
            budget,
            Path.cwd().resolve(),
            measure,
            args.parts is not None,
            skip_exports=not args.files,
        )
        skipped = [x for x in report["files"] if not x["part"]]
        fail = not bundles or bool(args.strict and skipped)
        metadata = json.dumps(report, indent=2) + "\n"
        if args.plan:
            sys.stdout.write(metadata)
        else:
            for item in report["files"]:
                print(item["status"], repr(item["path"]), file=sys.stderr)
            if not fail:
                if args.parts:
                    args.parts.mkdir()
                    for index, text in enumerate(bundles, 1):
                        with (args.parts / f"part-{index:03}.md").open("xb") as output:
                            output.write(text.encode("utf-8"))
                    with (args.parts / "manifest.json").open(
                        "x", encoding="utf-8", newline="\n"
                    ) as out:
                        # Keep blocked or private filenames out of the shareable manifest.
                        public = {**report, "generator": "PromptParcel", "skipped": len(skipped)}
                        public["files"] = [item for item in report["files"] if item["part"]]
                        out.write(json.dumps(public, indent=2) + "\n")
                else:
                    sys.stdout.buffer.write(bundles[0].encode())
            print(f"{len(bundles)} part(s) planned, {len(skipped)} skipped.", file=sys.stderr)
            for i, count in enumerate(report["parts"], 1):
                print(f"Part {i}: {count}/{budget} {report['unit']}", file=sys.stderr)
            if fail:
                print("No Markdown written.", file=sys.stderr)
        return int(fail)
    except (OSError, ValueError) as error:
        parser.error(str(error))


if __name__ == "__main__":
    raise SystemExit(main())
