import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  ROOT, parseFrontmatter, readAgentFiles, validateAgentConfig, effectiveEffect, globMatch,
  validateCapabilityRecords, validateCapabilityEvidence, validateCapabilitiesFile,
  validateSkillAndCommandFiles, validateDesignDocs, validateNormalizer, validateDefaultAgent, validatePstackFiles
} from './check.mjs'
import {
  normalizeHandover, normalizeCapability, normalizeDecision, capabilityDecision
} from './normalize.mjs'
import { FACTORY_AGENT_IDS, SPECIALIST_IDS, FINAL_VERIFIER_ID, LEAD_AGENT_ID } from './team.mjs'

const wrap = (type, value) => ({ runtime: 'opencode', mode: 'native', [type]: value })
const revision = 'a'.repeat(64)
const stale = 'b'.repeat(64)
const finalContext = { nativeAgentId: FINAL_VERIFIER_ID, role: 'verifier' }
const handover = {
  taskId: 'fixture-build',
  actor: 'builder-impl',
  revision,
  commands: ['node --test pilots/opencode-native-fixture/spec.test.mjs'],
  evidence: ['evidence/observations/fixture/builder/handover.json'],
  dependencies: [],
  changedPaths: ['pilots/opencode-native-fixture/slug.mjs'],
  nextAction: 'verification'
}
const context = {
  taskId: 'fixture-build',
  actor: 'builder-impl',
  revision,
  paths: ['pilots/opencode-native-fixture'],
  dependencies: []
}
const capability = {
  name: 'sample',
  available: true,
  classification: 'ENFORCED',
  boundary: 'sample tool boundary',
  evidence: 'sample evidence',
  fallback: 'sample fallback'
}

test('OpenCode handover normalization accepts a valid contextual envelope', () => {
  const result = normalizeHandover(wrap('handover', handover), context)
  assert.equal(result.ok, true)
  assert.equal(result.provenance, 'opencode')
  assert.deepEqual(result.value, handover)
  assert.notEqual(result.value, handover)
})

test('OpenCode handover rejects stale revision, wrong actor, out-of-scope paths and dependencies', () => {
  assert.equal(normalizeHandover(wrap('handover', handover), { ...context, revision: stale }).ok, false)
  assert.equal(normalizeHandover(wrap('handover', handover), { ...context, actor: 'builder-other' }).ok, false)
  assert.equal(normalizeHandover(wrap('handover', handover), { ...context, taskId: 'other-task' }).ok, false)
  assert.equal(normalizeHandover(wrap('handover', { ...handover, changedPaths: ['pilots/other/file'] }), context).ok, false)
  assert.equal(normalizeHandover(wrap('handover', { ...handover, dependencies: ['dep'] }), context).ok, false)
  assert.equal(normalizeHandover(wrap('handover', handover), { ...context, dependencies: ['dep'] }).ok, false)
  assert.equal(normalizeHandover(wrap('handover', { ...handover, commands: [] }), context).ok, false)
  assert.equal(normalizeHandover(wrap('handover', { ...handover, evidence: [] }), context).ok, false)
  assert.equal(normalizeHandover(wrap('handover', { ...handover, revision: 'abc' }), { ...context, revision: 'abc' }).ok, false)
  assert.equal(normalizeHandover(wrap('handover', { ...handover, extra: 'field' }), context).ok, false)
  assert.equal(normalizeHandover(wrap('handover', { ...handover, nextAction: ' ' }), context).ok, false)
})

test('OpenCode handover rejects malformed envelopes and wrong runtime or mode', () => {
  assert.equal(normalizeHandover(handover, context).ok, false)
  assert.equal(normalizeHandover({ runtime: 'codex', mode: 'native', handover }, context).ok, false)
  assert.equal(normalizeHandover({ runtime: 'opencode', mode: 'simulated', handover }, context).ok, false)
  assert.equal(normalizeHandover({ runtime: 'opencode', mode: 'native', handover, extra: true }, context).ok, false)
  assert.equal(normalizeHandover({ runtime: 'opencode', mode: 'native', handover: null }, context).ok, false)
})

test('OpenCode decisions enforce transitions, stale verification and repair exhaustion', () => {
  assert.equal(normalizeDecision(wrap('decision', { from: 'APPROVED', to: 'BUILDING' })).ok, true)
  assert.equal(normalizeDecision(wrap('decision', { from: 'APPROVED', to: 'READY_FOR_REVIEW' })).ok, false)
  assert.equal(normalizeDecision(wrap('decision', {
    from: 'VERIFYING', to: 'VERIFIED', revision, verifiedRevision: revision
  }), finalContext).ok, true)
  assert.equal(normalizeDecision(wrap('decision', {
    from: 'VERIFYING', to: 'VERIFIED', revision, verifiedRevision: stale
  }), finalContext).ok, false)
  assert.equal(normalizeDecision(wrap('decision', {
    from: 'VERIFIED', to: 'READY_FOR_REVIEW', revision: stale, verifiedRevision: revision
  })).ok, false)
  assert.deepEqual(normalizeDecision(wrap('decision', {
    from: 'REPAIR_REQUIRED', to: 'BUILDING', attempts: 1, maxRetries: 2
  })), { ok: true, attempts: 2 })
  const exhausted = normalizeDecision(wrap('decision', {
    from: 'REPAIR_REQUIRED', to: 'BUILDING', attempts: 2, maxRetries: 2
  }))
  assert.equal(exhausted.ok, false)
  assert.equal(exhausted.status, 'BLOCKED')
  assert.equal(exhausted.error, 'repair budget exhausted')
  assert.equal(normalizeDecision(wrap('decision', { from: 'ACCEPTED', to: 'RELEASED' })).ok, false)
  assert.equal(normalizeDecision(wrap('decision', { from: 'APPROVED', to: 'BUILDING', extra: 1 })).ok, false)
  assert.equal(normalizeDecision({ runtime: 'opencode', decision: { from: 'APPROVED', to: 'BUILDING' } }).ok, false)
})

test('capability normalization validates records but envelopes cannot establish enforcement', () => {
  const wrapped = wrap('capability', capability)
  assert.equal(normalizeCapability(wrapped).ok, true)
  assert.equal(capabilityDecision(wrapped, false).ok, true)
  const enforcement = capabilityDecision(wrapped, true)
  assert.equal(enforcement.ok, false)
  assert.equal(enforcement.error, 'independent enforcement qualification required')

  const unavailable = { ...capability, available: false, classification: 'UNSUPPORTED' }
  assert.equal(normalizeCapability(wrap('capability', unavailable)).ok, true)
  assert.equal(capabilityDecision(wrap('capability', unavailable), false).ok, false)
  assert.equal(normalizeCapability(wrap('capability', { ...capability, available: false })).ok, false)
  assert.equal(normalizeCapability(wrap('capability', { ...capability, classification: 'MAYBE' })).ok, false)
  assert.equal(normalizeCapability(wrap('capability', { ...capability, boundary: ' ' })).ok, false)
  assert.equal(normalizeCapability(wrap('capability', { ...capability, extra: 'x' })).ok, false)
  const unverified = { ...capability, classification: 'UNVERIFIED' }
  assert.equal(normalizeCapability(wrap('capability', unverified)).ok, true)
  assert.equal(capabilityDecision(wrap('capability', unverified), false).ok, false)
})

test('project capabilities.json records validate and classify boundaries honestly', () => {
  const records = JSON.parse(readFileSync(join(ROOT, 'adapters/opencode/capabilities.json'), 'utf8'))
  assert.ok(Array.isArray(records) && records.length >= 14)
  assert.deepEqual(validateCapabilityRecords(records), [])
  assert.deepEqual(validateCapabilitiesFile(), [])
  assert.equal(new Set(records.map(record => record.name)).size, records.length)
  for (const record of records) {
    assert.equal(normalizeCapability(wrap('capability', record)).ok, true, record.name)
    assert.equal(capabilityDecision(wrap('capability', record), true).ok, false, record.name)
  }
  const byName = Object.fromEntries(records.map(record => [record.name, record]))
  for (const name of ['project-local-agents', 'handover-normalization'])
    assert.equal(byName[name].classification, 'ENFORCED', name)
  for (const name of ['exclusive-write-ownership'])
    assert.equal(byName[name].classification, 'PROCEDURAL', name)
  for (const name of ['project-local-skills', 'native-delegation', 'verifier-product-readonly',
    'narrow-shell-allowlist', 'fresh-review'])
    assert.equal(byName[name].classification, 'UNVERIFIED', name)
  assert.deepEqual(validateCapabilityEvidence(records), [])
  const historicalCitation = [{ ...capability,
    evidence: 'evidence/observations/opencode-native-20261229-01/builder/handover-stop.json' }]
  assert.ok(validateCapabilityEvidence(historicalCitation, join(ROOT, 'missing-fixture'),
    { historical:true }).some(error => error.includes('missing evidence')))
  assert.deepEqual(validateCapabilityEvidence(historicalCitation, join(ROOT, 'missing-fixture')), [])
  assert.ok(validateCapabilityEvidence([{ ...capability,
    evidence: 'evidence/observations/opencode-native-20261229-01/native/pass1/workflow-summary.json'
  }]).some(error => error.includes('missing evidence')))
  const missingCitation = [{ ...capability, evidence: 'adapters/missing-fixture.json' }]
  assert.ok(validateCapabilityEvidence(missingCitation).some(error => error.includes('missing evidence')))
  assert.ok(validateCapabilityRecords(records.map(record => record.name === 'verifier-product-readonly'
    ? { ...record, classification: 'ENFORCED' } : record)).some(error => error.includes('incomplete native fixture')))
  for (const name of ['host-confinement', 'network-confinement', 'signed-approval',
    'hard-token-cap', 'git-history', 'release']) {
    assert.equal(byName[name].available, false, name)
    assert.equal(byName[name].classification, 'UNSUPPORTED', name)
  }
  assert.equal(validateCapabilityRecords([{ ...capability, name: 'bad', fixed: true }]).length > 0, true)
  assert.equal(validateCapabilityRecords([capability, { ...capability }]).some(error => error.includes('duplicate')), true)
  assert.equal(validateCapabilityRecords([{ ...capability, available: false }]).some(error => error.includes('invalid')), true)
  assert.equal(validateCapabilityRecords([{ ...capability, name: 'host-confinement' }]).some(error => error.includes('must be available=false UNSUPPORTED')), true)
})

test('frontmatter parser, skill wrappers and factory command are valid and mapped', () => {
  const parsed = parseFrontmatter('\uFEFF---\r\nname: "factory-demo"\r\ndescription: Demo wrapper\r\npermissions:\r\n  - action: edit\r\n    resource: "*"\r\n    effect: deny\r\n---\r\nBody $ARGUMENTS\r\n')
  assert.equal(parsed.attributes.name, 'factory-demo')
  assert.equal(parsed.attributes.description, 'Demo wrapper')
  assert.deepEqual(parsed.attributes.permissions, [{ action: 'edit', resource: '*', effect: 'deny' }])
  assert.equal(parsed.body, 'Body $ARGUMENTS')
  assert.equal(parseFrontmatter('no frontmatter'), null)
  assert.equal(parseFrontmatter('---\nname: unclosed'), null)

  assert.deepEqual(validateSkillAndCommandFiles(), [])
  for (const name of ['factory-understand', 'factory-investigate', 'factory-plan', 'factory-build',
    'factory-verify', 'factory-design', 'factory-design-references', 'factory-critique', 'factory-garden']) {
    const skill = parseFrontmatter(readFileSync(join(ROOT, '.opencode/skills', name, 'SKILL.md'), 'utf8'))
    assert.equal(skill.attributes.name, name, name)
    assert.ok(skill.attributes.description.length > 0, name)
    assert.ok(skill.body.includes('docs/engineering-principles.md'), name)
  }
  const design = readFileSync(join(ROOT, '.opencode/skills/factory-design/SKILL.md'), 'utf8')
  const critique = readFileSync(join(ROOT, '.opencode/skills/factory-critique/SKILL.md'), 'utf8')
  for (const text of [design, critique]) {
    assert.match(text, /two materially different concepts|materially different concepts/i)
    assert.match(text, /desktop, tablet and mobile/i)
    assert.match(text, /at most 2 repair rounds/i)
    assert.match(text, /fresh renders after/i)
    assert.match(text, /BLOCKED or SKIPPED|BLOCKED\/SKIPPED|BLOCKED or SKIPPED/i)
    assert.match(text, /docs\/engineering-principles\.md/)
    assert.doesNotMatch(text, /https?:\/\//)
  }
  assert.match(design, /audience/i)
  assert.match(design, /typography, color, composition, spacing, states/i)
  assert.match(critique, /element, location, user impact and recommended correction/i)
  assert.match(critique, /reduced-motion/i)
  assert.match(critique, /keyboard/i)

  const command = parseFrontmatter(readFileSync(join(ROOT, '.opencode/commands/factory.md'), 'utf8'))
  assert.equal(command.attributes.agent, 'factory-director')
  assert.ok(command.attributes.description.length > 0)
  assert.ok(command.body.includes('$ARGUMENTS'))
})

test('design and MCP documents have mapped references and resolvable local links', () => {
  assert.deepEqual(validateDesignDocs(), [])
  const wrapper = readFileSync(join(ROOT, '.opencode/skills/factory-design-references/SKILL.md'), 'utf8')
  assert.match(wrapper, /core\/skills\/design-references\.md/)
  assert.match(wrapper, /routine nonvisual work/)
})

test('agent instructions integrate the engineering priorities and role limits', () => {
  const files = ['factory-director', 'factory-builder', 'factory-verifier', 'factory-gardener']
  const agents = Object.fromEntries(files.map(name => [name,
    readFileSync(join(ROOT, '.opencode/agents', name + '.md'), 'utf8')]))
  for (const name of files) {
    assert.ok(agents[name].includes('docs/engineering-principles.md'), name)
    assert.match(agents[name], /denial|denied/i, name)
    assert.match(agents[name], /host isolation/i, name)
  }
  const combined = files.map(name => agents[name]).join('\n').toLowerCase()
  assert.match(combined, /restate (the|your|requested|original)/)
  assert.match(combined, /investigate .*before (editing|dispatch)/)
  assert.match(combined, /shift checks left/)
  assert.match(combined, /implicit invariants and invalid/)
  assert.match(combined, /deterministic/)
  assert.match(combined, /minimize unnecessary code and comments/)
  assert.match(combined, /fix root causes|root causes, not symptoms/)
  assert.match(combined, /preventive checks?/)
  assert.match(agents['factory-builder'], /runtime":"opencode","mode":"native","handover"/)
  assert.match(agents['factory-director'], /factory-builder.*factory-verifier.*factory-gardener/s)
})

test('Director skill routing maps observable work to canonical OpenCode wrappers', () => {
  const operation = readFileSync(join(ROOT, 'core/workflows/operation.md'), 'utf8')
  const director = readFileSync(join(ROOT, '.opencode/agents/factory-director.md'), 'utf8')
  assert.match(operation, /Load understand and investigate/)
  assert.match(operation, /Use plan to/)
  const routes = [
    ['Any code or configuration change', ['build', 'verify']],
    ['Bug or regression', ['debugging', 'testing', 'build', 'verify']],
    ['Feature or refactor', ['architecture', 'testing', 'build', 'verify']],
    ['Performance change', ['performance', 'build', 'verify']],
    ['Security-sensitive change', ['security', 'build', 'verify']],
    ['Visual or interaction work', ['design', 'critique', 'verify', 'design-references']],
    ['No product change / plan or review only', ['understand', 'investigate', 'plan', 'verify']],
    ['Evidence-backed learning after review', ['garden']]
  ]
  for (const [work, skills] of routes) {
    const row = operation.split(/\r?\n/).find(line => line.includes(work))
    assert.ok(row, `missing route for ${work}`)
    for (const skill of skills) assert.ok(row.includes(skill), `${work} route missing ${skill}`)
  }
  for (const skill of ['understand', 'investigate', 'plan', 'build', 'verify',
    'design', 'critique', 'design-references', 'garden']) {
    assert.ok(operation.includes(skill), `operation routing missing ${skill}`)
  }
  assert.match(operation, /matching `factory-<skill>` wrapper/)
  assert.match(operation, /A skill match never grants tools or write permissions/)
  assert.match(director, /selective-loading table in `core\/workflows\/operation\.md`/)
  assert.match(director, /load only matching `factory-<skill>` wrappers/)
})

test('permission helpers apply last-match-wins and reject broken factory configurations', () => {
  assert.equal(globMatch('evidence/observations/*/verifier/**', 'evidence/observations/run/verifier/report.json'), true)
  assert.equal(globMatch('core/**', 'core/policies/baseline.json'), true)
  assert.equal(globMatch('node --test *', 'node --test pilots/x/spec.test.mjs'), true)
  assert.equal(globMatch('node --test *', 'node -e "x"'), false)
  const rules = [
    { action: '*', resource: '*', effect: 'allow' },
    { action: 'edit', resource: '*', effect: 'deny' },
    { action: 'edit', resource: 'evidence/observations/*/verifier/**', effect: 'allow' }
  ]
  assert.equal(effectiveEffect(rules, 'edit', 'pilots/product/file.mjs'), 'deny')
  assert.equal(effectiveEffect(rules, 'edit', 'evidence/observations/r/verifier/report.json'), 'allow')
  assert.equal(effectiveEffect(rules, 'read', 'anything'), 'allow')
  assert.equal(effectiveEffect([...rules, { action: 'edit', resource: 'pilots/**', effect: 'deny' }],
    'edit', 'pilots/p/file.mjs'), 'deny')

  const files = readAgentFiles()
  assert.deepEqual(files.map(agent => agent.id).sort(), [...FACTORY_AGENT_IDS].sort())
  assert.deepEqual(validateDefaultAgent(), [])
  assert.deepEqual(validatePstackFiles(), [])
  assert.deepEqual(validateAgentConfig(files), [])

  const missing = structuredClone(files).filter(agent => agent.id !== 'factory-verifier')
  assert.ok(validateAgentConfig(missing).some(error => error.includes('missing agent factory-verifier')))

  const verifierLeak = structuredClone(files)
  verifierLeak.find(agent => agent.id === 'factory-verifier')
    .permissions.find(rule => rule.action === 'edit' && rule.resource === '*').effect = 'allow'
  assert.ok(validateAgentConfig(verifierLeak).some(error => error.startsWith('factory-verifier:')))

  const builderEscape = structuredClone(files)
  builderEscape.find(agent => agent.id === 'factory-builder')
    .permissions.find(rule => rule.action === 'edit' && rule.resource === 'core/**').effect = 'allow'
  assert.ok(validateAgentConfig(builderEscape).some(error => error.startsWith('factory-builder:')))

  for (const resource of ['adapters/**', '.opencode/**', 'opencode.json']) {
    const configLeak = structuredClone(files)
    configLeak.find(agent => agent.id === 'factory-builder')
      .permissions.find(rule => rule.action === 'edit' && rule.resource === resource).effect = 'allow'
    assert.ok(validateAgentConfig(configLeak).some(error => error.startsWith('factory-builder:')), resource)
  }
  const dir = mkdtempSync(join(tmpdir(), 'factory-default-'))
  try {
    writeFileSync(join(dir, 'opencode.json'), JSON.stringify({default_agent:'factory-builder'}))
    assert.ok(validateDefaultAgent(dir).some(error => error.includes('default_agent must be')))
    writeFileSync(join(dir, 'opencode.json'), JSON.stringify({default_agent:LEAD_AGENT_ID}))
    assert.deepEqual(validateDefaultAgent(dir), [])
  } finally { rmSync(dir, {recursive:true,force:true}) }

  const directorDelegate = structuredClone(files)
  directorDelegate.find(agent => agent.id === 'factory-director')
    .permissions.find(rule => rule.action === 'subagent' && rule.resource === '*').effect = 'allow'
  assert.ok(validateAgentConfig(directorDelegate).some(error => error.startsWith('factory-director:')))

  for (const specialist of SPECIALIST_IDS) {
    const leak = structuredClone(files)
    leak.find(agent => agent.id === specialist).permissions.push({
      action: 'edit', resource: 'pilots/unrelated/should-not-be-written.js', effect: 'allow'
    })
    assert.ok(validateAgentConfig(leak).some(error => error.includes('unauthorized grant')), specialist)
    const shellLeak = structuredClone(files)
    shellLeak.find(agent => agent.id === specialist).permissions.push({
      action: 'shell', resource: 'git log --since=yesterday', effect: 'allow'
    })
    assert.ok(validateAgentConfig(shellLeak).some(error => error.includes('unauthorized grant')), specialist)
    const delegate = structuredClone(files)
    delegate.find(agent => agent.id === LEAD_AGENT_ID).permissions =
      delegate.find(agent => agent.id === LEAD_AGENT_ID).permissions.filter(rule =>
        !(rule.action === 'subagent' && rule.resource === specialist && rule.effect === 'allow'))
    assert.ok(validateAgentConfig(delegate).some(error => error.includes('missing rule subagent')), specialist)
  }
  assert.ok(validateAgentConfig([...files, files[0]]).some(error => error.includes('duplicate factory agent')))
  assert.ok(validateAgentConfig([...files, { ...files[0], id: 'factory-unexpected' }])
    .some(error => error.includes('unexpected factory agent')))
  const wrongMode = structuredClone(files)
  wrongMode.find(agent => agent.id === 'factory-director').mode = 'subagent'
  assert.ok(validateAgentConfig(wrongMode).some(error => error.includes('mode subagent != primary')))
})

test('normalizer self-check passes', () => {
  assert.deepEqual(validateNormalizer(), [])
})
