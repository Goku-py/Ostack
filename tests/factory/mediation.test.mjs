import test from 'node:test'
import assert from 'node:assert/strict'
import { checkMediation } from '../../runtime/mediated.mjs'

const plan = {tasks:[
  {id:'a',dependsOn:[],paths:['pilots/a']},
  {id:'b',dependsOn:['a'],paths:['pilots/b']}
],completed:[]}
const rev = 'a'.repeat(64)
const prior = {task:{id:'a',owner:'builder',paths:['pilots/a']}}
const handover = {taskId:'a',actor:'builder',revision:rev,commands:['node test.mjs'],
  evidence:['evidence/check.json'],dependencies:[],changedPaths:['pilots/a/file'],nextAction:'review'}

test('dispatch requires dependencies and exclusive paths', () => {
  const event = {type:'BUILDING',actor:'builder',paths:['pilots/b']}
  assert.throws(() => checkMediation(event,{plan,taskId:'b'}),/prerequisites/)
  assert.doesNotThrow(() => checkMediation(event,{plan:{...plan,completed:['a']},taskId:'b'}))
  assert.throws(() => checkMediation({...event,paths:['pilots/c']},
    {plan:{...plan,completed:['a']},taskId:'b'}),/paths/)
  assert.throws(() => checkMediation(event,{plan:{tasks:[
    ...plan.tasks,{id:'c',dependsOn:[],paths:['pilots/a/sub']}
  ]},taskId:'b'}),/overlapping/)
})

test('handover is bound to approved paths and current revision', () => {
  const event = {type:'CHECKING',actor:'builder',revision:rev,changed:handover.changedPaths}
  const context = {plan,taskId:'a',handover}
  assert.doesNotThrow(() => checkMediation(event,context,prior))
  assert.throws(() => checkMediation({...event,revision:'b'.repeat(64)},context,prior),/handover/)
  assert.throws(() => checkMediation({...event,changed:['pilots/a/other']},context,prior),/changed paths/)
})

test('ledger identity prevents substitution of a different graph task with the same paths', () => {
  const substitutedPlan = {tasks:[{id:'other',dependsOn:[],paths:['pilots/a']}],completed:[]}
  const context = {plan:substitutedPlan,taskId:'other',handover:{...handover,taskId:'other'}}
  assert.throws(() => checkMediation({type:'BUILDING',actor:'builder',paths:['pilots/a']},
    context,prior),/task differs from ledger/)
  assert.throws(() => checkMediation({type:'CHECKING',actor:'builder',revision:rev,
    changed:handover.changedPaths},context,prior),/task differs from ledger/)
})
