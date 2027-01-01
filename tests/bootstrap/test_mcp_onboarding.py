import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import Mock, patch

from bootstrap import mcp_onboarding as mcp


class McpTests(unittest.TestCase):
    def test_windows_github_scope_precedence_without_values(self):
        env = {"GITHUB_PERSONAL_ACCESS_TOKEN": "process-placeholder"}
        status = mcp.github_environment_status("nt", env, lambda: ("user-placeholder", "machine-placeholder"))
        self.assertEqual(status, {"status": "CHECKED", "user_shadows_machine": True, "process_matches": False})
        self.assertNotIn("placeholder", json.dumps(status))
        env["GITHUB_PERSONAL_ACCESS_TOKEN"] = "user-placeholder"
        status = mcp.github_environment_status("nt", env, lambda: ("user-placeholder", "machine-placeholder"))
        self.assertTrue(status["process_matches"])
        status = mcp.github_environment_status("nt", env, lambda: (None, "user-placeholder"))
        self.assertTrue(status["process_matches"])
        self.assertFalse(status["user_shadows_machine"])
        self.assertEqual(mcp.github_environment_status("posix", env, lambda: self.fail())["status"], "NOT_WINDOWS")

    def test_windows_registry_unavailable_is_not_reported_as_matching(self):
        def inaccessible():
            raise PermissionError("not readable")
        result = mcp.github_environment_status("nt", {}, inaccessible)
        self.assertEqual(result["status"], "UNAVAILABLE")
        self.assertIsNone(result["process_matches"])

    def test_inventory_never_returns_values_or_claims_connection(self):
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp)
            config = home / ".config/opencode/opencode.jsonc"
            config.parent.mkdir(parents=True)
            config.write_text('''{
              // existing configuration
              "mcp": {"servers": {"example": {"url": "https://example.test/secret"},}},
            }''', encoding="utf-8")
            result = mcp.inventory(home=home)
            self.assertEqual(result, [{"name": "example", "scope": "global",
                                       "status": "CONFIGURED_UNVERIFIED"}])
            self.assertNotIn("secret", json.dumps(result))

    def test_unreadable_and_duplicate_config_are_not_reported_empty(self):
        with tempfile.TemporaryDirectory() as tmp:
            config = Path(tmp) / ".config/opencode/opencode.json"
            config.parent.mkdir(parents=True)
            config.write_text('{"mcp": {}, "mcp": {}}', encoding="utf-8")
            self.assertEqual(mcp.inventory(home=tmp)[0]["status"], "CONFIG_UNREADABLE")

    def test_multiple_selection_deduplicates_and_skip_is_default(self):
        items = [{"name": "A", "need": "a"}, {"name": "B", "need": "b"}]
        self.assertEqual(mcp.select(items, lambda _: "2,1,2", lambda _: None), [items[1], items[0]])
        self.assertEqual(mcp.select(items, lambda _: "", lambda _: None), [])
        self.assertEqual(mcp.select(items, lambda _: "0", lambda _: None), [])

    def test_specs_reject_secrets_and_duplicates(self):
        for url in ("http://example.test", "https://user:pass@example.test", "https://example.test/?token=x",
                    "https://example.test/#token"):
            with self.subTest(url=url), self.assertRaises(ValueError):
                mcp._validate_spec({"name": "example", "url": url})
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "specs.json"
            item = {"name": "example", "url": "https://example.test/mcp"}
            path.write_text(json.dumps([item, item]), encoding="utf-8")
            with self.assertRaises(ValueError):
                mcp.preview_specs(tmp, path)

    def test_batch_uses_exact_review_hashes(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "specs.json"
            path.write_text('[{"name":"example","url":"https://example.test/mcp"}]', encoding="utf-8")
            calls = []

            def run(command, **kwargs):
                calls.append(command)
                body = {"plan": "a" * 64, "changes": [], "mcp": {"specSha256": "b" * 64}}
                if "--approve" in command:
                    body = {"status": "applied"}
                return subprocess.CompletedProcess(command, 0, json.dumps(body), "")

            plan = mcp.preview_specs(tmp, path, home=tmp, run=run)
            self.assertEqual(mcp.apply_specs(tmp, path, plan["spec_sha256"], plan["plan"],
                                             home=tmp, run=run), "APPLIED")
            self.assertIn("--mcp-specs", calls[0])
            self.assertIn("--dry-run", calls[0])
            self.assertIn("--approve-mcp", calls[1])
            self.assertIn("b" * 64, calls[1])
            self.assertIn("a" * 64, calls[1])

    def test_native_probe_is_not_configuration_proof(self):
        from unittest.mock import Mock
        server = Mock()
        server.poll.return_value = None
        def run(command, **kwargs):
            return subprocess.CompletedProcess(command, 0, "alpha connected\nbeta not connected\n", "")
        self.assertEqual(mcp.verify_opencode("opencode", ".", run=run, popen=Mock(return_value=server),
                                            port_fn=lambda: 12345)["servers"],
                         {"alpha": "CONNECTED", "beta": "FAILED"})
        server.terminate.assert_called_once()
        def timeout(*args, **kwargs):
            raise subprocess.TimeoutExpired("opencode", 1)
        self.assertEqual(mcp.verify_opencode("opencode", ".", timeout=0.01, expected=["alpha"],
                                            run=timeout, popen=Mock(return_value=server),
                                            port_fn=lambda: 12345)["status"], "TIMEOUT")

    def test_probe_polls_same_private_server_after_cold_start(self):
        from unittest.mock import Mock, patch
        server = Mock()
        server.poll.return_value = None
        popen = Mock(return_value=server)
        run = Mock(side_effect=[
            subprocess.CompletedProcess([], 0, "No MCP servers configured", ""),
            subprocess.CompletedProcess([], 0, "alpha pending", ""),
            subprocess.CompletedProcess([], 0, "alpha connected", ""),
        ])
        with patch.object(mcp.time, "sleep"):
            result = mcp.verify_opencode("opencode", ".", expected=["alpha"], run=run,
                                         popen=popen, port_fn=lambda: 12345)
        self.assertEqual(result, {"status": "OBSERVED", "servers": {"alpha": "CONNECTED"}})
        self.assertEqual(run.call_count, 3)
        for call in run.call_args_list:
            self.assertIn("http://127.0.0.1:12345", call.args[0])
        self.assertIn("127.0.0.1", popen.call_args.args[0])
        server.terminate.assert_called_once()

    def test_onboarding_skip_does_not_run_installer(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(mcp, "catalogue", return_value=[]), \
                patch.object(mcp, "preview_specs") as preview:
            result = mcp.onboard_mcp(tmp, home=tmp, input_fn=lambda _: "", output=lambda _: None)
            self.assertEqual(result["selections"], [])
            preview.assert_not_called()

    def test_presets_configure_as_one_batch_without_user_spec_files(self):
        with tempfile.TemporaryDirectory() as tmp:
            items = [{"id": "github", "name": "GitHub", "need": "issues", "permissions": "repos",
                      "source": "official", "dependencies": "account", "url": mcp.REMOTE_PRESETS["github"][0]},
                     {"id": "figma", "name": "Figma", "need": "design", "permissions": "files",
                      "source": "official", "dependencies": "account", "url": mcp.REMOTE_PRESETS["figma"][0]}]
            answers = iter(["1,2", "", "y"])
            seen = []
            def preview(repo, path, home):
                seen.extend(json.loads(Path(path).read_text(encoding="utf-8")))
                return {"specs": seen, "plan": "a" * 64, "spec_sha256": "b" * 64, "changes": []}
            with patch.object(mcp, "catalogue", return_value=items), \
                 patch.object(mcp, "preview_specs", side_effect=preview), \
                 patch.object(mcp, "apply_specs", return_value="APPLIED") as apply:
                result = mcp.onboard_mcp(tmp, home=tmp, input_fn=lambda _: next(answers), output=lambda _: None)
            self.assertEqual([s["name"] for s in seen], ["github", "figma"])
            self.assertEqual([r["status"] for r in result["selections"]], ["APPLIED", "APPLIED"])
            apply.assert_called_once()

    def test_native_auth_uses_argument_list_and_no_secret(self):
        run = Mock(return_value=subprocess.CompletedProcess([], 0))
        with patch.object(mcp, "opencode_executable", return_value="opencode"):
            self.assertEqual(mcp.authenticate_opencode("github", ".", run=run), "COMPLETED")
            self.assertEqual(run.call_args.args[0], ["opencode", "mcp", "auth", "github"])
            self.assertNotIn("shell", run.call_args.kwargs)

    def test_unchanged_preview_is_recognized(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "specs.json"
            path.write_text('[{"name":"github","url":"https://api.githubcopilot.com/mcp/"}]', encoding="utf-8")
            def run(command, **kwargs):
                return subprocess.CompletedProcess(command, 0, '{"status":"unchanged"}', "")
            self.assertTrue(mcp.preview_specs(tmp, path, run=run)["unchanged"])


if __name__ == "__main__":
    unittest.main()
