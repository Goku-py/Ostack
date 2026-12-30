import { createPublicKey, verify, constants } from 'node:crypto'
import { open } from 'node:fs/promises'
import { join } from 'node:path'

// Opt-in validation only. The caller must independently protect the verifier,
// trusted key set, clock and existing replay directory. This module cannot
// establish host isolation or authenticate provisioning. No keys are generated.
const fields = ['version', 'requestId', 'taskDigest', 'revision', 'operation',
  'paths', 'policyDigest', 'decision', 'issuedAt', 'expiresAt']
const bindings = ['requestId', 'taskDigest', 'revision', 'operation', 'paths', 'policyDigest']
const hex = /^[a-f0-9]{64}$/
const id = /^[a-f0-9]{32,64}$/
const exact = (obj, keys) => obj !== null && typeof obj === 'object' &&
  !Array.isArray(obj) && Object.keys(obj).length === keys.length &&
  keys.every(k => Object.hasOwn(obj, k))
const fail = reason => ({ ok: false, reason })
const time = value => {
  if (typeof value !== 'string') return NaN
  const ms = Date.parse(value)
  return Number.isFinite(ms) && new Date(ms).toISOString() === value ? ms : NaN
}
function validPath(p) {
  if (typeof p !== 'string' || p.length > 1024 || !p.length) return false
  return p.split('/').every(s => /^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(s) &&
    !s.endsWith('.') && !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(s))
}
function validBindings(p) {
  return typeof p.requestId === 'string' && id.test(p.requestId) &&
    ['taskDigest', 'revision', 'policyDigest'].every(k => typeof p[k] === 'string' && hex.test(p[k])) &&
    p.operation === 'building' &&
    Array.isArray(p.paths) && p.paths.length > 0 && p.paths.length <= 128 &&
    p.paths.every(validPath) && new Set(p.paths.map(s => s.toLowerCase())).size === p.paths.length
}

// Compact UTF-8 JSON in the listed field order. Paths retain their order.
// Callers must supply a valid payload; verification rejects extra fields.
export function approvalBytes(payload) {
  return Buffer.from(JSON.stringify(Object.fromEntries(fields.map(k => [k, payload[k]]))), 'utf8')
}

export function verifyApproval({ approval, expected, trustedKeys, now = Date.now() } = {}) {
  try {
    if (!exact(approval, ['payload', 'keyId', 'signature']) ||
        !exact(approval.payload, fields) || !exact(expected, bindings)) return fail('schema')
    const p = approval.payload
    if (p.version !== 2 || p.decision !== 'APPROVE' || !validBindings(p) ||
        !validBindings(expected)) return fail('payload')
    if (bindings.some(k => k === 'paths'
      ? JSON.stringify(p[k]) !== JSON.stringify(expected[k]) : p[k] !== expected[k])) return fail('binding')
    const issued = time(p.issuedAt), expires = time(p.expiresAt)
    if (!Number.isSafeInteger(now) || !Number.isFinite(issued) || !Number.isFinite(expires) ||
        issued > now || now >= expires || expires <= issued || expires - issued > 900000) return fail('time')
    const { keyId, signature } = approval
    if (typeof keyId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(keyId) ||
        !trustedKeys || typeof trustedKeys !== 'object' || !Object.hasOwn(trustedKeys, keyId)) return fail('key')
    const pem = trustedKeys[keyId]
    if (typeof pem !== 'string' || !/^-----BEGIN PUBLIC KEY-----\r?\n[A-Za-z0-9+/=\r\n]+-----END PUBLIC KEY-----\s*$/.test(pem)) return fail('key')
    const key = createPublicKey(pem)
    if (key.type !== 'public' || key.asymmetricKeyType !== 'rsa' ||
        !(key.asymmetricKeyDetails?.modulusLength >= 2048)) return fail('key')
    if (typeof signature !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(signature)) return fail('signature')
    const sig = Buffer.from(signature, 'base64')
    if (sig.toString('base64') !== signature ||
        !verify('sha256', approvalBytes(p), { key, padding: constants.RSA_PKCS1_PADDING }, sig)) return fail('signature')
    return { ok: true, requestId: p.requestId }
  } catch {
    return fail('invalid')
  }
}

// Exclusive creation prevents concurrent reuse in the same protected directory.
// A successful reservation is never removed, including after a write failure.
// Directory replacement, deletion, rollback and symlink races require external
// protection. This function does not execute or grant operating-system privileges.
export async function consumeApproval({ approval, expected, trustedKeys, now, stateDir } = {}) {
  const result = verifyApproval({ approval, expected, trustedKeys, now })
  if (!result.ok) return result
  if (typeof stateDir !== 'string' || !stateDir.length) return fail('store')
  let handle
  try {
    handle = await open(join(stateDir, result.requestId + '.used'), 'wx', 0o600)
    await handle.writeFile(result.requestId + '\n')
    await handle.sync()
    await handle.close()
    handle = undefined
    return result
  } catch (error) {
    if (handle) await handle.close().catch(() => {})
    return fail(error?.code === 'EEXIST' ? 'replay' : 'store')
  }
}
