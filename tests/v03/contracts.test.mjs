import test from 'node:test'
import assert from 'node:assert/strict'
import {validatePlan,canDispatch,validateHandover,evaluateTransition} from '../../core/v03/contracts.mjs'
import {normalizeHandover,normalizeCapability,normalizeDecision,capabilityDecision} from '../../adapters/v03/normalize.mjs'

const a={id:'a',dependsOn:[],paths:['pilots/a']}
const b={id:'b',dependsOn:['a'],paths:['pilots/b']}
const plan={tasks:[b,a],completed:[]}
const rev='a'.repeat(64)
const h={taskId:'a',actor:'builder',revision:rev,commands:['node check.mjs'],evidence:['evidence/check.json'],
  dependencies:[],changedPaths:['pilots/a/file.mjs'],nextAction:'Independent verification'}
const ctx={taskId:'a',actor:'builder',revision:rev,paths:['pilots/a'],dependencies:[]}
const native=(type,value)=>({runtime:'codex',mode:'native',[type]:value})
const simulated=value=>({runtime:'fixture',mode:'simulated',record:value})
const capability={name:'revision',available:true,classification:'ENFORCED',boundary:'local validator',
  evidence:'evidence/check.json',fallback:'block'}

test('deterministic DAG order and prerequisite dispatch',()=>{
  assert.deepEqual(validatePlan(plan).order,['a','b'])
  assert.deepEqual(validatePlan({tasks:[a,b]}).order,['a','b'])
  assert.equal(canDispatch(plan,'a').ok,true)
  assert.equal(canDispatch(plan,'b').ok,false)
  assert.equal(canDispatch({...plan,completed:['a']},'b').ok,true)
  assert.equal(canDispatch({...plan,completed:['a']},'a').ok,false)
})
test('reject cycles, missing prerequisites, unknown completions and duplicates',()=>{
  for (const p of [
    {tasks:[{...a,dependsOn:['b']},b]}, {tasks:[{...a,dependsOn:['missing']}]},
    {tasks:[a],completed:['missing']}, {tasks:[a,a]}, {tasks:[a,b],completed:['b']}
  ]) assert.equal(validatePlan(p).ok,false)
})
test('reject conflicting and ambiguous write ownership',()=>{
  for(const path of ['pilots/A/sub','pilots/a','pilots/a/../x','pilots/a.','pilots/CON.txt','/outside','pilots//x'])
    assert.equal(validatePlan({tasks:[a,{...b,paths:[path]}]}).ok,false,path)
})
test('handover binds actor, task, revision, paths and dependencies',()=>{
  assert.equal(validateHandover(h,ctx).ok,true)
  for(const change of [{actor:'other'},{revision:'b'.repeat(64)},{taskId:'b'},{nextAction:''},
    {commands:[]},{evidence:[]},{changedPaths:['pilots/b/file']},{dependencies:['missing']}])
    assert.equal(validateHandover({...h,...change},ctx).ok,false)
})
test('state gates reject illegal transitions, stale verification and exhausted repairs',()=>{
  assert.equal(evaluateTransition({from:'APPROVED',to:'BUILDING'}).ok,true)
  assert.equal(evaluateTransition({from:'APPROVED',to:'READY_FOR_REVIEW'}).ok,false)
  for(const [from,to] of [['VERIFYING','VERIFIED'],['VERIFIED','READY_FOR_REVIEW'],['READY_FOR_REVIEW','ACCEPTED']]) {
    assert.equal(evaluateTransition({from,to,revision:rev,verifiedRevision:rev}).ok,true)
    assert.equal(evaluateTransition({from,to,revision:rev,verifiedRevision:'b'.repeat(64)}).ok,false)
  }
  assert.equal(evaluateTransition({from:'REPAIR_REQUIRED',to:'BUILDING',attempts:1}).attempts,2)
  assert.equal(evaluateTransition({from:'REPAIR_REQUIRED',to:'BUILDING',attempts:2}).ok,false)
  assert.equal(evaluateTransition({from:'ACCEPTED',to:'RELEASED'}).ok,false)
})
test('native and simulated envelopes normalize equal data and decisions',()=>{
  const n=normalizeHandover('codex',native('handover',h))
  const s=normalizeHandover('simulated',simulated(h))
  assert.equal(n.ok,true); assert.equal(s.ok,true); assert.deepEqual(n.value,s.value)
  assert.equal(n.provenance,'native'); assert.equal(s.provenance,'simulated')
  for(const d of [{from:'APPROVED',to:'BUILDING'},{from:'APPROVED',to:'RELEASED'}])
    assert.deepEqual(normalizeDecision('codex',native('decision',d)),normalizeDecision('simulated',simulated(d)))
  assert.equal(normalizeHandover('codex',simulated(h)).ok,false)
})
test('simulated capabilities cannot establish enforcement',()=>{
  const n=native('capability',capability), s=simulated(capability)
  assert.deepEqual(normalizeCapability('codex',n).value,normalizeCapability('simulated',s).value)
  assert.equal(capabilityDecision('codex',n,true).ok,true)
  assert.equal(capabilityDecision('simulated',s,true).ok,false)
  assert.equal(capabilityDecision('simulated',s,false).ok,true)
})
