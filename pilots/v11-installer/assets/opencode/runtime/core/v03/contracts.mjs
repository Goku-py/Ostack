const fail = error => ({ok:false,error})
const string = s => typeof s === 'string' && s.trim().length > 0
const hash = s => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s)
const strings = a => Array.isArray(a) && a.every(string) && new Set(a).size === a.length
const inside = (p,r) => p === r || p.startsWith(r + '/')
function pathKey(p) {
  if (!string(p) || !p.split('/').every(s => /^[a-z0-9_. -]+$/i.test(s) &&
      !/[. ]$/.test(s) && !/^(con|prn|aux|nul|com[0-9]|lpt[0-9]) *(?:\.|$)/i.test(s))) return null
  return p.toLowerCase()
}
export function validatePlan(input) {
  if (!input || !Array.isArray(input.tasks) || !strings(input.completed ?? [])) return fail('invalid plan')
  const tasks = input.tasks, completed = input.completed ?? [], byId = new Map(), paths = []
  for (const t of tasks) {
    if (!t || !string(t.id) || byId.has(t.id) || !strings(t.dependsOn) ||
        !strings(t.paths) || !t.paths.length) return fail('invalid or duplicate task')
    byId.set(t.id,t)
    for (const p of t.paths) {
      const k = pathKey(p)
      if (!k || paths.some(q => inside(k,q) || inside(q,k))) return fail('unsafe or overlapping paths')
      paths.push(k)
    }
  }
  if (completed.some(id => !byId.has(id))) return fail('unknown completion')
  if (tasks.some(t => t.dependsOn.some(id => !byId.has(id)))) return fail('missing dependency')
  const order = [], done = new Set()
  while (order.length < tasks.length) {
    const ready = tasks.filter(t => !done.has(t.id) && t.dependsOn.every(id => done.has(id)))
      .sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
    if (!ready.length) return fail('dependency cycle')
    const id = ready[0].id
    order.push(id)
    done.add(id)
  }
  if (completed.some(id => !byId.get(id).dependsOn.every(dep => completed.includes(dep))))
    return fail('completion lacks prerequisites')
  return {ok:true,order,completed:[...completed]}
}
export function canDispatch(plan,id) {
  const v = validatePlan(plan)
  if (!v.ok) return v
  const task = plan.tasks.find(t => t.id === id)
  if (!task || v.completed.includes(id)) return fail('unknown or completed task')
  return task.dependsOn.every(d => v.completed.includes(d)) ? {ok:true} : fail('prerequisites incomplete')
}
export function validateHandover(h,context) {
  if (!h || !context || !hash(h.revision) || !['taskId','actor','revision'].every(k => string(h[k]) && h[k] === context[k]) ||
      !string(h.nextAction) || !['commands','evidence','dependencies','changedPaths'].every(k => strings(h[k])) ||
      !h.commands.length || !h.evidence.length || !strings(context.paths) || !strings(context.dependencies))
    return fail('invalid handover')
  if (h.dependencies.length !== context.dependencies.length || h.dependencies.some(d => !context.dependencies.includes(d)))
    return fail('dependency mismatch')
  const roots = context.paths.map(pathKey)
  if (roots.some(p => !p) || h.changedPaths.some(p => {
    const k = pathKey(p)
    return !k || !roots.some(r => inside(k,r))
  })) return fail('changed path outside scope')
  return {ok:true}
}
const transitions = {
  PROPOSED:['APPROVED'], APPROVED:['BUILDING'], BUILDING:['CHECKING'],
  CHECKING:['CHECKED'], CHECKED:['VERIFYING','REPAIR_REQUIRED'], VERIFYING:['VERIFIED','REPAIR_REQUIRED'], REPAIR_REQUIRED:['BUILDING'],
  VERIFIED:['READY_FOR_REVIEW'], READY_FOR_REVIEW:['ACCEPTED'], ACCEPTED:['OBSERVED'], OBSERVED:['LEARNING_COMPLETE']
}
// Decisions only validate supplied facts. Authority and actual execution remain external.
export function evaluateTransition({from,to,revision,verifiedRevision,attempts=0,maxRetries=2} = {}) {
  if (!Number.isSafeInteger(attempts) || attempts < 0 || !Number.isSafeInteger(maxRetries) ||
      maxRetries < 0 || maxRetries > 2 || attempts > maxRetries) return fail('invalid repair budget')
  if (!Object.hasOwn(transitions,from) || !transitions[from].includes(to)) return fail('invalid transition')
  if (['VERIFIED','READY_FOR_REVIEW','ACCEPTED'].includes(to) &&
      (!hash(revision) || !hash(verifiedRevision) || revision !== verifiedRevision)) return fail('stale verification')
  if (from === 'REPAIR_REQUIRED' && to === 'BUILDING') {
    if (attempts >= maxRetries) return {ok:false,status:'BLOCKED',error:'repair budget exhausted'}
    return {ok:true,attempts:attempts+1}
  }
  if (to === 'REPAIR_REQUIRED' && attempts >= maxRetries) return {ok:false,status:'BLOCKED',error:'repair budget exhausted'}
  return {ok:true,attempts}
}



