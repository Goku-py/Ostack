import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { startMeasurement } from '../../tools/v02/telemetry.mjs'

const targets = ['pilots/v03-interval-factory/interval.mjs', 'pilots/v03-interval-control/interval.mjs']
const target = process.argv[2]
if (!targets.includes(target)) throw Error('Expected an approved comparison target')
const cases = [
  ['[]', '[]\n'], ['[[3,4],[1,2],[2,3]]', '[[1,4]]\n'],
  ['[[5,9],[1,7],[2,3]]', '[[1,9]]\n'], ['[[4,4],[1,1]]', '[[1,1],[4,4]]\n'],
  ['[[-4,-2],[-2,0],[3,6]]', '[[-4,0],[3,6]]\n'],
  ['[[1,2],[3,4]]', '[[1,2],[3,4]]\n'], ['[[2,2],[2,2]]', '[[2,2]]\n'],
  ['[[0,9007199254740991]]', '[[0,9007199254740991]]\n'],
  ['', null], ['{', null], ['null', null], ['{}', null], ['[1,2]', null],
  ['[[2,1]]', null], ['[[1]]', null], ['[[1,2,3]]', null],
  ['[[1,1.5]]', null], ['[[0,9007199254740992]]', null], ['[["1",2]]', null], ['[null]', null]
]
const finish = startMeasurement()
const results = cases.map(([input, expected]) => {
  const r = spawnSync(process.execPath, [target], {input, encoding:'utf8', timeout:3000, maxBuffer:4096})
  const pass = !r.error && (expected === null
    ? Number.isInteger(r.status) && r.status > 0 && r.stdout === '' && !!r.stderr.trim()
    : r.status === 0 && r.stdout === expected && r.stderr === '')
  return {input, expected, status:r.status, stdout:r.stdout, stderr:r.stderr, error:r.error?.code??null, pass}
})
const sha = p => createHash('sha256').update(readFileSync(p)).digest('hex')
const failures = results.filter(r => !r.pass).length
console.log(JSON.stringify({target, productHash:sha(target), harnessHash:sha(new URL(import.meta.url)),
  timing:finish(), total:results.length, failures, results}, null, 2))
if (failures) process.exitCode = 1
