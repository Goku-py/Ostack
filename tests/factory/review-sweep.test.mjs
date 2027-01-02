import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { planReviewSweep } from '../../core/review/sweep.mjs'

const head = 'a'.repeat(40)
const other = 'b'.repeat(40)
const observedAt = '2027-01-02T06:00:00Z'
const nowMs = Date.parse(observedAt)
const pr = (number = 1) => ({
  number, head, author: 'author', builder: 'builder', risk: 'R1', paths: ['src/view.ts'],
  mergeState: 'CLEAN', state: { head, observedAt, complete: true },
  ci: { head, observedAt, status: 'PASS', evidence: ['ci:run-1'] },
  verification: { head, observedAt, status: 'PASS', reviewer: 'reviewer', evidence: ['review:1'] },
  findings: []
})
const sweep = (...pullRequests) => planReviewSweep({ version: 1, pullRequests }, { nowMs })
const action = request => sweep(request).decisions[0].action

test('sorts current, independently reviewed requests without changing input', () => {
  const input = [pr(3), pr(1)]
  const before = structuredClone(input)
  const result = sweep(...input)
  assert.deepEqual(result.decisions.map(x => x.number), [1, 3])
  assert.ok(result.decisions.every(x => x.action === 'READY_FOR_LANDING_QUEUE'))
  assert.deepEqual(input, before)
})

test('missing, stale, future or mismatched evidence never qualifies as ready', () => {
  const changes = [
    x => { delete x.state }, x => { x.state.complete = false }, x => { x.state.head = other },
    x => { x.state.observedAt = '2027-01-02T05:29:59Z' },
    x => { x.ci.observedAt = '2027-01-02T06:00:01Z' }, x => { x.ci.head = other },
    x => { delete x.ci.evidence }, x => { delete x.verification },
    x => { x.verification.head = other }, x => { delete x.verification.reviewer },
    x => { delete x.findings }, x => { x.findings = [{ id: 'f', head: other, status: 'OPEN', severity: 'BLOCKING' }] },
    x => { x.findings = [{ id: 'f', head, status: 'RESOLVED', severity: 'UNKNOWN' }] }
  ]
  for (const change of changes) {
    const request = pr()
    change(request)
    assert.equal(action(request), 'WAIT', String(change))
  }
})

test('routes current conflicts, findings, failed checks and self-review', () => {
  let request = pr()
  request.mergeState = 'CONFLICT'
  assert.equal(action(request), 'REPAIR')
  request = pr()
  request.ci.status = 'FAIL'
  assert.equal(action(request), 'REPAIR')
  request = pr()
  request.findings = [{ id: 'F1', head, status: 'OPEN', severity: 'BLOCKING' }]
  assert.equal(action(request), 'REPAIR')
  request.findings = [{ id: 'F1', head, status: 'OPEN', severity: 'NONBLOCKING' }]
  assert.equal(action(request), 'INVESTIGATE')
  request = pr()
  request.verification.reviewer = 'BUILDER'
  assert.equal(action(request), 'HUMAN_REVIEW')
  request.verification.reviewer = 'AUTHOR'
  assert.equal(action(request), 'HUMAN_REVIEW')
})

test('escalates higher risk and common sensitive paths', () => {
  for (const risk of ['R3', 'R4', 'UNKNOWN']) {
    const request = pr()
    request.risk = risk
    assert.equal(action(request), 'HUMAN_REVIEW', risk)
  }
  for (const path of ['src/auth.ts', 'src/oauth2.ts', 'src/OAuth2Client.ts', 'src/api-key.ts',
    'src/APIKey.ts', 'src/sign-in.ts', 'src/payments.ts', '.github/workflows/ci.yml', '.env']) {
    const request = pr()
    request.paths = [path]
    assert.equal(action(request), 'HUMAN_REVIEW', path)
  }
})

test('deduplicates identical findings and rejects conflicting or malformed input', () => {
  const request = pr()
  const finding = { id: 'F1', head, status: 'RESOLVED', severity: 'NONBLOCKING' }
  request.findings = [finding, { ...finding }]
  assert.deepEqual(sweep(request).decisions[0].findingIds, ['F1'])
  request.findings[1].severity = 'BLOCKING'
  assert.throws(() => sweep(request))
  assert.throws(() => sweep(pr(), pr()))
  for (const path of ['../escape', 'C:/secret', 'src/CON.txt', 'src/a ', 'src/file.', 'src/a\\b']) {
    const invalid = pr()
    invalid.paths = [path]
    assert.throws(() => sweep(invalid), path)
  }
  const duplicate = pr()
  duplicate.paths = ['src/File.ts', 'src/file.ts']
  assert.throws(() => sweep(duplicate))
  const badDate = pr()
  badDate.ci.observedAt = '2027-02-30T06:00:00Z'
  assert.throws(() => sweep(badDate))
})

test('CLI reads a local snapshot and rejects invalid JSON', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ostack-sweep-test-'))
  try {
    const file = join(dir, 'snapshot.json')
    const cli = resolve('tools/review-sweep.mjs')
    const request = pr()
    const current = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')
    request.state.observedAt = request.ci.observedAt = request.verification.observedAt = current
    writeFileSync(file, JSON.stringify({ version: 1, pullRequests: [request] }))
    const valid = spawnSync(process.execPath, [cli, file], { encoding: 'utf8' })
    assert.equal(valid.status, 0, valid.stderr)
    assert.equal(JSON.parse(valid.stdout).decisions[0].action, 'READY_FOR_LANDING_QUEUE')
    writeFileSync(file, '{')
    const invalid = spawnSync(process.execPath, [cli, file], { encoding: 'utf8' })
    assert.notEqual(invalid.status, 0)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
