"""Install self-contained Ostack agent definitions into user configuration."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import tempfile
from datetime import datetime, timezone

ROOT = Path(__file__).resolve().parent
LEGACY = {'lead', 'factory-builder', 'factory-verifier', 'factory-gardener',
          'factory-research-engineer', 'factory-design-engineer',
          'factory-systems-architect', 'factory-performance-engineer'}
TOKEN = re.compile(r'"(?:\\.|[^"\\])*"|//[^\r\n]*|/\*[\s\S]*?\*/|[{}\[\]:,]|[^\s{}\[\]:,]+')


def tokens(source):
    return [m for m in TOKEN.finditer(source) if not m.group().startswith(('//', '/*'))]


def parse_jsonc(source):
    ts = tokens(source)
    parts = []
    for i, token in enumerate(ts):
        value = token.group()
        if value == ',' and i + 1 < len(ts) and ts[i + 1].group() in ('}', ']'):
            continue
        parts.append(value)
    def unique(pairs):
        result = {}
        for key, value in pairs:
            if key in result:
                raise ValueError('duplicate JSON key: ' + key)
            result[key] = value
        return result
    return json.loads(' '.join(parts), object_pairs_hook=unique)


def set_default(source, replace_default):
    obj = parse_jsonc(source)
    if not isinstance(obj, dict):
        raise ValueError('OpenCode configuration must be an object')
    old = obj.get('default_agent')
    if old not in (None, 'lead', 'engineering-manager') and not replace_default:
        raise ValueError('Custom default_agent exists; use --replace-default after reviewing it')
    if old == 'engineering-manager':
        return source
    ts = tokens(source)
    depth = 0
    for i, token in enumerate(ts):
        value = token.group()
        if value in ('{', '['):
            depth += 1
        elif value in ('}', ']'):
            depth -= 1
        elif depth == 1 and value.startswith('"') and i + 2 < len(ts) and ts[i + 1].group() == ':':
            if json.loads(value) == 'default_agent':
                target = ts[i + 2]
                if not target.group().startswith('"') and target.group() != 'null':
                    raise ValueError('default_agent must be a string or null')
                updated = source[:target.start()] + '"engineering-manager"' + source[target.end():]
                parse_jsonc(updated)
                return updated
    if not ts or ts[0].group() != '{':
        raise ValueError('Invalid configuration')
    pos = ts[0].end()
    suffix = ',' if len(ts) > 1 and ts[1].group() != '}' else ''
    updated = source[:pos] + '\n  "default_agent": "engineering-manager"' + suffix + source[pos:]
    parse_jsonc(updated)
    return updated


def digest(data):
    return hashlib.sha256(data).hexdigest() if data is not None else None


def read(path):
    if path.is_symlink():
        raise ValueError('Refusing symlink: ' + str(path))
    return path.read_bytes() if path.exists() else None


def atomic_write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        temp = Path(f.name)
        f.write(data)
    try:
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--platform', action='append', choices=['opencode', 'codex', 'claude'], required=True)
    p.add_argument('--apply', action='store_true', help='Apply the displayed plan')
    p.add_argument('--home', type=Path, help='Redirect user configuration for testing')
    p.add_argument('--replace-default', action='store_true')
    p.add_argument('--replace-legacy', action='store_true', help='Back up and remove recognized old Ostack OpenCode agents')
    args = p.parse_args()
    home = (args.home or Path.home()).resolve()
    if args.home and not home.is_dir():
        p.error('--home must be an existing test directory')
    state_dir = home / '.ostack-factory'
    state_path = state_dir / 'managed.json'
    state_data = read(state_path)
    managed = json.loads(state_data) if state_data else {}
    roster = json.loads((ROOT / 'factory-team/team.json').read_text(encoding='utf-8'))
    skill = (ROOT / 'factory-team/SKILL.md').read_bytes()
    changes = {}
    agent_dirs = set()
    config_root = home / '.config'
    if not args.home and os.environ.get('XDG_CONFIG_HOME'):
        config_root = Path(os.environ['XDG_CONFIG_HOME']).expanduser().resolve()
    def add(path, data, merge=False):
        before = read(path)
        if before == data:
            changes[path] = (before, data)
            return
        if before is not None and not merge and managed.get(str(path)) != digest(before):
            raise ValueError('Unmanaged or modified file conflicts: ' + str(path))
        changes[path] = (before, data)

    for platform in dict.fromkeys(args.platform):
        if platform == 'opencode':
            base = config_root / 'opencode'
            agent_dirs.add(base / 'agents')
            configs = [x for x in (base / 'opencode.json', base / 'opencode.jsonc') if x.exists()]
            if len(configs) > 1:
                raise ValueError('Both OpenCode config formats exist; resolve the active file first')
            config = configs[0] if configs else base / 'opencode.json'
            source = (read(config) or b'{\n}\n').decode('utf-8')
            add(config, set_default(source, args.replace_default).encode(), merge=True)
            for agent in roster:
                name = agent['id'] + '.md'
                add(base / 'agents' / name, (ROOT / '.opencode/agents' / name).read_bytes())
            add(base / 'skills/ostack-factory/SKILL.md', skill)
            command = base / 'commands/factory.md'
            old_command = read(command)
            legacy_command = bool(args.replace_legacy and old_command and b'Ostack' in old_command)
            add(command, (ROOT / '.opencode/commands/factory.md').read_bytes(), merge=legacy_command)
            if args.replace_legacy:
                for name in sorted(LEGACY):
                    path = base / 'agents' / (name + '.md')
                    before = read(path)
                    if before is not None:
                        content = before.decode('utf-8').replace('\r\n', '\n')
                        if ('name: ' + name + '\n') not in content or 'Ostack' not in content:
                            raise ValueError('Unrecognized legacy agent: ' + str(path))
                        changes[path] = (before, None)
        else:
            base = home / ('.codex' if platform == 'codex' else '.claude')
            agent_dirs.add(base / 'agents')
            for agent in roster:
                native = (ROOT / '.opencode/agents' / (agent['id'] + '.md')).read_text(encoding='utf-8')
                body = native.split('---', 2)[2].strip() + '\n'
                if platform == 'codex':
                    content = '\n'.join(k + ' = ' + json.dumps(v, ensure_ascii=False) for k, v in
                                        [('name', agent['id']), ('description', agent['description']),
                                         ('developer_instructions', body)]) + '\n'
                    add(base / 'agents' / (agent['id'] + '.toml'), content.encode())
                else:
                    content = '---\nname: ' + agent['id'] + '\ndescription: ' + json.dumps(agent['description']) + '\n'
                    if agent['id'] not in {'executor', 'perf-demon', 'lander', 'baltata', 'shaoruru', 'craig', 'hogan', 'quill', 'factory-worker'}:
                        content += 'disallowedTools: Edit, Write, NotebookEdit\n'
                    add(base / 'agents' / (agent['id'] + '.md'), (content + '---\n' + body).encode())
            skill_base = home / '.agents' if platform == 'codex' else base
            add(skill_base / 'skills/ostack-factory/SKILL.md', skill)

    # Remove retired agents only when the previous Ostack installation owns the exact bytes.
    for name, expected_hash in managed.items():
        path = Path(name)
        if path.parent in agent_dirs and path not in changes:
            before = read(path)
            if before is None:
                continue
            if digest(before) != expected_hash:
                raise ValueError('Retired agent was modified; preserve or resolve: ' + str(path))
            changes[path] = (before, None)

    for path, (before, after) in changes.items():
        print(('unchanged' if before == after else 'remove' if after is None else 'write') + ' ' + str(path))
    if not args.apply:
        print('Preview only. Repeat with --apply after reviewing the paths.')
        return
    changed = [(path, before, after) for path, (before, after) in changes.items() if before != after]
    if not changed:
        print('Already current.')
        return
    stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
    backup = state_dir / 'backups' / stamp
    backup.mkdir(parents=True, exist_ok=False)
    journal = []
    for i, (path, before, after) in enumerate(changed):
        if before is not None:
            (backup / str(i)).write_bytes(before)
        journal.append({'path': str(path), 'before': digest(before), 'after': digest(after), 'backup': str(i)})
    (backup / 'journal.json').write_text(json.dumps(journal, indent=2) + '\n', encoding='utf-8')
    applied = []
    try:
        for path, before, after in changed:
            if read(path) != before:
                raise ValueError('File changed during setup: ' + str(path))
            if after is None:
                path.unlink()
                managed.pop(str(path), None)
            else:
                atomic_write(path, after)
                managed[str(path)] = digest(after)
            applied.append((path, before))
        atomic_write(state_path, (json.dumps(managed, indent=2, sort_keys=True) + '\n').encode())
    except Exception:
        for path, before in reversed(applied):
            if before is None:
                path.unlink(missing_ok=True)
            else:
                atomic_write(path, before)
        raise
    print('Installed. Backup journal: ' + str(backup / 'journal.json'))
    print('No repository path is required by the installed definitions. Restart the selected host to discover agents.')


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, KeyError) as exc:
        raise SystemExit('Setup stopped: ' + str(exc))
