// Portable pre-dispatch validation. This does not spawn agents or authenticate authority.
import { validatePlan } from '../core/v03/contracts.mjs'

const fail = error => ({ ok: false, error })
const text = value => typeof value === 'string' && value.trim().length > 0
const list = value => Array.isArray(value) && value.every(text) && new Set(value).size === value.length
const positive = value => Number.isSafeInteger(value) && value > 0
const optionalLimit = value => value == null || positive(value)
const path = value => text(value) && value.split('/').every(part =>
  /^[a-z0-9_. -]+$/i.test(part) && !/[. ]$/.test(part) &&
  !/^(con|prn|aux|nul|com[0-9]|lpt[0-9]) *(?:\.|$)/i.test(part))
const within = (value, root) => {
  const p = value.toLowerCase(), r = root.toLowerCase()
  return p === r || p.startsWith(r + '/')
}

// approved is established by the Director from actual user scope and host capabilities.
// It is a record, not an authenticated grant. Only the Director dispatches.
export function validateDispatchPlan(plan, approved) {
  if (!approved || !list(approved.writeRoots) || !approved.writeRoots.every(path) ||
      !list(approved.tools) || !optionalLimit(approved.maxConcurrent) ||
      !optionalLimit(approved.maxDispatches) || !text(approved.director) ||
      !approved.roleTools || !['builder', 'verifier', 'gardener'].every(role =>
        list(approved.roleTools[role]) && approved.roleTools[role].every(t => approved.tools.includes(t))))
    return fail('invalid approved scope or limits')
  if (!plan || !Array.isArray(plan.tasks) || !plan.tasks.length ||
      plan.tasks.length > (approved.maxDispatches ?? Infinity) || !list(plan.completed ?? []))
    return fail('invalid task list or dispatch budget exceeded')
  const ids = new Set(), owners = new Set(), writers = []
  for (const task of plan.tasks) {
    if (!task || !text(task.id) || !/^[a-zA-Z0-9_-]{1,80}$/.test(task.id) || ids.has(task.id) ||
        !text(task.actor) || task.actor === approved.director || owners.has(task.actor) ||
        !['builder', 'verifier', 'gardener'].includes(task.role) || !text(task.specialty) ||
        !text(task.objective) || !list(task.dependsOn) || !list(task.writePaths) ||
        !list(task.tools) || !task.tools.length || !task.tools.every(t => approved.roleTools[task.role].includes(t)) ||
        !list(task.criteria) || !task.criteria.length || !optionalLimit(task.seconds))
      return fail('invalid task, actor, role or scope')
    if (task.role !== 'builder' && (task.writePaths.length || task.tools.includes('edit')))
      return fail('review and proposal roles are product read-only')
    if (task.role === 'builder' && !task.writePaths.length) return fail('builder needs exclusive paths')
    if (task.writePaths.some(p => !path(p) || !approved.writeRoots.some(r => within(p, r))))
      return fail('write path outside approved scope')
    ids.add(task.id); owners.add(task.actor)
    writers.push(...task.writePaths.map(p => ({ id: task.id, path: p })))
  }
  // Reuse the existing graph validator for dependencies, including read-only tasks.
  const graph = validatePlan({
    tasks: plan.tasks.map(t => ({ id: t.id, dependsOn: t.dependsOn, paths: ['tasks/' + t.id] })),
    completed: plan.completed ?? []
  })
  if (!graph.ok) return graph
  for (let i = 0; i < writers.length; i++) for (let j = i + 1; j < writers.length; j++) {
    if (within(writers[i].path, writers[j].path) || within(writers[j].path, writers[i].path))
      return fail('overlapping writer paths; serialize in separate plans or consolidate ownership')
  }
  return { ok: true, order: graph.order }
}

export function readyTasks(plan, approved, running = []) {
  const check = validateDispatchPlan(plan, approved)
  if (!check.ok) return check
  const complete = plan.completed ?? []
  if (!list(running) || running.length > (approved.maxConcurrent ?? Infinity) ||
      running.some(id => complete.includes(id) || !plan.tasks.some(t => t.id === id &&
        t.dependsOn.every(d => complete.includes(d)))))
    return fail('invalid running tasks')
  const available = (approved.maxConcurrent ?? Infinity) - running.length
  return { ok: true, tasks: plan.tasks.filter(t => !complete.includes(t.id) &&
    !running.includes(t.id) && t.dependsOn.every(d => complete.includes(d))).slice(0, available).map(t => t.id) }
}
