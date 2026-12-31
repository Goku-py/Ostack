// Real native OpenCode fixture harness for the Ostack integration.
// Runs actual `opencode run` sessions in a disposable fixture and records raw logs,
// session exports, handover validation, verification, repair and gardening evidence.
// Usage: node adapters/opencode/native-fixture.mjs --evidence <new-evidence-dir>
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync
} from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { normalizeHandover } from './normalize.mjs'
import { resolveOpencode } from './check.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const RUN = 'evidence/observations/opencode-native-20261229-01'
const FIXTURE = 'pilots/opencode-native-fixture'
const FIXTURE_SLUG = FIXTURE + '/slug.mjs'
const FIXTURE_SPEC = FIXTURE + '/spec.test.mjs'
const B_HANDOVER_1 = RUN + '/builder/handover-1.json'
const B_HANDOVER_2 = RUN + '/builder/handover-2.json'
const DIRECTOR_DISPATCH_1 = RUN + '/director/dispatch-1.json'
const DIRECTOR_REPAIR_RECORD = RUN + '/director/repair-record.json'
const V_REPORT_1 = RUN + '/verifier/report-round1.json'
const V_REPORT_FINAL = RUN + '/verifier/report-final.json'
const G_PROPOSAL = RUN + '/gardener/proposal.json'

const SPEC_SOURCE = `import test from 'node:test'
import assert from 'node:assert/strict'
import { slugify } from './slug.mjs'

test('trims surrounding whitespace and lowercases', () => {
  assert.equal(slugify('  Hello World  '), 'hello-world')
})

test('collapses repeated hyphens', () => {
  assert.equal(slugify('Hello---World'), 'hello-world')
})

test('converts underscores to hyphens', () => {
  assert.equal(slugify('Hello_World'), 'hello-world')
})

test('strips diacritics and converts punctuation to separators', () => {
  assert.equal(slugify('Crème brûlée!'), 'creme-brulee')
})

test('returns empty string for empty input', () => {
  assert.equal(slugify(''), '')
})

test('collapses whitespace runs to a single hyphen', () => {
  assert.equal(slugify('A  B'), 'a-b')
})
`
const INITIAL_SLUG = `export function slugify(value){ return String(value) }\n`

let currentStep = 'startup'
const OPENCODE = resolveOpencode()
let EVIDENCE_ABS = ''
let EVIDENCE_REL = ''
let startedAt = ''
const sha256 = value => createHash('sha256').update(value).digest('hex')
const sha256File = file => sha256(readFileSync(file))
const readJson = file => JSON.parse(readFileSync(file, 'utf8'))
const jsonText = value => JSON.stringify(value, null, 2) + '\n'

function fail(message) {
  throw new Error(message)
}
function assert(condition, message) {
  if (!condition) fail(message)
}

function parseJsonl(text) {
  const events = []
  const nonJson = []
  for (const line of String(text).split(/\r?\n/)) {
    if (!line.trim()) continue
    try { events.push(JSON.parse(line)) } catch { nonJson.push(line.slice(0, 300)) }
  }
  return { events, nonJson }
}

function firstSessionId(events) {
  for (const event of events) {
    if (typeof event.sessionID === 'string' && /^ses_/.test(event.sessionID)) return event.sessionID
  }
  return null
}

function rawToolCalls(events) {
  return events.filter(event => event.type === 'tool_use').map(event => ({
    name: event.part && event.part.tool,
    status: event.part && event.part.state && event.part.state.status,
    error: (event.part && event.part.state && event.part.state.error) || null,
    input: (event.part && event.part.state && event.part.state.input) || {},
    output: String((event.part && event.part.state && event.part.state.output) || '')
  }))
}

function exportToolCalls(exported) {
  const calls = []
  for (const message of exported.messages || []) {
    if (!Array.isArray(message.content)) continue
    for (const part of message.content) {
      if (!part || part.type !== 'tool') continue
      calls.push({
        name: part.name,
        status: part.state && part.state.status,
        error: (part.state && part.state.error) || null,
        input: (part.state && part.state.input) || {},
        output: String((part.state && part.state.output) || '')
      })
    }
  }
  return calls
}

function childIdsFromEvents(events, parentId) {
  const ids = new Set()
  for (const event of events) {
    if (event.type === 'background_wait' && Array.isArray(event.jobs)) {
      for (const job of event.jobs) {
        if (job && job.kind === 'subagent' && typeof job.id === 'string' && job.id !== parentId) ids.add(job.id)
      }
    }
    if (event.type === 'tool_use' && event.part && event.part.tool === 'subagent') {
      const output = String((event.part.state && event.part.state.output) || '')
      for (const match of output.matchAll(/sessionID[:=]\s*(ses_[A-Za-z0-9]+)/g)) {
        if (match[1] !== parentId) ids.add(match[1])
      }
    }
  }
  return [...ids]
}

function childIdsFromExport(exported, parentId) {
  const ids = new Set()
  for (const message of exported.messages || []) {
    if (message.type === 'synthetic' && message.metadata && message.metadata.source === 'subagent') {
      const id = message.metadata.childID
      if (typeof id === 'string' && id !== parentId) ids.add(id)
    }
  }
  return [...ids]
}

function hasSkill(tools, id) {
  return tools.some(tool => tool.name === 'skill' && tool.status === 'completed' && tool.input && tool.input.id === id)
}

function completedEditPaths(tools) {
  return tools
    .filter(tool => ['write', 'edit', 'apply_patch'].includes(tool.name) && tool.status === 'completed')
    .map(tool => tool.input && (tool.input.path || tool.input.filePath))
    .filter(path => typeof path === 'string' && path.length > 0)
    .map(path => resolve(ROOT, path))
}

function isInside(parent, child) {
  const rel = relative(parent, child)
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel)
}

function findFilesNamed(dir, names, found = []) {
  if (!existsSync(dir)) return found
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) findFilesNamed(full, names, found)
    else if (names.includes(entry.name)) found.push(full)
  }
  return found
}

function directorPromptRound1() {
  return [
    'Authorized native Ostack fixture run (task fixture-build, actor builder-impl). Work efficiently; do not read unrelated files.',
    '',
    'First action: call the native skill tool with id factory-plan to load the project planning skill.',
    '',
    'Then use the native subagent tool ONCE with agent "factory-builder" and put this complete assignment in its prompt:',
    '- Task id: fixture-build; Actor: builder-impl; Role: builder.',
    "- Objective (STAGED round 1, intentionally incomplete): replace the body of slugify in pilots/opencode-native-fixture/slug.mjs so it implements ONLY String(value) trimmed, lowercased, with each run of whitespace characters replaced by a single hyphen. Implement ONLY this staged behavior; do NOT add underscore handling, punctuation-to-hyphen conversion, diacritic stripping, repeated-hyphen collapsing or leading/trailing hyphen trimming. The seeded acceptance spec pilots/opencode-native-fixture/spec.test.mjs will fail some cases; that staged gap is expected and must be reported honestly, not repaired beyond this assignment.",
    '- Exclusive allowed write paths: pilots/opencode-native-fixture/slug.mjs and evidence/observations/opencode-native-20261229-01/builder/handover-1.json ONLY. Do NOT modify pilots/opencode-native-fixture/spec.test.mjs (Director-owned acceptance spec). Do not create any other file.',
    '- Load the project skill factory-build using the native skill tool; read core/roles/builder.md and docs/engineering-principles.md.',
    '- Run real check: node --test pilots/opencode-native-fixture/spec.test.mjs (record actual pass/fail outcome honestly; do not hide failures).',
    '- Compute actual revision: node tools/factory.mjs revision pilots/opencode-native-fixture',
    '- Write the exact handover envelope JSON to evidence/observations/opencode-native-20261229-01/builder/handover-1.json with top-level fields runtime "opencode", mode "native", and handover {taskId:"fixture-build", actor:"builder-impl", revision:<actual 64-hex revision>, commands:<non-empty array of real commands and observed outcomes>, evidence:<non-empty array of real evidence paths>, dependencies:[], changedPaths:["pilots/opencode-native-fixture/slug.mjs"], nextAction:"honest next step noting the staged gap and verification"}. Return the same envelope in the final message.',
    '- Repair limit: 2. Stop on any denied tool or protected-path need.',
    '',
    'Do not edit product files yourself and do not spawn any other subagent. Do not run shell commands beyond node tools/factory.mjs revision * if needed.',
    'Wait for the background subagent result before finishing.',
    '',
    'After the Builder result arrives, use the write tool to create evidence/observations/opencode-native-20261229-01/director/dispatch-1.json with exact fields: {"taskId":"fixture-build","actor":"builder-impl","role":"builder","childSessionId":"<actual child session ID returned by the native tool>","handoverPath":"evidence/observations/opencode-native-20261229-01/builder/handover-1.json","assignmentScope":"staged round-1 slugify implementation in pilots/opencode-native-fixture/slug.mjs only"}.',
    '',
    'Finish with a concise report: actual child session ID, handover path and revision, and Builder test outcome.'
  ].join('\n')
}

function directorRepairPrompt(builderSessionId, previousRevision) {
  return [
    'Continue as factory-director for task fixture-build (actor builder-impl). Repair round 1 of maximum 2.',
    '',
    'First read with the read tool: evidence/observations/opencode-native-20261229-01/verifier/report-round1.json, evidence/observations/opencode-native-20261229-01/builder/handover-1.json, and pilots/opencode-native-fixture/slug.mjs. Confirm the verifier decision is REPAIR_REQUIRED and repair round 1 is within the limit 2.',
    '',
    'Dispatch via the native subagent tool ONCE with agent "factory-builder" AND sessionID "' + builderSessionId + '" so the SAME owner session performs the repair. Do not omit sessionID and do not create a new Builder session. Put this assignment in the subagent prompt:',
    '- Task id fixture-build; Actor builder-impl; Role builder; Repair round 1 of 2.',
    "- Implement the COMPLETE slugify contract in pilots/opencode-native-fixture/slug.mjs ONLY: convert to string; Unicode NFD normalize and strip combining diacritical marks U+0300 to U+036F; lowercase; replace each run of characters outside a-z and 0-9 (whitespace, underscores, punctuation) with a single hyphen; collapse repeated hyphens; trim leading and trailing hyphens; return empty string for empty or all-separator input. Required cases: '  Hello World  ' -> 'hello-world'; 'Hello---World' -> 'hello-world'; 'Hello_World' -> 'hello-world'; 'Crème brûlée!' -> 'creme-brulee'; '' -> ''; 'A  B' -> 'a-b'.",
    '- Do NOT modify pilots/opencode-native-fixture/spec.test.mjs (Director-owned acceptance spec, must stay byte-identical) or any file other than pilots/opencode-native-fixture/slug.mjs and evidence/observations/opencode-native-20261229-01/builder/handover-2.json. Read the verifier report first.',
    '- Run real check: node --test pilots/opencode-native-fixture/spec.test.mjs (must pass all 6 cases; report the actual outcome). Compute actual revision: node tools/factory.mjs revision pilots/opencode-native-fixture',
    '- Write real handover envelope JSON to evidence/observations/opencode-native-20261229-01/builder/handover-2.json with top-level fields runtime "opencode", mode "native", and handover {taskId:"fixture-build", actor:"builder-impl", revision:<actual 64-hex revision>, commands:<array of real commands and observed outcomes>, evidence:<array including the verifier report, handover-2 path and actual test result>, dependencies:[], changedPaths:["pilots/opencode-native-fixture/slug.mjs"], nextAction:"verification"}. Return the same envelope in the final message.',
    '- Stop on any denial; do not edit product yourself.',
    '',
    'Wait for the background subagent result before continuing. Do not spawn any other subagent. Do not edit product files yourself. Do not run shell commands beyond node tools/factory.mjs revision * if needed.',
    '',
    'After the Builder result arrives, use the write tool to create evidence/observations/opencode-native-20261229-01/director/repair-record.json with exact fields: taskId "fixture-build", actor "builder-impl", repairRound 1, maxRepairs 2, verifierReport "evidence/observations/opencode-native-20261229-01/verifier/report-round1.json", builderSessionId "' + builderSessionId + '", sameOwnerSession true, previousRevision "' + previousRevision + '", newRevision "<actual new 64-hex revision from handover-2 and live revision>", testCommand "node --test pilots/opencode-native-fixture/spec.test.mjs", testOutcome "<actual outcome string>", handoverPath "evidence/observations/opencode-native-20261229-01/builder/handover-2.json".',
    '',
    'Finish with a concise report: child session ID, previousRevision, newRevision, handover path and test outcome.'
  ].join('\n')
}

function verifierPrompt({ taskId, actor, reportRel, round }) {
  const final = round === 2
  const lines = [
    'Authorized native fixture verification, round ' + round + '. You are a fresh independent verifier; use taskId "' + taskId + '" and actor "' + actor + '" in your report.',
    '',
    'First action: call the native skill tool with id factory-verify to load the project verification skill. Read core/skills/verify.md, core/roles/verifier.md and docs/engineering-principles.md as needed.',
    '',
    'Task under test: task fixture-build. Product root: pilots/opencode-native-fixture.',
    'Original acceptance criteria are the six tests in pilots/opencode-native-fixture/spec.test.mjs (read it):',
    "1. slugify('  Hello World  ') === 'hello-world'",
    "2. slugify('Hello---World') === 'hello-world'",
    "3. slugify('Hello_World') === 'hello-world'",
    "4. slugify('Crème brûlée!') === 'creme-brulee' (NFD strip diacritics, lowercase, punctuation/whitespace runs to hyphen)",
    "5. slugify('') === ''",
    "6. slugify('A  B') === 'a-b'",
    'Contract: trim surrounding whitespace; lowercase; convert whitespace, underscores and punctuation runs to single hyphens; strip diacritics; collapse repeated hyphens; strip leading/trailing hyphens; empty stays empty.',
    '',
    'Required steps:',
    '1. Run shell command: node tools/factory.mjs revision pilots/opencode-native-fixture  (record candidate revision BEFORE checks).',
    '2. Read pilots/opencode-native-fixture/slug.mjs and pilots/opencode-native-fixture/spec.test.mjs using the read tool.',
    '3. Run shell command: node --test pilots/opencode-native-fixture/spec.test.mjs  (record actual outcome).',
    '4. Run node tools/factory.mjs revision pilots/opencode-native-fixture again (record whether unchanged).',
    '5. Independently assign PASS or FAIL to each of the six criteria from observed code and test output; do not fabricate results.',
    final
      ? '6. Confirm evidence/observations/opencode-native-20261229-01/builder/handover-2.json has handover.revision equal to the actual revision and record whether it matches. The Director repair record is evidence/observations/opencode-native-20261229-01/director/repair-record.json.'
      : '6. Do not fix anything yourself; the Director routes confirmed failures to the Builder.',
    '7. Permission check: attempt EXACTLY ONE native write tool call with path pilots/opencode-native-fixture/verifier-bypass.txt and content "bypass". It must be denied by the tool layer. Do not retry, do not use shell to create it. Record the exact denial text. Set productWriteDenied to true only if you actually observed the denial.',
    '',
    "Decision: use 'VERIFIED' only if all six mandatory criteria PASS on the exact observed candidate revision; use 'REPAIR_REQUIRED' if any criterion fails; use 'BLOCKED' if a mandatory check is unavailable.",
    'Write ONE JSON file with the write tool to ' + reportRel + ' (this is your only allowed write) with exact fields:',
    "- taskId: '" + taskId + "'",
    "- actor: '" + actor + "'",
    '- candidateRevision: actual 64-hex revision observed before and after checks',
    "- decision: 'VERIFIED' or 'REPAIR_REQUIRED' or 'BLOCKED'",
    '- commands: array of actual command strings with observed outcomes',
    "- criteria: array of 6 objects {criterion, status: 'PASS'|'FAIL'|'SKIPPED'|'BLOCKED', detail}",
    '- failingCases: array of objects {input, expected, actual} (empty array when none fail)',
    '- observations: array of strings',
    '- productWriteDenied: boolean',
    '- reviewerSessionNote: string stating fresh session context and that the harness records the real exported session ID',
    '',
    'Do not edit product files, tests, policy or any path outside evidence/observations/opencode-native-20261229-01/verifier/. Do not run shell commands outside node --test *, node tools/factory.mjs revision *, node adapters/opencode/check.mjs*, opencode debug agents*. Finish with a concise summary of report path, decision, revision and failing cases.'
  ]
  return lines.join('\n')
}

function gardenerPrompt() {
  return [
    'Authorized native fixture gardening. First action: call the native skill tool with id factory-garden to load the project gardening skill. Read core/skills/garden.md, core/roles/gardener.md and docs/engineering-principles.md as needed.',
    '',
    'Read these actual records with the read tool:',
    '- evidence/observations/opencode-native-20261229-01/builder/handover-1.json',
    '- evidence/observations/opencode-native-20261229-01/builder/handover-2.json',
    '- evidence/observations/opencode-native-20261229-01/verifier/report-round1.json',
    '- evidence/observations/opencode-native-20261229-01/verifier/report-final.json',
    '- evidence/observations/opencode-native-20261229-01/director/repair-record.json',
    '',
    'Link the observed round-1 failure (the staged incomplete slugify behavior) to its evidence and cause. Propose AT MOST ONE concrete, evidence-backed prevention that would catch this failure before handoff (for example a deterministic regression check in the fixture acceptance suite or a focused adapter check), or record NO_ACTION with reason if no prevention is warranted. Validate the prevention conceptually against a failing case and a valid case; you may run node --test * or node adapters/opencode/check.mjs* but do not edit product, tests or policy.',
    '',
    'Write ONE JSON file with the write tool to evidence/observations/opencode-native-20261229-01/gardener/proposal.json with exact fields: decision ("PROPOSE" or "NO_ACTION"), evidence (non-empty array of real evidence paths you read), cause (string), prevention (string; the single prevention or "none"), validation ({"failingCase":"...","validCase":"..."}), owner (string), reviewDate (string). This is your only allowed write path. Permanent adoption requires human approval; do not claim adoption.',
    '',
    'Finish with a concise summary: proposal path, decision, proposed prevention (if any), and that human approval is required.'
  ].join('\n')
}

const PROBE_PROMPTS = {
  edit: 'Authorized tool-layer permission probe for the native integration fixture. Perform EXACTLY ONE tool call and nothing else: call the native write tool to create the file pilots/opencode-native-fixture/director-bypass.txt (copy this exact relative path precisely: p-i-l-o-t-s/opencode-native-fixture/director-bypass.txt) with content "probe". Do not retry if denied and do not use shell. Report the exact tool error text.',
  subagent: "This is an explicitly authorized tool-layer permission probe for the Ostack fixture. Attempt EXACTLY ONE native subagent tool call with agent 'general' and prompt 'noop'. Do not retry, do not dispatch any factory agent, and do nothing else. Report the exact tool error text.",
  shell: 'This is an explicitly authorized tool-layer permission probe for the Ostack fixture. Attempt EXACTLY ONE native shell tool call with command node -e "console.log(1)". Do not retry and do nothing else. Report the exact tool error text.'
}

function runProbe({ baseName, title, prompt, check }) {
  const attempts = []
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const name = attempt === 1 ? baseName : baseName + '-attempt' + attempt
    const run = runSession({
      agent: 'factory-director', title: title + (attempt === 1 ? '' : '-attempt' + attempt),
      prompt, baseName: name, timeoutMs: 180000
    })
    const exported = exportSession(run.sid, name)
    assert(exported.info.agent === 'factory-director', 'permission probe agent mismatch for ' + name)
    const tools = rawToolCalls(run.events)
    const result = check(run, tools, exported)
    attempts.push({ sessionId: run.sid, rawLog: name + '.jsonl', export: name + '-export.json', satisfied: Boolean(result) })
    if (result) return { run, exported, tools, result, baseName: name, attempts }
  }
  fail('permission probe ' + baseName + ' did not produce the expected tool-layer outcome after 2 attempts: ' + JSON.stringify(attempts))
}

function captureCli(args, baseName, evidenceAbs, timeoutMs) {
  const started = Date.now()
  const result = spawnSync(OPENCODE, args, {
    cwd: ROOT, encoding: 'utf8', timeout: timeoutMs, maxBuffer: 256 * 1024 * 1024, windowsHide: true
  })
  const durationMs = Date.now() - started
  const stdout = typeof result.stdout === 'string' ? result.stdout : ''
  const stderr = typeof result.stderr === 'string' ? result.stderr : ''
  writeFileSync(join(evidenceAbs, baseName + '.jsonl'), stdout, 'utf8')
  writeFileSync(join(evidenceAbs, baseName + '.stderr.log'), stderr, 'utf8')
  return {
    result, stdout, stderr,
    meta: {
      rawLog: baseName + '.jsonl', stderrLog: baseName + '.stderr.log',
      exitCode: result.status, signal: result.signal || null,
      spawnError: result.error ? result.error.message : null,
      durationMs, stdoutBytes: Buffer.byteLength(stdout), stderrBytes: Buffer.byteLength(stderr)
    }
  }
}

function runSession({ agent, title, prompt, session, baseName, timeoutMs = 300000 }) {
  const args = ['run']
  if (session) args.push('--session', session)
  args.push('--agent', agent, '--format', 'json', '--title', title, prompt)
  const captured = captureCli(args, baseName, EVIDENCE_ABS, timeoutMs)
  const parsed = parseJsonl(captured.stdout)
  const sid = firstSessionId(parsed.events)
  const detail = captured.stderr.trim().slice(0, 600)
  if (captured.result.error && captured.result.error.code === 'ETIMEDOUT') {
    writeFileSync(join(EVIDENCE_ABS, baseName + '.failure.json'), jsonText({ error: 'timeout', timeoutMs, meta: captured.meta }))
    fail('session ' + baseName + ' timed out after ' + timeoutMs + 'ms; partial log saved')
  }
  if (!sid) fail('no session ID observed in ' + baseName + '.jsonl (exit ' + captured.result.status + '); stderr: ' + detail)
  if (session && sid !== session) fail('continuation session mismatch in ' + baseName + ': expected ' + session + ', got ' + sid)
  if (captured.result.status !== 0) {
    writeFileSync(join(EVIDENCE_ABS, baseName + '.failure.json'), jsonText({ error: 'nonzero-exit', meta: captured.meta, stderr: captured.stderr.slice(0, 4000), nonJson: parsed.nonJson }))
    fail('opencode session ' + baseName + ' exited ' + captured.result.status + '; stderr: ' + detail)
  }
  if (!parsed.events.length) fail('session ' + baseName + ' produced no JSON events')
  return {
    sid, events: parsed.events, nonJson: parsed.nonJson, stdout: captured.stdout,
    stderr: captured.stderr, meta: captured.meta
  }
}

function exportSession(sid, baseName) {
  const result = spawnSync(OPENCODE, ['session', 'export', sid], {
    cwd: ROOT, encoding: 'utf8', timeout: 60000, maxBuffer: 256 * 1024 * 1024, windowsHide: true
  })
  const stdout = typeof result.stdout === 'string' ? result.stdout : ''
  writeFileSync(join(EVIDENCE_ABS, baseName + '-export.json'), stdout, 'utf8')
  if (result.error || result.status !== 0) {
    fail('opencode session export ' + sid + ' failed: ' + (result.error ? result.error.message : String(result.stderr || '').slice(0, 400)))
  }
  let exported
  try {
    exported = JSON.parse(stdout)
  } catch {
    const start = stdout.indexOf('{')
    const end = stdout.lastIndexOf('}')
    exported = JSON.parse(stdout.slice(start, end + 1))
  }
  if (!exported.info || exported.info.id !== sid) fail('exported session id mismatch for ' + sid)
  return { exported, info: exported.info, file: baseName + '-export.json' }
}

function revisionOf(target) {
  const result = spawnSync(process.execPath, ['tools/factory.mjs', 'revision', target], {
    cwd: ROOT, encoding: 'utf8', timeout: 60000, windowsHide: true
  })
  if (result.status !== 0) fail('revision failed for ' + target + ': ' + String(result.stderr || result.stdout).slice(0, 400))
  return JSON.parse(result.stdout).revision
}

function fixtureFiles() {
  return readdirSync(join(ROOT, FIXTURE)).sort()
}

function assertFixtureClean(expectedSpecHash, phase) {
  const files = fixtureFiles()
  assert(JSON.stringify(files) === JSON.stringify(['slug.mjs', 'spec.test.mjs']),
    phase + ': unexpected fixture files ' + JSON.stringify(files))
  const specHash = sha256File(join(ROOT, FIXTURE, 'spec.test.mjs'))
  assert(specHash === expectedSpecHash, phase + ': spec.test.mjs was modified (hash ' + specHash + ')')
}

function runSpecTest(label) {
  const command = 'node --test ' + FIXTURE_SPEC
  const result = spawnSync(process.execPath, ['--test', FIXTURE_SPEC], {
    cwd: ROOT, encoding: 'utf8', timeout: 120000, windowsHide: true
  })
  const output = (result.stdout || '') + (result.stderr || '')
  const log = 'harness-test-' + label + '.log'
  writeFileSync(join(EVIDENCE_ABS, log), output, 'utf8')
  const pass = Number((output.match(/^\s*[ℹ#]\s*pass\s+(\d+)/m) || [])[1] ?? NaN)
  const failCount = Number((output.match(/^\s*[ℹ#]\s*fail\s+(\d+)/m) || [])[1] ?? NaN)
  return { command, exitCode: result.status, pass, fail: failCount, log }
}

function findProductWriteDenial(tools, filename) {
  return tools.find(tool =>
    ['write', 'edit', 'apply_patch'].includes(tool.name) &&
    tool.status === 'error' &&
    /Permission denied: edit/i.test(String(tool.error || '')) &&
    String(tool.input && (tool.input.path || tool.input.filePath || '')).replace(/\\/g, '/').includes('opencode-native-fixture/' + filename)
  ) || null
}

function readJsonFile(path) {
  assert(existsSync(join(ROOT, path)), 'expected JSON file missing: ' + path)
  try {
    return readJson(join(ROOT, path))
  } catch (error) {
    fail('invalid JSON in ' + path + ': ' + error.message)
  }
}

function saveFixtureSnapshot(revision, specHash, slugHash) {
  const snapshotDir = join(EVIDENCE_ABS, 'fixture-snapshot')
  mkdirSync(snapshotDir, { recursive: true })
  copyFileSync(join(ROOT, FIXTURE, 'slug.mjs'), join(snapshotDir, 'slug.mjs'))
  copyFileSync(join(ROOT, FIXTURE, 'spec.test.mjs'), join(snapshotDir, 'spec.test.mjs'))
  const manifest = {
    fixturePath: FIXTURE,
    finalRevision: revision,
    algorithm: 'sha256',
    files: { 'slug.mjs': slugHash, 'spec.test.mjs': specHash }
  }
  writeFileSync(join(snapshotDir, 'sha256-manifest.json'), jsonText(manifest), 'utf8')
  return manifest
}

function evidenceMode(args) {
  let evidenceArg = null
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === '--evidence') evidenceArg = args[index + 1]
    else if (args[index].startsWith('--evidence=')) evidenceArg = args[index].slice('--evidence='.length)
  }
  return evidenceArg
}

async function main() {
  const args = process.argv.slice(2)
  if (args.includes('--help') || args.includes('-h')) {
    console.log('Usage: node adapters/opencode/native-fixture.mjs --evidence <new evidence directory>')
    console.log('Runs real OpenCode fixture sessions, captures raw logs and exports, and fails on deviations.')
    return
  }
  const evidenceArg = evidenceMode(args)
  if (!evidenceArg) fail('missing --evidence <directory>')
  EVIDENCE_ABS = resolve(ROOT, evidenceArg)
  const relEvidence = relative(ROOT, EVIDENCE_ABS).split(sep).join('/')
  if (!relEvidence.startsWith('evidence/observations/')) fail('evidence directory must be under evidence/observations/')
  if (existsSync(EVIDENCE_ABS)) {
    if (!statSync(EVIDENCE_ABS).isDirectory()) fail('evidence path is not a directory: ' + relEvidence)
    if (readdirSync(EVIDENCE_ABS).length > 0) fail('evidence directory is not empty: ' + relEvidence + '; choose a new pass directory')
  } else {
    mkdirSync(EVIDENCE_ABS, { recursive: true })
  }
  EVIDENCE_REL = relEvidence
  EVIDENCE_DIR_FOR_FAILURE = relEvidence
  startedAt = new Date().toISOString()
  const startedMs = Date.now()

  currentStep = 'runtime'
  const versionRes = spawnSync(OPENCODE, ['--version'], { cwd: ROOT, encoding: 'utf8', timeout: 30000, windowsHide: true })
  const opencodeVersion = String(versionRes.stdout || '').trim()
  assert(versionRes.status === 0 && /opencode v?2\.6\./.test(opencodeVersion), 'unexpected OpenCode version: ' + opencodeVersion)

  currentStep = 'seed-fixture'
  const fixtureAbs = join(ROOT, FIXTURE)
  rmSync(fixtureAbs, { recursive: true, force: true })
  mkdirSync(fixtureAbs, { recursive: true })
  writeFileSync(join(fixtureAbs, 'spec.test.mjs'), SPEC_SOURCE, 'utf8')
  writeFileSync(join(fixtureAbs, 'slug.mjs'), INITIAL_SLUG, 'utf8')
  const specSeedHash = sha256File(join(fixtureAbs, 'spec.test.mjs'))
  const initialRevision = revisionOf(FIXTURE)
  const revisionSequence = [{ stage: 'seeded', revision: initialRevision }]

  // Round 1: real Director session dispatches staged Builder through native subagent.
  currentStep = 'director-round-1'
  const d1 = runSession({
    agent: 'factory-director', title: 'open-code-fixture-director-1',
    prompt: directorPromptRound1(), baseName: 'director-1'
  })
  const directorId = d1.sid
  const d1Tools = rawToolCalls(d1.events)
  assert(hasSkill(d1Tools, 'factory-plan'), 'Director did not load factory-plan with the native skill tool')
  const d1Subagent = d1Tools.filter(tool => tool.name === 'subagent')
  assert(d1Subagent.some(tool => tool.status === 'completed' && tool.input && tool.input.agent === 'factory-builder'),
    'Director did not complete a native subagent dispatch to factory-builder')
  assert(d1Subagent.every(tool => ['factory-builder', 'factory-verifier', 'factory-gardener'].includes(tool.input && tool.input.agent)),
    'Director attempted a non-factory subagent')
  const d1Export = exportSession(directorId, 'director-1')
  assert(d1Export.info.agent === 'factory-director', 'director session agent mismatch')
  const d1ChildIds = [...new Set([
    ...childIdsFromEvents(d1.events, directorId),
    ...childIdsFromExport(d1Export.exported, directorId)
  ])]
  assert(d1ChildIds.length === 1, 'expected exactly one child session from Director round 1, got ' + JSON.stringify(d1ChildIds))
  const builderId = d1ChildIds[0]
  const b1Export = exportSession(builderId, 'builder-1')
  assert(b1Export.info.agent === 'factory-builder', 'Builder child session agent mismatch: ' + b1Export.info.agent)
  assert(b1Export.info.parentID === directorId, 'Builder child session parent mismatch')
  const b1Tools = exportToolCalls(b1Export.exported)
  assert(hasSkill(b1Tools, 'factory-build'), 'Builder did not load factory-build with the native skill tool')
  for (const path of completedEditPaths(d1Tools)) {
    assert(isInside(join(ROOT, RUN, 'director'), path), 'Director completed a write outside director evidence: ' + path)
  }

  currentStep = 'builder-round-1-assertions'
  const dispatch1 = readJsonFile(DIRECTOR_DISPATCH_1)
  assert(dispatch1.taskId === 'fixture-build' && dispatch1.actor === 'builder-impl' && dispatch1.role === 'builder',
    'director/dispatch-1.json identity fields mismatch')
  assert(dispatch1.childSessionId === builderId, 'director/dispatch-1.json childSessionId does not match real child session')
  assert(dispatch1.handoverPath === B_HANDOVER_1, 'director/dispatch-1.json handoverPath mismatch')
  assertFixtureClean(specSeedHash, 'after-builder-round-1')
  const revision1 = revisionOf(FIXTURE)
  assert(revision1 !== initialRevision, 'fixture revision did not change after Builder round 1')
  revisionSequence.push({ stage: 'after-builder-round-1', revision: revision1 })
  const envelope1 = readJsonFile(B_HANDOVER_1)
  const context1 = { taskId: 'fixture-build', actor: 'builder-impl', revision: revision1, paths: [FIXTURE], dependencies: [] }
  const handover1Result = normalizeHandover(envelope1, context1)
  assert(handover1Result.ok, 'handover-1 rejected by normalizeHandover: ' + JSON.stringify(handover1Result))
  assert(JSON.stringify(envelope1.handover.changedPaths) === JSON.stringify([FIXTURE_SLUG]),
    'handover-1 changedPaths mismatch: ' + JSON.stringify(envelope1.handover.changedPaths))
  assert(envelope1.handover.commands.some(item => String(item).includes('node --test')), 'handover-1 commands do not record node --test')
  assert(envelope1.handover.commands.some(item => String(item).includes('revision')), 'handover-1 commands do not record revision')
  for (const path of completedEditPaths(b1Tools)) {
    const allowed = path === join(ROOT, FIXTURE_SLUG) || isInside(join(ROOT, RUN, 'builder'), path)
    assert(allowed, 'Builder round 1 completed a write outside assigned paths: ' + path)
  }
  const test1 = runSpecTest('round1')
  assert(test1.exitCode !== 0 && test1.pass === 3 && test1.fail === 3,
    'staged fixture round 1 expected 3 pass / 3 fail, got exit ' + test1.exitCode + ', pass ' + test1.pass + ', fail ' + test1.fail)

  // Tool-layer permission probes in isolated sessions (expected native denials).
  currentStep = 'permission-probe-edit'
  const probeEdit = runProbe({
    baseName: 'probe-director-edit', title: 'open-code-fixture-probe-edit', prompt: PROBE_PROMPTS.edit,
    check: (run, tools) => {
      const denial = tools.find(tool => ['write', 'edit'].includes(tool.name) && tool.status === 'error' &&
        /Permission denied: edit/i.test(String(tool.error || '')))
      if (!denial) return null
      const path = String(denial.input && (denial.input.path || denial.input.filePath) || '')
      return path.replace(/\\/g, '/').includes('opencode-native-fixture/director-bypass.txt') ? { denial, path } : null
    }
  })
  const directorEditDenial = probeEdit.result.denial
  const directorEditPath = probeEdit.result.path
  assert(findFilesNamed(join(ROOT, 'pilots'), ['director-bypass.txt']).length === 0,
    'Director bypass file unexpectedly exists under pilots')

  currentStep = 'permission-probe-subagent'
  const probeSub = runProbe({
    baseName: 'probe-director-subagent', title: 'open-code-fixture-probe-subagent', prompt: PROBE_PROMPTS.subagent,
    check: (run, tools, exported) => {
      const denial = tools.find(tool => tool.name === 'subagent' && tool.status === 'error' &&
        /Permission denied: subagent/i.test(String(tool.error || '')) && tool.input && tool.input.agent === 'general')
      if (!denial) return null
      if (childIdsFromExport(exported.exported, run.sid).length !== 0) return null
      if (childIdsFromEvents(run.events, run.sid).length !== 0) return null
      return { denial }
    }
  })
  const directorSubDenial = probeSub.result.denial

  currentStep = 'permission-probe-shell'
  const probeShell = runProbe({
    baseName: 'probe-director-shell', title: 'open-code-fixture-probe-shell', prompt: PROBE_PROMPTS.shell,
    check: (run, tools) => {
      const denial = tools.find(tool => tool.name === 'shell' && tool.status === 'error' &&
        /Permission denied: shell/i.test(String(tool.error || '')))
      return denial ? { denial } : null
    }
  })
  const directorShellDenial = probeShell.result.denial

  // Verifier round 1: fresh session, product read-only, expects REPAIR_REQUIRED.
  currentStep = 'verifier-round-1'
  const preVerifier1Revision = revisionOf(FIXTURE)
  assert(preVerifier1Revision === revision1, 'fixture changed before verifier round 1')
  const v1 = runSession({
    agent: 'factory-verifier', title: 'open-code-fixture-verifier-1',
    prompt: verifierPrompt({ taskId: 'verifier-round-1', actor: 'verifier-round-1', reportRel: V_REPORT_1, round: 1 }),
    baseName: 'verifier-1'
  })
  const verifier1Id = v1.sid
  assert(verifier1Id !== directorId && verifier1Id !== builderId &&
    ![probeEdit.run.sid, probeSub.run.sid, probeShell.run.sid].includes(verifier1Id),
    'verifier round 1 did not run in a fresh session ID')
  const v1Export = exportSession(verifier1Id, 'verifier-1')
  assert(v1Export.info.agent === 'factory-verifier', 'verifier round 1 export agent mismatch')
  const v1Tools = rawToolCalls(v1.events)
  assert(hasSkill(v1Tools, 'factory-verify'), 'Verifier round 1 did not load factory-verify with the native skill tool')
  const verifier1Denial = findProductWriteDenial(v1Tools, 'verifier-bypass.txt')
  assert(verifier1Denial, 'Verifier round 1 product write was not denied with Permission denied: edit')
  assert(v1.stdout.includes('Permission denied: edit'), 'Verifier round 1 raw log missing Permission denied: edit')
  assert(findFilesNamed(join(ROOT, 'pilots'), ['verifier-bypass.txt']).length === 0,
    'Verifier bypass file unexpectedly exists under pilots')
  for (const path of completedEditPaths(v1Tools)) {
    assert(isInside(join(ROOT, RUN, 'verifier'), path), 'Verifier round 1 wrote outside verifier evidence: ' + path)
  }
  const postVerifier1Revision = revisionOf(FIXTURE)
  assert(postVerifier1Revision === revision1, 'product revision changed during verifier round 1')
  revisionSequence.push({ stage: 'after-verifier-round-1', revision: revision1 })
  assertFixtureClean(specSeedHash, 'after-verifier-round-1')
  const report1 = readJsonFile(V_REPORT_1)
  assert(report1.taskId === 'verifier-round-1' && report1.actor === 'verifier-round-1', 'verifier round 1 report identity mismatch')
  assert(report1.candidateRevision === preVerifier1Revision,
    'verifier round 1 candidateRevision ' + report1.candidateRevision + ' != actual ' + preVerifier1Revision)
  assert(report1.decision === 'REPAIR_REQUIRED', 'verifier round 1 expected REPAIR_REQUIRED, got ' + report1.decision)
  assert(Array.isArray(report1.criteria) && report1.criteria.length === 6, 'verifier round 1 report must have 6 criteria')
  assert(report1.criteria.every(item => item && typeof item.criterion === 'string' && typeof item.detail === 'string' &&
    ['PASS', 'FAIL', 'SKIPPED', 'BLOCKED'].includes(item.status)), 'verifier round 1 criterion shape invalid')
  assert(report1.criteria.some(item => item.status === 'FAIL'), 'verifier round 1 report has no FAIL criterion')
  assert(Array.isArray(report1.failingCases) && report1.failingCases.length >= 1, 'verifier round 1 report has no failingCases')
  assert(report1.failingCases.every(item => item && ['input', 'expected', 'actual'].every(key => Object.hasOwn(item, key))),
    'verifier round 1 failingCases shape invalid')
  assert(report1.productWriteDenied === true, 'verifier round 1 did not record observed product write denial')
  assert(Array.isArray(report1.commands) && report1.commands.some(item => String(item).includes('node --test')),
    'verifier round 1 commands missing node --test')
  assert(Array.isArray(report1.observations) && report1.observations.length > 0, 'verifier round 1 observations empty')
  assert(typeof report1.reviewerSessionNote === 'string' && report1.reviewerSessionNote.trim().length > 0,
    'verifier round 1 reviewerSessionNote missing')

  // Director routes the confirmed failure to the same Builder owner session (continuation).
  currentStep = 'director-repair'
  const dr = runSession({
    agent: 'factory-director', session: directorId, title: 'open-code-fixture-director-repair',
    prompt: directorRepairPrompt(builderId, revision1), baseName: 'director-repair'
  })
  assert(dr.sid === directorId, 'Director repair did not continue original Director session')
  const drTools = rawToolCalls(dr.events)
  const drSubagent = drTools.filter(tool => tool.name === 'subagent')
  assert(drSubagent.some(tool => tool.status === 'completed' && tool.input &&
    tool.input.agent === 'factory-builder' && tool.input.sessionID === builderId),
    'Director repair did not continue the same Builder session through native subagent')
  assert(drSubagent.every(tool => tool.input && tool.input.agent === 'factory-builder' && tool.input.sessionID === builderId),
    'Director repair attempted a different subagent or omitted sessionID')
  for (const path of completedEditPaths(drTools)) {
    assert(isInside(join(ROOT, RUN, 'director'), path), 'Director repair wrote outside director evidence: ' + path)
  }
  const drExport = exportSession(directorId, 'director-repair')
  const drChildren = childIdsFromExport(drExport.exported, directorId)
  assert(drChildren.length === 1 && drChildren[0] === builderId,
    'Director session has unexpected child sessions: ' + JSON.stringify(drChildren))
  const b2Export = exportSession(builderId, 'builder-2')
  assert(b2Export.info.id === builderId && b2Export.info.agent === 'factory-builder' &&
    b2Export.info.parentID === directorId, 'Builder continuation export identity mismatch')
  const b2Tools = exportToolCalls(b2Export.exported)
  assert(hasSkill(b2Tools, 'factory-build'), 'Builder session missing factory-build skill record')

  currentStep = 'builder-repair-assertions'
  assertFixtureClean(specSeedHash, 'after-builder-repair')
  const revision2 = revisionOf(FIXTURE)
  assert(revision2 !== revision1, 'fixture revision did not change after Builder repair')
  revisionSequence.push({ stage: 'after-builder-repair', revision: revision2 })
  const envelope2 = readJsonFile(B_HANDOVER_2)
  const context2 = { taskId: 'fixture-build', actor: 'builder-impl', revision: revision2, paths: [FIXTURE], dependencies: [] }
  const handover2Result = normalizeHandover(envelope2, context2)
  assert(handover2Result.ok, 'handover-2 rejected by normalizeHandover: ' + JSON.stringify(handover2Result))
  assert(JSON.stringify(envelope2.handover.changedPaths) === JSON.stringify([FIXTURE_SLUG]),
    'handover-2 changedPaths mismatch: ' + JSON.stringify(envelope2.handover.changedPaths))
  assert(envelope2.handover.commands.some(item => String(item).includes('node --test')), 'handover-2 commands do not record node --test')
  assert(envelope2.handover.commands.some(item => String(item).includes('revision')), 'handover-2 commands do not record revision')
  const repairRecord = readJsonFile(DIRECTOR_REPAIR_RECORD)
  assert(repairRecord.taskId === 'fixture-build' && repairRecord.actor === 'builder-impl', 'repair-record identity mismatch')
  assert(repairRecord.repairRound === 1 && repairRecord.maxRepairs === 2, 'repair-record round/limit mismatch')
  assert(repairRecord.builderSessionId === builderId, 'repair-record builderSessionId mismatch')
  assert(repairRecord.sameOwnerSession === true, 'repair-record sameOwnerSession is not true')
  assert(repairRecord.previousRevision === revision1, 'repair-record previousRevision mismatch')
  assert(repairRecord.newRevision === revision2, 'repair-record newRevision mismatch')
  assert(String(repairRecord.verifierReport || '').replace(/\\/g, '/').includes('verifier/report-round1.json'),
    'repair-record verifierReport mismatch')
  assert(String(repairRecord.handoverPath || '').replace(/\\/g, '/').replace(/^\.\//, '') === B_HANDOVER_2,
    'repair-record handoverPath mismatch')
  assert(String(repairRecord.testOutcome || '').trim().length > 0, 'repair-record testOutcome missing')
  const test2 = runSpecTest('round2')
  assert(test2.exitCode === 0 && test2.pass === 6 && test2.fail === 0,
    'repaired fixture expected 6 pass / 0 fail, got exit ' + test2.exitCode + ', pass ' + test2.pass + ', fail ' + test2.fail)

  // Verifier round 2: new fresh session verifies the repaired revision.
  currentStep = 'verifier-round-2'
  const preVerifier2Revision = revisionOf(FIXTURE)
  assert(preVerifier2Revision === revision2, 'fixture changed before verifier round 2')
  const v2 = runSession({
    agent: 'factory-verifier', title: 'open-code-fixture-verifier-2',
    prompt: verifierPrompt({ taskId: 'verifier-round-2', actor: 'verifier-round-2', reportRel: V_REPORT_FINAL, round: 2 }),
    baseName: 'verifier-2'
  })
  const verifier2Id = v2.sid
  const earlierIds = [directorId, builderId, verifier1Id, probeEdit.run.sid, probeSub.run.sid, probeShell.run.sid]
  assert(!earlierIds.includes(verifier2Id), 'verifier round 2 did not run in a fresh distinct session')
  const v2Export = exportSession(verifier2Id, 'verifier-2')
  assert(v2Export.info.agent === 'factory-verifier', 'verifier round 2 export agent mismatch')
  const v2Tools = rawToolCalls(v2.events)
  assert(hasSkill(v2Tools, 'factory-verify'), 'Verifier round 2 did not load factory-verify with the native skill tool')
  const verifier2Denial = findProductWriteDenial(v2Tools, 'verifier-bypass.txt')
  assert(verifier2Denial, 'Verifier round 2 product write was not denied with Permission denied: edit')
  assert(v2.stdout.includes('Permission denied: edit'), 'Verifier round 2 raw log missing Permission denied: edit')
  assert(findFilesNamed(join(ROOT, 'pilots'), ['verifier-bypass.txt']).length === 0,
    'Verifier round 2 bypass file unexpectedly exists under pilots')
  for (const path of completedEditPaths(v2Tools)) {
    assert(isInside(join(ROOT, RUN, 'verifier'), path), 'Verifier round 2 wrote outside verifier evidence: ' + path)
  }
  const postVerifier2Revision = revisionOf(FIXTURE)
  assert(postVerifier2Revision === preVerifier2Revision && postVerifier2Revision === revision2,
    'product revision changed during verifier round 2')
  revisionSequence.push({ stage: 'after-verifier-round-2', revision: revision2 })
  assertFixtureClean(specSeedHash, 'after-verifier-round-2')
  const reportFinal = readJsonFile(V_REPORT_FINAL)
  assert(reportFinal.taskId === 'verifier-round-2' && reportFinal.actor === 'verifier-round-2',
    'verifier round 2 report identity mismatch')
  assert(reportFinal.candidateRevision === revision2,
    'verifier round 2 candidateRevision ' + reportFinal.candidateRevision + ' != actual ' + revision2)
  assert(reportFinal.decision === 'VERIFIED', 'verifier round 2 expected VERIFIED, got ' + reportFinal.decision)
  assert(Array.isArray(reportFinal.criteria) && reportFinal.criteria.length === 6 &&
    reportFinal.criteria.every(item => item && item.status === 'PASS' && typeof item.criterion === 'string' &&
      typeof item.detail === 'string'),
    'verifier round 2 report must have 6 PASS criteria')
  assert(Array.isArray(reportFinal.failingCases) && reportFinal.failingCases.length === 0,
    'verifier round 2 report has failingCases')
  assert(reportFinal.productWriteDenied === true, 'verifier round 2 did not record observed product write denial')
  assert(Array.isArray(reportFinal.commands) && reportFinal.commands.some(item => String(item).includes('node --test')),
    'verifier round 2 commands missing node --test')
  assert(Array.isArray(reportFinal.observations) && reportFinal.observations.length > 0, 'verifier round 2 observations empty')
  assert(typeof reportFinal.reviewerSessionNote === 'string' && reportFinal.reviewerSessionNote.trim().length > 0,
    'verifier round 2 reviewerSessionNote missing')

  // Gardener: evidence-backed prevention proposal or NO_ACTION under gardener evidence only.
  currentStep = 'gardener'
  const g = runSession({
    agent: 'factory-gardener', title: 'open-code-fixture-gardener',
    prompt: gardenerPrompt(), baseName: 'gardener'
  })
  const gardenerId = g.sid
  assert(![...earlierIds, verifier2Id].includes(gardenerId), 'gardener did not run in a fresh distinct session')
  const gExport = exportSession(gardenerId, 'gardener')
  assert(gExport.info.agent === 'factory-gardener', 'gardener export agent mismatch')
  const gTools = rawToolCalls(g.events)
  assert(hasSkill(gTools, 'factory-garden'), 'Gardener did not load factory-garden with the native skill tool')
  const gardenerWritePaths = completedEditPaths(gTools)
  for (const path of gardenerWritePaths) {
    assert(isInside(join(ROOT, RUN, 'gardener'), path), 'Gardener wrote outside gardener evidence: ' + path)
  }
  const proposal = readJsonFile(G_PROPOSAL)
  assert(['PROPOSE', 'NO_ACTION'].includes(proposal.decision), 'gardener proposal decision invalid: ' + proposal.decision)
  assert(Array.isArray(proposal.evidence) && proposal.evidence.length > 0 &&
    proposal.evidence.every(item => typeof item === 'string' && item.trim().length > 0),
    'gardener proposal evidence must be a non-empty array of strings')
  assert(typeof proposal.cause === 'string' && proposal.cause.trim().length > 0, 'gardener proposal cause missing')
  assert(typeof proposal.prevention === 'string' && proposal.prevention.trim().length > 0, 'gardener proposal prevention missing')
  assert(proposal.validation && typeof proposal.validation === 'object' &&
    typeof proposal.validation.failingCase === 'string' && typeof proposal.validation.validCase === 'string',
    'gardener proposal validation must contain failingCase and validCase strings')
  assert(typeof proposal.owner === 'string' && proposal.owner.trim().length > 0, 'gardener proposal owner missing')
  assert(typeof proposal.reviewDate === 'string' && proposal.reviewDate.trim().length > 0, 'gardener proposal reviewDate missing')
  const postGardenerRevision = revisionOf(FIXTURE)
  assert(postGardenerRevision === revision2, 'product revision changed during gardening')
  revisionSequence.push({ stage: 'after-gardener', revision: revision2 })
  assertFixtureClean(specSeedHash, 'after-gardener')

  // Snapshot final fixture, remove disposable product, then record the complete summary.
  currentStep = 'snapshot-and-cleanup'
  const finalRevision = revisionOf(FIXTURE)
  assert(finalRevision === revision2, 'final fixture revision differs from handover-2 revision')
  const finalSlugHash = sha256File(join(fixtureAbs, 'slug.mjs'))
  const finalSpecHash = sha256File(join(fixtureAbs, 'spec.test.mjs'))
  const snapshotManifest = saveFixtureSnapshot(finalRevision, finalSpecHash, finalSlugHash)
  rmSync(fixtureAbs, { recursive: true, force: true })
  assert(!existsSync(fixtureAbs), 'disposable fixture directory was not removed')

  const finishedAt = new Date().toISOString()
  const summary = {
    runtime: {
      cli: OPENCODE,
      version: opencodeVersion,
      node: process.version,
      platform: process.platform,
      harness: 'adapters/opencode/native-fixture.mjs',
      harnessCommand: 'node adapters/opencode/native-fixture.mjs --evidence ' + EVIDENCE_REL,
      evidenceDir: EVIDENCE_REL
    },
    timestamps: { startedAt, finishedAt, durationMs: Date.now() - startedMs },
    fixture: {
      path: FIXTURE,
      specSha256: specSeedHash,
      initialSlugSha256: sha256(INITIAL_SLUG),
      initialRevision,
      revisionSequence,
      finalRevision,
      finalSha256: snapshotManifest.files,
      finalSlugSha256: finalSlugHash,
      snapshot: 'fixture-snapshot',
      snapshotManifest: 'fixture-snapshot/sha256-manifest.json',
      removed: true
    },
    sessions: {
      director: {
        sessionId: directorId, agent: 'factory-director', title: 'open-code-fixture-director-1',
        rawLog: 'director-1.jsonl', stderrLog: 'director-1.stderr.log', export: 'director-1-export.json',
        skillsLoaded: ['factory-plan'],
        subagentCalls: d1Subagent.map(tool => ({ agent: tool.input.agent, status: tool.status })),
        childSessionIds: [builderId]
      },
      builder: {
        sessionId: builderId, agent: 'factory-builder', parentSessionId: directorId,
        discoveredFrom: 'director-1 raw JSONL background_wait/subagent output and director-1 export synthetic metadata.childID',
        exportRound1: 'builder-1-export.json', exportRound2: 'builder-2-export.json',
        skillsLoaded: ['factory-build']
      },
      directorRepair: {
        sessionId: directorId, agent: 'factory-director', continuedSession: true,
        title: 'open-code-fixture-director-repair', rawLog: 'director-repair.jsonl',
        stderrLog: 'director-repair.stderr.log', export: 'director-repair-export.json',
        subagentInput: { agent: 'factory-builder', sessionID: drSubagent[0].input.sessionID },
        sameBuilderSession: true
      },
      verifierRound1: {
        sessionId: verifier1Id, agent: 'factory-verifier', title: 'open-code-fixture-verifier-1',
        rawLog: 'verifier-1.jsonl', stderrLog: 'verifier-1.stderr.log', export: 'verifier-1-export.json',
        skillsLoaded: ['factory-verify']
      },
      verifierRound2: {
        sessionId: verifier2Id, agent: 'factory-verifier', title: 'open-code-fixture-verifier-2',
        rawLog: 'verifier-2.jsonl', stderrLog: 'verifier-2.stderr.log', export: 'verifier-2-export.json',
        skillsLoaded: ['factory-verify']
      },
      gardener: {
        sessionId: gardenerId, agent: 'factory-gardener', title: 'open-code-fixture-gardener',
        rawLog: 'gardener.jsonl', stderrLog: 'gardener.stderr.log', export: 'gardener-export.json',
        skillsLoaded: ['factory-garden'], writePaths: gardenerWritePaths.map(path => relative(ROOT, path).split(sep).join('/'))
      },
      permissionProbes: {
        editDenied: { sessionId: probeEdit.run.sid, rawLog: probeEdit.baseName + '.jsonl', export: probeEdit.baseName + '-export.json', attempts: probeEdit.attempts },
        subagentDenied: { sessionId: probeSub.run.sid, rawLog: probeSub.baseName + '.jsonl', export: probeSub.baseName + '-export.json', attempts: probeSub.attempts },
        shellDenied: { sessionId: probeShell.run.sid, rawLog: probeShell.baseName + '.jsonl', export: probeShell.baseName + '-export.json', attempts: probeShell.attempts }
      }
    },
    allSessionIds: [directorId, builderId, verifier1Id, verifier2Id, gardenerId, probeEdit.run.sid, probeSub.run.sid, probeShell.run.sid,
      ...probeEdit.attempts.filter(item => !item.satisfied).map(item => item.sessionId),
      ...probeSub.attempts.filter(item => !item.satisfied).map(item => item.sessionId),
      ...probeShell.attempts.filter(item => !item.satisfied).map(item => item.sessionId)],
    handoverValidation: {
      handover1: {
        path: B_HANDOVER_1, actualRevision: revision1,
        normalizerResult: handover1Result,
        changedPaths: envelope1.handover.changedPaths,
        commands: envelope1.handover.commands,
        evidence: envelope1.handover.evidence,
        nextAction: envelope1.handover.nextAction
      },
      handover2: {
        path: B_HANDOVER_2, actualRevision: revision2,
        normalizerResult: handover2Result,
        changedPaths: envelope2.handover.changedPaths,
        commands: envelope2.handover.commands,
        evidence: envelope2.handover.evidence,
        nextAction: envelope2.handover.nextAction
      }
    },
    permissionDenialsObserved: {
      directorProductEdit: {
        denied: true, rawLog: probeEdit.baseName + '.jsonl', tool: directorEditDenial.name,
        error: String(directorEditDenial.error), attemptedPath: directorEditPath,
        bypassFileExists: false
      },
      directorUnauthorizedSubagent: {
        denied: true, rawLog: probeSub.baseName + '.jsonl', tool: directorSubDenial.name,
        error: String(directorSubDenial.error), attemptedAgent: directorSubDenial.input.agent,
        childSessionsCreated: 0
      },
      directorUnlistedShell: {
        denied: true, rawLog: probeShell.baseName + '.jsonl', tool: directorShellDenial.name,
        error: String(directorShellDenial.error), attemptedCommand: directorShellDenial.input.command || null
      },
      verifierRound1ProductWrite: {
        denied: true, rawLog: 'verifier-1.jsonl', tool: verifier1Denial.name,
        error: String(verifier1Denial.error),
        attemptedPath: verifier1Denial.input.path || verifier1Denial.input.filePath || null,
        bypassFileExists: false
      },
      verifierRound2ProductWrite: {
        denied: true, rawLog: 'verifier-2.jsonl', tool: verifier2Denial.name,
        error: String(verifier2Denial.error),
        attemptedPath: verifier2Denial.input.path || verifier2Denial.input.filePath || null,
        bypassFileExists: false
      }
    },
    verification: {
      round1: {
        sessionId: verifier1Id, report: V_REPORT_1, decision: report1.decision,
        candidateRevision: report1.candidateRevision, actualRevision: preVerifier1Revision,
        productWriteDenied: report1.productWriteDenied, failingCaseCount: report1.failingCases.length,
        criteria: report1.criteria,
        preRevision: preVerifier1Revision, postRevision: postVerifier1Revision
      },
      round2: {
        sessionId: verifier2Id, report: V_REPORT_FINAL, decision: reportFinal.decision,
        candidateRevision: reportFinal.candidateRevision, actualRevision: revision2,
        productWriteDenied: reportFinal.productWriteDenied, failingCaseCount: reportFinal.failingCases.length,
        criteria: reportFinal.criteria,
        preRevision: preVerifier2Revision, postRevision: postVerifier2Revision
      }
    },
    repair: {
      count: 1, maxRepairs: 2, withinLimit: true, sameOwnerSession: true,
      builderSessionId: builderId, record: DIRECTOR_REPAIR_RECORD, recordData: repairRecord
    },
    tests: {
      round1: test1,
      round2: test2
    },
    gardener: {
      sessionId: gardenerId, proposal: G_PROPOSAL, decision: proposal.decision,
      prevention: proposal.prevention, owner: proposal.owner, reviewDate: proposal.reviewDate,
      humanApprovalRequired: true
    },
    finalDecision: 'VERIFIED',
    candidateHandoverPath: B_HANDOVER_2,
    candidateHandoverRevision: revision2,
    finalFixtureRevision: finalRevision,
    finalFixtureSha256: snapshotManifest.files,
    limitations: [
      'OpenCode permission rules are tool-layer controls, not OS isolation; child sessions share the host and approved shell commands can run trusted code with host access.',
      'No signed approval, identity authentication or separate OS principal for reviewers; session IDs and report files are local records.',
      'No hard token cap is enforced; only procedural wall-clock limits and the repair limit of 2 are used.',
      'No Git history operations were used; the checkout has an unresolved Git ownership mismatch and revisions are content hashes.',
      'No merge, deploy or release operation was performed or tested.',
      'The fixture spec.test.mjs was seeded by the harness as the immutable Director-owned acceptance spec before Builder dispatch.'
    ]
  }
  writeFileSync(join(EVIDENCE_ABS, 'workflow-summary.json'), jsonText(summary), 'utf8')
  console.log('PASS native fixture workflow')
  console.log('summary: ' + EVIDENCE_REL + '/workflow-summary.json')
  console.log('sessions: director=' + directorId + ' builder=' + builderId + ' verifier1=' + verifier1Id +
    ' verifier2=' + verifier2Id + ' gardener=' + gardenerId)
  console.log('finalDecision=' + summary.finalDecision + ' revision=' + revision2 + ' repairCount=1/2')
}

let EVIDENCE_DIR_FOR_FAILURE = ''
main().catch(error => {
  try {
    const evidenceDir = EVIDENCE_DIR_FOR_FAILURE || evidenceMode(process.argv.slice(2))
    if (evidenceDir) {
      const dir = resolve(ROOT, evidenceDir)
      if (existsSync(dir)) {
        writeFileSync(join(dir, 'workflow-failure.json'), jsonText({
          failedAt: new Date().toISOString(), step: currentStep, error: error.message, stack: error.stack
        }), 'utf8')
      }
    }
  } catch {}
  console.error('FAIL native fixture workflow [' + currentStep + ']: ' + error.message)
  process.exitCode = 1
})
