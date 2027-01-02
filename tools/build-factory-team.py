"""Generate the native OpenCode team from the portable roster. No network access."""
import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TEAM = ROOT / 'factory-team' / 'team.json'
DEST = ROOT / '.opencode' / 'agents'


def render(agent, roster):
    writers = {'executor', 'perf-demon', 'lander', 'baltata', 'shaoruru', 'craig', 'hogan', 'quill', 'factory-worker'}
    writable = agent['id'] in writers
    can_coordinate = agent['id'] != 'factory-reviewer'
    privileged = writers | {'engineering-manager', 'tech-demos'}
    targets = [a['id'] for a in roster if writable or agent['id'] == 'engineering-manager'
               or (agent['id'] == 'tech-demos' and a['id'] == 'engineering-manager')
               or a['id'] not in privileged]
    rules = [('edit', '*', 'allow' if writable else 'deny')]
    if writable:
        rules += [('edit', p, 'deny') for p in ('.git/**', '.opencode/**', 'AGENTS.md', 'FACTORY.md', 'factory-team/**', '**/.env*')]
    rules += [('subagent', '*', 'deny')]
    if can_coordinate:
        rules += [('subagent', target, 'allow') for target in targets]
    # Other commands require host approval, including in read-only roles.
    rules += [('shell', '*', 'ask')]
    if writable:
        rules += [('shell', 'node --test *', 'allow'), ('shell', 'npm test', 'allow'),
                  ('shell', 'npm run build', 'allow')]
    rules += [('shell', command, 'allow') for command in
              ('git status', 'git status --short', 'git status --short --branch',
               'git rev-parse --show-toplevel', 'git diff *')]
    delegation = (
        'Delegate independent ready work using the host subagent tool. Give each child a unique task ID, objective, allowed paths and required proof. Start newly ready work immediately and collect results. Keep one writer per overlapping path.'
        if can_coordinate else
        'Perform the independent review yourself. This role cannot launch subagents. Report evidence and blocked checks to the parent.'
    )
    lines = ['---', 'name: ' + agent['id'], 'description: ' + json.dumps(agent['description']),
             'mode: ' + ('subagent' if agent.get('worker') else 'all'), 'permissions:']
    for action, resource, effect in rules:
        lines += ['  - action: ' + action, '    resource: ' + json.dumps(resource), '    effect: ' + effect]
    lines += ['---', '# ' + agent['name'], '', agent['brief'], '',
              '## Operating procedure', '',
              'Read the request and relevant project instructions. Establish scope, dependencies, ownership, acceptance criteria and evidence. Ask the owner only for missing consequential decisions.', '',
              delegation, '',
              'When calling OpenCode subagent, include agent, description and a complete prompt. When continuing a session, include prompt as well as sessionID. Correct missing fields after validation errors. A session ID alone does not prove simultaneous execution.', '',
              'Do not wait for unrelated children. Use as many independent child instances as needed within host capabilities. Never delegate a denied action or use a child to exceed your authority. Read-only roles must not edit files. Request approval for commands not explicitly permitted and report checks as blocked if approval is denied.', '',
              'Collect actual child results and record their session IDs when available. Verify the exact candidate with a fresh reviewer, reproduce blocking findings, repair through the owner and recheck. Escalate sensitive changes and unavailable mandatory checks. Never claim a launch, test or merge that did not occur.', '',
              'Use the global ostack-factory skill when available. If the host cannot delegate, report that limitation and use an authorized sequential fallback with independent human review. Model selection remains with the user and host.', '']
    return '\n'.join(lines)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    roster = json.loads(TEAM.read_text(encoding='utf-8'))
    ids = [a['id'] for a in roster]
    if len(ids) != len(set(ids)) or any(not x.replace('-', '').isalnum() for x in ids):
        raise SystemExit('Invalid or duplicate agent IDs')
    DEST.mkdir(parents=True, exist_ok=True)
    bad = []
    for agent in roster:
        path = DEST / (agent['id'] + '.md')
        expected = render(agent, roster)
        if args.check:
            if not path.exists() or path.read_text(encoding='utf-8') != expected:
                bad.append(agent['id'])
        else:
            path.write_text(expected, encoding='utf-8', newline='\n')
    skill = ROOT / '.opencode/skills/ostack-factory/SKILL.md'
    expected_skill = (ROOT / 'factory-team/SKILL.md').read_text(encoding='utf-8')
    if args.check:
        if not skill.exists() or skill.read_text(encoding='utf-8') != expected_skill:
            bad.append('ostack-factory skill')
    else:
        skill.parent.mkdir(parents=True, exist_ok=True)
        skill.write_text(expected_skill, encoding='utf-8', newline='\n')
    if bad:
        raise SystemExit('Generated agents differ: ' + ', '.join(bad))
    print(('Verified ' if args.check else 'Generated ') + str(len(roster)) + ' agent definitions')


if __name__ == '__main__':
    main()
