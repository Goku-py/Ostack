// Validate a Director's supplied records. This does not authenticate approval or dispatch tasks.
import { readFileSync, realpathSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readyTasks, validateDispatchPlan } from './contract.mjs'

try {
  const root = realpathSync(resolve(dirname(fileURLToPath(import.meta.url)), '..'))
  const cwd = realpathSync(process.cwd())
  const parts = relative(root, cwd).split(sep)
  if (process.argv.length !== 2 || parts.length !== 4 || parts[0] !== 'evidence' ||
      parts[1] !== 'observations' || !/^[a-zA-Z0-9_-]+$/.test(parts[2]) || parts[3] !== 'director')
    throw new Error('run without arguments from evidence/observations/<run>/director')
  const file = join(cwd, 'dispatch-plan.json')
  if (realpathSync(file) !== file) throw new Error('dispatch plan must be a regular local path')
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
