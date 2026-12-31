import { createHash } from 'node:crypto'
import { lstatSync, readFileSync, readdirSync } from 'node:fs'
import { basename } from 'node:path'
import { isDeepStrictEqual } from 'node:util'

export function requireThat(ok, problem) {
  if (!ok) throw new Error(problem)
}

const records = new URL('../core/contracts/records.schema.json', import.meta.url)
const rules = new URL('../core/policies/baseline.json', import.meta.url)
const definitions = JSON.parse(readFileSync(records)).$defs
export const policy = JSON.parse(readFileSync(rules), (_, v) =>
  typeof v === 'object' && v !== null ? Object.freeze(v) : v)

export function digest(value) {
  const bytes = typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value)
  return createHash('sha256').update(bytes).digest('hex')
}

export function policyHash() {
  return digest([rules, records, import.meta.url, new URL('engine.mjs', import.meta.url)]
    .map(url => digest(readFileSync(new URL(url)))))
}
export const loadedPolicy = policyHash()

// Only the keywords used in records.schema.json are supported.
export function validate(name, value) {
  function check(spec, data, label) {
    const assert = ok => requireThat(ok, 'invalid ' + label)
    if (spec.$ref) return check(definitions[spec.$ref.split('/').at(-1)], data, label)
    if (spec.enum) return assert(spec.enum.includes(data))
    const kind = data === null ? 'null' : Array.isArray(data) ? 'array' :
      Number.isSafeInteger(data) ? 'integer' : typeof data
    assert([spec.type].flat().includes(kind))
    if (kind === 'object') {
      for (const key of spec.required) requireThat(Object.hasOwn(data, key), 'missing ' + label + '.' + key)
      for (const [key, item] of Object.entries(data)) {
        requireThat(Object.hasOwn(spec.properties, key), 'unknown ' + label + '.' + key)
        check(spec.properties[key], item, label + '.' + key)
      }
    } else if (kind === 'array') {
      assert(data.length >= spec.minItems)
      data.forEach((item, i) => {
        assert(!data.slice(0, i).some(prior => isDeepStrictEqual(prior, item)))
        check(spec.items, item, label + '[' + i + ']')
      })
    } else if (kind === 'string') {
      assert(data.length <= (spec.maxLength ?? 8192) && new RegExp(spec.pattern).test(data))
    } else if (kind === 'integer') assert(data >= spec.minimum)
  }
  requireThat(Object.hasOwn(definitions, name), 'unknown record')
  check(definitions[name], value, name)
  return value
}

// Conservative ASCII spelling only. Case-insensitive ownership on every platform.
// Check every existing path component. This is not race-free OS confinement.
export function canonical(path) {
  validate('text', path)
  let prefix = ''
  for (const part of path.split('/')) {
    requireThat(/^[a-zA-Z0-9_. -]+$/.test(part) && !/[. ]$/.test(part)
      && !/^(con|prn|aux|nul|com[0-9]|lpt[0-9]) *(?:\.|$)/i.test(part), 'unsafe path ' + path)
    prefix += (prefix ? '/' : '') + part
    const stat = lstatSync(prefix, {throwIfNoEntry:false})
    if (stat) {
      requireThat(stat.isDirectory() || (stat.isFile() && stat.nlink === 1), 'link or special path ' + prefix)
      if (prefix !== path) requireThat(stat.isDirectory(), 'invalid path prefix')
    }
  }
  return path.toLowerCase()
}

export function inside(path, root) {
  return path === root || path.startsWith(root + '/')
}

export function disjoint(paths) {
  const normalized = paths.map(canonical)
  normalized.forEach((item,i) => requireThat(!normalized.slice(0,i).some(other =>
    inside(item, other) || inside(other, item)), 'overlapping ownership'))
  return normalized
}

function permittedPath(path) {
  const key = canonical(path)
  requireThat(policy.writeRoots.some(root => key.startsWith(root + '/'))
    && !key.split('/').some(part => policy.protectedSegments.some(seg => part === seg.toLowerCase())
      || part.startsWith('.env.')), 'protected or out-of-scope path ' + path)
  return key
}

export function allowChange(task, path) {
  const key = permittedPath(path)
  requireThat(task.paths.some(root => inside(key, canonical(root))), 'outside approved write scope')
}

export function authorize(task, assignment, occupied = []) {
  validate('task', task)
  validate('assignment', assignment)
  requireThat(policy.buildRisk.includes(task.risk) && !task.modifiers.includes('CRITICAL'), 'risk blocked')
  requireThat(assignment.actor === task.owner && task.owner !== policy.human, 'unauthorized builder')
  requireThat(task.budget.retries <= policy.maxRetries && task.budget.spend === 0
    && task.budget.tokens === null, 'unsupported resource limits')
  disjoint([...task.paths, ...occupied])
  for (const p of task.paths) permittedPath(p)
  for (const p of assignment.paths) allowChange(task, p)
  requireThat(task.tools.every(tool => policy.tools.includes(tool))
    && assignment.tools.every(tool => task.tools.includes(tool)), 'unauthorized tool')
  return 'ALLOW'
}

export function capability(record, enforcementRequired = false) {
  validate('capability', record)
  if (!record.available || ['UNSUPPORTED','UNVERIFIED'].includes(record.classification)) return 'BLOCKED'
  return !enforcementRequired || record.classification === 'ENFORCED' ? 'ALLOW' : 'BLOCKED'
}

export function revision(path) {
  canonical(path)
  const files = []
  function visit(file, relative) {
    canonical(file)
    if (lstatSync(file).isDirectory()) {
      for (const name of readdirSync(file)) visit(file + '/' + name, relative ? relative + '/' + name : name)
    } else files.push([relative || basename(file), digest(readFileSync(file))])
  }
  visit(path, '')
  return digest(files.sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0))
}

export function evidence(check, status, file) {
  canonical(file)
  const bytes = readFileSync(file)
  requireThat(bytes.some(byte => ![9,10,13,32].includes(byte)), 'empty evidence')
  return validate('evidence', {check, status, evidence:file, hash:digest(bytes)})
}
