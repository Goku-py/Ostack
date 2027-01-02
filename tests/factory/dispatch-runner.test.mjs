import test from 'node:test'
import assert from 'node:assert/strict'
import { runDispatchPlan } from '../../delegation/run-plan.mjs'

const approved = (maxConcurrent = 2) => ({
  director: 'director', writeRoots: ['src'], tools: ['read', 'edit', 'test'],
  roleTools: { builder: ['read', 'edit', 'test'], verifier: ['read', 'test'], gardener: ['read'] },
  maxConcurrent, maxDispatches: 20
})
const task = (id, dependsOn = [], role = 'builder') => ({
  id, actor: 'actor-' + id, role, specialty: 'fixture', objective: 'Exercise ' + id,
  dependsOn, writePaths: role === 'builder' ? ['src/' + id] : [],
  tools: role === 'builder' ? ['read', 'edit', 'test'] : ['read', 'test'],
  criteria: ['Check ' + id], seconds: 10
})
const plan = tasks => ({ tasks, completed: [] })
const result = t => ({ status: 'COMPLETE', taskId: t.id, actor: t.actor,
  revision: 'a'.repeat(64), handover: { taskId: t.id, actor: t.actor,
    revision: 'a'.repeat(64), evidence: ['fixture:' + t.id], commands: ['fixture'],
    dependencies: t.dependsOn, changedPaths: t.writePaths, nextAction: 'review' } })
const validateResult = (t, r) => ({ ok: r.handover.taskId === t.id })

test('dispatches ready tasks within the cap and waits for validated dependencies', async () => {
  const events = [], finished = new Set()
  let active = 0, peak = 0
  const tasks = [task('a'), task('b'), task('review', ['a', 'b'], 'verifier')]
  const run = await runDispatchPlan(plan(tasks), approved(), {
    dispatch: async t => {
      if (t.id === 'review') assert.ok(finished.has('a') && finished.has('b'))
      events.push(t.id); peak = Math.max(peak, ++active)
      await new Promise(resolve => setImmediate(resolve))
      active--; return result(t)
    },
    validateResult: (t, r) => { finished.add(t.id); return validateResult(t, r) }
  })
  assert.equal(run.status, 'COMPLETE')
  assert.equal(run.dispatchCount, 3)
  assert.equal(run.peakConcurrency, peak)
  assert.equal(peak, 2)
  assert.equal(events.at(-1), 'review')
})

test('failed evidence blocks dependents and does not retry or block unrelated tasks', async () => {
  const calls = []
  const run = await runDispatchPlan(plan([task('a'), task('b'), task('review', ['a'], 'verifier')]), approved(), {
    dispatch: async t => { calls.push(t.id); return result(t) },
    validateResult: (t, r) => t.id === 'a' ? { ok: false } : validateResult(t, r)
  })
  assert.equal(run.status, 'PARTIAL')
  assert.deepEqual(calls.sort(), ['a', 'b'])
  assert.equal(run.tasks.find(t => t.id === 'review').status, 'BLOCKED')
  assert.equal(run.tasks.find(t => t.id === 'b').status, 'COMPLETE')
})

test('denial and cancellation stop future dispatch', async () => {
  let calls = 0
  const denied = await runDispatchPlan(plan([task('a'), task('b')]), approved(1), {
    dispatch: async () => { calls++; return { status: 'DENIED' } }, validateResult
  })
  assert.equal(denied.status, 'DENIED')
  assert.equal(calls, 1)
  const controller = new AbortController()
  controller.abort()
  const cancelled = await runDispatchPlan(plan([task('a')]), approved(), {
    signal: controller.signal, dispatch: async t => { calls++; return result(t) }, validateResult
  })
  assert.equal(cancelled.status, 'CANCELLED')
  assert.equal(calls, 1)
})

test('rejects invalid plans and does not dispatch unbound results', async () => {
  let calls = 0
  const opts = { dispatch: async t => { calls++; return { ...result(t), actor: 'other' } }, validateResult }
  await assert.rejects(() => runDispatchPlan(plan([task('a'), { ...task('b'), writePaths: ['src/a'] }]), approved(), opts))
  assert.equal(calls, 0)
  const run = await runDispatchPlan(plan([task('a')]), approved(), opts)
  assert.notEqual(run.status, 'COMPLETE')
  assert.notEqual(run.tasks[0].status, 'COMPLETE')
})

test('rejects protected writes before dispatch and incomplete handovers before host validation', async () => {
  let calls = 0, validations = 0
  for (const path of ['src/tests/a.ts', 'src/.env.local', 'src/AGENTS.md', 'src/.git/config']) {
    const unsafe = { ...task('a'), writePaths: [path] }
    await assert.rejects(() => runDispatchPlan(plan([unsafe]), approved(), {
      dispatch: async t => { calls++; return result(t) }, validateResult
    }))
  }
  assert.equal(calls, 0)
  const run = await runDispatchPlan(plan([task('a')]), approved(), {
    dispatch: async t => { const r = result(t); delete r.handover.evidence; return r },
    validateResult: () => { validations++; return { ok: true } }
  })
  assert.equal(run.tasks[0].status, 'INVALID_RESULT')
  assert.equal(validations, 0)
})

test('rejects case-only actor aliases before dispatch', async () => {
  const opts = { dispatch: async () => { throw new Error('must not dispatch') }, validateResult }
  const a = task('a'), b = task('b')
  b.actor = a.actor.toUpperCase()
  await assert.rejects(() => runDispatchPlan(plan([a, b]), approved(), opts))
  a.actor = 'DIRECTOR'
  await assert.rejects(() => runDispatchPlan(plan([a]), approved(), opts))
})

test('does not invoke result accessors or expose mutable plan data to callbacks', async () => {
  let accessed = false
  const input = plan([task('a')])
  const run = await runDispatchPlan(input, approved(), {
    dispatch: async t => {
      assert.equal(Object.isFrozen(t), true)
      assert.equal(Object.isFrozen(t.writePaths), true)
      input.tasks[0].actor = 'changed-outside'
      return Object.defineProperty({}, 'status', { enumerable: true, get() { accessed = true; return 'DENIED' } })
    }, validateResult
  })
  assert.equal(accessed, false)
  assert.equal(run.tasks[0].status, 'INVALID_RESULT')
})

test('a timeout aborts active work and launches no later task', async () => {
  let calls = 0, aborted = false
  const slow = { ...task('a'), seconds: 1 }
  const run = await runDispatchPlan(plan([slow, task('b')]), approved(1), {
    dispatch: (_, signal) => {
      calls++
      signal.addEventListener('abort', () => { aborted = true }, { once: true })
      return new Promise(() => {})
    }, validateResult
  })
  assert.equal(run.status, 'TIMED_OUT')
  assert.equal(calls, 1)
  assert.equal(aborted, true)
})

test('starts newly ready work without waiting for unrelated workers', async () => {
  let releaseSlow
  const slow = new Promise(resolve => { releaseSlow = resolve })
  const validated = new Set(), started = []
  const tasks = [task('slow'), task('fast'), task('after-fast', ['fast']),
    task('after-slow', ['slow']), task('join', ['after-fast', 'after-slow'], 'verifier')]
    .map(t => ({ ...t, seconds: 3 }))
  const run = await runDispatchPlan(plan(tasks), approved(2), {
    async dispatch(t) {
      started.push(t.id)
      assert.ok(t.dependsOn.every(id => validated.has(id)))
      if (t.id === 'slow') await slow
      if (t.id === 'after-fast') releaseSlow()
      return result(t)
    },
    validateResult(t) { validated.add(t.id); return { ok: true } }
  })
  assert.equal(run.status, 'COMPLETE')
  assert.ok(started.indexOf('after-fast') < started.indexOf('after-slow'))
  assert.equal(started.at(-1), 'join')
})

test('keeps input priority when a dependency becomes ready', async () => {
  const started = []
  const run = await runDispatchPlan(plan([task('late', ['first']), task('first'), task('other')]), approved(1), {
    dispatch(t) { started.push(t.id); return result(t) }, validateResult
  })
  assert.equal(run.status, 'COMPLETE')
  assert.deepEqual(started, ['first', 'late', 'other'])
})

test('blocks all descendants of a failed task even when listed first', async () => {
  const started = []
  const tasks = [task('leaf', ['middle']), task('middle', ['root']), task('root'), task('independent')]
  const run = await runDispatchPlan(plan(tasks), approved(2), {
    dispatch(t) { started.push(t.id); return result(t) },
    validateResult(t) { return { ok: t.id !== 'root' } }
  })
  assert.equal(run.status, 'PARTIAL')
  assert.deepEqual(started, ['root', 'independent'])
  assert.deepEqual(run.tasks.map(t => t.status), ['BLOCKED', 'BLOCKED', 'INVALID_RESULT', 'COMPLETE'])
})

test('handles a wide graph without duplicate dispatch or exceeding the cap', async () => {
  const tasks = Array.from({ length: 300 }, (_, i) => task(`wide-${i}`))
  const seen = new Set()
  let active = 0, peak = 0
  const run = await runDispatchPlan(plan(tasks), { ...approved(7), maxDispatches: 300 }, {
    async dispatch(t) {
      assert.equal(seen.has(t.id), false)
      seen.add(t.id)
      peak = Math.max(peak, ++active)
      await new Promise(resolve => setImmediate(resolve))
      active--
      return result(t)
    }, validateResult
  })
  assert.equal(run.status, 'COMPLETE')
  assert.equal(seen.size, 300)
  assert.equal(peak, 7)
  assert.equal(run.peakConcurrency, 7)
})

test('denial signals other active work and prevents further dispatch', async () => {
  const started = [], aborted = []
  const run = await runDispatchPlan(plan([task('waiting'), task('denied'), task('later')]), approved(2), {
    dispatch(t, signal) {
      started.push(t.id)
      if (t.id === 'denied') return { status: 'DENIED' }
      signal.addEventListener('abort', () => aborted.push(t.id), { once: true })
      return new Promise(() => {})
    }, validateResult
  })
  assert.equal(run.status, 'DENIED')
  assert.deepEqual(started, ['waiting', 'denied'])
  assert.deepEqual(aborted, ['waiting'])
  assert.deepEqual(run.tasks.map(t => t.status), ['CANCELLED', 'DENIED', 'CANCELLED'])
})
