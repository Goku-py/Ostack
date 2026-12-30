// OpenCode representations only. Envelope labels are not runtime attestations.
import {validateHandover, evaluateTransition} from '../../core/v03/contracts.mjs'

const failure = error => ({ok:false,error})
const text = value => typeof value === 'string' && value.trim().length > 0
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const exact = (value, keys) => record(value) && Object.keys(value).length === keys.length &&
  keys.every(key => Object.hasOwn(value, key))
const classes = ['ENFORCED','PROCEDURAL','UNVERIFIED','UNSUPPORTED']

function unpack(envelope, type) {
  if (!exact(envelope, ['runtime','mode',type]) ||
      envelope.runtime !== 'opencode' || envelope.mode !== 'native' ||
      !record(envelope[type])) return null
  return envelope[type]
}

export function normalizeHandover(envelope, context) {
  const h = unpack(envelope, 'handover')
  const fields = ['taskId','actor','revision','commands','evidence','dependencies','changedPaths','nextAction']
  if (!exact(h, fields)) return failure('invalid handover envelope')
  // Context must come from the approved assignment and observed candidate.
  const result = validateHandover(h, context)
  return result.ok ? {ok:true,value:structuredClone(h),provenance:'opencode'} : result
}

export function normalizeCapability(envelope) {
  const c = unpack(envelope, 'capability')
  const keys = ['name','available','classification','boundary','evidence','fallback']
  if (!exact(c, keys) || typeof c.available !== 'boolean' || !classes.includes(c.classification) ||
      !['name','boundary','evidence','fallback'].every(k => text(c[k])) ||
      (!c.available && c.classification !== 'UNSUPPORTED')) return failure('invalid capability')
  return {ok:true,value:structuredClone(c),provenance:'opencode'}
}

export function capabilityDecision(envelope, enforcementRequired = false) {
  const result = normalizeCapability(envelope)
  if (!result.ok) return result
  const c = result.value
  if (!c.available || ['UNSUPPORTED','UNVERIFIED'].includes(c.classification))
    return failure('capability unavailable')
  // An OpenCode envelope cannot establish a tested boundary by assertion.
  if (enforcementRequired) return failure('independent enforcement qualification required')
  return {ok:true}
}

export function normalizeDecision(envelope) {
  const decision = unpack(envelope, 'decision')
  if (!decision) return failure('invalid decision envelope')
  const allowed = ['from','to','revision','verifiedRevision','attempts','maxRetries']
  if (!text(decision.from) || !text(decision.to) ||
      Object.keys(decision).some(key => !allowed.includes(key))) return failure('invalid decision')
  return evaluateTransition(decision)
}
