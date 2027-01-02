import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { effectiveEffect, parseFrontmatter } from '../adapters/opencode/check.mjs'

const example = JSON.parse(readFileSync(new URL('./example.json', import.meta.url), 'utf8'))
const input = 'evidence/observations/test-run/director/dispatch-plan.json'

function run(t, bundle, args = [], wrongDirectory = false) {
  const root = mkdtempSync(join(tmpdir(), 'factory-dispatch-test-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  for (const path of ['delegation/validate-plan.mjs', 'delegation/contract.mjs', 'core/v03/contracts.mjs']) {
    const target = join(root, path)
    mkdirSync(dirname(target), { recursive: true })
    copyFileSync(fileURLToPath(new URL('../' + path, import.meta.url)), target)
  }
  const file = join(root, input)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, typeof bundle === 'string' ? bundle : JSON.stringify(bundle))
  return spawnSync(process.execPath, [join(root, 'delegation/validate-plan.mjs'), ...args], {
    cwd: wrongDirectory ? root : dirname(file), encoding: 'utf8'
  })
}

test('CLI returns only ready tasks for a valid plan', t => {
  const result = run(t, example)
  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(JSON.parse(result.stdout), { ok: true, order: ['api', 'ui', 'review'], ready: ['ui', 'api'] })
})

test('dependent tasks wait for completed prerequisites', t => {
  const bundle = structuredClone(example)
  bundle.plan.completed = ['ui', 'api']
  const result = run(t, bundle)
  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(JSON.parse(result.stdout).ready, ['review'])
})

test('invalid scope, unknown dependency and premature completion fail', t => {
  for (const [change, error] of [
    [b => { b.plan.tasks[0].writePaths = ['outside/file'] }, 'write path outside approved scope'],
    [b => { b.plan.tasks[0].dependsOn = ['missing'] }, 'missing dependency'],
    [b => { b.plan.completed = ['review'] }, 'completion lacks prerequisites']
  ]) {
    const bundle = structuredClone(example)
    change(bundle)
    const result = run(t, bundle)
    assert.equal(result.status, 1)
    assert.deepEqual(JSON.parse(result.stderr), { ok: false, error })
  }
})

test('malformed input and unsupported paths fail closed', t => {
  for (const [bundle, args] of [
    ['{', []], ['null', []], ['{}', []],
    [example, ['../dispatch-plan.json']], [example, ['extra']]
  ]) {
    const result = run(t, bundle, args)
    assert.equal(result.status, 1)
    assert.equal(JSON.parse(result.stderr).ok, false)
  }
  const wrongDirectory = run(t, example, [], true)
  assert.equal(wrongDirectory.status, 1)
  assert.equal(JSON.parse(wrongDirectory.stderr).ok, false)
})

test('archived Lead permits the validator command and asks for arbitrary shell', () => {
  const source = readFileSync(new URL('../adapters/opencode/legacy-agents/lead.md', import.meta.url), 'utf8')
  const permissions = parseFrontmatter(source).attributes.permissions
  const allowed = 'node ../../../../delegation/validate-plan.mjs'
  assert.equal(effectiveEffect(permissions, 'shell', allowed), 'allow')
  for (const command of ['node -e "console.log(1)"', 'node --input-type=module -e "1"',
    'node delegation/validate-plan.mjs other.json', 'node delegation/other.mjs',
    `${allowed} extra`, `${allowed} $(whoami)`, `${allowed} ` + '`whoami`',
    'node ../../../../$(whoami)/validate-plan.mjs'])
    assert.equal(effectiveEffect(permissions, 'shell', command), 'ask')
})
