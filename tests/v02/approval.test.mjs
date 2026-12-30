import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, sign } from 'node:crypto'
import { mkdtempSync, existsSync, unlinkSync, rmdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { approvalBytes, verifyApproval, consumeApproval } from '../../tools/v02/approval.mjs'

// Disposable test keys exist in memory only. They carry no human authority.
const key = generateKeyPairSync('rsa', {modulusLength:2048})
const other = generateKeyPairSync('rsa', {modulusLength:2048})
const pem = key.publicKey.export({type:'spki',format:'pem'})
const now = Date.parse('2026-01-01T00:05:00.000Z')
const expected = {requestId:'a'.repeat(32),taskDigest:'b'.repeat(64),revision:'c'.repeat(64),
  operation:'building',paths:['pilots/example'],policyDigest:'d'.repeat(64)}
const payload = {...expected,version:2,decision:'APPROVE',issuedAt:'2026-01-01T00:00:00.000Z',
  expiresAt:'2026-01-01T00:10:00.000Z'}
const signed = (p=payload, privateKey=key.privateKey, keyId='test') => ({
  payload:p,keyId,signature:sign('sha256',approvalBytes(p),privateKey).toString('base64')
})
const input = (approval=signed()) => ({approval,expected,trustedKeys:{test:pem},now})
const denied = value => assert.equal(value.ok,false)

test('valid scoped approval and canonical field order',()=>{
  assert.equal(verifyApproval(input()).ok,true)
  const reordered=Object.fromEntries(Object.entries(payload).reverse())
  assert.deepEqual(approvalBytes(reordered),approvalBytes(payload))
})
test('tampering, untrusted keys and malformed signatures fail',()=>{
  const a=signed()
  denied(verifyApproval(input({...a,payload:{...a.payload,operation:'OTHER'}})))
  denied(verifyApproval(input(signed(payload,other.privateKey))))
  denied(verifyApproval(input(signed(payload,key.privateKey,'unknown'))))
  denied(verifyApproval(input({...a,signature:'%%%'})))
  denied(verifyApproval({...input(),trustedKeys:{test:key.privateKey.export({type:'pkcs8',format:'pem'})}}))
})
test('scope, revision, policy and request must match',()=>{
  for (const [field,value] of Object.entries({requestId:'e'.repeat(32),taskDigest:'e'.repeat(64),
    revision:'e'.repeat(64),policyDigest:'e'.repeat(64),operation:'OTHER',paths:['pilots/other']}))
    denied(verifyApproval({...input(),expected:{...expected,[field]:value}}))
})
test('even a signed privileged operation is disabled',()=>{
  const p={...payload,operation:'release'}
  denied(verifyApproval({...input(signed(p)),expected:{...expected,operation:'release'}}))
})
test('expired, future, excessive lifetime and denial decisions fail',()=>{
  denied(verifyApproval({...input(),now:Date.parse(payload.expiresAt)}))
  denied(verifyApproval({...input(),now:Date.parse(payload.issuedAt)-1}))
  denied(verifyApproval(input(signed({...payload,expiresAt:'2026-01-01T00:16:00.000Z'}))))
  // Invalid decisions may be rejected during canonicalization itself.
  try { const a=signed({...payload,decision:'DENY'}); denied(verifyApproval(input(a))) }
  catch (e) { if (e.code==='ERR_ASSERTION') throw e }
})
test('unsafe paths and extra fields cannot be approved',()=>{
  for (const p of [{...payload,paths:['../outside']},{...payload,paths:['pilots/example','pilots/example']},
    {...payload,extra:'unrecognized'}]) {
    let a
    try { a=signed(p) } catch { continue }
    denied(verifyApproval({...input(a),expected:{...expected,paths:p.paths}}))
  }
})
test('consume is one-use and fails closed without a state directory',async t=>{
  const stateDir=mkdtempSync(join(tmpdir(),'factory-nonce-test-'))
  t.after(()=>{
    const used=join(stateDir,expected.requestId+'.used')
    if (existsSync(used)) unlinkSync(used)
    rmdirSync(stateDir)
  })
  const request={...input(),stateDir}
  assert.equal((await consumeApproval(request)).ok,true)
  denied(await consumeApproval(request))
  assert.equal(existsSync(stateDir+'/'+expected.requestId+'.used'),true)
  denied(await consumeApproval({...input(),stateDir:stateDir+'/absent'}))
})
test('concurrent consumption permits only one winner',async t=>{
  const stateDir=mkdtempSync(join(tmpdir(),'factory-nonce-race-'))
  t.after(()=>{
    const used=join(stateDir,expected.requestId+'.used')
    if (existsSync(used)) unlinkSync(used)
    rmdirSync(stateDir)
  })
  const results=await Promise.all(Array.from({length:8},()=>consumeApproval({...input(),stateDir})))
  assert.equal(results.filter(r=>r.ok).length,1)
  assert.equal(results.filter(r=>!r.ok && r.reason==='replay').length,7)
})
