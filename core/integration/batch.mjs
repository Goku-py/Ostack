import { simulateQueue, snapshotRevision } from './queue.mjs'

// This is a simulation. The caller supplies a synchronous verifier and is
// responsible for its independence and evidence. No Git or filesystem writes
// take place here.
const structuralPass = (_, revision) => ({ status: 'PASS', revision })

// Match the conservative ASCII and Windows device-name rules used by the
// factory's path checks. Track each prefix as well as each complete file so
// aliases and file/directory collisions are rejected on every host.
const metadata = new Set(['.git', '.factory', '.codex', '.env', 'agents.md'])
const protectedChanges = new Set([...metadata, 'tests', 'verification', 'contracts', 'policies'])
function extendLayout(layout, path, changing = false) {
  if (typeof path !== 'string' || !path.length) return 'unsafe path'
  const parts = path.split('/')
  if (parts.some(part => !/^[a-z0-9_. -]+$/i.test(part) || part.length > 255 ||
      /[. ]$/.test(part) || /^(con|prn|aux|nul|com[0-9]|lpt[0-9]) *(?:\.|$)/i.test(part)))
    return 'unsafe path'
  if (parts.some(part => part.toLowerCase() === '.git' || (changing &&
      (protectedChanges.has(part.toLowerCase()) || part.toLowerCase().startsWith('.env.')))))
    return 'protected path'
  let prefix = ''
  for (let index = 0; index < parts.length; index++) {
    prefix += (prefix ? '/' : '') + parts[index]
    const key = prefix.toLowerCase(), kind = index === parts.length - 1 ? 'file' : 'directory'
    const existing = layout.get(key)
    if (existing && existing.path !== prefix) return 'case-insensitive path alias'
    if (existing && existing.kind !== kind) return 'file/directory collision'
    layout.set(key, { path: prefix, kind })
  }
}

function layoutOf(files) {
  const layout = new Map()
  for (const path of Object.keys(files)) {
    const error = extendLayout(layout, path)
    if (error) throw new Error('invalid base: ' + error)
  }
  return layout
}

function changeLayout(layout, changes) {
  if (!Array.isArray(changes)) return 'changes required'
  for (const change of changes) {
    const error = extendLayout(layout, change?.path, true)
    if (error) return error
  }
}

export function simulateBatchQueue(base, candidates, verify, { batchSize = 3 } = {}) {
  if (!Array.isArray(candidates) || typeof verify !== 'function')
    throw new Error('candidates and verifier required')
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 3)
    throw new RangeError('batchSize must be an integer from 1 to 3')

  if (!base || typeof base !== 'object' || Array.isArray(base)) throw new Error('invalid base file map')
  const baseLayout = layoutOf(base)
  const baseRevision = snapshotRevision(base)
  let files = { ...base }
  const results = new Array(candidates.length)
  const checks = []

  function check(snapshot, revision, ids, kind) {
    let reason
    try {
      const result = verify(Object.freeze({ ...snapshot }), revision)
      // An async verifier cannot establish a synchronous gate. Observe a
      // rejected native promise so it cannot become an unhandled rejection.
      if (result instanceof Promise) {
        result.catch(() => {})
        reason = 'asynchronous verifier unsupported'
      } else if (result?.status !== 'PASS') reason = 'verification failed'
      else if (result.revision !== revision) reason = 'stale verification'
    } catch {
      reason = 'verifier error'
    }
    checks.push({ kind, ids, revision, status: reason ? 'FAIL' : 'PASS', ...(reason && { reason }) })
    return !reason
  }

  if (!check(files, baseRevision, [], 'baseline')) throw new Error('baseline verification failed')

  const pending = [], seen = new Set()
  function reject(index, id, reason) {
    results[index] = { id, status: 'REJECTED', reason }
  }

  // Validate every proposal against the original base before rebasing it.
  // This structural check deliberately does not claim to verify behavior.
  for (let index = 0; index < candidates.length; index++) {
    const candidate = candidates[index]
    const id = typeof candidate?.id === 'string' && candidate.id.length ? candidate.id : null
    if (!id || seen.has(id)) { reject(index, id, 'invalid or duplicate id'); continue }
    seen.add(id)
    if (candidate.baseRevision !== baseRevision) { reject(index, id, 'stale base'); continue }
    const layoutError = changeLayout(new Map(baseLayout), candidate.changes)
    if (layoutError) { reject(index, id, layoutError); continue }
    const preflight = simulateQueue(base, [candidate], structuralPass).results[0]
    if (preflight.status !== 'ACCEPTED') { reject(index, id, preflight.reason); continue }
    // Keep later verifier callbacks from changing proposals already checked.
    const proposal = {
      id,
      baseRevision,
      changes: candidate.changes.map(({ path, before, content }) => ({ path, before, content }))
    }
    pending.push({ index, id, candidate: proposal })
  }

  function integrate(batch) {
    const currentRevision = snapshotRevision(files)
    const rebased = batch.map(({ candidate }) => ({ ...candidate, baseRevision: currentRevision }))
    // Check the combined layout too. Different proposals can introduce
    // aliases or collisions that do not exist in the original base.
    const layout = layoutOf(files)
    let layoutError
    for (const candidate of rebased) {
      layoutError = changeLayout(layout, candidate.changes)
      if (layoutError) break
    }
    // Recheck preimages against accepted changes before invoking the verifier.
    const proposed = layoutError ? null : simulateQueue(files, rebased, structuralPass)
    const structuralFailure = proposed?.results.find(result => result.status !== 'ACCEPTED')
    if (!layoutError && !structuralFailure && check(proposed.files, proposed.revision, batch.map(item => item.id), 'batch')) {
      files = proposed.files
      for (const item of batch)
        results[item.index] = { id: item.id, status: 'ACCEPTED', revision: proposed.revision }
      return
    }
    if (batch.length === 1) {
      const item = batch[0]
      reject(item.index, item.id, layoutError ?? structuralFailure?.reason ?? 'combined verification failed')
      return
    }
    // The right half is always evaluated against the accepted left half.
    const midpoint = Math.ceil(batch.length / 2)
    integrate(batch.slice(0, midpoint))
    integrate(batch.slice(midpoint))
  }

  for (let start = 0; start < pending.length; start += batchSize)
    integrate(pending.slice(start, start + batchSize))

  return { baseRevision, revision: snapshotRevision(files), files, results, checks }
}
