// Demonstration preflight and archive audit. Neither command dispatches or accepts work.
import { spawnSync } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { authorize, capability, create, digest, disjoint, revision, validate } from '../../tools/engine.mjs'
import { validateHistoricalLedger } from './history.mjs'
import { canonical, requireThat as check } from '../../tools/support.mjs'

function bytes(path) {
  canonical(path)
  return readFileSync(path)
}
const hash = path => digest(bytes(path))
const json = path => JSON.parse(bytes(path))
const task = id => create(json('evidence/' + id + '/task.json')).task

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

function preflight(a, b, control, seed) {
  check(a.baseline === digest([['duration.mjs',seed]]) && control.baseline === a.baseline, 'seed revision mismatch')
  check(digest(a.criteria) === digest(control.criteria) && digest(a.checks) === digest(control.checks), 'control changed criteria')
  check(b.baseline === digest([]), 'expected empty initial exhibit')
  disjoint([...a.paths, ...b.paths, ...control.paths])
  for (const t of [a,b,control]) authorize(t, {actor:t.owner, paths:t.paths, tools:t.tools})

}

function duration(id, product, runs, seed) {
  const live = hash(product + '/duration.mjs')
  const valid = [0,9,59,60,61,3599,3600,3601,3661,86400,360000,Number.MAX_SAFE_INTEGER]
  const cases = valid.map(n => [String(n)]).concat([[],[''],['01'],['+2'],['-2'],['3.5'],[' 1'],['1e2'],['foo'],['1','2'],['9007199254740992']])
  for (const run of runs) {
    const path = 'evidence/' + id + '/' + run + '.json'
    const r = json(path)
    const red = run === 'red'
    check(r.target === product && r.product === (red ? seed : live), path + ' product mismatch')
    check(r.harness === hash('tests/pilots/duration.mjs'), path + ' harness mismatch')
    check(r.total === cases.length && r.results.length === cases.length, path + ' incomplete cases')
    let failures = 0
    r.results.forEach(({args, expected, status, stdout, stderr, pass, error}, i) => {
      const n = valid[i]
      const value = n === undefined ? null : [Math.floor(n/3600), Math.floor(n/60)%60, n%60]
        .map(k => String(k).padStart(2,'0')).join(':') + '\n'
      check(!error && digest(args) === digest(cases[i]) && expected === value, path + ' bad case ' + i)
      const actual = value === null ? Number.isInteger(status) && status > 0 && stdout === '' && !!stderr.trim()
        : status === 0 && stdout === value && stderr === ''
      check(pass === actual, path + ' bad verdict ' + i)
      if (!pass) failures++
    })
    check(failures === r.failures && (red ? failures > 0 : failures === 0), path + ' unexpected failures')
  }
}

function render(name) {
  const dir = 'evidence/B/' + name + '/'
  const r = json(dir + 'report.json')
  check(r.pass === true && r.errors.length === 0 && r.harness === hash('tests/pilots/browser.mjs'), dir + ' browser report mismatch')
  for (const key of ['desktop','focus','keyboard','mobile','mobileClick','narrow','narrowClick'])
    check(r.checks[key] === true, dir + ' failed ' + key)
  for (const shot of ['desktop','keyboard','mobile','mobile-changed','narrow','narrow-changed'])
    check(r.screenshots[shot] === hash(dir + shot + '.png'), dir + ' screenshot mismatch ' + shot)
  check(r.viewport.length === 3 && r.viewport.every((v,i) => v.visible && v.width === [1440,390,320][i] &&
    v.scrollWidth <= v.width && (!i || (v.reduced && v.animations === 0))), dir + ' viewport mismatch')
  return digest(r.files.map(f => [f.name, validate('hash',f.sha256)]))
}

try {
  check(process.argv.length === 2 || (process.argv.length === 3 &&
    ['--audit','--history-integrity'].includes(process.argv[2])),
    'usage: node adapters/codex/check.mjs [--audit|--history-integrity]')
  bootstrap()
  if (process.argv[2]) {
    const histories = {}
    for (const id of ['A','B']) {
      const content = bytes('evidence/' + id + '/events.jsonl').toString('utf8')
      check(content.endsWith('\n'), 'incomplete historical ledger')
      histories[id] = validateHistoricalLedger(id, content.trimEnd().split('\n').map(JSON.parse))
      check(digest(task(id)) === digest(histories[id].task), id + ' task mismatch')
      console.log('HISTORICAL INTEGRITY', id, histories[id].head, histories[id].lastEvent.type)
    }
    if (process.argv[2] === '--audit') {
      const a = task('A'), b = task('B'), control = task('control')
      const seed = hash('tests/pilots/seed.mjs')
      preflight(a,b,control,seed)
      for (const [id, record] of Object.entries({A:a,B:b})) {
        const state = histories[id]
        check(state.lastEvent.type === 'READY_FOR_REVIEW', id + ' historical run is not READY_FOR_REVIEW')
        check(state.lastEvent.revision === revision(record.paths[0]), id + ' live revision mismatch')
      }
    duration('A',a.paths[0],['red','green','independent'],seed)
    duration('control',control.paths[0],['red','final'],seed)
    const [before,critic,after,final] = ['before','critic1','after','final'].map(render)
    check(before === critic && before !== after && after === final && final === revision(b.paths[0]), 'exhibit revision mismatch')
    console.log('PASS pilot evidence, A and B READY_FOR_REVIEW, comparator self-checked only')
    }
  }
} catch (error) {
  console.error('FAIL', error.message)
  process.exitCode = 1
}
