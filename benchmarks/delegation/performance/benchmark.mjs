import { runDispatchPlan } from '../../../delegation/run-plan.mjs'
import { performance } from 'node:perf_hooks'
import { setTimeout as delay } from 'node:timers/promises'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import os from 'node:os'
import { writeFileSync } from 'node:fs'

const tasks = Array.from({length: 24}, (_,i) => ({
  id: 'task-'+i, actor: 'worker-'+i, role: 'builder',
  specialty: 'performance fixture', objective: 'Produce a deterministic digest',
  dependsOn: i >= 16 ? ['task-'+(i-16)] : [],
  writePaths: ['src/fixture-'+i], tools: ['edit'], criteria: ['Digest verified']
}))
const approved = {director:'manager',writeRoots:['src'],tools:['edit','read'],
 roleTools:{builder:['edit'],verifier:['read'],gardener:['read']}}
const hash = s => createHash('sha256').update(s).digest('hex')
async function run(limit) {
  let active=0, peak=0, completed=new Set()
  const start=performance.now()
  const report=await runDispatchPlan({tasks},{...approved,maxConcurrent:limit},{
    async dispatch(t) {
      assert(t.dependsOn.every(id=>completed.has(id)))
      peak=Math.max(peak,++active)
      await delay(20) // simulated external I/O, not a model call
      const revision=hash(t.id)
      active--
      return {status:'COMPLETE',taskId:t.id,actor:t.actor,revision,
        handover:{taskId:t.id,actor:t.actor,revision,commands:['fixture digest'],
          evidence:[revision],dependencies:t.dependsOn,changedPaths:t.writePaths,nextAction:'review'}}
    },
    validateResult(t,r) {
      assert.equal(r.revision,hash(t.id))
      completed.add(t.id)
      return {ok:true}
    }
  })
  assert.equal(report.status,'COMPLETE')
  assert.equal(completed.size,tasks.length)
  assert.equal(report.peakConcurrency,peak)
  return {limit,ms:+(performance.now()-start).toFixed(3),peak,completed:completed.size}
}
for (const n of [1,4,8]) await run(n)
const samples=[]
for(let round=0;round<5;round++)
  for(const limit of (round%2 ? [8,4,1] : [1,4,8])) samples.push(await run(limit))
const summary=[1,4,8].map(limit=>{
 const rows=samples.filter(x=>x.limit===limit), ms=rows.map(x=>x.ms).sort((a,b)=>a-b)
 return {limit,medianMs:ms[2],minMs:ms[0],maxMs:ms[4],peaks:rows.map(x=>x.peak),completed:rows.map(x=>x.completed)}
})
const report={environment:{node:process.version,os:os.platform()+' '+os.release(),cpu:os.cpus()[0]?.model},
 workload:'24 tasks, 16 independent roots, 8 dependent tasks, 20ms simulated I/O per task, SHA256 evidence verification; 1 warmup per limit, 5 measured runs per limit',
 samples,summary}
writeFileSync(new URL('./results.json',import.meta.url),JSON.stringify(report,null,2)+'\n')
console.log(JSON.stringify({environment:report.environment,summary},null,2))
