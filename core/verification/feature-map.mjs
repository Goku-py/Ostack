import { createHash } from 'node:crypto'

const kinds = ['success', 'error', 'persistence', 'accessibility']
const text = value => typeof value === 'string' && value.trim().length > 0
const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
const record = value => value !== null && typeof value === 'object' &&
  !Array.isArray(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value))
const fail = error => ({ ok: false, error })

function canonical(value) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean' ||
      (typeof value === 'number' && Number.isFinite(value))) return JSON.stringify(value)
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (record(value)) return '{' + Object.keys(value).sort()
    .map(key => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}'
  throw new Error('feature map must contain JSON values')
}

// The caller binds this digest to an approved task. A digest cannot authenticate approval.
export function featureMapDigest(map) {
  return createHash('sha256').update(canonical(map), 'utf8').digest('hex')
}

// Validate an explicitly approved map and a fresh review against the exact candidate.
// Context comes from the caller's trusted approval and revision observations.
export function validateFeatureVerification(map, report, context) {
  if (!record(context) || !text(context.taskId) || !hash(context.revision) ||
      !hash(context.mapDigest) || !text(context.builder) || !text(context.verifier) ||
      context.builder.trim() === context.verifier.trim()) return fail('independent context required')
  if (!record(map) || map.version !== 1 || map.taskId !== context.taskId ||
      map.revision !== context.revision || !Array.isArray(map.features) || !map.features.length)
    return fail('invalid or stale feature map')

  const features = new Set(), checks = new Map()
  for (const feature of map.features) {
    if (!record(feature) || !text(feature.id) || features.has(feature.id) ||
        !text(feature.description) || !Array.isArray(feature.checks) || !feature.checks.length ||
        !record(feature.notApplicable)) return fail('invalid or duplicate feature')
    features.add(feature.id)
    const covered = new Set()
    for (const check of feature.checks) {
      if (!record(check) || !text(check.id) || checks.has(check.id) ||
          !kinds.includes(check.kind) || !text(check.expected)) return fail('invalid or duplicate check')
      checks.set(check.id, feature.id)
      covered.add(check.kind)
    }
    if (!covered.has('success')) return fail('success coverage required')
    for (const [kind, reason] of Object.entries(feature.notApplicable)) {
      if (!kinds.includes(kind) || kind === 'success' || covered.has(kind) || !text(reason))
        return fail('invalid applicability decision')
    }
    if (kinds.some(kind => !covered.has(kind) && !Object.hasOwn(feature.notApplicable, kind)))
      return fail('coverage or applicability reason required')
  }
  try {
    if (featureMapDigest(map) !== context.mapDigest) return fail('map digest mismatch')
  } catch {
    return fail('invalid map content')
  }
  if (!record(report) || report.taskId !== context.taskId || report.revision !== context.revision ||
      report.mapDigest !== context.mapDigest || report.verifier !== context.verifier ||
      !Array.isArray(report.results)) return fail('invalid or stale review')
  const seen = new Set(), unsuccessful = []
  for (const result of report.results) {
    if (!record(result) || !text(result.checkId) || seen.has(result.checkId) ||
        !checks.has(result.checkId) || checks.get(result.checkId) !== result.featureId)
      return fail('unknown, mismatched or duplicate result')
    seen.add(result.checkId)
    if (!['PASS', 'FAIL', 'BLOCKED', 'SKIPPED'].includes(result.status) ||
        !Array.isArray(result.evidence) || !result.evidence.every(text) ||
        new Set(result.evidence).size !== result.evidence.length ||
        (result.status === 'PASS' ? !result.evidence.length : !text(result.reason)))
      return fail('invalid result evidence or status')
    if (result.status !== 'PASS') unsuccessful.push({ checkId: result.checkId, status: result.status })
  }
  if (seen.size !== checks.size) return fail('missing check results')
  if (unsuccessful.length) return { ok: false, error: 'required checks did not pass', unsuccessful }
  return { ok: true, features: features.size, checks: checks.size }
}
