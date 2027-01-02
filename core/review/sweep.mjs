// This planner only recommends work from a supplied snapshot. It cannot
// authenticate its source, run checks, approve changes, or merge pull requests.

const checkStatuses = ['PASS', 'FAIL', 'PENDING', 'UNKNOWN']
const risks = ['R1', 'R2', 'R3', 'R4', 'UNKNOWN']
const mergeStates = ['CLEAN', 'CONFLICT', 'UNKNOWN']
const findingStates = ['OPEN', 'RESOLVED', 'UNKNOWN']
const severities = ['BLOCKING', 'NONBLOCKING', 'UNKNOWN']
const revisionPattern = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/
const identityPattern = /^[A-Za-z0-9][A-Za-z0-9_.:@/-]{0,127}$/
const referencePattern = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,199}$/
const reservedWindowsName = /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])$/i

// Match complete words, including camelCase file names. Classification is
// deliberately conservative and still requires a trustworthy risk assessment.
const sensitiveWord = /(?:^|[._-])(?:git|github|factory|codex|opencode|env|agents|codeowners|auth(?:z|n|entication|orization)?\d*|oauth\d*|jwt|sessions?|tokens?|access[._-]?control|acl|rbac|security|secrets?|credentials?|passwords?|passwd|pwd|passphrases?|passkeys?|api[._-]?keys?|access[._-]?keys?|private[._-]?keys?|keychain|keystore|sign[._-]?(?:in|on|up)|log[._-]?(?:in|on|out)|identity|bearer|cookies?|csrf|saml|sso|mfa|2fa|oidc|openid|tls|ssl|crypto|certificates?|payments?|billing|migrations?|polic(?:y|ies)|contracts?|verification|tests?|constitution|runtime|engine|approvals?|permissions?|deploy(?:ment)?|release|workflows?|integration)(?=$|[._-])/i
function sensitivePart(part) {
  // Preserve OAuth's conventional capitalization before splitting acronyms.
  const words = part.replace(/OAuth/gi, 'oauth')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
  return /^\.(?:git(?:ignore|attributes|modules)|envrc)$/i.test(part) ||
    sensitiveWord.test(part) || sensitiveWord.test(words)
}
const sensitivePath = path => path.split('/').some(sensitivePart)

const invalid = label => { throw new TypeError(`Invalid ${label}`) }
const record = value => value !== null && typeof value === 'object' &&
  !Array.isArray(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value))

function fields(value, allowed, label) {
  if (!record(value) || Object.keys(value).some(key => !allowed.includes(key))) invalid(label)
}

function optionalEnum(value, choices, label) {
  if (value == null) return 'UNKNOWN'
  if (!choices.includes(value)) invalid(label)
  return value
}

function optionalIdentity(value, label) {
  if (value == null) return null
  if (typeof value !== 'string' || !identityPattern.test(value)) invalid(label)
  return value
}

function optionalRevision(value) {
  if (value == null) return null
  if (typeof value !== 'string' || !revisionPattern.test(value)) invalid('revision')
  return value
}

function validPath(path) {
  return typeof path === 'string' && path.length > 0 &&
    path === path.normalize('NFC') && !/[\u0000-\u001f\u007f<>:"\\|?*%]/.test(path) &&
    path.split('/').every(part => part && part !== '.' && part !== '..' &&
      !/^\s|[.\s]$/.test(part) && !reservedWindowsName.test(part.split('.')[0].trimEnd()))
}

function timestamp(value) {
  if (value == null) return null
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value))
    invalid('observation time')
  const ms = Date.parse(value)
  const expected = value.includes('.') ? value : value.replace('Z', '.000Z')
  if (!Number.isFinite(ms) || new Date(ms).toISOString() !== expected) invalid('observation time')
  return ms
}

function checkRecord(value, isVerification) {
  if (value == null) return null
  const allowed = ['head', 'status', 'observedAt', 'evidence']
  if (isVerification) allowed.push('reviewer')
  fields(value, allowed, 'check record')
  if (value.evidence != null && (!Array.isArray(value.evidence) ||
      [...value.evidence].some(ref => typeof ref !== 'string' || !referencePattern.test(ref)))) invalid('evidence')
  return {
    head: optionalRevision(value.head),
    status: optionalEnum(value.status, checkStatuses, 'check status'),
    observedAt: timestamp(value.observedAt),
    evidence: [...new Set(value.evidence ?? [])],
    reviewer: isVerification ? optionalIdentity(value.reviewer, 'reviewer') : null
  }
}

function stateRecord(value) {
  if (value == null) return null
  fields(value, ['head', 'observedAt', 'complete'], 'state record')
  if (value.complete != null && typeof value.complete !== 'boolean') invalid('state completeness')
  return { head: optionalRevision(value.head), observedAt: timestamp(value.observedAt), complete: value.complete === true }
}

function findingRecords(value) {
  if (value == null) return null
  if (!Array.isArray(value)) invalid('findings')
  const byId = new Map()
  for (const finding of value) {
    fields(finding, ['id', 'head', 'status', 'severity'], 'finding')
    if (typeof finding.id !== 'string' || !referencePattern.test(finding.id)) invalid('finding id')
    const normalized = {
      id: finding.id,
      head: optionalRevision(finding.head),
      status: optionalEnum(finding.status, findingStates, 'finding status'),
      severity: optionalEnum(finding.severity, severities, 'finding severity')
    }
    const prior = byId.get(normalized.id)
    if (prior && JSON.stringify(prior) !== JSON.stringify(normalized)) invalid('conflicting duplicate finding')
    byId.set(normalized.id, normalized)
  }
  return [...byId.values()].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
}

function planOne(input, nowMs, maxAgeMs) {
  fields(input, ['number', 'head', 'author', 'builder', 'risk', 'paths', 'mergeState', 'state', 'ci', 'verification', 'findings'], 'pull request')
  if (!Number.isSafeInteger(input.number) || input.number < 1) invalid('pull request number')
  const head = optionalRevision(input.head)
  const author = optionalIdentity(input.author, 'author')
  const builder = optionalIdentity(input.builder, 'builder')
  const risk = optionalEnum(input.risk, risks, 'risk')
  const mergeState = optionalEnum(input.mergeState, mergeStates, 'merge state')
  if (input.paths != null && (!Array.isArray(input.paths) || [...input.paths].some(path => !validPath(path)) ||
      new Set(input.paths.map(path => path.toLowerCase())).size !== input.paths.length))
    invalid('changed path')
  const paths = input.paths ?? []
  const state = stateRecord(input.state)
  const ci = checkRecord(input.ci, false)
  const review = checkRecord(input.verification, true)
  const findings = findingRecords(input.findings)
  const reasons = new Set()
  let human = false, repair = false, investigate = false, wait = false
  const flag = (kind, reason) => {
    reasons.add(reason)
    if (kind === 'human') human = true
    if (kind === 'repair') repair = true
    if (kind === 'investigate') investigate = true
    if (kind === 'wait') wait = true
  }

  const stateCurrent = Boolean(state && head && state.head === head && state.observedAt !== null &&
    state.observedAt <= nowMs && nowMs - state.observedAt <= maxAgeMs && state.complete)
  if (!stateCurrent) flag('wait', 'STATE_MISSING_STALE_OR_INCOMPLETE')
  if (stateCurrent && risk !== 'R1' && risk !== 'R2') flag('human', 'RISK_REQUIRES_HUMAN')
  if (stateCurrent && !paths.length) flag('human', 'CHANGED_PATHS_UNKNOWN')
  if (stateCurrent && paths.some(sensitivePath)) flag('human', 'SENSITIVE_PATH')
  if (!head || !author || !builder) flag('wait', 'IDENTITY_OR_HEAD_MISSING')
  if (stateCurrent && mergeState === 'CONFLICT') flag('repair', 'MERGE_CONFLICT')
  if (stateCurrent && mergeState === 'UNKNOWN') flag('wait', 'MERGE_STATE_UNKNOWN')
  if (review?.reviewer && [author, builder].some(actor => actor && actor.toLowerCase() === review.reviewer.toLowerCase()))
    flag('human', 'SELF_REVIEW')

  const inspect = (check, label) => {
    if (!check || !head || check.head !== head || check.observedAt === null ||
        check.observedAt > nowMs || nowMs - check.observedAt > maxAgeMs) {
      flag('wait', `${label}_MISSING_OR_STALE`)
      return
    }
    if (label === 'REVIEW' && !check.reviewer) {
      flag('wait', 'REVIEWER_MISSING')
      return
    }
    if ((check.status === 'PASS' || check.status === 'FAIL') && !check.evidence.length) {
      flag('wait', `${label}_EVIDENCE_MISSING`)
      return
    }
    if (check.status === 'FAIL') flag('repair', `${label}_FAILED`)
    else if (check.status !== 'PASS') flag('wait', `${label}_NOT_COMPLETE`)
  }
  inspect(ci, 'CI')
  inspect(review, 'REVIEW')

  if (stateCurrent && !findings) flag('wait', 'FINDINGS_MISSING')
  for (const finding of stateCurrent ? findings ?? [] : []) {
    if (!head || finding.head !== head) {
      flag('wait', 'FINDING_STALE')
      continue
    }
    if (finding.severity === 'UNKNOWN') flag('wait', 'FINDING_SEVERITY_UNKNOWN')
    if (finding.status === 'UNKNOWN') flag('wait', 'FINDING_STATUS_UNKNOWN')
    else if (finding.status === 'OPEN') {
      if (finding.severity === 'BLOCKING') flag('repair', 'BLOCKING_FINDING')
      else flag('investigate', 'OPEN_FINDING')
    }
  }
  const action = !stateCurrent ? 'WAIT' : human ? 'HUMAN_REVIEW' : repair ? 'REPAIR' : investigate ? 'INVESTIGATE' :
    wait ? 'WAIT' : 'READY_FOR_LANDING_QUEUE'
  if (action === 'READY_FOR_LANDING_QUEUE') reasons.add('ALL_GATES_SATISFIED')
  return { number: input.number, head, action, reasons: [...reasons].sort(), findingIds: (findings ?? []).map(item => item.id) }
}

export function planReviewSweep(snapshot, { nowMs = Date.now(), maxAgeMs = 30 * 60 * 1000 } = {}) {
  fields(snapshot, ['version', 'pullRequests'], 'snapshot')
  if (snapshot.version !== 1 || !Array.isArray(snapshot.pullRequests)) invalid('snapshot')
  if (!Number.isSafeInteger(nowMs) || nowMs < 0 || !Number.isSafeInteger(maxAgeMs) || maxAgeMs < 1)
    invalid('freshness settings')
  const seen = new Set()
  const decisions = [...snapshot.pullRequests].map(input => {
    const decision = planOne(input, nowMs, maxAgeMs)
    if (seen.has(decision.number)) invalid('duplicate pull request number')
    seen.add(decision.number)
    return decision
  }).sort((a, b) => a.number - b.number)
  return { version: 1, decisions }
}
