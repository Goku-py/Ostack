import importlib.util
from pathlib import Path
import tempfile
import subprocess
import os
import stat
from types import SimpleNamespace
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('global_bootstrap', ROOT / 'install-global.py')
bootstrap = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bootstrap)


class GlobalBootstrapTests(unittest.TestCase):
    def args(self, apply=True):
        return SimpleNamespace(platform=['opencode'], apply=apply,
                               replace_legacy=False, replace_default=False)

    def test_checkout_removed_after_apply_and_failure(self):
        for fail in (False, True):
            with self.subTest(fail=fail), tempfile.TemporaryDirectory() as parent:
                private = Path(parent) / 'private'
                private.mkdir()

                def clone(path, tag=None):
                    path.mkdir()
                    (path / 'setup-factory.py').write_text('# fixture', encoding='utf8')
                    return 'a' * 40

                def run(command, cwd=None, capture=False):
                    self.assertIn('--apply', command)
                    self.assertTrue((cwd / 'setup-factory.py').exists())
                    if fail:
                        raise RuntimeError('fixture failure')

                with patch.object(bootstrap.shutil, 'which', return_value='git'), \
                     patch.object(bootstrap.tempfile, 'mkdtemp', return_value=str(private)), \
                     patch.object(bootstrap, 'latest_tag', return_value=None), \
                     patch.object(bootstrap, 'clone', side_effect=clone), \
                     patch.object(bootstrap, 'run', side_effect=run):
                    if fail:
                        with self.assertRaisesRegex(RuntimeError, 'fixture failure'):
                            bootstrap.install(self.args())
                    else:
                        bootstrap.install(self.args())
                self.assertFalse(private.exists())
                self.assertTrue(Path(parent).exists())

    def test_old_release_falls_back_to_default_and_cleans_both(self):
        with tempfile.TemporaryDirectory() as parent:
            private = Path(parent) / 'private'
            private.mkdir()
            tags = []

            def clone(path, tag=None):
                tags.append(tag)
                path.mkdir()
                if not tag:
                    (path / 'setup-factory.py').write_text('# fixture', encoding='utf8')
                return 'b' * 40

            with patch.object(bootstrap.shutil, 'which', return_value='git'), \
                 patch.object(bootstrap.tempfile, 'mkdtemp', return_value=str(private)), \
                 patch.object(bootstrap, 'latest_tag', return_value='v1'), \
                 patch.object(bootstrap, 'clone', side_effect=clone), \
                 patch.object(bootstrap, 'run') as run:
                bootstrap.install(self.args(False))
            self.assertEqual(tags, ['v1', None])
            self.assertNotIn('--apply', run.call_args.args[0])
            self.assertFalse(private.exists())

    def test_cleanup_removes_readonly_git_pack_and_preserves_sibling(self):
        with tempfile.TemporaryDirectory() as parent:
            parent = Path(parent)
            private = parent / 'private'
            pack = private / '.git/objects/pack/pack-test.idx'
            pack.parent.mkdir(parents=True)
            pack.write_bytes(b'fixture')
            os.chmod(pack, stat.S_IREAD)
            sibling = parent / 'keep.txt'
            sibling.write_text('keep', encoding='utf8')
            bootstrap.remove_temporary(private)
            self.assertFalse(private.exists())
            self.assertEqual(sibling.read_text(encoding='utf8'), 'keep')

    def test_cleanup_retries_transient_permission_error(self):
        with tempfile.TemporaryDirectory() as parent:
            private = Path(parent) / 'private'
            private.mkdir()
            original = bootstrap.shutil.rmtree
            calls = []

            def remove(path, **kwargs):
                calls.append(path)
                if len(calls) == 1:
                    raise PermissionError('temporary handle')
                original(path, **kwargs)

            with patch.object(bootstrap.shutil, 'rmtree', side_effect=remove), \
                 patch.object(bootstrap.time, 'sleep'):
                bootstrap.remove_temporary(private)
            self.assertEqual(len(calls), 2)
            self.assertFalse(private.exists())

    @unittest.skipUnless(os.environ.get('OSTACK_TEST_REAL_GIT_CLONE') == '1',
                         'opt-in Git integration test requires a working Git transport')
    def test_real_local_git_clone_runs_setup_and_is_removed(self):
        with tempfile.TemporaryDirectory() as parent:
            parent = Path(parent)
            repo = parent / 'source'
            repo.mkdir()
            marker = parent / 'installed.txt'
            (repo / 'setup-factory.py').write_text(
                'from pathlib import Path\nPath(' + repr(str(marker)) +
                ').write_text("setup ran", encoding="utf8")\n', encoding='utf8')
            for command in [
                ['git', 'init', '-q'],
                ['git', 'add', 'setup-factory.py'],
                ['git', '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
                 'commit', '-qm', 'fixture']
            ]:
                subprocess.run([command[0], '-c', 'safe.directory=' + repo.as_posix(), *command[1:]],
                               cwd=repo, check=True)
            private = parent / 'private'
            private.mkdir()
            # Trust only these disposable fixture repositories for this test.
            env = {'GIT_CONFIG_COUNT': '2',
                   'GIT_CONFIG_KEY_0': 'safe.directory', 'GIT_CONFIG_VALUE_0': repo.as_posix(),
                   'GIT_CONFIG_KEY_1': 'safe.directory', 'GIT_CONFIG_VALUE_1': (private / 'default').as_posix()}
            with patch.dict(os.environ, env), patch.object(bootstrap, 'REPO', str(repo)), \
                 patch.object(bootstrap, 'latest_tag', return_value=None), \
                 patch.object(bootstrap.tempfile, 'mkdtemp', return_value=str(private)):
                bootstrap.install(self.args())
            self.assertEqual(marker.read_text(encoding='utf8'), 'setup ran')
            self.assertFalse(private.exists())
            self.assertTrue(repo.exists())
