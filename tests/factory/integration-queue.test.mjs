import test from 'node:test'
import assert from 'node:assert/strict'
import { contentHash, snapshotRevision, simulateQueue } from '../../core/integration/queue.mjs'

const base = { 'config/a': 'off', 'config/b': 'off' }
const pass = (_, revision) => ({ status: 'PASS', revision })
const candidate = (id, changes, root = base) => ({ id, baseRevision: snapshotRevision(root), changes })
const edit = (path, content, before = 'off') => ({ path, content, before: before === null ? null : contentHash(before) })

test('queue checks each combined candidate against the latest accepted snapshot', () => {
  const verify = (files, revision) => ({
    status: files['config/a'] === 'on' && files['config/b'] === 'on' ? 'FAIL' : 'PASS', revision
  })
  const a = candidate('a', [edit('config/a', 'on')])
  const b = candidate('b', [edit('config/b', 'on')])
  assert.equal(simulateQueue(base, [b], verify).results[0].status, 'ACCEPTED')
  const result = simulateQueue(base, [a, b], verify)
  assert.deepEqual(result.results.map(r => r.status), ['ACCEPTED', 'REJECTED'])
  assert.equal(result.results[1].reason, 'combined verification failed')
  assert.equal(result.files['config/b'], 'off')
  assert.equal(base['config/a'], 'off')
})

test('rejects stale bases, conflicting preimages and duplicate candidates', () => {
  const a = candidate('a', [edit('config/a', 'on')])
  const b = candidate('b', [edit('config/a', 'other')])
  const stale = { ...b, id: 'stale', baseRevision: 'old' }
  const result = simulateQueue(base, [a, b, a, stale], pass)
  assert.deepEqual(result.results.map(r => r.status), ['ACCEPTED', 'REJECTED', 'REJECTED', 'REJECTED'])
  assert.equal(result.results[1].reason, 'preimage mismatch')
  assert.equal(result.results[3].reason, 'stale base')
})

test('rejects unsafe paths, duplicate paths and stale verification', () => {
  for (const path of ['../escape', '/absolute', 'C:/file', 'a\\b', 'a//b']) {
    const result = simulateQueue(base, [candidate('x', [edit(path, 'x', null)])], pass)
    assert.equal(result.results[0].status, 'REJECTED', path)
  }
  assert.equal(simulateQueue(base, [candidate('x', [edit('config/a', 'on'), edit('config/a', 'off')])], pass).results[0].status, 'REJECTED')
  let calls = 0
  const result = simulateQueue(base, [candidate('x', [edit('config/a', 'on')])],
    (_, revision) => ({ status: 'PASS', revision: ++calls === 1 ? revision : 'stale' }))
  assert.equal(result.results[0].status, 'REJECTED')
})

test('requires a passing baseline and handles deletions and verifier exceptions', () => {
  assert.throws(() => simulateQueue(base, [], () => ({ status: 'FAIL' })), /baseline/)
  const result = simulateQueue(base, [candidate('delete', [edit('config/a', null)])], pass)
  assert.equal(Object.hasOwn(result.files, 'config/a'), false)
  let calls = 0
  assert.equal(simulateQueue(base, [candidate('x', [edit('config/a', 'on')])], (_, revision) => {
    if (++calls > 1) throw new Error('unavailable')
    return { status: 'PASS', revision }
  }).results[0].status, 'REJECTED')
})

test('rejects changes that do not alter the candidate revision', () => {
  const same = candidate('same', [edit('config/a', 'off')])
  const absent = candidate('absent', [edit('config/missing', null, null)])
  const result = simulateQueue(base, [same, absent], pass)
  assert.deepEqual(result.results.map(r => r.reason), ['no effective change', 'no effective change'])
  assert.equal(result.revision, result.baseRevision)
})
