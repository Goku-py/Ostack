import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { FACTORY_AGENT_IDS, SPECIALIST_IDS, PORTABLE_ROLES, FINAL_VERIFIER_ID } from './team.mjs'
import { normalizeAdvisory, normalizeDecision } from './normalize.mjs'
import { validateTeamRecords } from './validate-advisory.mjs'

const wrap = (type, value) => ({runtime:'opencode',mode:'native',[type]:value})
const context = {taskId:'research',actor:'research-instance',nativeAgentId:SPECIALIST_IDS[0],role:'verifier'}
const report = {
  taskId:context.taskId,actor:context.actor,agentId:context.nativeAgentId,decision:'ADVISORY',
  findings:['Observed fixture behavior'],recommendation:'Inspect boundary before implementation',
  evidence:['Existing local note'],limitations:['No external source access']
}
const revision = 'a'.repeat(64)
const finalContext = {nativeAgentId:FINAL_VERIFIER_ID,role:'verifier'}
const final = wrap('decision',{from:'VERIFYING',to:'VERIFIED',revision,verifiedRevision:revision})
const envelope = wrap('advisory',report)

test('team IDs keep existing portable roles and map specialists to advisory verifier assignments', () => {
  assert.equal(FACTORY_AGENT_IDS.length,8)
  assert.equal(new Set(FACTORY_AGENT_IDS).size,8)
  assert.equal(PORTABLE_ROLES['factory-director'],'director')
  assert.equal(PORTABLE_ROLES['factory-builder'],'builder')
  assert.equal(PORTABLE_ROLES['factory-gardener'],'gardener')
  assert.equal(PORTABLE_ROLES[FINAL_VERIFIER_ID],'verifier')
  for (const id of SPECIALIST_IDS) assert.equal(PORTABLE_ROLES[id],'verifier')
})

test('specialists cannot approve themselves or impersonate another assignment', () => {
  assert.equal(normalizeAdvisory(envelope,context).ok,true)
  assert.equal(normalizeAdvisory(wrap('advisory',{...report,findings:[]}),context).ok,false)
  assert.equal(normalizeAdvisory(wrap('advisory',{...report,evidence:[]}),context).ok,false)
  assert.equal(normalizeAdvisory(wrap('advisory',{...report,decision:'BLOCKED',findings:[],evidence:[]}),context).ok,true)
  assert.equal(normalizeAdvisory(wrap('advisory',{...report,decision:'BLOCKED',limitations:[]}),context).ok,false)
  assert.equal(normalizeAdvisory(wrap('advisory',{...report,decision:'VERIFIED'}),context).ok,false)
  assert.equal(normalizeAdvisory(wrap('advisory',{...report,agentId:FINAL_VERIFIER_ID}),context).ok,false)
  assert.equal(normalizeAdvisory(envelope,{...context,nativeAgentId:SPECIALIST_IDS[1]}).ok,false)
  assert.equal(normalizeAdvisory(envelope,{...context,actor:'other'}).ok,false)
  assert.equal(normalizeAdvisory(envelope,{...context,taskId:'other'}).ok,false)
  assert.equal(normalizeAdvisory(envelope,{...context,role:'builder'}).ok,false)
  assert.equal(normalizeAdvisory(envelope).ok,false)
  assert.equal(normalizeDecision(final,finalContext).ok,true)
  assert.equal(normalizeDecision(final,context).ok,false)
  assert.equal(normalizeDecision(final, {nativeAgentId:FINAL_VERIFIER_ID,role:'builder'}).ok,false)
  assert.equal(normalizeDecision(final).ok,false)
})

test('batch record validator accepts advisory and matching final decision, rejects unsupported records', () => {
  assert.deepEqual(validateTeamRecords({records:[{context,envelope},{context:finalContext,envelope:final}]}),{ok:true,count:2})
  assert.equal(validateTeamRecords({records:[{context,envelope:final}]}).ok,false)
  assert.equal(validateTeamRecords({records:[{context,envelope:wrap('decision',{from:'APPROVED',to:'BUILDING'})}]}).ok,false)
  assert.equal(validateTeamRecords({records:[]}).ok,false)
  assert.equal(validateTeamRecords({records:[null]}).ok,false)
})

test('fixed advisory CLI validates a local batch, refuses malformed input, args and wrong cwd', () => {
  const source = fileURLToPath(new URL('../..',import.meta.url))
  const root = mkdtempSync(join(tmpdir(),'factory-team-records-'))
  try {
    for (const path of ['adapters/opencode/team.mjs','adapters/opencode/normalize.mjs',
      'adapters/opencode/validate-advisory.mjs','core/v03/contracts.mjs']) {
      const dest = join(root,path)
      mkdirSync(dirname(dest),{recursive:true})
      copyFileSync(join(source,path),dest)
    }
    const cwd = join(root,'evidence/observations/run-1/director')
    mkdirSync(cwd,{recursive:true})
    const run = (workingDirectory=cwd,args=[]) => spawnSync(process.execPath,
      [join(root,'adapters/opencode/validate-advisory.mjs'),...args],{cwd:workingDirectory,encoding:'utf8',windowsHide:true})
    const file = join(cwd,'team-records.json')
    writeFileSync(file,JSON.stringify({records:[{context,envelope},{context:finalContext,envelope:final}]}))
    const valid = run()
    assert.equal(valid.status,0,valid.stderr)
    assert.deepEqual(JSON.parse(valid.stdout),{ok:true,count:2})
    assert.equal(run(root).status,1)
    assert.equal(run(cwd,['--unexpected']).status,1)
    writeFileSync(file,JSON.stringify({records:[{context,envelope:final}]}))
    assert.equal(run().status,1)
    writeFileSync(file,'not JSON')
    assert.equal(run().status,1)
  } finally { rmSync(root,{recursive:true,force:true}) }
})
