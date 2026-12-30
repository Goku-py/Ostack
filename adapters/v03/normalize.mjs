import { validateHandover, evaluateTransition } from '../../core/v03/contracts.mjs'

const text = s => typeof s === 'string' && s.trim().length > 0
const failure = error => ({ok:false,error})
const fields = ['taskId','actor','revision','commands','evidence','dependencies','changedPaths','nextAction']
const classes = ['ENFORCED','PROCEDURAL','UNVERIFIED','UNSUPPORTED']

// The envelope describes the supplied representation. It cannot attest runtime identity.
function unpack(kind, record, type) {
  if (kind === 'codex' && record?.runtime === 'codex' && record?.mode === 'native')
    return record[type]
  if (kind === 'simulated' && record?.runtime === 'fixture' && record?.mode === 'simulated')
    return record.record
  return null
}
export function normalizeHandover(kind, record) {
  const h = unpack(kind,record,'handover')
  if (!h || !fields.every(k => Object.hasOwn(h,k)) || Object.keys(h).some(k => !fields.includes(k)))
    return failure('invalid handover envelope')
  const result = validateHandover(h,{taskId:h.taskId,actor:h.actor,revision:h.revision,
    paths:h.changedPaths,dependencies:h.dependencies})
  return result.ok ? {ok:true,value:structuredClone(h),provenance:kind === 'codex' ? 'native' : 'simulated'} : result
}
export function normalizeCapability(kind, record) {
  const c = unpack(kind,record,'capability')
  const keys = ['name','available','classification','boundary','evidence','fallback']
  if (!c || Object.keys(c).some(k => !keys.includes(k)) || !keys.every(k => Object.hasOwn(c,k)) ||
      typeof c.available !== 'boolean' || !classes.includes(c.classification) ||
      !['name','boundary','evidence','fallback'].every(k => text(c[k])) ||
      (!c.available && c.classification !== 'UNSUPPORTED')) return failure('invalid capability')
  return {ok:true,value:structuredClone(c),provenance:kind === 'codex' ? 'native' : 'simulated'}
}
export function normalizeDecision(kind, record) {
  const decision = unpack(kind,record,'decision')
  if (!decision) return failure('invalid decision envelope')
  return evaluateTransition(decision)
}


export function capabilityDecision(kind, envelope, enforcementRequired = false) {
  const normalized = normalizeCapability(kind,envelope)
  if (!normalized.ok) return normalized
  const c = normalized.value
  if (!c.available || ['UNSUPPORTED','UNVERIFIED'].includes(c.classification)) return failure('capability unavailable')
  if (enforcementRequired && (normalized.provenance !== 'native' || c.classification !== 'ENFORCED'))
    return failure('native enforcement evidence required')
  return {ok:true}
}

