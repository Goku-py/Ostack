import hashlib
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from bootstrap import dependencies, host, repository


class HostDependencyTests(unittest.TestCase):
    def test_host_is_read_only(self):
        with tempfile.TemporaryDirectory() as temp:
            home = Path(temp) / "not-created"
            info = host.analyze_host(home)
            self.assertIn(info["status"], ("READY", "UNSUPPORTED"))
            self.assertTrue(info["python_supported"])
            self.assertFalse(home.exists())

    def test_node_version_and_missing(self):
        with patch.object(dependencies.shutil, "which", return_value="node"), \
             patch.object(dependencies.subprocess, "run",
                          return_value=subprocess.CompletedProcess([], 0, "v20.9.0\n", "")):
            self.assertEqual(dependencies.inspect_dependency("node")["status"], "OUTDATED")
        with patch.object(dependencies.shutil, "which", return_value=None):
            self.assertEqual(dependencies.inspect_dependency("node")["status"], "MISSING")

    def test_no_install_without_approval(self):
        with patch.object(dependencies.subprocess, "run") as run:
            result = dependencies.install_dependency("node")
            self.assertEqual(result["status"], "APPROVAL_REQUIRED")
            run.assert_not_called()

    def test_opencode_plan_pins_and_discloses_npm_scripts(self):
        with patch.object(dependencies, "_npm_cli", return_value=("node", "npm-cli.js")):
            plan = dependencies.dependency_plan("opencode")
        self.assertIn("@opencode/cli@2.7.0", plan["command"])
        self.assertIn("--global", plan["command"])
        self.assertIn("lifecycle scripts", plan["note"])
        self.assertTrue(plan["approval_required"])

    def test_native_opencode_resolution(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            package = root / "node_modules" / "@opencode" / "cli"
            (package / "bin").mkdir(parents=True)
            binary = package / "bin" / "opencode.exe"
            binary.write_bytes(b"fixture")
            (package / "package.json").write_text('{"name":"@opencode/cli"}', encoding="utf-8")
            self.assertEqual(dependencies._native_opencode(root / "opencode.cmd"), str(binary))
            (package / "package.json").write_text('{"name":"other"}', encoding="utf-8")
            self.assertIsNone(dependencies._native_opencode(root / "opencode.cmd"))


class RepositoryTests(unittest.TestCase):
    def test_clone_requires_approval(self):
        with tempfile.TemporaryDirectory() as temp, patch.object(repository, "_git") as git:
            result = repository.inspect_repository(Path(temp) / "Ostack")
            self.assertEqual(result["status"], "CLONE_REQUIRED")
            git.assert_not_called()

    def test_dirty_checkout_is_preserved_even_if_update_approved(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp).resolve()
            outputs = [str(root), repository.REPOSITORY, " M README.md"]
            with patch.object(repository, "_output", side_effect=outputs), \
                 patch.object(repository, "_git") as git:
                result = repository.prepare_repository(root, approve_update=True)
            self.assertEqual(result["status"], "DIRTY")
            git.assert_not_called()

    def test_wrong_origin_is_blocked(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp).resolve()
            with patch.object(repository, "_output", side_effect=[str(root), "https://example.com/other.git"]):
                self.assertEqual(repository.inspect_repository(root)["status"], "BLOCKED")

    def test_manifest_checks_hash_and_rejects_traversal(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            data = b"fixture"
            digest = hashlib.sha256(data).hexdigest()
            (root / "file.txt").write_bytes(data)
            manifest = {"entries": [{"path": "file.txt", "sha256": digest}],
                        "revision": hashlib.sha256(("file.txt\t" + digest + "\n").encode()).hexdigest()}
            path = root / "PUBLIC-MANIFEST.json"
            path.write_text(json.dumps(manifest), encoding="utf-8")
            self.assertEqual(repository.verify_manifest(root)["status"], "PASS")
            (root / "file.txt").write_bytes(b"modified")
            self.assertEqual(repository.verify_manifest(root)["status"], "FAIL")
            manifest["entries"][0]["path"] = "../outside"
            path.write_text(json.dumps(manifest), encoding="utf-8")
            self.assertEqual(repository.verify_manifest(root)["status"], "FAIL")

    def test_manifest_accepts_only_exact_utf8_crlf_conversion(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            expected = hashlib.sha256(b"line one\nline two\n").hexdigest()
            manifest = {"entries": [{"path": "file.txt", "sha256": expected}],
                        "revision": hashlib.sha256(("file.txt\t" + expected + "\n").encode()).hexdigest()}
            (root / "PUBLIC-MANIFEST.json").write_text(json.dumps(manifest), encoding="utf-8")
            target = root / "file.txt"
            target.write_bytes(b"line one\r\nline two\r\n")
            result = repository.verify_manifest(root)
            self.assertEqual(result["status"], "PASS")
            self.assertEqual(result["normalized_crlf"], ["file.txt"])
            target.write_bytes(b"line one\r\nchanged\r\n")
            self.assertEqual(repository.verify_manifest(root)["status"], "FAIL")


if __name__ == "__main__":
    unittest.main()
