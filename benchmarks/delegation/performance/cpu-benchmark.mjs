import { runDispatchPlan } from '../../../delegation/run-plan.mjs'
import { performance } from 'node:perf_hooks'
import { createHash, pbkdf2Sync } from 'node:crypto'
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
const tasks=Array.from({length:24},(_,i)=>({id:'task-'+i,actor:'worker-'+i,role:'builder',
 specialty:'CPU fixture',objective:'Hash input',dependsOn:[],writePaths:['src/fixture-'+i],
 tools:['edit'],criteria:['Digest verified']}))
const approved={director:'manager',writeRoots:['src'],tools:['edit','read'],
 roleTools:{builder:['edit'],verifier:['read'],gardener:['read']}}
const hash=s=>createHash('sha256').update(s).digest('hex')
async function run(limit) {
 let active=0,peak=0,completed=0
 const start=performance.now()
 const result=await runDispatchPlan({tasks},{...approved,maxConcurrent:limit},{
  async dispatch(t) {
   peak=Math.max(peak,++active)
   const revision=pbkdf2Sync(t.id,'fixture',15000,32,'sha256').toString('hex')
   active--
   return {status:'COMPLETE',taskId:t.id,actor:t.actor,revision,
    handover:{taskId:t.id,actor:t.actor,revision,commands:['PBKDF2-SHA256 15000'],
     evidence:[revision],dependencies:[],changedPaths:t.writePaths,nextAction:'review'}}
  },
  validateResult(t,r) { assert.equal(r.revision,pbkdf2Sync(t.id,'fixture',15000,32,'sha256').toString('hex')); completed++; return {ok:true} }
 })
 assert.equal(result.status,'COMPLETE'); assert.equal(completed,24)
 return {limit,ms:+(performance.now()-start).toFixed(3),peak,completed}
}
for(const n of [1,4,8]) await run(n)
const samples=[]
for(let i=0;i<5;i++) for(const n of (i%2?[8,4,1]:[1,4,8])) samples.push(await run(n))
const summary=[1,4,8].map(limit=>{
 const rows=samples.filter(x=>x.limit===limit), ms=rows.map(x=>x.ms).sort((a,b)=>a-b)
 return {limit,medianMs:ms[2],minMs:ms[0],maxMs:ms[4],peaks:rows.map(x=>x.peak)}
})
writeFileSync(new URL('./cpu-results.json',import.meta.url),JSON.stringify({workload:'24 independent PBKDF2-SHA256 operations, 15000 iterations each, repeated for validation. Synchronous CPU work in Node main thread.',samples,summary},null,2)+'\n')
console.log(JSON.stringify(summary,null,2))
