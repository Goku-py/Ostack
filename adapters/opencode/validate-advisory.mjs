// Validate actual director-supplied specialist/verification records.
// Like the portable plan validator, this is a record check, not authentication.
import { readFileSync, realpathSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { normalizeAdvisory, normalizeDecision } from './normalize.mjs'

const record = value => value && typeof value === 'object' && !Array.isArray(value)
const fail = error => ({ok:false,error})

export function validateTeamRecords(input) {
  if (!record(input) || !Array.isArray(input.records) || !input.records.length)
    return fail('nonempty records required')
  for (const [index, item] of input.records.entries()) {
    if (!record(item) || !record(item.envelope) || !record(item.context))
      return fail(`invalid record ${index}`)
    const {envelope, context} = item
    let result
    if (Object.hasOwn(envelope, 'advisory')) result = normalizeAdvisory(envelope, context)
    else if (envelope.decision?.from === 'VERIFYING' && envelope.decision?.to === 'VERIFIED')
      result = normalizeDecision(envelope, context)
    else return fail(`record ${index}: expected advisory or final verification decision`)
    if (!result.ok) return fail(`record ${index}: ${result.error}`)
  }
  return {ok:true,count:input.records.length}
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const root = realpathSync(resolve(dirname(fileURLToPath(import.meta.url)), '../..'))
    const cwd = realpathSync(process.cwd())
    const parts = relative(root, cwd).split(sep)
    if (process.argv.length !== 2 || parts.length !== 4 || parts[0] !== 'evidence' ||
        parts[1] !== 'observations' || !/^[a-zA-Z0-9_-]+$/.test(parts[2]) || parts[3] !== 'director')
      throw new Error('run without arguments from evidence/observations/<run>/director')
    const file = join(cwd, 'team-records.json')
    if (realpathSync(file) !== file || !statSync(file).isFile())
      throw new Error('team-records.json must be a regular local file')
    const result = validateTeamRecords(JSON.parse(readFileSync(file, 'utf8')))
    if (!result.ok) throw new Error(result.error)
    console.log(JSON.stringify(result))
  } catch (error) {
    console.error(JSON.stringify(fail(error.message)))
    process.exitCode = 1
  }
}
