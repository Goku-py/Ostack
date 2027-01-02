import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { performance } from 'node:perf_hooks'
import { setImmediate as nextTurn } from 'node:timers/promises'
import { contentHash, snapshotRevision } from '../core/integration/queue.mjs'
import { simulateBatchQueue } from '../core/integration/batch.mjs'
import { planReviewSweep } from '../core/review/sweep.mjs'
import { runDispatchPlan } from '../delegation/run-plan.mjs'

// These workloads use in-process callbacks. They do not launch models, agents,
// browsers, Git, or network requests. Timing measures only this local fixture.
const sha256 = value => createHash('sha256').update(value).digest('hex')
const elapsed = start => +(performance.now() - start).toFixed(3)

function makePlan({ wide = false } = {}) {
  const id = (layer, lane) => `task-${String(layer * 20 + lane).padStart(3, '0')}`
  const tasks = []
  for (let layer = 0; layer < 10; layer++) {
    for (let lane = 0; lane < 20; lane++) {
      const taskId = id(layer, lane)
      tasks.push({
        id: taskId,
        actor: `worker-${taskId}`,
        role: 'builder',
        specialty: 'synthetic fixture',
        objective: 'Complete the local fixture',
        dependsOn: layer && !wide ? [id(layer - 1, lane), id(layer - 1, (lane + 1) % 20)] : [],
        writePaths: [`pilots/benchmark/${taskId}`],
        tools: ['node', 'edit'],
        criteria: ['Return a matching synthetic handover'],
        seconds: 30
      })
    }
  }
  return { tasks, completed: [] }
}

async function dispatchWorkload() {
  const runs = []
  const configurations = [
    ...[1, 4, 16].map(maxConcurrent => ({ topology: 'layered', maxConcurrent })),
    { topology: 'wide', maxConcurrent: 200 }
  ]
  for (const { topology, maxConcurrent } of configurations) {
    const plan = makePlan({ wide: topology === 'wide' })
    const approved = {
      director: 'director', writeRoots: ['pilots/benchmark'], tools: ['node', 'edit'],
      roleTools: { builder: ['node', 'edit'], verifier: ['node'], gardener: ['node'] },
      maxConcurrent, maxDispatches: plan.tasks.length
    }
    let active = 0, observedPeak = 0, dispatches = 0
    const started = new Set(), validated = new Set()
    const start = performance.now()
    const result = await runDispatchPlan(plan, approved, {
      signal: new AbortController().signal,
      async dispatch(task, signal) {
        assert.equal(signal.aborted, false)
        assert.equal(started.has(task.id), false, 'task dispatched twice')
        assert.ok(task.dependsOn.every(id => validated.has(id)), 'dependency not yet validated')
        started.add(task.id)
        dispatches++
        active++
        observedPeak = Math.max(observedPeak, active)
        try {
          await nextTurn()
          const revision = sha256(task.id)
          return {
            status: 'COMPLETE', taskId: task.id, actor: task.actor, revision,
            handover: { taskId: task.id, actor: task.actor, revision, evidence: ['synthetic:callback'],
              commands: ['synthetic:callback'], dependencies: task.dependsOn,
              changedPaths: task.writePaths, nextAction: 'review' }
          }
        } finally {
          active--
        }
      },
      validateResult(task, result) {
        assert.equal(result.status, 'COMPLETE')
        assert.equal(result.taskId, task.id)
        assert.equal(result.actor, task.actor)
        assert.equal(result.revision, sha256(task.id))
        assert.equal(result.handover.revision, result.revision)
        validated.add(task.id)
        return { ok: true }
      }
    })
    const elapsedMs = elapsed(start)
    assert.equal(result.status, 'COMPLETE')
    assert.equal(result.dispatchCount, plan.tasks.length)
    assert.equal(dispatches, plan.tasks.length)
    assert.equal(validated.size, plan.tasks.length)
    assert.equal(active, 0)
    assert.equal(observedPeak, maxConcurrent)
    assert.ok(result.peakConcurrency <= maxConcurrent)
    assert.equal(result.tasks.filter(task => task.status === 'COMPLETE').length, plan.tasks.length)
    runs.push({ topology, maxConcurrent, dispatches, observedPeak, schedulerPeak: result.peakConcurrency, elapsedMs })
  }
  return { tasks: 200, layeredDepth: 10, runs }
}

function reviewWorkload() {
  const head = 'a'.repeat(40), oldHead = 'b'.repeat(40)
  const observedAt = '2027-01-02T00:00:00Z', nowMs = Date.parse(observedAt)
  const check = { head, status: 'PASS', observedAt, evidence: ['fixture:check'] }
  const pullRequests = Array.from({ length: 200 }, (_, index) => {
    const number = index + 1
    const base = {
      number, head, author: 'author', builder: 'builder', risk: 'R1', paths: ['src/app.ts'],
      mergeState: 'CLEAN', state: { head, observedAt, complete: true }, ci: { ...check },
      verification: { ...check, reviewer: 'reviewer' }, findings: []
    }
    switch (index % 5) {
      case 1: base.ci.head = oldHead; break
      case 2: base.findings = [{ id: 'bug', head, status: 'OPEN', severity: 'BLOCKING' }]; break
      case 3: base.findings = [{ id: 'note', head, status: 'OPEN', severity: 'NONBLOCKING' }]; break
      case 4: base.paths = ['src/auth.ts']; break
    }
    return base
  })
  const result = planReviewSweep({ version: 1, pullRequests }, { nowMs })
  const counts = Object.fromEntries(['READY_FOR_LANDING_QUEUE', 'WAIT', 'REPAIR', 'INVESTIGATE', 'HUMAN_REVIEW']
    .map(action => [action, result.decisions.filter(decision => decision.action === action).length]))
  assert.equal(result.decisions.length, pullRequests.length)
  assert.deepEqual(Object.values(counts), [40, 40, 40, 40, 40])
  return { pullRequests: pullRequests.length, decisions: counts }
}

function batchWorkload() {
  const base = { a: 'off', b: 'off', c: 'off' }
  const baseRevision = snapshotRevision(base)
  const candidates = ['a', 'b', 'c'].map(id => ({ id, baseRevision,
    changes: [{ path: id, before: contentHash('off'), content: 'on' }] }))
  const result = simulateBatchQueue(base, candidates, (files, revision) => ({
    revision, status: files.b === 'on' ? 'FAIL' : 'PASS'
  }))
  assert.deepEqual(result.results.map(item => item.status), ['ACCEPTED', 'REJECTED', 'ACCEPTED'])
  assert.deepEqual(result.files, { a: 'on', b: 'off', c: 'on' })
  assert.ok(result.checks.some(check => check.status === 'FAIL' && check.ids.length > 1))
  const interaction = simulateBatchQueue(base, candidates.slice(0, 2), (files, revision) => ({
    revision, status: files.a === 'on' && files.b === 'on' ? 'FAIL' : 'PASS'
  }))
  assert.deepEqual(interaction.results.map(item => item.status), ['ACCEPTED', 'REJECTED'])
  assert.deepEqual(base, { a: 'off', b: 'off', c: 'off' })
  return { candidates: candidates.length, statuses: result.results.map(item => item.status),
    checks: result.checks.length, interactionStatuses: interaction.results.map(item => item.status) }
}

const workloads = [
  ['dispatch-200-task-dag', dispatchWorkload],
  ['review-triage', reviewWorkload],
  ['batch-split', batchWorkload]
]
const results = []
for (const [name, run] of workloads) {
  const start = performance.now()
  try {
    const metrics = await run()
    results.push({ name, status: 'PASS', elapsedMs: elapsed(start), metrics })
  } catch (error) {
    results.push({ name, status: 'FAIL', elapsedMs: elapsed(start), error: error.message })
  }
}
console.log(JSON.stringify({ scope: 'local synthetic callbacks', node: process.version,
  modelInvocations: 0, nativeAgents: 0, costMeasured: false, browserVerification: 'NOT_RUN', results }, null, 2))
if (results.some(result => result.status !== 'PASS')) process.exitCode = 1
