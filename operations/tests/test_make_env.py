import re
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "operations" / "scripts"))

from make_env import make_env  # noqa: E402


class MakeEnvTest(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.folder = Path(self.temporary.name)
        (self.folder / ".env.example").write_text((ROOT / ".env.example").read_text())

    def test_each_password_is_random_and_different(self):
        self.assertTrue(make_env(self.folder))
        text = (self.folder / ".env").read_text()
        passwords = re.findall(r"_PASSWORD=(.+)", text)
        self.assertEqual(len(passwords), 2)
        self.assertEqual(len(set(passwords)), 2)
        self.assertNotIn("change-me", text)

    def test_only_the_owner_can_read_it(self):
        make_env(self.folder)
        self.assertEqual((self.folder / ".env").stat().st_mode & 0o777, 0o600)

    def test_an_existing_file_is_kept(self):
        (self.folder / ".env").write_text("MINE=1")
        self.assertFalse(make_env(self.folder))
        self.assertEqual((self.folder / ".env").read_text(), "MINE=1")


if __name__ == "__main__":
    unittest.main()
