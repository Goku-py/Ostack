import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from bootstrap import mcp_guided as guided
from bootstrap import mcp_onboarding as core


class GuidedTests(unittest.TestCase):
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
