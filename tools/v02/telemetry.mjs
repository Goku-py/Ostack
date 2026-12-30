import { hrtime } from 'node:process'

// Monotonic process-local timestamps in nanoseconds. Never compare across processes.
// elapsedMs accepts two stamps from this process and returns milliseconds.
export const monotonicNow = () => hrtime.bigint()
export function elapsedMs(start, end = monotonicNow()) {
  if (typeof start !== 'bigint' || typeof end !== 'bigint' || start < 0n || end < start)
    throw new TypeError('Invalid monotonic interval')
  const ms = Number(end - start) / 1e6
  if (!Number.isFinite(ms)) throw new RangeError('Interval too large')
  return ms
}

// Wall timestamps identify the observation window. Duration uses the local
// monotonic clock, so wall-clock adjustments do not affect elapsedMs.
export function startMeasurement() {
  const startedAt = new Date().toISOString()
  const start = monotonicNow()
  let result
  return () => {
    if (!result) {
      const end = monotonicNow()
      result = { startedAt, endedAt: new Date().toISOString(),
        elapsedMs: elapsedMs(start, end), source: 'process-monotonic' }
    }
    return { ...result }
  }
}

const record = x => x !== null && typeof x === 'object' && !Array.isArray(x)
const finite = x => typeof x === 'number' && Number.isFinite(x) && x >= 0
const count = x => Number.isSafeInteger(x) && x >= 0

// summarizeTelemetry({reviewIntervals, usage, cost}) accepts explicit observations.
// reviewIntervals is an array of {startMs,endMs} on one monotonic timeline.
// usage is {inputTokens,outputTokens}, cost is {amount,currency} in one currency.
// Omit any unavailable observation or pass null. Results use null for unknown.
// These are caller-reported values, not provider measurements or authenticated
// evidence. elapsedMs measures only a local process interval when stamps are used.
export function summarizeTelemetry({ reviewIntervals = null, usage = null, cost = null } = {}) {
  let reviewMs = null
  if (reviewIntervals !== null) {
    if (!Array.isArray(reviewIntervals)) throw new TypeError('Invalid review intervals')
    const sorted = reviewIntervals.map(i => {
      if (!record(i) || !finite(i.startMs) || !finite(i.endMs) || i.endMs < i.startMs)
        throw new TypeError('Invalid review interval')
      return { startMs: i.startMs, endMs: i.endMs }
    }).sort((a, b) => a.startMs - b.startMs)
    reviewMs = 0
    let end = -1
    for (const i of sorted) {
      if (i.startMs < end) throw new TypeError('Overlapping review intervals')
      reviewMs += i.endMs - i.startMs
      end = i.endMs
    }
    if (!Number.isFinite(reviewMs)) throw new RangeError('Review duration too large')
  }
  if (usage !== null && (!record(usage) || !count(usage.inputTokens) || !count(usage.outputTokens)))
    throw new TypeError('Invalid usage')
  if (cost !== null && (!record(cost) || !finite(cost.amount) ||
      typeof cost.currency !== 'string' || !/^[A-Z]{3}$/.test(cost.currency)))
    throw new TypeError('Invalid cost')
  return {
    reported: {
      reviewMs,
      usage: usage === null ? null : { inputTokens: usage.inputTokens, outputTokens: usage.outputTokens },
      cost: cost === null ? null : { amount: cost.amount, currency: cost.currency }
    }
  }
}
