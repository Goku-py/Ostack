// Project-local black-box checks. All cases run even after a failure.
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const target = process.argv[2]
if (!['pilots/duration-cli', 'pilots/comparator'].includes(target)) throw Error('Expected a pilot directory')
const entry = target + '/duration.mjs'
const hash = path => createHash('sha256').update(readFileSync(path)).digest('hex')
const valid = [0, 9, 59, 60, 61, 3599, 3600, 3601, 3661, 86400, 360000, Number.MAX_SAFE_INTEGER]
const invalid = [[], [''], ['01'], ['+2'], ['-2'], ['3.5'], [' 1'], ['1e2'], ['foo'], ['1', '2'], ['9007199254740992']]
function run(args, expected) {
  const {status, stdout, stderr, error} = spawnSync(process.execPath, [entry, ...args], {
    encoding: 'utf8', timeout: 3000, maxBuffer: 4096
  })
  const pass = !error && (expected === null
    ? Number.isInteger(status) && status > 0 && stdout === '' && !!stderr.trim()
    : status === 0 && stdout === expected && stderr === '')
  return {args, expected, status, stdout, stderr, error: error?.code, pass}
}
const results = valid.map(value => {
  // Independent oracle using exact integer arithmetic.
  const seconds = BigInt(value)
  const fields = [seconds / 3600n, seconds / 60n % 60n, seconds % 60n]
  return run([String(value)], fields.map(field => String(field).padStart(2, '0')).join(':') + '\n')
}).concat(invalid.map(args => run(args, null)))
const failures = results.filter(r => !r.pass).length
console.log(JSON.stringify({target, product: hash(entry), harness: hash(new URL(import.meta.url)),
  node: process.version, time: new Date(), total: results.length, failures, results}, null, 2))
if (failures) process.exitCode = 1
