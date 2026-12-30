// Local bootstrap preflight. This command does not dispatch or accept work.
import { spawnSync } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { capability, validate } from '../../tools/engine.mjs'
import { canonical, requireThat as check } from '../../tools/support.mjs'

function bytes(path) {
  canonical(path)
  return readFileSync(path)
}

const json = path => JSON.parse(bytes(path))

function coreCheck(path = 'core') {
  canonical(path)
  for (const entry of readdirSync(path, {withFileTypes:true})) {
    const file = path + '/' + entry.name
    if (entry.isDirectory()) coreCheck(file)
    else {
      // A deny-list entry protects adapter metadata without depending on it.
      const text = file === 'core/policies/baseline.json'
        ? JSON.stringify(json(file), (key, value) => key === 'protectedSegments' ? undefined : value)
        : bytes(file).toString()
      check(!/\b(codex|openai|claude|gemini|opencode|gpt-\d|spawn_agent)\b/i.test(text), 'review provider reference in ' + file)
    }
  }
}

function bootstrap() {
  coreCheck()
  const roles = ['director','builder','verifier','gardener','specialists']
  const skills = ['understand','investigate','design','plan','build','verify','critique','garden']
  for (const [area, names] of Object.entries({roles, skills})) {
    for (const name of names) validate('text', bytes('core/' + area + '/' + name + '.md').toString())
  }
  const records = json('adapters/codex/capabilities.json')
  check(Array.isArray(records) && records.length, 'missing capability records')
  for (const record of records) validate('capability', record)
  check(new Set(records.map(r => r.name)).size === records.length, 'duplicate capability')
  for (const name of ['transition-gates','live-revision','stop-dispatch','native-delegation','fresh-review','rendered-review']) {
    const record = records.find(r => r.name === name)
    const enforced = ['transition-gates','live-revision','stop-dispatch'].includes(name)
    check(record && capability(record,enforced) === 'ALLOW', 'pilot capability blocked or absent ' + name)
  }
  // Probe only the installed Windows package, without opening a session.
  const dir = process.env.PATH?.split(';').find(p => /^C:\\Program Files\\WindowsApps\\OpenAI\.Codex_[\w.]+\\app\\resources$/i.test(p))
  const cli = dir && spawnSync(dir + '\\codex.exe', ['--version'], {encoding:'utf8', windowsHide:true, timeout:5000})
  console.log('CLI', cli?.status === 0 ? cli.stdout.trim() : 'UNVERIFIED')
  console.log('PASS bootstrap,', records.length, 'capability records validated')
}

try {
  check(process.argv.length === 2, 'usage: node adapters/codex/check.mjs')
  bootstrap()
} catch (error) {
  console.error('FAIL', error.message)
  process.exitCode = 1
}
