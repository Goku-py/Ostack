import test from 'node:test'
import assert from 'node:assert/strict'
import { monotonicNow, elapsedMs, summarizeTelemetry, startMeasurement } from '../../tools/v02/telemetry.mjs'

test('process-local monotonic duration is nonnegative',()=>{
  const start=monotonicNow(), end=monotonicNow()
  assert.ok(elapsedMs(start,end)>=0)
  assert.equal(elapsedMs(0n,1000000n),1)
  assert.throws(()=>elapsedMs(2n,1n))
  assert.throws(()=>elapsedMs(0,1))
})
test('unavailable measurements remain unknown',()=>{
  assert.deepEqual(summarizeTelemetry(),{reported:{reviewMs:null,usage:null,cost:null}})
})
test('measurement records UTC and monotonic elapsed time once',()=>{
  const finish=startMeasurement(), first=finish()
  assert.equal(first.source,'process-monotonic')
  assert.ok(first.elapsedMs>=0)
  assert.ok(Number.isFinite(Date.parse(first.startedAt)))
  assert.ok(Number.isFinite(Date.parse(first.endedAt)))
  assert.deepEqual(finish(),first)
})
test('explicit review intervals and supplied usage remain separate',()=>{
  assert.deepEqual(summarizeTelemetry({reviewIntervals:[{startMs:20,endMs:35},{startMs:0,endMs:10}],
    usage:{inputTokens:100,outputTokens:20},cost:{amount:0.25,currency:'USD'}}),
    {reported:{reviewMs:25,usage:{inputTokens:100,outputTokens:20},cost:{amount:0.25,currency:'USD'}}})
})
test('invalid or overlapping measurements fail',()=>{
  for(const input of [
    {reviewIntervals:[{startMs:0,endMs:10},{startMs:5,endMs:12}]},
    {reviewIntervals:[{startMs:3,endMs:2}]},
    {usage:{inputTokens:-1,outputTokens:0}},
    {cost:{amount:NaN,currency:'USD'}},
    {cost:{amount:1,currency:'usd'}}
  ]) assert.throws(()=>summarizeTelemetry(input))
})
