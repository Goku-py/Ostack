import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { append, read } from '../tools/engine.mjs'
import { validatePlan, canDispatch, validateHandover } from '../core/v03/contracts.mjs'
import { validateCreativeBrief } from '../core/creative/brief.mjs'

const requireGate = result => {
  if (!result.ok) throw new Error(result.error)
}
const sameSet = (a, b) => Array.isArray(a) && Array.isArray(b) &&
  a.length === b.length && a.every(value => b.includes(value))

// The Director supplies the approved plan and observed handover context.
// These checks validate supplied records and cannot authenticate their source.
export function checkMediation(event, context, prior) {
  if (!['BUILDING', 'CHECKING'].includes(event.type)) return
  if (!context?.plan) throw new Error('approved plan context required')
  requireGate(validatePlan(context.plan))
  const task = context.plan.tasks.find(item => item.id === context.taskId)
  if (!task) throw new Error('unknown task')
  if (prior && prior.task.id !== task.id) throw new Error('task differs from ledger')
  if (event.type === 'BUILDING') {
    requireGate(canDispatch(context.plan, task.id))
    if (!sameSet(event.paths, task.paths)) throw new Error('assignment paths differ from plan')
    if (prior && (prior.task.owner !== event.actor || !sameSet(prior.task.paths, task.paths)))
      throw new Error('assignment differs from approved task')
    if (prior?.task.modifiers?.includes('CREATIVE')) {
      requireGate(validateCreativeBrief(context.creativeBrief, {
        approver: prior.task.approver, scope: prior.task.scope
      }))
    }
    return
  }
  if (!prior || !context.handover) throw new Error('handover and ledger required')
  if (prior.task.owner !== event.actor || !sameSet(prior.task.paths, task.paths))
    throw new Error('handover differs from approved task')
  requireGate(validateHandover(context.handover, {
    taskId: task.id, actor: prior.task.owner, revision: event.revision,
    paths: task.paths, dependencies: task.dependsOn
  }))
  if (!sameSet(context.handover.changedPaths, event.changed))
    throw new Error('handover changed paths differ from ledger')
}

export function appendMediated(file, event, product, context) {
  const prior = ['BUILDING', 'CHECKING'].includes(event.type) ? read(file) : undefined
  checkMediation(event, context, prior)
  return append(file, event, product)
}

// CLI reads a bundle from a caller-supplied local JSON file.
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const [file, bundlePath, product] = process.argv.slice(2)
    if (!file || !bundlePath) throw new Error('usage: node runtime/mediated.mjs <ledger> <bundle.json> [product]')
    const {event, context} = JSON.parse(readFileSync(bundlePath, 'utf8'))
    console.log(JSON.stringify(appendMediated(file, event, product, context), null, 2))
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
