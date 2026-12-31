import tempfile
import unittest
from pathlib import Path

from promptparcel import pack


class TestPack(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        self.file = self.root / "demo.md"
        self.file.write_bytes("中文\n```".encode())

    def test_exact_budget(self):
        block = next(pack([self.file], 100, self.root))[1]
        self.assertIn(b"````", block)
        self.assertEqual(next(pack([self.file], len(block), self.root))[1], block)
        self.assertIsNone(next(pack([self.file], len(block) - 1, self.root))[1])

    def test_skip_and_continue(self):
        big = self.root / "big"
        big.write_bytes(bytes(101))
        statuses = [s for _, _, s in pack([big, self.file, self.file], 100, self.root)]
        self.assertEqual(statuses, ["over budget", "included", "duplicate"])

    def test_blocks(self):
        for name in [".env.local", "a.pem", "id_rsa"]:
            path = self.root / name
            path.touch()
            self.assertIsNone(next(pack([path], 100, self.root))[1])
        self.assertIsNone(next(pack([self.root.parent], 100, self.root))[1])

    def test_binary(self):
        self.file.write_bytes(b"a\0b")
        self.assertIsNone(next(pack([self.file], 100, self.root))[1])
