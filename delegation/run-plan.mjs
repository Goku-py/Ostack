import { performance } from 'node:perf_hooks'
import { validateDispatchPlan } from './contract.mjs'
import { validateHandover } from '../core/v03/contracts.mjs'
import baseline from '../core/policies/baseline.json' with { type: 'json' }

if (!Array.isArray(baseline.protectedSegments) || !baseline.protectedSegments.length ||
    !baseline.protectedSegments.every(segment => typeof segment === 'string' && segment.length))
  throw new Error('invalid protected path policy')
const protectedSegments = new Set(baseline.protectedSegments.map(segment => segment.toLowerCase()))
const protectedPath = path => path.split('/').some(segment => {
  const key = segment.toLowerCase()
  return protectedSegments.has(key) || key.startsWith('.env.')
})

// Copy JSON-shaped records and freeze the copy. Reject accessors, cycles and
// non-record objects instead of handing mutable caller-owned data to a host.
function frozenCopy(value, ancestors = new Set()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean' ||
      (typeof value === 'number' && Number.isFinite(value))) return value
  if (!value || typeof value !== 'object' || ancestors.has(value)) throw new Error('invalid scheduler data')
  const array = Array.isArray(value)
  if (!array && ![Object.prototype, null].includes(Object.getPrototypeOf(value)))
    throw new Error('invalid scheduler data')
  if (Object.getOwnPropertySymbols(value).length) throw new Error('invalid scheduler data')
  ancestors.add(value)
  try {
    const entries = Object.keys(value).map(key => {
      const descriptor = Object.getOwnPropertyDescriptor(value, key)
      if (!descriptor || !Object.hasOwn(descriptor, 'value')) throw new Error('invalid scheduler data')
      return [key, frozenCopy(descriptor.value, ancestors)]
    })
    if (array) {
      if (entries.length !== value.length || entries.some(([key], i) => key !== String(i)))
        throw new Error('invalid scheduler data')
      return Object.freeze(entries.map(([, item]) => item))
    }
    return Object.freeze(Object.fromEntries(entries))
  } finally {
    ancestors.delete(value)
  }
}

const revisionHash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const outcome = (id, status) => ({ id, status })

// Preserve input-order priority while adding newly unblocked tasks in O(log n).
function createReadyQueue() {
  const heap = []
  return {
    get size() { return heap.length },
    push(index) {
      let i = heap.length
      heap.push(index)
      while (i > 0) {
        const parent = (i - 1) >> 1
        if (heap[parent] <= index) break
        heap[i] = heap[parent]
        i = parent
      }
      heap[i] = index
    },
    pop() {
      const first = heap[0], last = heap.pop()
      if (heap.length) {
        let i = 0
        while (i * 2 + 1 < heap.length) {
          let child = i * 2 + 1
          if (child + 1 < heap.length && heap[child + 1] < heap[child]) child++
          if (heap[child] >= last) break
          heap[i] = heap[child]
          i = child
        }
        heap[i] = last
      }
      return first
    }
  }
}

// Use a monotonic deadline and bounded timer chunks. Node clamps oversized
// delays to 1 ms, so a single setTimeout(seconds * 1000) is not sufficient.
function deadline(end, expire) {
  let timer, cancelled = false
  function tick() {
    if (cancelled) return
    const remaining = end - performance.now()
    if (remaining <= 0) expire()
    else timer = setTimeout(tick, Math.min(2_147_483_647, Math.ceil(remaining)))
  }
  tick()
  return () => { cancelled = true; clearTimeout(timer) }
}

// The host owns real permissions, actor identity and evidence validation.
// Aborting a signal cannot forcibly terminate a noncooperative host callback.
export async function runDispatchPlan(plan, approved, { dispatch, validateResult, signal } = {}) {
  if (typeof dispatch !== 'function' || typeof validateResult !== 'function')
    throw new TypeError('dispatch and validateResult callbacks required')
  if (signal != null && (typeof signal.aborted !== 'boolean' ||
      typeof signal.addEventListener !== 'function' || typeof signal.removeEventListener !== 'function'))
    throw new TypeError('invalid cancellation signal')
  const input = frozenCopy(plan), scope = frozenCopy(approved)
  const validation = validateDispatchPlan(input, scope)
  if (!validation.ok) throw new Error('invalid dispatch plan: ' + validation.error)
  const actors = new Set([scope.director.trim().toLowerCase()])
  for (const task of input.tasks) {
    const actor = task.actor.trim().toLowerCase()
    if (actors.has(actor)) throw new Error('duplicate or director actor alias')
    actors.add(actor)
  }
  // The portable plan supplies its own approved write roots. The factory's
  // pilot-only writeRoots do not apply to external product plans.
  if (input.tasks.some(task => task.role === 'builder' && task.writePaths.some(protectedPath)))
    throw new Error('protected builder write path')
  if (input.completed?.length) throw new Error('initial completion requires independently validated evidence')

  const active = new Map(), results = new Map()
  const byId = new Map(input.tasks.map(task => [task.id, task]))
  const indexById = new Map(input.tasks.map((task, index) => [task.id, index]))
  const remaining = new Map(input.tasks.map(task => [task.id, task.dependsOn.length]))
  const dependents = new Map(input.tasks.map(task => [task.id, []]))
  const ready = createReadyQueue()
  for (const [index, task] of input.tasks.entries()) {
    if (!task.dependsOn.length) ready.push(index)
    for (const dependency of task.dependsOn) dependents.get(dependency).push(task.id)
  }
  const notifications = []
  let notificationIndex = 0, wake = null
  function notifyCompletion(result) {
    notifications.push(result)
    if (wake) { const resume = wake; wake = null; resume() }
  }
  let stopReason = null, stopTask = null, dispatchCount = 0, inFlight = 0, peakConcurrency = 0

  function stop(reason, id = null) {
    if (stopReason) return
    stopReason = reason
    stopTask = id
    for (const { controller } of active.values()) controller.abort()
  }
  const cancel = () => stop('CANCELLED')
  signal?.addEventListener('abort', cancel, { once: true })
  if (signal?.aborted) cancel()

  function start(task) {
    const controller = new AbortController()
    const end = task.seconds == null ? Infinity : performance.now() + task.seconds * 1000
    const cancelled = () => outcome(task.id, task.id === stopTask ? stopReason : 'CANCELLED')
    const ended = () => {
      // A synchronous host callback can delay the timer. Check the clock at
      // each boundary so a late result is never accepted as timely.
      if (!controller.signal.aborted && performance.now() >= end) stop('TIMED_OUT', task.id)
      return controller.signal.aborted
    }
    let onAbort, clearDeadline = () => {}
    const aborted = new Promise(resolve => {
      onAbort = () => resolve(cancelled())
      controller.signal.addEventListener('abort', onAbort, { once: true })
    })
    const work = Promise.resolve().then(async () => {
      if (ended()) return cancelled()
      dispatchCount++
      inFlight++
      peakConcurrency = Math.max(peakConcurrency, inFlight)
      try {
        let raw
        try { raw = await dispatch(task, controller.signal) }
        catch { return ended() ? cancelled() : outcome(task.id, 'FAILED') }
        if (ended()) return cancelled()
        let result
        try { result = frozenCopy(raw) }
        catch { return ended() ? cancelled() : outcome(task.id, 'INVALID_RESULT') }
        if (ended()) return cancelled()
        if (record(result) && result.status === 'DENIED') {
          stop('DENIED', task.id)
          return outcome(task.id, 'DENIED')
        }
        if (!record(result) || result.status !== 'COMPLETE' || result.taskId !== task.id ||
            result.actor !== task.actor || !revisionHash(result.revision) || !record(result.handover) ||
            result.handover.taskId !== task.id || result.handover.actor !== task.actor ||
            result.handover.revision !== result.revision) return outcome(task.id, 'INVALID_RESULT')
        const handover = validateHandover(result.handover, {
          taskId: task.id, actor: task.actor, revision: result.revision,
          paths: task.writePaths, dependencies: task.dependsOn
        })
        if (!handover.ok || !result.handover.commands.length || !result.handover.evidence.length ||
            result.handover.changedPaths.some(protectedPath))
          return outcome(task.id, 'INVALID_RESULT')
        if (ended()) return cancelled()
        let review
        try { review = await validateResult(task, result) }
        catch { return ended() ? cancelled() : outcome(task.id, 'INVALID_RESULT') }
        if (ended()) return cancelled()
        if (review?.ok !== true) return outcome(task.id, 'INVALID_RESULT')
        return { id: task.id, status: 'COMPLETE', revision: result.revision }
      } catch {
        return controller.signal.aborted ? cancelled() : outcome(task.id, 'INVALID_RESULT')
      } finally {
        inFlight--
      }
    })
    const promise = Promise.race([work, aborted]).finally(() => {
      clearDeadline()
      controller.signal.removeEventListener('abort', onAbort)
    })
    active.set(task.id, { controller })
    promise.then(notifyCompletion, () => notifyCompletion(outcome(task.id, 'INVALID_RESULT')))
    if (Number.isFinite(end)) clearDeadline = deadline(end, () => stop('TIMED_OUT', task.id))
  }

  function blockDependents(id) {
    const blocked = [...dependents.get(id)]
    for (let i = 0; i < blocked.length; i++) {
      const child = blocked[i]
      if (results.has(child) || active.has(child)) continue
      results.set(child, outcome(child, 'BLOCKED'))
      blocked.push(...dependents.get(child))
    }
  }

  try {
    for (;;) {
      while (!stopReason && active.size < (scope.maxConcurrent ?? Infinity) && ready.size) {
        const task = input.tasks[ready.pop()]
        if (!results.has(task.id)) start(task)
      }
      if (!active.size) break
      if (notificationIndex === notifications.length) await new Promise(resolve => { wake = resolve })
      const next = notifications[notificationIndex++]
      active.delete(next.id)
      results.set(next.id, next)
      if (!stopReason && next.status === 'COMPLETE') {
        for (const child of dependents.get(next.id)) {
          if (results.has(child)) continue
          const count = remaining.get(child) - 1
          remaining.set(child, count)
          if (!count) ready.push(indexById.get(child))
        }
      } else if (!stopReason) blockDependents(next.id)
    }
    if (stopReason) {
      for (const task of input.tasks)
        if (!results.has(task.id)) results.set(task.id, outcome(task.id, 'CANCELLED'))
    } else {
      for (const task of input.tasks)
        if (!results.has(task.id)) results.set(task.id, outcome(task.id, 'BLOCKED'))
    }
    const tasks = input.tasks.map(task => results.get(task.id))
    const status = stopReason ?? (tasks.every(task => task.status === 'COMPLETE') ? 'COMPLETE' : 'PARTIAL')
    return { status, tasks, dispatchCount, peakConcurrency }
  } finally {
    if (active.size) stop('CANCELLED')
    signal?.removeEventListener('abort', cancel)
  }
}
