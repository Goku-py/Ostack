import { createHash } from 'node:crypto'

// An in-memory integration simulation. This module never invokes Git or writes files.
const hash = text => createHash('sha256').update(text, 'utf8').digest('hex')
const validPath = p => typeof p === 'string' && p.length > 0 &&
  !p.includes('\\') && !p.includes(':') && !/[\x00-\x1f]/.test(p) &&
  p.split('/').every(part => part && part !== '.' && part !== '..')
const validText = value => typeof value === 'string' && value.length > 0
const digest = files => hash(JSON.stringify([...files].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)))
export const contentHash = text => hash(text)

function snapshot(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('file map required')
  const entries = Object.entries(input)
  if (entries.some(([p, value]) => !validPath(p) || typeof value !== 'string'))
    throw new Error('invalid file map')
  return new Map(entries)
}

export const snapshotRevision = files => digest(snapshot(files))

// verify receives a frozen file map and its digest. It must return a result for
// that exact digest. Verification is a caller-provided check, not authenticated proof.
export function simulateQueue(base, candidates, verify) {
  if (!Array.isArray(candidates) || typeof verify !== 'function')
    throw new Error('candidates and verifier required')
  let current = snapshot(base)
  const baseRevision = digest(current)
  const check = files => {
    const revision = digest(files)
    try {
      const result = verify(Object.freeze(Object.fromEntries(files)), revision)
      return result?.status === 'PASS' && result.revision === revision
    } catch { return false }
  }
  if (!check(current)) throw new Error('baseline verification failed')
  const seen = new Set()
  const results = []
  for (const candidate of candidates) {
    const id = candidate?.id
    const reject = reason => results.push({ id: validText(id) ? id : null, status: 'REJECTED', reason })
    if (!validText(id) || seen.has(id)) { reject('invalid or duplicate id'); continue }
    seen.add(id)
    if (candidate.baseRevision !== baseRevision) { reject('stale base'); continue }
    if (!Array.isArray(candidate.changes) || !candidate.changes.length) { reject('changes required'); continue }
    const next = new Map(current), paths = new Set()
    let error
    for (const change of candidate.changes) {
      if (!change || !validPath(change.path) || paths.has(change.path) ||
          (typeof change.content !== 'string' && change.content !== null)) {
        error = 'invalid or duplicate change'; break
      }
      paths.add(change.path)
      const before = next.has(change.path) ? hash(next.get(change.path)) : null
      if (change.before !== before) { error = 'preimage mismatch'; break }
      if (change.content === null) next.delete(change.path)
      else next.set(change.path, change.content)
    }
    if (error) { reject(error); continue }
    if (digest(next) === digest(current)) { reject('no effective change'); continue }
    if (!check(next)) { reject('combined verification failed'); continue }
    current = next
    results.push({ id, status: 'ACCEPTED', revision: digest(current) })
  }
  return { baseRevision, revision: digest(current), files: Object.fromEntries(current), results }
}
