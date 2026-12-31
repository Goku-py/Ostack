// Read-only revision and frozen-baseline check runnable through Verifier's node --test allowance.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import { ROOT } from './check.mjs'

const historical = process.env.FACTORY_HISTORICAL_REPLAY === '1'
const RUN = 'evidence/observations/opencode-design-intelligence-20261229-01'
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const file = name => {
  assert.match(name, /^[A-Za-z0-9._/-]+$/)
  assert.ok(!name.startsWith('/') && name.split('/').every(part => part && part !== '.' && part !== '..'))
  const resolved = resolve(ROOT, name)
  assert.ok(resolved.startsWith(ROOT + sep), 'path must stay in the repository')
  return readFileSync(resolved)
}
const json = name => JSON.parse(file(name).toString('utf8'))

test('recorded round-1 manifest and handover bind the historical revision', { skip: !historical }, () => {
  assert.equal(digest(file(RUN + '/builder/candidate-manifest-round1.json')),
    '360e6473b3d6a8a00eb32192f48e61aec33bd5351ab183aaca9d16644c72c6df')
  assert.equal(digest(file(RUN + '/builder/handover-round1.json')),
    'cd6de6e29312472ee3d0687cb1a12287660b55a7f62f387bab345e20d8844b33')
  const manifest = json(RUN + '/builder/candidate-manifest-round1.json')
  const envelope = json(RUN + '/builder/handover-round1.json')
  const paths = manifest.productPaths.map(entry => entry.path)
  assert.ok(paths.length > 0)
  assert.deepEqual(paths, [...new Set(paths)].sort(), 'unique ordinal sorted paths')
  assert.match(manifest.algorithm, /TAB.*LF/)
  const lines = manifest.productPaths.map(entry => {
    assert.match(entry.sha256, /^[a-f0-9]{64}$/)
    return `${entry.path}\t${entry.sha256}\n`
  }).join('')
  const revision = digest(Buffer.from(lines, 'utf8'))
  assert.equal(revision, manifest.revision)
  assert.match(revision, /^[a-f0-9]{64}$/)
  assert.equal(envelope.runtime, 'opencode')
  assert.equal(envelope.mode, 'native')
  assert.equal(envelope.handover.taskId, 'design-mcp-impl')
  assert.equal(envelope.handover.actor, 'builder-design-mcp')
  assert.equal(envelope.handover.revision, revision)
  assert.deepEqual([...envelope.handover.changedPaths].sort(), paths)
  for (const entry of manifest.evidencePaths || [])
    assert.equal(digest(file(entry.path)), entry.sha256, entry.path)
})

test('recorded Director baseline manifest retains its original digest', { skip: !historical }, () => {
  assert.equal(digest(file(RUN + '/director/baseline-manifest.json')),
    'cb863ed6fba4d344c2aaa7dc35bd874b20b48800643769010fa9539d2563b6e9')
  const entries = json(RUN + '/director/baseline-manifest.json')
  assert.ok(entries.length > 0)
  for (const entry of entries) {
    assert.match(entry.sha256, /^[a-f0-9]{64}$/)
    assert.ok(entry.path && !entry.path.includes('..'))
  }
})
