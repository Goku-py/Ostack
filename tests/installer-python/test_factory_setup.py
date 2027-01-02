import json
from pathlib import Path
import subprocess
import sys
import tempfile
import tomllib
import unittest

ROOT = Path(__file__).resolve().parents[2]


class FactorySetupTests(unittest.TestCase):
    def run_setup(self, home, *args):
        return subprocess.run([sys.executable, str(ROOT / 'setup-factory.py'), '--home', str(home), *args],
                              capture_output=True, text=True, cwd=ROOT)

    def test_preview_apply_update_and_preserve_jsonc(self):
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp)
            config = home / '.config/opencode/opencode.jsonc'
            config.parent.mkdir(parents=True)
            config.write_text('{\n // keep this comment\n "model": "provider/model",\n "default_agent": "lead",\n}\n', encoding='utf-8')
            args = ('--platform', 'opencode', '--platform', 'codex', '--platform', 'claude')
            preview = self.run_setup(home, *args)
            self.assertEqual(preview.returncode, 0, preview.stderr)
            self.assertFalse((home / '.ostack-factory').exists())
            applied = self.run_setup(home, *args, '--apply')
            self.assertEqual(applied.returncode, 0, applied.stderr)
            self.assertIn('// keep this comment', config.read_text(encoding='utf-8'))
            self.assertIn('provider/model', config.read_text(encoding='utf-8'))
            self.assertIn('engineering-manager', config.read_text(encoding='utf-8'))
            roster = json.loads((ROOT / 'factory-team/team.json').read_text(encoding='utf-8'))
            for agent in roster:
                self.assertTrue((home / '.config/opencode/agents' / (agent['id'] + '.md')).is_file())
                data = tomllib.loads((home / '.codex/agents' / (agent['id'] + '.toml')).read_text(encoding='utf-8'))
                self.assertEqual(data['name'], agent['id'])
                self.assertNotIn('model', data)
                self.assertTrue((home / '.claude/agents' / (agent['id'] + '.md')).is_file())
            second = self.run_setup(home, *args, '--apply')
            self.assertEqual(second.returncode, 0, second.stderr)
            self.assertIn('Already current', second.stdout)
            self.assertTrue(list((home / '.ostack-factory/backups').glob('*/journal.json')))

    def test_conflicts_do_not_overwrite(self):
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp)
            conflict = home / '.config/opencode/agents/executor.md'
            conflict.parent.mkdir(parents=True)
            conflict.write_text('custom agent', encoding='utf-8')
            run = self.run_setup(home, '--platform', 'opencode', '--apply')
            self.assertNotEqual(run.returncode, 0)
            self.assertEqual(conflict.read_text(encoding='utf-8'), 'custom agent')
            self.assertFalse((home / '.config/opencode/opencode.json').exists())

    def test_custom_default_requires_explicit_override(self):
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp)
            config = home / '.config/opencode/opencode.json'
            config.parent.mkdir(parents=True)
            config.write_text('{"default_agent":"my-agent"}', encoding='utf-8')
            self.assertNotEqual(self.run_setup(home, '--platform', 'opencode', '--apply').returncode, 0)
            self.assertIn('my-agent', config.read_text(encoding='utf-8'))
            self.assertEqual(self.run_setup(home, '--platform', 'opencode', '--replace-default', '--apply').returncode, 0)

    def test_legacy_crlf_migration_backs_up(self):
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp)
            legacy = home / '.config/opencode/agents/lead.md'
            legacy.parent.mkdir(parents=True)
            original = (ROOT / 'adapters/opencode/legacy-agents/lead.md').read_bytes().replace(b'\r\n', b'\n').replace(b'\n', b'\r\n')
            legacy.write_bytes(original)
            result = self.run_setup(home, '--platform', 'opencode', '--replace-legacy', '--apply')
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertFalse(legacy.exists())
            journals = list((home / '.ostack-factory/backups').glob('*/journal.json'))
            self.assertTrue(any(p.read_bytes() == original for j in journals for p in j.parent.iterdir() if p.is_file()))


if __name__ == '__main__':
    unittest.main()
