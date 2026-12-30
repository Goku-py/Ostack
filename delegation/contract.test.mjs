import test from 'node:test'
import assert from 'node:assert/strict'
import { validateDispatchPlan, readyTasks } from './contract.mjs'

const approved = { director: 'director', writeRoots: ['src'], tools: ['read', 'edit', 'test'],
  maxConcurrent: 2, maxDispatches: 5, roleTools: {
    builder: ['read', 'edit', 'test'], verifier: ['read', 'test'], gardener: ['read'] } }
const task = (id, role, writePaths, dependsOn = []) => ({
  id, actor: 'session-' + id, role, specialty: 'domain-specific ' + id,
  objective: 'Deliver ' + id, dependsOn, writePaths, tools: ['read', 'test'],
  criteria: ['Observable result'], seconds: 120
})
const a = task('a', 'builder', ['src/ui'])
const b = task('b', 'builder', ['src/api'])
const review = task('review', 'verifier', [], ['a', 'b'])
const plan = { tasks: [a, b, review], completed: [] }

test('open-ended specialties and independent tasks', () => {
  assert.equal(validateDispatchPlan(plan, approved).ok, true)
  assert.deepEqual(readyTasks(plan, approved).tasks, ['a', 'b'])
  assert.deepEqual(readyTasks(plan, approved, ['a']).tasks, ['b'])
  assert.deepEqual(readyTasks({ ...plan, completed: ['a', 'b'] }, approved).tasks, ['review'])
})
test('reject overlapping writers and traversal', () => {
  for (const p of ['src/ui/nested', 'SRC/UI', '../escape', 'src/../secret', 'src/CON.txt'])
    assert.equal(validateDispatchPlan({ tasks: [a, { ...b, writePaths: [p] }] }, approved).ok, false)
})
test('reject privilege escalation and reviewer writes', () => {
  for (const change of [{ tools: ['admin'] }, { actor: 'director' }, { actor: a.actor },
    { role: 'verifier' }, { writePaths: ['other'] }, { role: 'unknown' }, { criteria: [] }])
    assert.equal(validateDispatchPlan({ tasks: [a, { ...b, ...change }] }, approved).ok, false)
})
test('reject cycles, missing dependencies and premature completion', () => {
  for (const p of [
    { tasks: [{ ...a, dependsOn: ['b'] }, { ...b, dependsOn: ['a'] }] },
    { tasks: [{ ...a, dependsOn: ['missing'] }] },
    { ...plan, completed: ['review'] }
  ]) assert.equal(validateDispatchPlan(p, approved).ok, false)
})
test('bound dispatch and concurrency', () => {
  assert.equal(validateDispatchPlan(plan, { ...approved, maxDispatches: 2 }).ok, false)
  assert.equal(readyTasks(plan, approved, ['review']).ok, false)
  assert.equal(readyTasks(plan, approved, ['a', 'b', 'review']).ok, false)
  assert.deepEqual(readyTasks(plan, approved, ['a', 'b']).tasks, [])
})

test('read-only roles cannot request builder tools', () => {
  assert.equal(validateDispatchPlan({ tasks: [{ ...review, dependsOn: [], tools: ['edit'] }] }, approved).ok, false)
  assert.equal(validateDispatchPlan({ tasks: [task('learn', 'gardener', [])] }, approved).ok, false)
})
