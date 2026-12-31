import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import { featureMapDigest, validateFeatureVerification } from '../core/verification/feature-map.mjs'
import { contentHash, snapshotRevision, simulateQueue } from '../core/integration/queue.mjs'

// Local synthetic workloads. No model, browser, network, or Git is invoked.
const revision = 'a'.repeat(64)
function reviewFixture(checks) {
  const map = { version: 1, taskId: 'fixture', revision, features: [{
    id: 'flow', description: 'Fixture flow', checks,
    notApplicable: Object.fromEntries(['error', 'persistence', 'accessibility']
      .filter(kind => !checks.some(c => c.kind === kind)).map(kind => [kind, 'Outside this fixture']))
  }] }
  const context = { taskId: 'fixture', revision, mapDigest: featureMapDigest(map), builder: 'builder', verifier: 'reviewer' }
  const report = { taskId: 'fixture', revision, mapDigest: context.mapDigest, verifier: 'reviewer',
    results: checks.map(c => ({ featureId: 'flow', checkId: c.id, status: 'PASS', evidence: ['fixture:' + c.id] })) }
  return { map, report, context }
}
function validate(fixture) {
  return validateFeatureVerification(fixture.map, fixture.report, fixture.context).ok
}
const checks = kinds => kinds.map(kind => ({ id: kind, kind, expected: 'Exercise ' + kind }))

const workloads = [
  ['functional-delivery', () => {
    const save = (store, value) => {
      if (typeof value !== 'string' || !value.trim()) return false
      store.push(value); return true
    }
    const store = []
    assert.equal(save(store, 'record'), true)
    assert.equal(save(store, ''), false)
    assert.deepEqual(JSON.parse(JSON.stringify(store)), ['record'])
    const fixture = reviewFixture(checks(['success', 'error', 'persistence']))
    assert.equal(validate(fixture), true)
    fixture.report.results.pop()
    assert.equal(validate(fixture), false)
  }],
  ['interaction-state', () => {
    // A state-machine fixture only. Real keyboard, motion and rendering need a browser.
    const transition = (state, key, reduced) => key === 'Enter' && state === 'closed'
      ? { state: 'open', focus: 'dialog', motion: reduced ? 'none' : 'open' }
      : key === 'Escape' && state === 'open'
        ? { state: 'closed', focus: 'trigger', motion: reduced ? 'none' : 'close' }
        : { state, focus: 'unchanged', motion: 'none' }
    const opened = transition('closed', 'Enter', true)
    assert.deepEqual(opened, { state: 'open', focus: 'dialog', motion: 'none' })
    assert.equal(transition(opened.state, 'Escape', false).focus, 'trigger')
    const fixture = reviewFixture(checks(['success', 'error', 'accessibility']))
    assert.equal(validate(fixture), true)
    fixture.report.revision = 'b'.repeat(64)
    assert.equal(validate(fixture), false)
  }],
  ['combined-integration', () => {
    const base = { a: 'off', b: 'off' }, baseRevision = snapshotRevision(base)
    const candidates = ['a', 'b'].map(id => ({ id, baseRevision,
      changes: [{ path: id, before: contentHash('off'), content: 'on' }] }))
    const result = simulateQueue(base, candidates, (files, revision) => ({
      revision, status: files.a === 'on' && files.b === 'on' ? 'FAIL' : 'PASS'
    }))
    assert.deepEqual(result.results.map(r => r.status), ['ACCEPTED', 'REJECTED'])
    assert.equal(result.files.b, 'off')
  }]
]

const results = workloads.map(([name, run]) => {
  const start = performance.now()
  try {
    run()
    return { name, status: 'PASS', elapsedMs: +(performance.now() - start).toFixed(3) }
  } catch (error) {
    return { name, status: 'FAIL', elapsedMs: +(performance.now() - start).toFixed(3), error: error.message }
  }
})
console.log(JSON.stringify({ scope: 'local synthetic fixtures', node: process.version,
  modelInvocations: 0, modelCost: null, peakAgentConcurrency: null,
  browserVerification: 'NOT_RUN', results }, null, 2))
if (results.some(r => r.status !== 'PASS')) process.exitCode = 1
