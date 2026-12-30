import { createHash } from 'node:crypto'

const text = value => typeof value === 'string' && value.trim().length > 0
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value) &&
  (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
const texts = value => Array.isArray(value) && value.every(text)
const fail = error => ({ ok: false, error })

// Sort object keys recursively, preserving array order. Accept JSON values only.
function canonical(value) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean' ||
      (typeof value === 'number' && Number.isFinite(value))) return JSON.stringify(value)
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (record(value)) return '{' + Object.keys(value).sort()
    .map(key => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}'
  throw new Error('brief must contain JSON values')
}

// Approval and digest are transport metadata, never part of the approved content.
export function briefDigest(brief) {
  if (!record(brief)) throw new Error('brief must be an object')
  const { digest, approval, ...content } = brief
  return createHash('sha256').update(canonical(content), 'utf8').digest('hex')
}

export function validateCreativeBrief(brief, { approver, scope } = {}) {
  if (!record(brief)) return fail('creative brief required')
  if (!text(brief.author) || !text(brief.audience) || !texts(brief.goals) || !brief.goals.length ||
      !texts(brief.constraints) || !texts(brief.acceptance) || !brief.acceptance.length)
    return fail('brief audience, goals, constraints and acceptance required')
  if (!Array.isArray(brief.unresolved) || brief.unresolved.length)
    return fail('unresolved creative decisions')
  const dimensions = ['interaction', 'informationArchitecture', 'layout', 'story']
  const directions = brief.directions
  if (!Array.isArray(directions) || directions.length < 2 || directions.length > 3 ||
      directions.some(d => !record(d) || !text(d.id) || dimensions.some(key => !text(d[key]))) ||
      new Set(directions.map(d => d.id)).size !== directions.length)
    return fail('two or three distinct directions required')
  const normalize = value => value.trim().toLowerCase().replace(/\s+/g, ' ')
  for (let i = 0; i < directions.length; i++) {
    for (let j = i + 1; j < directions.length; j++) {
      if (dimensions.every(key => normalize(directions[i][key]) === normalize(directions[j][key])))
        return fail('directions must differ in interaction, information architecture, layout or story')
    }
  }
  if (!directions.some(d => d.id === brief.selected) || !text(brief.selectionRationale))
    return fail('selected direction and rationale required')
  for (const key of ['design', 'interaction', 'architecture']) {
    const decision = brief.decisions?.[key]
    if (!record(decision) || !text(decision.choice) || !text(decision.rationale))
      return fail('resolved ' + key + ' decision required')
  }
  const critique = brief.critique
  if (!record(critique) || !text(critique.reviewer) ||
      normalize(critique.reviewer) === normalize(brief.author) || !text(critique.source) ||
      !texts(critique.findings) || !critique.findings.length ||
      !texts(critique.blocking) || critique.blocking.length)
    return fail('independent concept critique with no blocking findings required')
  // Distinctness is the independent reviewer's judgment, not a semantic proof
  // inferred from different wording in the proposed directions.
  const pairs = critique.distinctness
  const ids = new Set(directions.map(d => d.id))
  const reviewed = new Set()
  if (!Array.isArray(pairs) || pairs.length !== directions.length * (directions.length - 1) / 2)
    return fail('independent distinctness judgment required for every direction pair')
  for (const pair of pairs) {
    if (!record(pair) || !Array.isArray(pair.directions) || pair.directions.length !== 2 ||
        pair.directions[0] === pair.directions[1] || pair.directions.some(id => !ids.has(id)) ||
        pair.distinct !== true || !texts(pair.dimensions) || !pair.dimensions.length ||
        new Set(pair.dimensions).size !== pair.dimensions.length ||
        pair.dimensions.some(d => !dimensions.includes(d)) || !text(pair.rationale))
      return fail('invalid or negative independent distinctness judgment')
    const key = JSON.stringify([...pair.directions].sort())
    if (reviewed.has(key)) return fail('duplicate independent distinctness judgment')
    reviewed.add(key)
  }
  let digest
  try { digest = briefDigest(brief) } catch (error) { return fail(error.message) }
  if (brief.digest !== digest || !record(brief.approval) || !text(approver) ||
      brief.approval.actor !== approver || !text(brief.approval.source) ||
      brief.approval.digest !== digest)
    return fail('human approval does not match creative brief digest')
  const tokens = typeof scope === 'string'
    ? scope.split(/\s+/).filter(part => part.startsWith('creative-brief-sha256=')) : []
  if (tokens.length !== 1 || tokens[0] !== 'creative-brief-sha256=' + digest)
    return fail('approved task scope does not bind creative brief digest')
  return { ok: true, digest }
}
