import { readFileSync } from 'node:fs'
import { append, audit, read, revision, validate } from './engine.mjs'
import { canonical } from './support.mjs'

const [action, path, argument, product] = process.argv.slice(2)
function json(path) {
  canonical(path)
  return JSON.parse(readFileSync(path,'utf8'))
}
function main() {
  switch (action) {
    case 'revision': return {revision:revision(path)}
    case 'validate': validate(path, json(argument)); return {record:path,valid:true}
    case 'history': return {inspection:'recorded events only', ...read(path)}
    case 'audit': return {inspection:'stored hashes match disk', ...audit(path,argument)}
    case 'append': return append(path,json(argument),product)
    default: throw new Error('Use revision <product>, validate <kind> <file>, history <ledger>, audit <ledger> <product>, append <ledger> <event.json> [product]')
  }
}
try {
  console.log(JSON.stringify(main(),null,2))
} catch (error) {
  console.error(error instanceof SyntaxError ? 'Invalid JSON' : error.message)
  process.exitCode = 1
}
