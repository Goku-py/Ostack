// Project-local Ostack preflight. Verify the active runtime separately.
// Reads installed CLI agent discovery and project files; writes no files.
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import {
  normalizeHandover, normalizeCapability, normalizeDecision, normalizeAdvisory, capabilityDecision
} from './normalize.mjs'
import {
  LEAD_AGENT_ID, FINAL_VERIFIER_ID, FACTORY_AGENT_IDS, FACTORY_AGENT_MODES,
  SPECIALIST_IDS, SPECIALIST_SHELL_PATTERNS, specialistEvidencePattern
} from './team.mjs'
import { PSTACK_WRAPPERS } from './routing.mjs'

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
export const FACTORY_PRIMARY_ID = 'engineering-manager'

export const SKILLS = {
  'factory-understand': 'understand',
  'factory-investigate': 'investigate',
  'factory-plan': 'plan',
  'factory-build': 'build',
  'factory-verify': 'verify',
  'factory-design': 'design',
  'factory-design-references': 'design-references',
  'factory-critique': 'critique',
  'factory-garden': 'garden'
}

export const REQUIRED_CAPABILITIES = [
  'project-local-agents', 'project-local-skills', 'native-delegation',
  'exclusive-write-ownership', 'verifier-product-readonly', 'narrow-shell-allowlist',
  'fresh-review', 'handover-normalization', 'host-confinement', 'network-confinement',
  'signed-approval', 'hard-token-cap', 'git-history', 'release'
]

const LABELS = ['ENFORCED', 'PROCEDURAL', 'UNVERIFIED', 'UNSUPPORTED']
// Historical citations describe observations shipped separately from the clean package.
const HISTORICAL_CITATIONS = new Set([
  'evidence/observations/opencode-native-20261229-01/builder/handover-stop.json',
  'evidence/observations/opencode-native-20261229-01/native/pass1/director-1.jsonl',
  'evidence/observations/opencode-native-20261229-01/native/pass1/probe-director-subagent.jsonl',
  'evidence/observations/opencode-native-20261229-01/native/pass2/workflow-failure.json'
])
const CAPABILITY_KEYS = ['name', 'available', 'classification', 'boundary', 'evidence', 'fallback']
const text = value => typeof value === 'string' && value.trim().length > 0

// Locate the installed executable without a shell so arguments are never re-parsed.
export function resolveOpencode() {
  if (process.env.OPENCODE_BIN) return process.env.OPENCODE_BIN
  if (process.platform === 'win32') {
    const where = spawnSync('where', ['opencode.cmd'], { encoding: 'utf8', windowsHide: true })
    if (where.status === 0) {
      for (const line of String(where.stdout).split(/\r?\n/).map(s => s.trim()).filter(Boolean)) {
        const exe = join(dirname(line), 'node_modules', '@opencode', 'cli', 'bin', 'opencode.exe')
        if (existsSync(exe)) return exe
      }
    }
  } else {
    const which = spawnSync('which', ['opencode'], { encoding: 'utf8' })
    if (which.status === 0) {
      const line = String(which.stdout).split(/\r?\n/).map(s => s.trim()).find(Boolean)
      if (line) return line
    }
  }
  return 'opencode'
}

// Resource patterns in agent frontmatter use '*' globs (including '**' paths).
export function globMatch(pattern, value) {
  if (typeof pattern !== 'string' || typeof value !== 'string') return false
  const body = pattern.split('*').map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*')
  return new RegExp('^' + body + '$', 'i').test(value)
}

// Last matching permission rule wins; built-in defaults are already prepended by OpenCode.
export function effectiveEffect(permissions, action, resource) {
  if (!Array.isArray(permissions)) return null
  let effect = null
  for (const rule of permissions) {
    if (!rule || typeof rule !== 'object') continue
    const actionMatch = rule.action === '*' || rule.action === action
    const resourceMatch = rule.resource === '*' || globMatch(rule.resource, resource)
    if (actionMatch && resourceMatch) effect = rule.effect
  }
  return effect
}

// Minimal YAML-subset parser for this project's frontmatter: scalars and the ordered
// permissions list of {action, resource, effect} maps. Not a general YAML parser.
export function parseFrontmatter(source) {
  if (typeof source !== 'string') return null
  const lines = source.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').split('\n')
  if (lines[0] !== '---') return null
  const end = lines.indexOf('---', 1)
  if (end < 0) return null
  const unquote = raw => {
    const value = raw.trim()
    return (value.length >= 2 && ((value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'")))) ? value.slice(1, -1) : value
  }
  const attributes = {}
  let list = null
  for (const line of lines.slice(1, end)) {
    if (!line.trim() || line.trim().startsWith('#')) continue
    const item = line.match(/^\s+-\s+([A-Za-z0-9_-]+):\s*(.*)$/)
    if (item && list) {
      list.push({ [item[1]]: unquote(item[2]) })
      continue
    }
    const nested = line.match(/^\s+([A-Za-z0-9_-]+):\s*(.*)$/)
    if (nested && list && list.length) {
      list[list.length - 1][nested[1]] = unquote(nested[2])
      continue
    }
    const top = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/)
    if (!top) continue
    if (top[2].trim() === '') {
      list = []
      attributes[top[1]] = list
    } else {
      list = null
      attributes[top[1]] = unquote(top[2])
    }
  }
  return { attributes, body: lines.slice(end + 1).join('\n').trim() }
}

export function readAgentFiles(root = ROOT) {
  const dir = join(root, 'adapters', 'opencode', 'legacy-agents')
  const result = []
  for (const file of readdirSync(dir).filter(name => name.endsWith('.md')).sort()) {
    const parsed = parseFrontmatter(readFileSync(join(dir, file), 'utf8'))
    if (!parsed) throw new Error('missing frontmatter in .opencode/agents/' + file)
    const { attributes } = parsed
    // Mirror the catch-all that OpenCode prepends as a built-in default so static
    // frontmatter validation sees the same last-match-wins baseline as the live CLI.
    const defaults = [{ action: '*', resource: '*', effect: 'allow' }]
    result.push({
      id: attributes.name || file.replace(/\.md$/, ''),
      description: attributes.description,
      mode: attributes.mode,
      permissions: [...defaults, ...(attributes.permissions || [])],
      source: 'adapters/opencode/legacy-agents/' + file
    })
  }
  return result
}

const hasRule = (agent, action, resource, effect) =>
  (agent.permissions || []).some(rule => rule.action === action && rule.resource === resource && rule.effect === effect)

export function validateAgentConfig(input) {
  const errors = []
  const items = (Array.isArray(input) ? input : Object.values(input || {}))
    .filter(agent => agent && typeof agent.id === 'string')
  const agents = new Map()
  for (const agent of items) {
    if (agent.id.startsWith('factory-')) {
      if (!FACTORY_AGENT_IDS.includes(agent.id)) errors.push(`unexpected factory agent ${agent.id}`)
      if (agents.has(agent.id)) errors.push(`duplicate factory agent ${agent.id}`)
    }
    agents.set(agent.id, agent)
  }
  const requireRule = (id, action, resource, effect) => {
    const agent = agents.get(id)
    if (!agent) return
    if (!hasRule(agent, action, resource, effect))
      errors.push(`${id}: missing rule ${action} "${resource}" ${effect}`)
  }
  const expectEffect = (id, action, resource, expected) => {
    const agent = agents.get(id)
    if (!agent) return
    const actual = effectiveEffect(agent.permissions || [], action, resource)
    if (actual !== expected)
      errors.push(`${id}: expected ${action} "${resource}" -> ${expected}, got ${actual}`)
  }
  for (const [id, mode] of Object.entries(FACTORY_AGENT_MODES)) {
    const agent = agents.get(id)
    if (!agent) { errors.push(`missing agent ${id}`); continue }
    if (agent.mode !== mode) errors.push(`${id}: mode ${agent.mode} != ${mode}`)
    if (!text(agent.description)) errors.push(`${id}: missing description`)
    if (!Array.isArray(agent.permissions) || !agent.permissions.length) errors.push(`${id}: missing permissions`)
  }
  if (errors.some(error => error.startsWith('missing agent'))) return errors

  // Director: product read-only, director evidence only, limited delegates and shell.
  requireRule('lead', 'edit', '*', 'deny')
  requireRule('lead', 'edit', 'evidence/observations/*/director/**', 'allow')
  requireRule('lead', 'subagent', '*', 'deny')
  for (const target of FACTORY_AGENT_IDS.filter(id => id !== LEAD_AGENT_ID)) {
    requireRule(LEAD_AGENT_ID, 'subagent', target, 'allow')
    expectEffect(LEAD_AGENT_ID, 'subagent', target, 'allow')
  }
  expectEffect(LEAD_AGENT_ID, 'subagent', LEAD_AGENT_ID, 'deny')
  for (const rule of agents.get(LEAD_AGENT_ID).permissions || []) {
    if (rule.action === 'subagent' && rule.effect === 'allow' &&
        (!FACTORY_AGENT_IDS.includes(rule.resource) || rule.resource === LEAD_AGENT_ID))
      errors.push(`${LEAD_AGENT_ID}: unauthorized delegate ${rule.resource}`)
  }
  requireRule('lead', 'shell', '*', 'ask')
  for (const pattern of ['node tools/factory.mjs revision *', 'node --test *',
    'node adapters/opencode/check.mjs*', 'opencode debug agents*', 'opencode session export *',
    'node ../../../../adapters/opencode/validate-advisory.mjs', 'node adapters/opencode/routing.mjs *'])
    requireRule('lead', 'shell', pattern, 'allow')
  for (const action of ['webfetch', 'websearch', 'browser'])
    requireRule('lead', action, '*', action === 'browser' ? 'deny' : 'ask')
  for (const [action, resource, expected] of [
    ['edit', 'pilots/opencode-native-fixture/slug.mjs', 'deny'],
    ['edit', 'evidence/observations/run/director/plan.md', 'allow'],
    ['edit', 'evidence/observations/run/builder/handover.json', 'deny'],
    ['subagent', 'factory-builder', 'allow'],
    ['subagent', 'factory-verifier', 'allow'],
    ['subagent', 'factory-gardener', 'allow'],
    ['subagent', 'general', 'deny'],
    ['shell', 'node tools/factory.mjs revision pilots/opencode-native-fixture', 'allow'],
    ['shell', 'node --test pilots/opencode-native-fixture/spec.test.mjs', 'allow'],
    ['shell', 'node adapters/opencode/check.mjs --help', 'allow'],
    ['shell', 'opencode debug agents --standalone', 'allow'],
    ['shell', 'opencode session export ses_1', 'allow'],
    ['shell', 'node ../../../../adapters/opencode/validate-advisory.mjs', 'allow'],
    ['shell', 'node adapters/opencode/routing.mjs creative --research --motion', 'allow'],
    ['shell', 'node -e "console.log(1)"', 'ask'],
    ['shell', 'git status', 'allow'],
    ['webfetch', 'https://example.invalid', 'ask'],
    ['websearch', 'query', 'ask'],
    ['browser', 'https://example.invalid', 'deny']
  ]) expectEffect('lead', action, resource, expected)

  // Builder: edit allowed for assigned work, protected baseline denied, builder handover allowed.
  const protectedPaths = [
    '.opencode/**', 'opencode.json', '.factory/**', '.git/**',
    'AGENTS.md', 'FACTORY.md', 'evidence/**'
  ]
  for (const pattern of protectedPaths) requireRule('factory-builder', 'edit', pattern, 'deny')
  requireRule('factory-builder', 'edit', 'evidence/observations/*/builder/**', 'allow')
  for (const [action, resource] of [
    ['edit', '.factory/runs/run/events.jsonl'],
    ['edit', '.git/config'],
    ['edit', 'AGENTS.md'],
    ['edit', 'FACTORY.md'],
    ['edit', '.opencode/agents/lead.md'],
    ['edit', 'opencode.json'],
    ['edit', 'evidence/A/task.json'],
    ['edit', 'evidence/other/task.json']
  ]) expectEffect('factory-builder', action, resource, 'deny')
  for (const [action, resource, expected] of [
    ['edit', 'pilots/opencode-native-fixture/slug.mjs', 'allow'],
    ['edit', 'tests/feature.test.mjs', 'allow'],
    ['edit', 'tools/build.mjs', 'allow'],
    ['edit', 'core/feature.mjs', 'allow'],
    ['edit', 'runtime/app.mjs', 'allow'],
    ['edit', 'delegation/service.mjs', 'allow'],
    ['edit', 'adapters/api.mjs', 'allow'],
    ['edit', 'README.md', 'allow'],
    ['edit', 'package.json', 'allow'],
    ['edit', 'docs/guide.md', 'allow'],
    ['edit', 'evidence/observations/run/builder/handover.json', 'allow'],
    ['subagent', 'factory-builder', 'deny'],
    ['webfetch', 'https://example.invalid', 'deny'],
    ['websearch', 'query', 'deny'],
    ['browser', 'https://example.invalid', 'deny'],
    ['question', 'prompt', 'deny'],
    ['shell', 'node --test pilots/opencode-native-fixture/spec.test.mjs', 'allow'],
    ['shell', 'node tools/factory.mjs revision pilots/opencode-native-fixture', 'allow'],
    ['shell', 'git status', 'allow'],
    ['shell', 'git', 'deny'],
    ['shell', 'npm install left-pad', 'deny'],
    ['shell', 'npm i left-pad', 'deny'],
    ['shell', 'pnpm install', 'deny'],
    ['shell', 'yarn add left-pad', 'deny'],
    ['shell', 'pip install x', 'deny'],
    ['shell', 'winget install x', 'deny'],
    ['shell', 'choco install x', 'deny'],
    ['shell', 'curl https://example.invalid', 'deny'],
    ['shell', 'wget https://example.invalid', 'deny']
  ]) expectEffect('factory-builder', action, resource, expected)

  // Verifier and Gardener: product read-only, own evidence only, narrow shell.
  for (const [id, area, shells, deniedShells] of [
    ['factory-verifier', 'verifier',
      ['node --test pilots/opencode-native-fixture/spec.test.mjs',
        'node tools/factory.mjs revision pilots/opencode-native-fixture',
        'node adapters/opencode/check.mjs', 'opencode debug agents --standalone'],
      ['node -e "console.log(1)"', 'node tools/factory.mjs audit a b', 'opencode session export ses_1']],
    ['factory-gardener', 'gardener',
      ['node --test pilots/opencode-native-fixture/spec.test.mjs', 'node adapters/opencode/check.mjs'],
      ['node tools/factory.mjs revision pilots/opencode-native-fixture', 'node -e "console.log(1)"']]
  ]) {
    requireRule(id, 'edit', '*', 'deny')
    requireRule(id, 'edit', `evidence/observations/*/${area}/**`, 'allow')
    requireRule(id, 'subagent', '*', 'deny')
    requireRule(id, 'shell', '*', 'deny')
    for (const action of ['webfetch', 'websearch', 'browser', 'question'])
      requireRule(id, action, '*', id === 'factory-verifier' && action === 'browser' ? 'ask' : 'deny')
    expectEffect(id, 'edit', 'pilots/opencode-native-fixture/slug.mjs', 'deny')
    expectEffect(id, 'edit', `evidence/observations/run/${area}/report.json`, 'allow')
    expectEffect(id, 'edit', 'evidence/observations/run/other/report.json', 'deny')
    expectEffect(id, 'edit', 'core/policies/baseline.json', 'deny')
    expectEffect(id, 'subagent', 'factory-builder', 'deny')
    for (const action of ['webfetch', 'websearch', 'browser', 'question'])
      expectEffect(id, action, 'https://example.invalid', id === 'factory-verifier' && action === 'browser' ? 'ask' : 'deny')
    for (const command of [...shells, 'git status', 'npm test', 'python -m unittest discover']) expectEffect(id, 'shell', command, 'allow')
    for (const command of deniedShells) expectEffect(id, 'shell', command, 'deny')
  }
  for (const pattern of ['node --test *', 'node adapters/opencode/check.mjs*'])
    requireRule('factory-gardener', 'shell', pattern, 'allow')
  for (const pattern of ['node --test *', 'node tools/factory.mjs revision *',
    'node adapters/opencode/check.mjs*', 'opencode debug agents*'])
    requireRule('factory-verifier', 'shell', pattern, 'allow')
  // New specialist contexts are advisory reviewers with a narrow grant set,
  // not alternative product writers, final verifiers or dispatchers.
  for (const id of SPECIALIST_IDS) {
    const area = specialistEvidencePattern(id)
    requireRule(id, 'edit', '*', 'deny')
    requireRule(id, 'edit', area, 'allow')
    requireRule(id, 'subagent', '*', 'deny')
    requireRule(id, 'shell', '*', 'deny')
    for (const pattern of SPECIALIST_SHELL_PATTERNS) requireRule(id, 'shell', pattern, 'allow')
    for (const action of ['webfetch', 'websearch', 'browser', 'question']) {
      const researchOrDesign = ['factory-research-engineer', 'factory-design-engineer'].includes(id)
      const effect = researchOrDesign && action !== 'question' ? 'ask' : 'deny'
      requireRule(id, action, '*', effect)
      expectEffect(id, action, 'anything', effect)
    }
    expectEffect(id, 'edit', 'pilots/sample/file.mjs', 'deny')
    expectEffect(id, 'edit', 'core/policies/baseline.json', 'deny')
    expectEffect(id, 'edit', 'opencode.json', 'deny')
    expectEffect(id, 'edit', '.opencode/agents/lead.md', 'deny')
    expectEffect(id, 'edit', 'evidence/observations/run/verifier/report.json', 'deny')
    for (const other of SPECIALIST_IDS) {
      const example = specialistEvidencePattern(other).replace('*', 'run').replace('**', 'advisory.json')
      expectEffect(id, 'edit', example, other === id ? 'allow' : 'deny')
    }
    for (const target of [...FACTORY_AGENT_IDS, 'general'])
      expectEffect(id, 'subagent', target, 'deny')
    for (const example of ['node --test pilots/sample/spec.test.mjs', 'node tools/factory.mjs revision pilots/sample', 'git status', 'npm test', 'python -m unittest discover'])
      expectEffect(id, 'shell', example, 'allow')
    for (const example of ['npm install', 'node -e "console.log(1)"', 'opencode session export ses_1'])
      expectEffect(id, 'shell', example, 'deny')
    // Sampling alone can miss a narrow malicious grant. Reject every explicit
    // extra allow rule for privileged actions, except the prepended default.
    for (const [index, rule] of (agents.get(id).permissions || []).entries()) {
      if (rule.effect !== 'allow') continue
      if (index === 0 && rule.action === '*' && rule.resource === '*') continue
      if (rule.action === 'edit' && rule.resource === area) continue
      if (rule.action === 'shell' && SPECIALIST_SHELL_PATTERNS.includes(rule.resource)) continue
      if (!['*','edit','shell','subagent','webfetch','websearch','browser','question'].includes(rule.action)) continue
      errors.push(`${id}: unauthorized grant ${rule.action} "${rule.resource}"`)
    }
  }
  return errors
}

export function validateDefaultAgent(root = ROOT) {
  try {
    const config = JSON.parse(readFileSync(join(root, 'opencode.json'), 'utf8'))
    return config?.default_agent === FACTORY_PRIMARY_ID ? [] :
      [`opencode.json: default_agent must be ${FACTORY_PRIMARY_ID}`]
  } catch (error) {
    return ['opencode.json: ' + error.message]
  }
}

export function validateFactoryTeam(nativeAgents, root = ROOT) {
  const errors = []
  let roster
  try { roster = JSON.parse(readFileSync(join(root, 'factory-team', 'team.json'), 'utf8')) }
  catch (error) { return ['factory team: ' + error.message] }
  if (!Array.isArray(roster) || !roster.length) return ['invalid factory team']
  const ids = roster.map(a => a.id)
  if (new Set(ids).size !== ids.length || !ids.includes(FACTORY_PRIMARY_ID)) return ['invalid factory team IDs']
  const live = nativeAgents && new Map(nativeAgents.map(a => [a.id, a]))
  for (const agent of roster) {
    const file = join(root, '.opencode', 'agents', agent.id + '.md')
    if (!existsSync(file)) { errors.push('missing factory agent ' + agent.id); continue }
    const parsed = parseFrontmatter(readFileSync(file, 'utf8'))
    const mode = agent.worker ? 'subagent' : 'all'
    if (!parsed || parsed.attributes.name !== agent.id || parsed.attributes.mode !== mode) {
      errors.push('invalid factory agent ' + agent.id); continue
    }
    if (['model', 'maxSteps', 'steps', 'temperature'].some(k => k in parsed.attributes))
      errors.push(agent.id + ': model and usage settings must remain host-owned')
    if (!agent.worker && effectiveEffect(parsed.attributes.permissions, 'subagent', 'factory-reviewer') !== 'allow')
      errors.push(agent.id + ': cannot delegate to reviewer')
    if (live && (!live.has(agent.id) || live.get(agent.id).mode !== mode))
      errors.push(agent.id + ': missing or incorrect native mode')
  }
  if (live && !live.has(FACTORY_PRIMARY_ID)) errors.push('native primary missing')
  return errors
}

export function validatePstackFiles(root = ROOT) {
  const errors = []
  let catalog
  try { catalog = JSON.parse(readFileSync(join(root, 'adapters/opencode/pstack-catalog.json'), 'utf8')) }
  catch (error) { return ['Pstack catalog: ' + error.message] }
  if (!Array.isArray(catalog?.skills) || !/^[a-f0-9]{40}$/.test(catalog?.source?.commit || ''))
    return ['invalid Pstack catalog inventory or source revision']
  const groupNames = new Set(PSTACK_WRAPPERS)
  const ids = new Set()
  for (const skill of catalog.skills) {
    if (!skill || !/^[a-z0-9-]+$/.test(skill.id || '') || ids.has(skill.id)) {
      errors.push('invalid or duplicate Pstack skill id')
      continue
    }
    ids.add(skill.id)
    const expected = `https://github.com/cursor/plugins/blob/${catalog.source.commit}/pstack/skills/${skill.id}/SKILL.md`
    if (skill.source !== expected) errors.push(`${skill.id}: unpinned or incorrect Pstack skill link`)
    if (!['conditional', 'manual', 'unsupported'].includes(skill.activation) ||
        (skill.activation === 'unsupported' ? skill.wrapper !== null : !groupNames.has(skill.wrapper)))
      errors.push(`${skill.id}: invalid Pstack activation or wrapper`)
  }
  for (const name of groupNames) {
    const file = join(root, '.opencode', 'skills', name, 'SKILL.md')
    if (!existsSync(file)) { errors.push(`missing skill file .opencode/skills/${name}/SKILL.md`); continue }
    const parsed = parseFrontmatter(readFileSync(file, 'utf8'))
    if (!parsed) { errors.push(`missing frontmatter in .opencode/skills/${name}/SKILL.md`); continue }
    const { attributes, body } = parsed
    if (attributes.name !== name || !text(attributes.description)) errors.push(`${name}: invalid frontmatter`)
    if (attributes.permissions !== undefined || attributes.permission !== undefined)
      errors.push(`${name}: skill should not carry agent permissions`)
    for (const skill of catalog.skills.filter(s => s?.wrapper === name)) {
      if (!body.includes(skill.source)) errors.push(`${name}: missing exact upstream link for ${skill.id}`)
    }
  }
  return errors
}

export function validateSkillAndCommandFiles(root = ROOT) {
  const errors = []
  for (const [name, base] of Object.entries(SKILLS)) {
    const file = join(root, '.opencode', 'skills', name, 'SKILL.md')
    if (!existsSync(file)) { errors.push(`missing skill file .opencode/skills/${name}/SKILL.md`); continue }
    const parsed = parseFrontmatter(readFileSync(file, 'utf8'))
    if (!parsed) { errors.push(`missing frontmatter in .opencode/skills/${name}/SKILL.md`); continue }
    const { attributes, body } = parsed
    if (attributes.name !== name) errors.push(`${name}: frontmatter name ${attributes.name} != ${name}`)
    if (!text(attributes.description)) errors.push(`${name}: missing description`)
    if (!body.includes(`core/skills/${base}.md`))
      errors.push(`${name}: body does not reference canonical core/skills/${base}.md`)
    if (attributes.permissions !== undefined) errors.push(`${name}: skill should not carry agent permissions`)
  }
  const commandFile = join(root, '.opencode', 'commands', 'factory.md')
  if (!existsSync(commandFile)) {
    errors.push('missing command file .opencode/commands/factory.md')
  } else {
    const parsed = parseFrontmatter(readFileSync(commandFile, 'utf8'))
    if (!parsed) {
      errors.push('missing frontmatter in .opencode/commands/factory.md')
    } else {
      if (!text(parsed.attributes.description)) errors.push('factory command: missing description')
      if (parsed.attributes.agent !== FACTORY_PRIMARY_ID)
        errors.push('factory command: agent must be ' + FACTORY_PRIMARY_ID)
      if (!parsed.body.includes('$ARGUMENTS')) errors.push('factory command: body must use $ARGUMENTS')
      if (!parsed.body.includes('ostack-factory')) errors.push('factory command: global skill reference missing')
    }
  }
  return [...errors, ...validatePstackFiles(root)]
}

// Validate only the documentation surface owned by this integration; external URLs are leads.
export const DESIGN_DOCS = [
  'FACTORY.md', 'docs/mcp.md', 'core/skills/design-references.md',
  'core/skills/design.md', 'core/skills/critique.md',
  'core/workflows/operation.md', 'core/workflows/creative-development.md',
  'core/roles/director.md', 'core/roles/builder.md', 'core/roles/verifier.md',
  'core/roles/gardener.md', 'docs/getting-started.md', 'docs/operator-guide.md',
  'adapters/opencode/README.md'
]

export function validateDesignDocs(root = ROOT) {
  const errors = []
  for (const name of DESIGN_DOCS) {
    const file = join(root, name)
    if (!existsSync(file)) { errors.push(`missing design document ${name}`); continue }
    const source = readFileSync(file, 'utf8')
    for (const match of source.matchAll(/(?<!!)\[[^\]\n]+\]\(([^)\s]+)(?:\s+[^)]*)?\)/g)) {
      const target = match[1]
      if (/^(?:[a-z][a-z\d+.-]*:|#)/i.test(target)) continue
      if (!existsSync(resolve(dirname(file), decodeURIComponent(target.split('#')[0]))))
        errors.push(`${name}: broken relative link ${target}`)
    }
  }
  for (const [name, patterns] of Object.entries({
    'FACTORY.md': ['docs/mcp.md', 'core/skills/design-references.md', 'core/roles/director.md'],
    'docs/mcp.md': ['core/skills/design-references.md', 'RECOMMENDED', 'User declined'],
    'core/skills/design-references.md': ['## Rendered Review', '## Fallback', '## Boundaries']
  })) {
    if (!existsSync(join(root, name))) continue
    const source = readFileSync(join(root, name), 'utf8')
    for (const pattern of patterns) if (!source.includes(pattern))
      errors.push(`${name}: missing required reference ${pattern}`)
  }
  return errors
}

export function validateCapabilityRecords(records) {
  const errors = []
  if (!Array.isArray(records) || !records.length) return ['capabilities.json must be a non-empty array']
  const names = new Set()
  for (const [index, record] of records.entries()) {
    if (!record || typeof record !== 'object' || Array.isArray(record) ||
        Object.keys(record).length !== CAPABILITY_KEYS.length ||
        !CAPABILITY_KEYS.every(key => Object.hasOwn(record, key))) {
      errors.push(`capability[${index}] has wrong fields`)
      continue
    }
    const wrapped = { runtime: 'opencode', mode: 'native', capability: record }
    const result = normalizeCapability(wrapped)
    if (!result.ok) errors.push(`capability[${index}] (${record.name}) invalid: ${result.error}`)
    if (names.has(record.name)) errors.push(`duplicate capability ${record.name}`)
    names.add(record.name)
    if (!LABELS.includes(record.classification)) errors.push(`capability ${record.name}: bad classification`)
    if (record.available === false && record.classification !== 'UNSUPPORTED')
      errors.push(`capability ${record.name}: unavailable record must be UNSUPPORTED`)
  }
  for (const name of REQUIRED_CAPABILITIES) {
    const record = records.find(item => item && item.name === name)
    if (!record) { errors.push(`missing capability record ${name}`); continue }
    if (['host-confinement', 'network-confinement', 'signed-approval', 'hard-token-cap', 'git-history', 'release']
      .includes(name) && (record.available !== false || record.classification !== 'UNSUPPORTED'))
      errors.push(`capability ${name}: must be available=false UNSUPPORTED`)
    // Retain the local baseline's recorded classification for the earlier observed agent roster.
    // This validates historical records, not the current eight-agent runtime.
    if (['project-local-agents', 'handover-normalization'].includes(name) &&
      (record.available !== true || record.classification !== 'ENFORCED'))
      errors.push(`capability ${name}: must be available=true ENFORCED`)
    if (['exclusive-write-ownership'].includes(name) &&
      (record.available !== true || record.classification !== 'PROCEDURAL'))
      errors.push(`capability ${name}: must be available=true PROCEDURAL`)
    if (['project-local-skills', 'native-delegation', 'verifier-product-readonly',
      'narrow-shell-allowlist', 'fresh-review'].includes(name) &&
      (record.available !== true || record.classification !== 'UNVERIFIED'))
      errors.push(`capability ${name}: incomplete native fixture must be available=true UNVERIFIED`)
  }
  return errors
}

export function validateCapabilityEvidence(records, root = ROOT, { historical = false } = {}) {
  const errors = []
  for (const record of records) {
    if (!record || !text(record.evidence)) continue
    for (const citation of record.evidence.split(';').map(part => part.trim())) {
      if (!historical && HISTORICAL_CITATIONS.has(citation)) continue
      if (!/^(?:evidence\/|\.opencode\/|adapters\/|core\/|tools\/|AGENTS\.md$)/.test(citation)) continue
      if (citation.includes('*') || !existsSync(join(root, citation)))
        errors.push(`capability ${record.name}: missing evidence ${citation}`)
    }
  }
  return errors
}

export function validateCapabilitiesFile(root = ROOT) {
  const file = join(root, 'adapters', 'opencode', 'capabilities.json')
  if (!existsSync(file)) return ['missing adapters/opencode/capabilities.json']
  let records
  try { records = JSON.parse(readFileSync(file, 'utf8')) } catch (error) {
    return ['capabilities.json invalid JSON: ' + error.message]
  }
  return [...validateCapabilityRecords(records), ...validateCapabilityEvidence(records, root)]
}

// Exercise the normalizer exports used by the mediated pipeline.
export function validateNormalizer() {
  const errors = []
  const revision = 'a'.repeat(64)
  const handover = {
    taskId: 'sample', actor: 'builder-sample', revision,
    commands: ['node --test sample.test.mjs'], evidence: ['evidence/sample/result.json'],
    dependencies: [], changedPaths: ['pilots/sample/file.mjs'], nextAction: 'verification'
  }
  const envelope = { runtime: 'opencode', mode: 'native', handover }
  const context = { taskId: 'sample', actor: 'builder-sample', revision, paths: ['pilots/sample'], dependencies: [] }
  const ok = normalizeHandover(envelope, context)
  if (!ok.ok || ok.provenance !== 'opencode') errors.push('valid handover was rejected')
  if (normalizeHandover(envelope, { ...context, revision: 'b'.repeat(64) }).ok) errors.push('stale revision accepted')
  if (normalizeHandover(envelope, { ...context, paths: ['pilots/other'] }).ok)
    errors.push('out-of-scope changedPaths accepted')
  if (normalizeHandover({ ...envelope, runtime: 'other' }, context).ok) errors.push('wrong runtime accepted')
  const capability = {
    name: 'sample-capability', available: true, classification: 'ENFORCED',
    boundary: 'sample boundary', evidence: 'sample evidence', fallback: 'sample fallback'
  }
  const wrapped = { runtime: 'opencode', mode: 'native', capability }
  if (!normalizeCapability(wrapped).ok) errors.push('valid capability rejected')
  const decision = capabilityDecision(wrapped, true)
  if (decision.ok || decision.error !== 'independent enforcement qualification required')
    errors.push('capability envelope established enforcement')
  if (!capabilityDecision(wrapped, false).ok) errors.push('available capability rejected')
  if (normalizeCapability({ ...wrapped, capability: { ...capability, available: false } }).ok)
    errors.push('unavailable capability with ENFORCED classification accepted')
  const transition = normalizeDecision({ runtime: 'opencode', mode: 'native', decision: { from: 'APPROVED', to: 'BUILDING' } })
  if (!transition.ok) errors.push('valid transition rejected')
  const final = { runtime: 'opencode', mode: 'native', decision: {
    from: 'VERIFYING', to: 'VERIFIED', revision, verifiedRevision: revision
  } }
  if (!normalizeDecision(final, { nativeAgentId: FINAL_VERIFIER_ID, role: 'verifier' }).ok)
    errors.push('final Verifier decision rejected')
  if (normalizeDecision(final, { nativeAgentId: SPECIALIST_IDS[0], role: 'verifier' }).ok ||
      normalizeDecision(final).ok) errors.push('unqualified final verification accepted')
  const advisory = {
    taskId: 'research', actor: 'research-1', agentId: SPECIALIST_IDS[0], decision: 'ADVISORY',
    findings: ['sample observation'], recommendation: 'sample recommendation', evidence: ['sample evidence'], limitations: []
  }
  const specialist = { taskId: 'research', actor: 'research-1', nativeAgentId: SPECIALIST_IDS[0], role: 'verifier' }
  if (!normalizeAdvisory({ runtime: 'opencode', mode: 'native', advisory }, specialist).ok ||
      normalizeAdvisory({ runtime: 'opencode', mode: 'native', advisory: { ...advisory, decision: 'VERIFIED' } }, specialist).ok)
    errors.push('specialist advisory normalization failed')
  const exhausted = normalizeDecision({
    runtime: 'opencode', mode: 'native',
    decision: { from: 'REPAIR_REQUIRED', to: 'BUILDING', attempts: 2, maxRetries: 2 }
  })
  if (exhausted.ok || exhausted.status !== 'BLOCKED') errors.push('repair exhaustion not blocked')
  return errors
}

export function discoverAgents(root = ROOT) {
  const cli = resolveOpencode()
  const result = spawnSync(cli, ['debug', 'agents', '--standalone'], {
    cwd: root, encoding: 'utf8', timeout: 60000, maxBuffer: 64 * 1024 * 1024, windowsHide: true
  })
  if (result.error) throw new Error('opencode debug agents failed: ' + result.error.message)
  if (result.status !== 0) throw new Error('opencode debug agents exited ' + result.status + ': ' + String(result.stderr || '').trim().slice(0, 400))
  let parsed
  try {
    parsed = JSON.parse(result.stdout)
  } catch {
    const start = result.stdout.indexOf('[')
    const end = result.stdout.lastIndexOf(']')
    if (start < 0 || end <= start) throw new Error('opencode debug agents did not return JSON')
    parsed = JSON.parse(result.stdout.slice(start, end + 1))
  }
  if (!Array.isArray(parsed)) throw new Error('opencode debug agents JSON is not an array')
  return parsed
}

export function runPreflight(root = ROOT) {
  const cli = resolveOpencode()
  const version = spawnSync(cli, ['--version'], { cwd: root, encoding: 'utf8', timeout: 30000, windowsHide: true })
  const agents = discoverAgents(root)
  const errors = [
    ...validateFactoryTeam(agents, root),
    ...validateAgentConfig(readAgentFiles(root)),
    ...validateDefaultAgent(root),
    ...validateSkillAndCommandFiles(root),
    ...validateDesignDocs(root),
    ...validateCapabilitiesFile(root),
    ...validateNormalizer()
  ]
  const ids = new Set(JSON.parse(readFileSync(join(root, 'factory-team', 'team.json'), 'utf8')).map(a => a.id))
  return {
    cli,
    version: version.status === 0 ? String(version.stdout).trim() : 'UNVERIFIED',
    agents: agents.filter(agent => ids.has(agent.id)),
    errors
  }
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href
if (isMain) {
  try {
    const report = runPreflight()
    if (report.errors.length) {
      for (const error of report.errors) console.error('FAIL', error)
      process.exitCode = 1
    } else {
      console.log('CLI', report.version)
      console.log(`PASS preflight, ${report.agents.length} factory agents, ${Object.keys(SKILLS).length + PSTACK_WRAPPERS.length} skills, 1 command, ` +
        `${REQUIRED_CAPABILITIES.length} required capabilities and normalizer exports validated`)
    }
  } catch (error) {
    console.error('FAIL', error.message)
    process.exitCode = 1
  }
}
