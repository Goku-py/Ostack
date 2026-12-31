// OpenCode representations only. Envelope labels are not runtime attestations.
import {validateHandover, evaluateTransition} from '../../core/v03/contracts.mjs'
import {isSpecialistAssignment, isFinalVerifierAssignment} from './team.mjs'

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

// Advisory records are deliberately different from the final verification report.
// Assignment identity is independently supplied context, not self-attestation.
export function normalizeAdvisory(envelope, context) {
  const a = unpack(envelope, 'advisory')
  const fields = ['taskId','actor','agentId','decision','findings','recommendation','evidence','limitations']
  if (!exact(a, fields) || !isSpecialistAssignment(context) ||
      !['taskId','actor'].every(k => text(a[k]) && a[k] === context[k]) ||
      a.agentId !== context.nativeAgentId ||
      !['ADVISORY','BLOCKED'].includes(a.decision) ||
      !text(a.recommendation) || !['findings','evidence','limitations'].every(k =>
        Array.isArray(a[k]) && a[k].every(text))) return failure('invalid specialist advisory')
  if (a.decision === 'ADVISORY' && (!a.findings.length || !a.evidence.length))
    return failure('advisory requires findings and evidence')
  if (a.decision === 'BLOCKED' && !a.limitations.length)
    return failure('blocked advisory requires a limitation')
  return {ok:true,value:structuredClone(a),provenance:'opencode'}
}

export function normalizeDecision(envelope, context) {
  const decision = unpack(envelope, 'decision')
  if (!decision) return failure('invalid decision envelope')
  const allowed = ['from','to','revision','verifiedRevision','attempts','maxRetries']
  if (!text(decision.from) || !text(decision.to) ||
      Object.keys(decision).some(key => !allowed.includes(key))) return failure('invalid decision')
  // Only the actual fresh Verifier assignment may provide the final result;
  // advisory specialist findings may inform review but cannot replace it.
  if (decision.to === 'VERIFIED' && !isFinalVerifierAssignment(context))
    return failure('final Verifier assignment required')
  return evaluateTransition(decision)
}
