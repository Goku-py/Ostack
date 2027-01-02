import test from 'node:test'
import assert from 'node:assert/strict'
import { contentHash, snapshotRevision } from '../../core/integration/queue.mjs'
import { simulateBatchQueue } from '../../core/integration/batch.mjs'

const base = { a: 'off', b: 'off', c: 'off' }
const proposal = (id, path = id, content = 'on', before = 'off') => ({
  id, baseRevision: snapshotRevision(base),
  changes: [{ path, content, before: before === null ? null : contentHash(before) }]
})
const pass = (_, revision) => ({ status: 'PASS', revision })

test('checks up to three changes together without changing the original input', () => {
  const proposals = ['a', 'b', 'c'].map(id => proposal(id))
  const result = simulateBatchQueue(base, proposals, pass)
  assert.deepEqual(result.results.map(x => x.status), ['ACCEPTED', 'ACCEPTED', 'ACCEPTED'])
  assert.deepEqual(result.files, { a: 'on', b: 'on', c: 'on' })
  assert.deepEqual(base, { a: 'off', b: 'off', c: 'off' })
  assert.equal(result.revision, snapshotRevision(result.files))
  assert.deepEqual(result.checks.map(x => x.kind), ['baseline', 'batch'])
  assert.deepEqual(result.checks[1].ids, ['a', 'b', 'c'])
})

test('splits a failing batch and rechecks the right side against accepted changes', () => {
  const verify = (files, revision) => ({ revision,
    status: files.a === 'on' && files.c === 'on' ? 'FAIL' : 'PASS' })
  const result = simulateBatchQueue(base, ['a', 'b', 'c'].map(id => proposal(id)), verify)
  assert.deepEqual(result.results.map(x => x.status), ['ACCEPTED', 'ACCEPTED', 'REJECTED'])
  assert.equal(result.files.c, 'off')
  assert.ok(result.checks.some(x => x.status === 'FAIL' && x.ids.length === 3))
  assert.ok(result.checks.some(x => x.status === 'FAIL' && x.ids.length === 1))
})

test('a broken candidate does not prevent independent later changes from landing in simulation', () => {
  const verify = (files, revision) => ({ revision, status: files.b === 'bad' ? 'FAIL' : 'PASS' })
  const result = simulateBatchQueue(base, [proposal('a'), proposal('b', 'b', 'bad'), proposal('c')], verify)
  assert.deepEqual(result.results.map(x => x.status), ['ACCEPTED', 'REJECTED', 'ACCEPTED'])
  assert.deepEqual(result.files, { a: 'on', b: 'off', c: 'on' })
})

test('rejects stale, conflicting, unsafe, duplicate and ineffective proposals', () => {
  const proposals = [proposal('a'), proposal('other', 'a', 'different'), proposal('a'),
    { ...proposal('stale'), baseRevision: 'old' }, proposal('escape', '../x', 'x', null),
    proposal('noop', 'b', 'off')]
  const result = simulateBatchQueue(base, proposals, pass)
  assert.deepEqual(result.results.map(x => x.status),
    ['ACCEPTED', 'REJECTED', 'REJECTED', 'REJECTED', 'REJECTED', 'REJECTED'])
  assert.equal(result.files.a, 'on')
  assert.equal(result.files.b, 'off')
  assert.ok(result.results.slice(1).every(x => x.reason))
})

test('rejects invalid batch sizes and a failing baseline', () => {
  for (const batchSize of [0, 4, -1, 1.5, '3'])
    assert.throws(() => simulateBatchQueue(base, [], pass, { batchSize }))
  assert.throws(() => simulateBatchQueue(base, [], () => ({ status: 'FAIL' })), /baseline/)
  assert.throws(() => simulateBatchQueue(base, [], async (_, revision) => ({ status: 'PASS', revision })), /baseline/)
})

test('stale, throwing or asynchronous candidate verification never accepts a change', () => {
  for (const bad of [() => ({ status: 'PASS', revision: 'stale' }),
    () => { throw new Error('unavailable') }, async (_, revision) => ({ status: 'PASS', revision })]) {
    let calls = 0
    const result = simulateBatchQueue(base, [proposal('a')], (files, revision) =>
      ++calls === 1 ? pass(files, revision) : bad(files, revision))
    assert.equal(result.results[0].status, 'REJECTED')
    assert.equal(result.revision, result.baseRevision)
  }
})

test('rejects nonportable paths and changes to protected files while retaining read-only context', () => {
  const context = { 'AGENTS.md': 'rules', 'tests/a.test.ts': 'test', 'src/File.ts': 'old' }
  const change = path => ({ id: path, baseRevision: snapshotRevision(context),
    changes: [{ path, before: null, content: 'new' }] })
  const paths = ['src/file.ts', 'src/File.ts.', 'src/CON.txt', 'src/aux.txt', 'src/a ',
    '.git/config', 'tests/new.test.ts', 'AGENTS.md', 'src/File.ts/child']
  const result = simulateBatchQueue(context, paths.map(change), pass)
  assert.ok(result.results.every(x => x.status === 'REJECTED'))
  const valid = { id: 'valid', baseRevision: snapshotRevision(context),
    changes: [{ path: 'src/File.ts', before: contentHash('old'), content: 'new' }] }
  assert.equal(simulateBatchQueue(context, [valid], pass).results[0].status, 'ACCEPTED')
  assert.throws(() => simulateBatchQueue({ 'src/A': '1', 'src/a': '2' }, [], pass))
  assert.throws(() => simulateBatchQueue({ '.git/config': 'x' }, [], pass))
})

test('rechecks collisions introduced by different proposals', () => {
  const empty = {}
  const add = (id, path) => ({ id, baseRevision: snapshotRevision(empty),
    changes: [{ path, before: null, content: 'value' }] })
  const result = simulateBatchQueue(empty, [add('a', 'src/File.ts'), add('b', 'src/file.ts'),
    add('c', 'src/File.ts/child')], pass)
  assert.deepEqual(result.results.map(x => x.status), ['ACCEPTED', 'REJECTED', 'REJECTED'])
})
