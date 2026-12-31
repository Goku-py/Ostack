import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

// Fault injection is confined to a test-owned temporary copy.
const root = fileURLToPath(new URL('../', import.meta.url))
const sourcePath = 'core/integration/queue.mjs'
const testPath = 'tests/factory/integration-queue.test.mjs'
const source = readFileSync(join(root, sourcePath), 'utf8')
const tests = readFileSync(join(root, testPath), 'utf8')
const mutations = [
  ['combined verification bypass', 'if (!check(next))', 'if (false)'],
  ['preimage check bypass', 'if (change.before !== before)', 'if (false)'],
  ['stale base bypass', 'if (candidate.baseRevision !== baseRevision)', 'if (false)']
]
const temp = mkdtempSync(join(tmpdir(), 'ostack-mutations-'))
const put = (name, value) => {
  const dest = join(temp, name)
  mkdirSync(dirname(dest), { recursive: true })
  writeFileSync(dest, value)
}
const run = () => spawnSync(process.execPath, ['--test', join(temp, testPath)], {
  cwd: temp, encoding: 'utf8', timeout: 30000
})
try {
  put(testPath, tests)
  put(sourcePath, source)
  const baseline = run()
  if (baseline.status !== 0) throw new Error('baseline tests failed or could not run')
  const results = []
  for (const [name, original, replacement] of mutations) {
    if (source.split(original).length !== 2) throw new Error('mutation anchor changed: ' + name)
    put(sourcePath, source.replace(original, replacement))
    const result = run()
    if (result.error || result.status === null || result.signal) throw new Error('test execution unavailable: ' + name)
    // A test assertion must fail. A syntax/import failure is not a killed mutant.
    const killed = result.status === 1 && /ERR_ASSERTION/.test(result.stdout)
    results.push({ name, detected: killed })
  }
  console.log(JSON.stringify({ scope: 'isolated queue fault injection', baseline: 'PASS', results }, null, 2))
  if (results.some(r => !r.detected)) process.exitCode = 1
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
} finally {
  rmSync(temp, { recursive: true, force: true })
}
