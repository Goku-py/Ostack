import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { appendMediated } from '../../runtime/mediated.mjs'
import { audit, digest, evidence, revision } from '../../tools/engine.mjs'

// The temporary project contains only synthetic test data.
test('mediated append gates dispatch and handover before recording a full lifecycle', () => {
  const home = process.cwd()
  const root = mkdtempSync(join(tmpdir(), 'factory-mediation-'))
  try {
    process.chdir(root)
    mkdirSync('pilots/sample', {recursive:true})
    mkdirSync('evidence/run', {recursive:true})
    const product = 'pilots/sample'
    const code = product + '/app.js'
    const ledger = 'evidence/run/events.jsonl'
    const output = 'evidence/run/check.txt'
    writeFileSync(code, 'fixture')
    writeFileSync(output, 'synthetic fixture result')
    const rev = revision(product)
    const task = {
      id:'sample',objective:'Display a valid time',restatement:'Format seconds',
      baseline:rev,risk:'R1',profile:'QUICK',modifiers:[],scope:'formatter',
      nonGoals:['scheduling'],owner:'builder',paths:[product],tools:['node','edit'],
      criteria:['display a time'],checks:['behavior'],approver:'human',
      budget:{seconds:3600,tokens:null,retries:2,spend:0},
      stop:['budget exhausted'],rollback:'set aside fixture'
    }
    const plan = {tasks:[{id:task.id,dependsOn:[],paths:[product]}],completed:[]}
    const context = {plan,taskId:task.id}
    const send = (event, ctx) => appendMediated(ledger,event,product,ctx)
    send({type:'PROPOSED',task})
    send({type:'APPROVED',actor:'human',contract:digest(task),source:'fixture approval'})
    const build = {type:'BUILDING',actor:task.owner,paths:task.paths,tools:task.tools}
    const before = readFileSync(ledger,'utf8')
    assert.throws(() => send(build), /plan context/)
    assert.throws(() => send(build,{...context,taskId:'missing'}), /unknown task/)
    assert.equal(readFileSync(ledger,'utf8'), before)
    send(build,context)
    const checking = {type:'CHECKING',actor:task.owner,revision:rev,changed:[code],
      summary:'Synthetic fixture handover',issues:[]}
    const handover = {taskId:task.id,actor:task.owner,revision:rev,
      commands:['node fixture'],evidence:[output],dependencies:[],
      changedPaths:[code],nextAction:'review'}
    const built = readFileSync(ledger,'utf8')
    assert.throws(() => send(checking,context), /handover/)
    assert.throws(() => send(checking,{...context,handover:{...handover,revision:'b'.repeat(64)}}), /handover/)
    assert.equal(readFileSync(ledger,'utf8'), built)
    send(checking,{...context,handover})
    const results = [evidence('behavior','PASS',output)]
    send({type:'CHECKED',revision:rev,results})
    send({type:'VERIFYING',actor:'critic',mode:'fresh',source:'fixture review',revision:rev})
    send({type:'VERIFIED',actor:'critic',revision:rev,results})
    send({type:'READY_FOR_REVIEW',revision:rev})
    assert.equal(audit(ledger,product).status,'READY_FOR_REVIEW')
  } finally {
    process.chdir(home)
    rmSync(root,{recursive:true,force:true})
  }
})
