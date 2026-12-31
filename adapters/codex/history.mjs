import { digest, policy, requireThat as guard } from '../../tools/support.mjs'

// Read-only compatibility record for the retained V0.1 observations.
// The old checker is unavailable. This validates recorded integrity only.
export const HISTORICAL_POLICY = '7a5117def422d8560cd3f0d01f0aad7dfb8e70b4bd63050cf1f7337e7253321b'
const SNAPSHOT = 'b41f737b19790a8710bb94a35a342b170f4982d22a5a48c12e6e81599eb5a2f9'
const HEADS = Object.freeze({
  A: '3e42287c5ed1d4d3be992f35fc5f78da35f25296149db9bf11aa073621b6bd3c',
  B: 'b9c0fba525ca074f8f1a158e4f2878d502eeef8ee89f4d0d71fbef9646361e63'
})

export function validateHistoricalLedger(id, rows) {
  guard(Object.hasOwn(HEADS, id), 'unsupported historical ledger')
  guard(Array.isArray(rows) && rows.length > 0, 'empty historical ledger')
  let previous = null
  for (const [index, entry] of rows.entries()) {
    const { hash, ...row } = entry
    guard(row.policy === HISTORICAL_POLICY, 'unsupported historical policy')
    guard(row.previous === previous && digest(row) === hash, 'historical ledger integrity error')
    if (index === 0) {
      guard(row.event.type === 'PROPOSED' && digest(row.snapshot) === SNAPSHOT,
        'historical policy snapshot mismatch')
      guard(digest(policy) === SNAPSHOT, 'current policy differs from supported historical snapshot')
    } else guard(!Object.hasOwn(row, 'snapshot'), 'unexpected historical snapshot')
    previous = hash
  }
  guard(previous === HEADS[id], 'historical ledger head mismatch')
  return { inspection:'pinned historical record integrity only', head:previous,
    policy:HISTORICAL_POLICY, task:rows[0].event.task, lastEvent:rows.at(-1).event }
}
