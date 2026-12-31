// Project-root-aware advisory/verification record validator for installed OpenCode runtimes.
// Checks run from <project>/evidence/observations/<run>/director outside the shared runtime root.
import { readFileSync, realpathSync, statSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { validateTeamRecords } from '../adapters/opencode/validate-advisory.mjs'

const fail = error => ({ ok: false, error })
const norm = p => (process.platform === 'win32' ? p.toLowerCase() : p)

try {
  if (process.argv.length !== 2)
    throw new Error('run without arguments from evidence/observations/<run>/director')
  const runtimeRoot = realpathSync(resolve(dirname(fileURLToPath(import.meta.url)), '..'))
  const cwd = realpathSync(process.cwd())
  const rel = relative(norm(runtimeRoot), norm(cwd))
  if (rel === '' || (!rel.startsWith('..') && !isAbsolute(rel)))
    throw new Error('cannot run from inside the shared OpenCode runtime root')
  const parts = cwd.split(sep).filter(Boolean).slice(-4)
  if (parts.length !== 4 || parts[0] !== 'evidence' || parts[1] !== 'observations' ||
      !/^[a-zA-Z0-9_-]+$/.test(parts[2]) || parts[3] !== 'director')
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
