import importlib.util
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[2]
SPEC = importlib.util.spec_from_file_location("ostack_install", ROOT / "install.py")
INSTALL = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(INSTALL)


class SetupTests(unittest.TestCase):
    def test_default_is_preview_and_opencode(self):
        args = INSTALL.parser().parse_args([])
        cmd = INSTALL.command(args, "node")
        self.assertIn("--dry-run", cmd)
        self.assertEqual(cmd[cmd.index("--platform") + 1], "opencode")
        self.assertNotIn("--approve", cmd)

    def test_bad_approval_and_conflicting_actions_are_rejected(self):
        for args in (["--approve", "invalid"], ["--dry-run", "--approve", "a" * 64]):
            with self.subTest(args=args), self.assertRaises(SystemExit):
                INSTALL.parser().parse_args(args)

    def test_result_detection(self):
        self.assertTrue(INSTALL.applied_or_unchanged('{"plan":"abc"}\n{"status":"applied"}'))
        self.assertTrue(INSTALL.applied_or_unchanged('{"status":"unchanged"}'))
        self.assertFalse(INSTALL.applied_or_unchanged('{"plan":"stale"}'))

    @unittest.skipUnless(shutil.which("node"), "Node is not installed")
    def test_isolated_preview_apply_and_stale_approval(self):
        version = subprocess.check_output(["node", "--version"], text=True).strip()
        if int(version.lstrip("v").split(".")[0]) < 24:
            self.skipTest("Node 24 or newer required")
        with tempfile.TemporaryDirectory(prefix="ostack-python-test-") as temp:
            home = Path(temp) / "isolated-hôme-घर"
            home.mkdir()

            def run(*args):
                return subprocess.run(
                    [sys.executable, str(ROOT / "install.py"), "--home", str(home), *args],
                    cwd=temp, capture_output=True, encoding="utf-8", check=False,
                )

            preview = run()
            self.assertEqual(preview.returncode, 0, preview.stderr)
            plan = json.loads(preview.stdout)["plan"]
            self.assertEqual(list(home.iterdir()), [])
            stale = run("--approve", "0" * 64)
            self.assertEqual(stale.returncode, 2, stale.stderr)
            self.assertEqual(list(home.iterdir()), [])
            applied = run("--approve", plan)
            self.assertEqual(applied.returncode, 0, applied.stderr)
            self.assertTrue(any(home.rglob("factory-director.md")))
            again = run()
            self.assertEqual(again.returncode, 0, again.stderr)
            self.assertEqual(json.loads(again.stdout)["status"], "unchanged")


if __name__ == "__main__":
    unittest.main()
