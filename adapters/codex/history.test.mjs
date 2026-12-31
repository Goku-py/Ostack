import test from 'node:test'
import assert from 'node:assert/strict'
import { validateHistoricalLedger, HISTORICAL_POLICY } from './history.mjs'
import { digest } from '../../tools/support.mjs'

test('historical validation rejects unknown policies, ledgers and altered chains', () => {
  assert.throws(() => validateHistoricalLedger('unknown', []), /unsupported historical ledger/)
  assert.throws(() => validateHistoricalLedger('A', []), /empty historical ledger/)
  assert.throws(() => validateHistoricalLedger('A', [{policy:'unknown'}]), /unsupported historical policy/)
  assert.throws(() => validateHistoricalLedger('A', [{policy:HISTORICAL_POLICY,previous:null,hash:'bad'}]), /integrity/)
  const row = { policy:HISTORICAL_POLICY, previous:null, event:{type:'PROPOSED'}, snapshot:{version:'forged'} }
  assert.throws(() => validateHistoricalLedger('A', [{...row,hash:digest(row)}]), /snapshot mismatch/)
})
