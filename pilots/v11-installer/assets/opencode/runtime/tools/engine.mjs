import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import {
  allowChange, authorize, canonical, digest, evidence, requireThat as guard,
  loadedPolicy, policy, policyHash, revision, validate
} from './support.mjs'
export { authorize, capability, digest, disjoint, evidence, revision, validate } from './support.mjs'

function exact(record, names) {
  for (const key of Object.keys(record)) guard(names.includes(key), 'unexpected field ' + key)
}

function clean(event) {
  const json = JSON.stringify(event)
  // Only a last-resort pattern screen. No secrets belong in inputs or artifacts.
  guard(!/-----BEGIN [^"]*PRIVATE KEY-----|\bBearer\s+[\w.-]{8,}|(?:password|api[_-]?key|token)[\\"]*\s*[:=]\s*[\\"]*[a-z0-9_-]{8,}/i.test(json),
    'possible sensitive data refused')
  return JSON.parse(json)
}

export function create(input) {
  const task = validate('task', clean(input))
  guard(task.approver === policy.human && task.owner.trim().toLowerCase() !== policy.human, 'invalid authority')
  if (task.modifiers.includes('CREATIVE'))
    guard(['visual','responsive'].every(check => task.checks.includes(check)), 'creative gates missing')
  return {task, contract:digest(task), policy:loadedPolicy, status:'PROPOSED', attempts:0}
}

function verifyResults(s, results, all) {
  const checks = results.map(r => r.check)
  guard(new Set(checks).size === checks.length && checks.every(check => s.task.checks.includes(check)), 'invalid check set')
  if (all) guard(checks.length === s.task.checks.length, 'missing mandatory check')
  if (results.some(r => r.status === 'BLOCKED' || r.status === 'SKIPPED'))
    return {...s, status:'BLOCKED', reason:'mandatory check unavailable'}
  if (results.some(r => r.status === 'FAIL')) {
    return s.attempts > s.task.budget.retries
      ? {...s, status:'BLOCKED', reason:'repair budget exhausted'}
      : {...s, status:'REPAIR_REQUIRED'}
  }
  return s
}

// Pure decision on supplied records, apart from local path checks. No agent, tool or shell dispatch.
export function step(state, input) {
  const {type, source, ...data} = clean(input)
  if (source !== undefined) validate('text', source)
  if (!state) {
    guard(type === 'PROPOSED', 'missing proposal')
    exact(data, ['task'])
    return create(data.task)
  }
  const {task, contract, status} = state
  guard(contract === digest(task), 'contract changed')
  guard(state.policy === loadedPolicy, 'policy changed')
  const allowed = policy.transitions[status]
  guard(allowed, 'terminal state')
  if (['STOP','BLOCKED','FAILED','CANCELLED'].includes(type)) {
    exact(data, ['reason'])
    return {...state, status:type === 'STOP' ? 'BLOCKED' : type, reason:validate('text', data.reason)}
  }
  guard(allowed.includes(type), 'invalid transition ' + status + ' -> ' + type)
  const s = {...state, status:type}
  const current = () => guard(data.revision === state.revision, 'stale revision')
  switch (type) {
    case 'APPROVED':
      validate('approval', {...data, source})
      guard(data.actor === task.approver && data.contract === contract, 'approval mismatch')
      break
    case 'BUILDING':
      authorize(task, data)
      guard(s.attempts <= task.budget.retries, 'repair budget exhausted')
      s.attempts++
      s.assignment = data
      delete s.revision
      delete s.reviewer
      break
    case 'CHECKING':
      validate('handoff', data)
      guard(data.actor === task.owner, 'unauthorized handoff')
      for (const file of data.changed) allowChange(s.assignment, file)
      s.revision = data.revision
      break
    case 'CHECKED':
      validate('checkRun', data)
      current()
      return verifyResults(s, data.results, false)
    case 'VERIFYING':
      validate('review', {...data, source})
      current()
      guard(data.actor.trim().toLowerCase() !== task.owner.trim().toLowerCase()
        && (data.mode === 'human') === (data.actor === task.approver), 'independent reviewer required')
      s.reviewer = data.actor
      break
    case 'VERIFIED':
      validate('verification', data)
      current()
      guard(data.actor === state.reviewer, 'wrong verifier')
      return verifyResults(s, data.results, true)
    case 'READY_FOR_REVIEW':
      exact(data, ['revision'])
      current()
      break
    case 'ACCEPTED':
      exact(data, ['actor','revision','contract'])
      current()
      guard(source && data.actor === task.approver && data.contract === contract, 'human acceptance required')
      break
    case 'RELEASED':
      throw new Error('release disabled')
    case 'OBSERVED':
      exact(data, ['summary'])
      validate('text', data.summary)
      break
    case 'LEARNING_COMPLETE':
      exact(data, ['proposal','reason'])
      guard(Object.hasOwn(data,'proposal') !== Object.hasOwn(data,'reason'), 'one learning decision required')
      if (Object.hasOwn(data,'proposal')) validate('learning', data.proposal)
      else validate('text', data.reason)
      break
    default:
      throw new Error('unknown action')
  }
  return s
}

export const replay = events => events.reduce(step, null)

function artifact(path) {
  const key = canonical(path)
  guard(['.factory/runs/', 'evidence/'].some(root => key.startsWith(root)), 'invalid artifact location')
  return key
}

function confirmResults(event) {
  for (const result of event.results ?? []) {
    artifact(result.evidence)
    const actual = evidence(result.check, result.status, result.evidence)
    guard(actual.hash === result.hash, 'evidence altered')
  }
}

function ledger(path) {
  guard(artifact(path).endsWith('.jsonl'), 'expected jsonl ledger')
  const rows = []
  if (!existsSync(path)) return rows
  const content = readFileSync(path,'utf8')
  guard(content.length > 0 && content.endsWith('\n'), 'incomplete ledger')
  guard(policyHash() === loadedPolicy, 'policy changed')
  for (const line of content.slice(0,-1).split('\n')) {
    const {hash, ...row} = JSON.parse(line)
    guard(hash === digest(row) && row.previous === (rows.at(-1)?.hash ?? null), 'ledger integrity error')
    guard(row.policy === loadedPolicy, 'policy changed')
    if (!rows.length) guard(digest(row.snapshot) === digest(policy), 'invalid policy snapshot')
    rows.push({...row,hash})
  }
  return rows
}

function history(rows) {
  guard(rows.length, 'no events')
  const state = replay(rows.map(row => row.event))
  return {...state, head:rows.at(-1).hash}
}

export function read(file) {
  return history(ledger(file))
}

function live(file, rows, state, product) {
  guard(state.task.paths.length === 1 && product === state.task.paths[0], 'expected approved product root')
  guard(state.revision && revision(product) === state.revision, 'stale live revision')
  const external = dirname(file) + '/task.json'
  canonical(external)
  if (existsSync(external)) {
    guard(digest(JSON.parse(readFileSync(external))) === state.contract, 'task snapshot mismatch')
  }
  for (const row of rows) confirmResults(row.event)
  return state
}

export function audit(file, product) {
  const rows = ledger(file)
  return live(file, rows, history(rows), product)
}

// Single Director writer. Time measures ledger activity, not hidden model execution.
export function append(file, input, product) {
  const rows = ledger(file)
  const event = clean(input)
  const prior = rows.length ? history(rows) : null
  const state = step(prior, event)
  if (event.type === 'BUILDING' && prior?.status === 'APPROVED') {
    guard(state.task.paths.length === 1, 'expected approved product root')
    guard(revision(state.task.paths[0]) === state.task.baseline, 'stale baseline revision')
  }
  // Recheck the actual candidate at the mediated handoff and review
  // boundaries. Replay remains a record-only operation.
  if (['CHECKING','CHECKED','VERIFYING','VERIFIED'].includes(event.type)) {
    guard(state.task.paths.length === 1, 'expected approved product root')
    guard(revision(state.task.paths[0]) === state.revision, 'stale handoff revision')
    for (const row of rows) confirmResults(row.event)
  }
  guard(state.policy === policyHash(), 'policy changed')
  const at = new Date().toISOString()
  const start = rows.find(row => row.event.type === 'BUILDING')
  if (start && !['STOP','BLOCKED','CANCELLED','FAILED'].includes(event.type) &&
      !['ACCEPTED','OBSERVED','LEARNING_COMPLETE'].includes(state.status))
    guard(Date.parse(at) - Date.parse(start.at) <= state.task.budget.seconds * 1000, 'execution budget exhausted')
  confirmResults(event)
  if (['READY_FOR_REVIEW','ACCEPTED'].includes(state.status)) live(file, rows, state, product)
  const row = {at, policy:state.policy, previous:prior?.head ?? null, event}
  if (!rows.length) row.snapshot = policy
  const hash = digest(row)
  appendFileSync(file, JSON.stringify({...row, hash}) + '\n', {flag:rows.length ? 'a' : 'wx', flush:true})
  return {...state, head:hash}
}
