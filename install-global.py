"""One-time Ostack bootstrap. The checkout exists only in an OS temporary directory."""
import argparse
import json
from pathlib import Path
import shutil
import os
import stat
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request

REPO = 'https://github.com/Goku-py/Ostack.git'
LATEST = 'https://api.github.com/repos/Goku-py/Ostack/releases/latest'
PLATFORMS = {'opencode': 'opencode', 'codex': 'codex', 'claude': 'claude'}


def latest_tag():
    request = urllib.request.Request(LATEST, headers={
        'Accept': 'application/vnd.github+json', 'User-Agent': 'Ostack-global-setup'
    })
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            tag = json.load(response)['tag_name']
    except urllib.error.HTTPError as error:
        if error.code == 404:
            return None
        raise
    if not isinstance(tag, str) or not tag or tag.startswith('-'):
        raise ValueError('Invalid release tag')
    return tag


def run(command, cwd=None, capture=False):
    return subprocess.run(command, cwd=cwd, check=True, text=True,
                          capture_output=capture)


def clone(destination, tag=None):
    command = ['git', 'clone', '--depth', '1', '--no-recurse-submodules']
    if tag:
        command += ['--branch', tag]
    run(command + ['--', REPO, str(destination)], cwd=destination.parent)
    return run(['git', 'rev-parse', 'HEAD'], cwd=destination, capture=True).stdout.strip()


def remove_temporary(directory):
    """Remove only our temporary checkout, including Windows read-only Git files."""
    root = directory.resolve()

    def retry_readonly(function, path, exc_info):
        error = exc_info[1]
        target = Path(path)
        if (not isinstance(error, PermissionError) or target.is_symlink()
                or not target.resolve().is_relative_to(root)
                or function not in (os.unlink, os.remove, os.rmdir)):
            raise error
        os.chmod(target, stat.S_IREAD | stat.S_IWRITE)
        function(path)

    for attempt in range(3):
        try:
            shutil.rmtree(directory, onerror=retry_readonly)
            if directory.exists():
                raise RuntimeError('Temporary checkout still exists: ' + str(directory))
            return
        except PermissionError:
            if attempt == 2:
                raise
            # Windows may briefly retain a handle after Git exits.
            time.sleep(0.25 * (attempt + 1))


def install(args):
    if not shutil.which('git'):
        raise RuntimeError('Git is required')
    selected = args.platform or [name for name, exe in PLATFORMS.items() if shutil.which(exe)]
    if not selected:
        raise RuntimeError('No supported host detected. Select one with --platform.')
    temporary = Path(tempfile.mkdtemp(prefix='ostack-global-'))
    print('Temporary checkout directory:', temporary, flush=True)
    try:
        tag = latest_tag()
        checkout = temporary / 'release' if tag else temporary / 'default'
        commit = clone(checkout, tag)
        if tag and not (checkout / 'setup-factory.py').is_file():
            print('Release lacks the global installer; using the default branch.')
            checkout = temporary / 'default'
            commit = clone(checkout)
            tag = None
        if not (checkout / 'setup-factory.py').is_file():
            raise RuntimeError('The selected source does not contain setup-factory.py')
        print('Source:', tag or 'default branch', commit, flush=True)
        command = [sys.executable, str(checkout / 'setup-factory.py')]
        for platform in dict.fromkeys(selected):
            command += ['--platform', platform]
        if args.replace_legacy:
            command.append('--replace-legacy')
        if args.replace_default:
            command.append('--replace-default')
        if args.apply:
            command.append('--apply')
        run(command, cwd=checkout)
    finally:
        # Only remove the private directory created by this invocation.
        remove_temporary(temporary)
        print('Temporary checkout removed:', temporary, flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--platform', action='append', choices=PLATFORMS,
                        help='Select hosts; default detects installed executables')
    parser.add_argument('--apply', action='store_true', help='Apply global configuration after review')
    parser.add_argument('--replace-legacy', action='store_true')
    parser.add_argument('--replace-default', action='store_true')
    args = parser.parse_args()
    try:
        install(args)
    except (OSError, ValueError, RuntimeError, subprocess.CalledProcessError) as error:
        print('Global setup failed:', error, file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
