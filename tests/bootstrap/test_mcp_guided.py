import json
import os
from contextlib import contextmanager
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from bootstrap import mcp_guided as guided
from bootstrap import mcp_onboarding as core


class GuidedTests(unittest.TestCase):
    def setUp(self):
        # Unit tests must not inspect the host's real Windows registry.
        scope = patch.object(core, "github_environment_status", return_value={
            "status": "NOT_WINDOWS", "user_shadows_machine": False, "process_matches": None})
        scope.start()
        self.addCleanup(scope.stop)

    def test_github_401_and_windows_scope_guidance_never_exposes_values(self):
        lines = []
        with patch.object(core, "github_environment_status", return_value={
                "status": "CHECKED", "user_shadows_machine": True, "process_matches": False}):
            guided.auth_instructions("github", "env:GITHUB_PERSONAL_ACCESS_TOKEN", lines.append)
            result = guided.restart_service_with_consent(
                lambda _: "y", lines.append, lambda *a, **kw: self.fail("unexpected restart"))
        self.assertEqual(result, "STALE_PROCESS_ENVIRONMENT")
        message = " ".join(lines)
        self.assertIn("HTTP 400", message)
        self.assertIn("HTTP 401 / needs_auth", message)
        self.assertIn("User overrides Machine", message)
        self.assertIn("fresh terminal", message)

    def test_windows_probe_cleanup_error_does_not_abort_summary(self):
        candidate = {"id": "firecrawl", "name": "Firecrawl", "permissions": "review", "source": "official"}
        spec = {"name": "firecrawl", "url": core.ENV_PROVIDERS["firecrawl"][0],
                "auth": {"env": "FIRECRAWL_API_KEY"}}
        real_temp = tempfile.TemporaryDirectory
        @contextmanager
        def locked_temp(**kwargs):
            self.assertTrue(kwargs.get("ignore_cleanup_errors"))
            with real_temp(**kwargs) as directory:
                yield directory
            if kwargs.get("prefix") == "ostack-mcp-probe-":
                raise PermissionError("simulated Windows sharing violation")
        answers = iter(["y", "y"])
        with patch.object(guided, "check_global_target"), patch.object(core, "inventory", return_value=[]), \
                patch.object(core, "catalogue", return_value=[candidate]), \
                patch.object(guided, "provider_spec", return_value=(spec, "env:FIRECRAWL_API_KEY")), \
                patch.object(core, "preview_specs", return_value={"plan": "a", "spec_sha256": "b", "changes": []}), \
                patch.object(core, "apply_specs", return_value="APPLIED"), \
                patch.object(core, "verify_opencode", return_value={"status": "OBSERVED", "servers": {}}), \
                patch.object(guided.tempfile, "TemporaryDirectory", side_effect=locked_temp):
            result = guided.onboard(".", selected="firecrawl", input_fn=lambda _: next(answers), output=lambda _: None)
        self.assertEqual(result["selections"][0]["status"], "APPLIED")
        self.assertEqual(result["selections"][0]["connectivity"], "UNVERIFIED")

    def test_service_restart_requires_token_and_consent(self):
        with patch.dict(os.environ, {}, clear=True):
            self.assertEqual(guided.restart_service_with_consent(), "TOKEN_NOT_PRESENT")
        with patch.dict(os.environ, {"GITHUB_PERSONAL_ACCESS_TOKEN": "test-secret"}), \
                patch.object(core, "opencode_executable", return_value="opencode"), \
                patch.object(guided.subprocess, "run") as run:
            self.assertEqual(guided.restart_service_with_consent(lambda _: "n", lambda _: None, run), "SKIPPED")
            run.assert_not_called()
            run.return_value.returncode = 0
            self.assertEqual(guided.restart_service_with_consent(lambda _: "y", lambda _: None, run), "RESTARTED")
            self.assertEqual([call.args[0] for call in run.call_args_list],
                             [["opencode", "service", "stop"], ["opencode", "service", "start"]])
            self.assertTrue(all("test-secret" not in str(call) for call in run.call_args_list))

    def test_malformed_pat_never_restarts_service_or_leaks_value(self):
        lines = []
        with patch.dict(os.environ, {"GITHUB_PERSONAL_ACCESS_TOKEN": "test secret"}, clear=True):
            result = guided.restart_service_with_consent(lambda _: "y", lines.append,
                                                          lambda *a, **kw: self.fail("unexpected restart"))
        self.assertEqual(result, "INVALID_TOKEN_FORMAT")
        self.assertNotIn("test secret", " ".join(lines))

    def test_github_instructions_use_masked_trimmed_input(self):
        lines = []
        guided.auth_instructions("github", "env:GITHUB_PERSONAL_ACCESS_TOKEN", lines.append)
        self.assertIn('Read-Host -MaskInput "GitHub PAT").Trim()', " ".join(lines))
        self.assertIn("opencode service stop", " ".join(lines))

    def test_service_restart_failure_is_reported(self):
        with patch.dict(os.environ, {"GITHUB_PERSONAL_ACCESS_TOKEN": "test-secret"}), \
                patch.object(core, "opencode_executable", return_value="opencode"):
            def run(args, **kwargs):
                return type("Result", (), {"returncode": int(args[-1] == "start")})()
            self.assertEqual(guided.restart_service_with_consent(lambda _: "y", lambda _: None, run), "FAILED_START")

    def test_github_defaults_to_pat_and_never_reads_token(self):
        spec, method = guided.provider_spec({"id": "github"}, lambda _: "", lambda _: None)
        self.assertEqual(method, "env:GITHUB_PERSONAL_ACCESS_TOKEN")
        self.assertEqual(core._validate_spec(spec)["url"], "https://api.githubcopilot.com/mcp/")
        self.assertEqual(spec["auth"]["env"], "GITHUB_PERSONAL_ACCESS_TOKEN")

    def test_auth_failure_does_not_skip_other_servers_or_probe(self):
        candidates = [{"id": key, "name": key, "permissions": "review", "source": "official"}
                      for key in ("github", "firecrawl")]
        specs = [({"name": "github", "url": core.REMOTE_PRESETS["github"][0]}, "oauth"),
                 ({"name": "firecrawl", "url": core.ENV_PROVIDERS["firecrawl"][0],
                   "auth": {"env": "FIRECRAWL_API_KEY"}}, "env:FIRECRAWL_API_KEY")]
        answers = iter(["y", "y", "y"])
        with patch.object(guided, "check_global_target"), patch.object(core, "inventory", return_value=[]), \
                patch.object(core, "catalogue", return_value=candidates), \
                patch.object(guided, "provider_spec", side_effect=specs), \
                patch.object(core, "preview_specs", return_value={"plan": "a", "spec_sha256": "b", "changes": []}), \
                patch.object(core, "apply_specs", return_value="APPLIED"), \
                patch.object(core, "authenticate_opencode", side_effect=OSError("locked")) as auth, \
                patch.object(core, "verify_opencode", return_value={"status": "OBSERVED", "servers": {"firecrawl": "CONNECTED"}}):
            result = guided.onboard(".", selected="github,firecrawl", input_fn=lambda _: next(answers), output=lambda _: None)
        self.assertEqual(result["selections"][0]["authentication"], "FAILED")
        self.assertEqual(result["selections"][1]["connectivity"], "CONNECTED")
        self.assertEqual(auth.call_args.args[1], Path.home())

    def test_global_target_overrides(self):
        with tempfile.TemporaryDirectory() as home:
            directory = Path(home) / '.config' / 'opencode'
            directory.mkdir(parents=True)
            config = directory / 'opencode.jsonc'
            config.write_text('{}', encoding='utf-8')
            guided.check_global_target(home, {'OPENCODE_CONFIG_DIR': str(directory),
                                               'OPENCODE_CONFIG': str(config)})
            for key, value in [('OPENCODE_CONFIG_DIR', str(Path(home) / 'other')),
                               ('OPENCODE_CONFIG', str(directory / 'opencode.json')),
                               ('OPENCODE_CONFIG', 'relative.json')]:
                with self.subTest(key=key, value=value), self.assertRaisesRegex(ValueError, key):
                    guided.check_global_target(home, {key: value})
            (directory / 'opencode.json').write_text('{}', encoding='utf-8')
            with self.assertRaisesRegex(ValueError, 'Conflicting'):
                guided.check_global_target(home, {})

    def test_recipes_and_auth_choices(self):
        quiet = lambda _: None
        spec, mode = guided.provider_spec({"id": "browser"}, output=quiet, which=lambda _: "npx")
        self.assertEqual(spec, {"name": "playwright", "local": "playwright"})
        self.assertEqual(mode, "none")
        self.assertIsNone(guided.provider_spec({"id": "markitdown"}, output=quiet, which=lambda _: None)[0])
        spec, mode = guided.provider_spec({"id": "firecrawl"}, lambda _: "2", quiet)
        self.assertEqual(mode, "env:FIRECRAWL_API_KEY")
        self.assertEqual(core._validate_spec(spec)["auth"]["env"], "FIRECRAWL_API_KEY")
        spec, mode = guided.provider_spec({"id": "firecrawl"}, lambda _: "3", quiet)
        self.assertEqual(mode, "keyless")
        self.assertEqual(spec["url"], "https://mcp.firecrawl.dev/v2/mcp")

    def test_never_prints_environment_values_and_rejects_wrong_endpoint(self):
        lines = []
        with patch.dict(os.environ, {"FIRECRAWL_API_KEY": "test-secret-value"}):
            guided.auth_instructions("firecrawl", "env:FIRECRAWL_API_KEY", lines.append)
        self.assertNotIn("test-secret-value", "\n".join(lines))
        self.assertIn("Key present in this process: yes", lines)
        with self.assertRaises(ValueError):
            core._validate_spec({"name": "firecrawl", "url": "https://evil.example/mcp",
                                 "auth": {"env": "FIRECRAWL_API_KEY"}})

    def test_preselected_mixed_recipes_are_one_reviewed_batch(self):
        candidates = [{"id": key, "name": key, "permissions": "review", "source": "official"}
                      for key in ("browser", "github", "firecrawl", "markitdown")]
        candidates[1]["url"] = core.REMOTE_PRESETS["github"][0]
        seen = []
        def preview(repo, path, home):
            seen.extend(json.loads(Path(path).read_text(encoding="utf-8")))
            return {"plan": "a" * 64, "spec_sha256": "b" * 64, "changes": []}
        answers = iter(["y"])
        with tempfile.TemporaryDirectory() as home, patch.object(core, "catalogue", return_value=candidates), \
                patch.object(guided, "provider_spec", side_effect=lambda c, *args:
                    ({"name": "playwright", "local": "playwright"}, "none") if c["id"] == "browser" else
                    ({"name": "markitdown", "local": "markitdown"}, "none") if c["id"] == "markitdown" else
                    ({"name": "github", "url": candidates[1]["url"]}, "oauth") if c["id"] == "github" else
                    ({"name": "firecrawl", "url": core.ENV_PROVIDERS["firecrawl"][0],
                      "auth": {"env": "FIRECRAWL_API_KEY"}}, "env:FIRECRAWL_API_KEY")), \
                patch.object(core, "preview_specs", side_effect=preview), \
                patch.object(core, "apply_specs", return_value="APPLIED") as apply:
            result = guided.onboard(home, home=home, selected="playwright,github,firecrawl,markitdown",
                                    input_fn=lambda _: next(answers), output=lambda _: None)
        self.assertEqual(len(seen), 4)
        self.assertTrue(all(r["status"] == "APPLIED" and r["connectivity"] == "NOT_RUN"
                            for r in result["selections"]))
        apply.assert_called_once()

    def test_unknown_selection_fails_closed(self):
        with patch.object(core, "catalogue", return_value=[]):
            with self.assertRaises(ValueError):
                guided.onboard(".", selected="unknown", output=lambda _: None)


if __name__ == "__main__":
    unittest.main()
