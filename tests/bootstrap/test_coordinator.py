import contextlib
import io
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

from bootstrap import coordinator as c


HOST = {"status": "READY", "python_supported": True, "os": "Test",
        "os_version": "1", "architecture": "x64", "python": "3.12",
        "home_writable": True}
DEPS = [{"name": n, "status": "READY", "version": "1.0"}
        for n in ("git", "node", "opencode")]


class CoordinatorTests(unittest.TestCase):
    def test_doctor_is_read_only(self):
        with patch.object(c, "analyze_host", return_value=HOST), \
             patch.object(c, "inspect_dependencies", return_value=DEPS), \
             patch.object(c, "prepare_repository") as repo, \
             patch.object(c, "onboard_mcp") as mcp, \
             contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(c.main(["--doctor"]), 0)
            repo.assert_not_called()
            mcp.assert_not_called()

    def test_declined_plan_does_not_install_or_onboard(self):
        with tempfile.TemporaryDirectory() as directory, \
             patch.object(c, "analyze_host", return_value=HOST), \
             patch.object(c, "inspect_dependencies", return_value=DEPS), \
             patch.object(c, "prepare_repository", return_value={"status": "READY"}), \
             patch.object(c, "verify_manifest", return_value={"status": "PASS"}), \
             patch.object(c, "preview_setup", return_value={"plan": "a" * 64}), \
             patch.object(c, "confirm", return_value=False), \
             patch.object(c.subprocess, "run") as run, \
             patch.object(c, "onboard_mcp") as mcp, \
             contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(c.main(["--repo", directory]), 1)
            run.assert_not_called()
            mcp.assert_not_called()

    def test_failed_static_verification_blocks_onboarding(self):
        with tempfile.TemporaryDirectory() as directory, \
             patch.object(c, "analyze_host", return_value=HOST), \
             patch.object(c, "inspect_dependencies", return_value=DEPS), \
             patch.object(c, "prepare_repository", return_value={"status": "READY"}), \
             patch.object(c, "verify_manifest", return_value={"status": "PASS"}), \
             patch.object(c, "preview_setup", return_value={"status": "unchanged"}), \
             patch.object(c.shutil, "which", return_value="node"), \
             patch.object(c.subprocess, "run", return_value=subprocess.CompletedProcess([], 1)), \
             patch.object(c, "onboard_mcp") as mcp, \
             contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(c.main(["--repo", directory]), 1)
            mcp.assert_not_called()

    def test_dry_run_never_clones(self):
        with tempfile.TemporaryDirectory() as directory, \
             patch.object(c, "analyze_host", return_value=HOST), \
             patch.object(c, "inspect_dependencies", return_value=DEPS), \
             patch.object(c, "prepare_repository") as repo, \
             contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(c.main(["--repo", str(Path(directory) / "absent"), "--dry-run"]), 0)
            repo.assert_not_called()

    def test_native_discovery_source_info_default(self):
        import json
        names = ["builder", "verifier", "gardener", "research-engineer", "design-engineer",
                 "systems-architect", "performance-engineer"]
        agents = [{"id": "lead", "mode": "primary"}] + [
            {"id": "factory-" + name, "mode": "subagent"} for name in names]
        sources = [{"type": "file", "path": "/example/opencode.json", "info": {"default_agent": "lead"}},
                   {"type": "directory", "path": "/example"}]
        responses = [subprocess.CompletedProcess([], 0, json.dumps(agents), ""),
                     subprocess.CompletedProcess([], 0, json.dumps(sources), "")]
        with patch.object(c, "resolve_opencode", return_value="opencode"):
            result = c.native_discovery(run=unittest.mock.Mock(side_effect=responses))
        self.assertTrue(result["configured_default"])
        self.assertEqual(result["default_evidence"], "SOURCE_INFO")
        self.assertEqual(result["tui_selection"], "UNVERIFIED")

    def test_native_discovery_checks_modes_and_default_without_exposing_config(self):
        names = ["director", "builder", "verifier", "gardener", "research-engineer",
                 "design-engineer", "systems-architect", "performance-engineer"]
        agents = [{"id": "lead" if name == "director" else "factory-" + name,
                   "mode": "primary" if name == "director" else "subagent"}
                  for name in names]
        import json
        responses = [subprocess.CompletedProcess([], 0, json.dumps(agents), ""),
                     subprocess.CompletedProcess([], 0, json.dumps({"default_agent": "lead",
                                                                     "private": "do-not-print"}), "")]
        with patch.object(c, "resolve_opencode", return_value="opencode"), \
             patch.dict(c.os.environ, {"OPENCODE_CONFIG": "private.json"}), \
             patch("bootstrap.coordinator.Path.home", return_value=Path(".")):
            run = unittest.mock.Mock(side_effect=responses)
            result = c.native_discovery(Path("."), run=run)
        self.assertEqual(result["status"], "PASS")
        self.assertTrue(result["configured_default"])
        self.assertEqual(result["tui_selection"], "UNVERIFIED")
        self.assertEqual(run.call_args_list[0].kwargs["cwd"], run.call_args_list[1].kwargs["cwd"])
        self.assertNotEqual(run.call_args.kwargs["cwd"], str(Path.home()))
        self.assertNotIn("do-not-print", json.dumps(result))
        self.assertNotIn("OPENCODE_CONFIG", run.call_args.kwargs["env"])
        agents[0]["mode"] = "subagent"
        responses[0] = subprocess.CompletedProcess([], 0, json.dumps(agents), "")
        with patch.object(c, "resolve_opencode", return_value="opencode"):
            result = c.native_discovery(run=unittest.mock.Mock(side_effect=responses))
        self.assertEqual(result["status"], "INCOMPLETE")


if __name__ == "__main__":
    unittest.main()
