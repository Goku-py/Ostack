// Project-root-aware dispatch plan validator for installed OpenCode runtimes.
// Checks run from <project>/evidence/observations/<run>/director outside the shared runtime root.
import { readFileSync, realpathSync, statSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readyTasks, validateDispatchPlan } from '../delegation/contract.mjs'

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
  const file = join(cwd, 'dispatch-plan.json')
  if (realpathSync(file) !== file || !statSync(file).isFile())
    throw new Error('dispatch-plan.json must be a regular local file')
  const { plan, approved, running = [] } = JSON.parse(readFileSync(file, 'utf8'))
  const validation = validateDispatchPlan(plan, approved)
  if (!validation.ok) throw new Error(validation.error)
  const readiness = readyTasks(plan, approved, running)
  if (!readiness.ok) throw new Error(readiness.error)
  console.log(JSON.stringify({ ok: true, order: validation.order, ready: readiness.tasks }))
} catch (error) {
  console.error(JSON.stringify({ ok: false, error: error.message }))
  process.exitCode = 1
}
