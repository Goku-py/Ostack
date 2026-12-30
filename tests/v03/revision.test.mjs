import test from 'node:test'
import assert from 'node:assert/strict'
import {validateHandover,evaluateTransition} from '../../core/v03/contracts.mjs'

test('revision binding requires a SHA-256 digest',()=>{
  const h={taskId:'a',actor:'builder',revision:'unbound',commands:['node check'],evidence:['evidence/a'],
    dependencies:[],changedPaths:['pilots/a/file'],nextAction:'Verify'}
  assert.equal(validateHandover(h,{taskId:'a',actor:'builder',revision:'unbound',paths:['pilots/a'],dependencies:[]}).ok,false)
  assert.equal(evaluateTransition({from:'VERIFIED',to:'READY_FOR_REVIEW',revision:'unbound',verifiedRevision:'unbound'}).ok,false)
})
test('repair exhaustion explicitly blocks progression',()=>{
  const result=evaluateTransition({from:'REPAIR_REQUIRED',to:'BUILDING',attempts:2,maxRetries:2})
  assert.equal(result.ok,false)
  assert.equal(result.status,'BLOCKED')
})
