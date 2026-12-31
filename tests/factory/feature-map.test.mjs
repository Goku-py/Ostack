import test from 'node:test'
import assert from 'node:assert/strict'
import { featureMapDigest, validateFeatureVerification } from '../../core/verification/feature-map.mjs'

function fixture() {
  const revision = 'a'.repeat(64)
  const map = {
    version: 1, taskId: 'save-record', revision,
    features: [{
      id: 'save', description: 'Save a record',
      checks: ['success', 'error', 'persistence', 'accessibility'].map(kind => ({
        id: 'save-' + kind, kind, expected: 'Check ' + kind
      })),
      notApplicable: {}
    }]
  }
  const context = { taskId: map.taskId, revision, mapDigest: featureMapDigest(map),
    builder: 'builder-1', verifier: 'verifier-2' }
  const report = {
    taskId: map.taskId, revision, mapDigest: context.mapDigest, verifier: context.verifier,
    results: map.features[0].checks.map(c => ({
      featureId: 'save', checkId: c.id, status: 'PASS', evidence: ['evidence/' + c.id]
    }))
  }
  return { map, context, report }
}

test('accepts complete revision-bound independent results; digest sorts object keys', () => {
  const { map, context, report } = fixture()
  assert.equal(featureMapDigest(Object.fromEntries(Object.entries(map).reverse())), context.mapDigest)
  assert.deepEqual(validateFeatureVerification(map, report, context), { ok: true, features: 1, checks: 4 })
})

test('rejects stale revisions, wrong task, changed maps and self-review', () => {
  for (const change of [
    f => { f.context.revision = 'b'.repeat(64) },
    f => { f.context.taskId = 'other' },
    f => { f.report.revision = 'b'.repeat(64) },
    f => { f.report.mapDigest = 'b'.repeat(64) },
    f => { f.map.features[0].checks[0].expected = 'different' },
    f => { f.context.verifier = f.context.builder },
    f => { f.report.verifier = 'someone-else' }
  ]) {
    const f = fixture()
    change(f)
    assert.equal(validateFeatureVerification(f.map, f.report, f.context).ok, false)
  }
})

test('rejects missing, duplicate, unknown and mismatched results', () => {
  for (const change of [
    r => r.results.pop(),
    r => r.results.push(structuredClone(r.results[0])),
    r => { r.results[0].checkId = 'unknown' },
    r => { r.results[0].featureId = 'wrong' },
    r => { r.results[0].evidence = [] },
    r => { r.results[0].evidence = [''] },
    r => { r.results[0].status = 'UNKNOWN' }
  ]) {
    const f = fixture()
    change(f.report)
    assert.equal(validateFeatureVerification(f.map, f.report, f.context).ok, false)
  }
})

test('failed, blocked and skipped checks cannot become a pass', () => {
  for (const status of ['FAIL', 'BLOCKED', 'SKIPPED']) {
    const f = fixture()
    f.report.results[0] = { ...f.report.results[0], status, reason: 'Observed limitation', evidence: [] }
    const result = validateFeatureVerification(f.map, f.report, f.context)
    assert.equal(result.ok, false)
    assert.deepEqual(result.unsuccessful, [{ checkId: 'save-success', status }])
  }
})

test('requires explicit applicability and globally unique check IDs', () => {
  for (const change of [
    m => m.features.push(structuredClone(m.features[0])),
    m => { m.features[0].checks[1].id = m.features[0].checks[0].id },
    m => { m.features[0].checks.pop() },
    m => { m.features[0].notApplicable.error = 'Not needed' },
    m => { m.features[0].checks.shift() },
    m => { m.features[0].notApplicable.persistence = '' }
  ]) {
    const f = fixture()
    change(f.map)
    f.context.mapDigest = featureMapDigest(f.map)
    f.report.mapDigest = f.context.mapDigest
    assert.equal(validateFeatureVerification(f.map, f.report, f.context).ok, false)
  }
})

test('allows a reasoned non-applicable case without a fabricated result', () => {
  const f = fixture()
  f.map.features[0].checks = f.map.features[0].checks.filter(c => c.kind !== 'persistence')
  f.map.features[0].notApplicable.persistence = 'Read-only calculation has no stored state.'
  f.report.results = f.report.results.filter(r => r.checkId !== 'save-persistence')
  f.context.mapDigest = f.report.mapDigest = featureMapDigest(f.map)
  assert.equal(validateFeatureVerification(f.map, f.report, f.context).ok, true)
})
