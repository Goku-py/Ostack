// Local-only pilot harness. Chrome's debugging transport is an inherited pipe, never a server.
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, lstatSync, writeFileSync, readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { setTimeout as wait } from 'node:timers/promises'

const output = process.argv[2]?.replaceAll('\\', '/')
if (!/^(?:\.factory|evidence)(?:\/[a-zA-Z0-9_-]+)+$/.test(output ?? '')) {
  throw Error('Provide a new output directory under .factory/ or evidence/ (letters, numbers, hyphens, underscores)')
}
function directory(name, fresh = false) {
  let path = process.cwd()
  for (const part of name.split('/')) {
    path = join(path, part)
    try { mkdirSync(path) } catch (error) {
      if (error.code !== 'EEXIST' || (fresh && path === resolve(name))) throw error
    }
    if (!lstatSync(path).isDirectory()) throw Error('Only regular directories allowed')
  }
  return path
}
const site = resolve('pilots/press')
const url = pathToFileURL(join(site, 'index.html')).href
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const files = readdirSync(site, {recursive: true}).filter(name => lstatSync(join(site,name)).isFile()).sort()
const record = {
  time: new Date(), harness: hash(readFileSync(new URL(import.meta.url))),
  files: files.map(name => {
    const bytes = readFileSync(join(site, name))
    return {name, bytes: bytes.length, sha256: hash(bytes)}
  }), checks: {}, screenshots: {}, errors: [], viewport: []
}
directory(output, true)
const profile = mkdtempSync(join(directory('.factory/scratch'), 'chrome-'))
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless', '--remote-debugging-pipe', '--no-first-run', '--no-default-browser-check',
  '--disable-background-networking', '--disable-sync', '--disable-extensions', '--disable-component-update',
  '--disable-crash-reporter', '--user-data-dir=' + profile, 'about:blank'
], {stdio:['ignore','ignore','ignore','pipe','pipe'], windowsHide:true, env:{...process.env, TMP:profile, TEMP:profile}})
const pending = new Map()
let counter = 0, buffer = '', sessionId
function send(method, params = {}, session = sessionId) {
  const id = ++counter
  return new Promise((ok, fail) => {
    const timer = setTimeout(() => fail(Error('Timeout ' + method)), 12000)
    pending.set(id, message => {
      clearTimeout(timer)
      if (message.error) fail(Error(method + ': ' + message.error.message))
      else ok(message.result)
    })
    chrome.stdio[3].write(JSON.stringify({id, method, params, sessionId:session || undefined}) + '\0')
  })
}
function disconnect() {
  for (const reply of pending.values()) reply({error:{message:'Chrome pipe closed'}})
  pending.clear()
}
chrome.on('error', disconnect).on('exit', disconnect)
chrome.stdio[3].on('error', disconnect)
chrome.stdio[4].setEncoding('utf8').on('data', chunk => {
  const parts = (buffer + chunk).split('\0')
  buffer = parts.pop()
  for (const part of parts) {
    const {id, method, params, ...msg} = JSON.parse(part)
    pending.get(id)?.(msg)
    pending.delete(id)
    if (method === 'Runtime.exceptionThrown' ||
        (method === 'Runtime.consoleAPICalled' && params.type === 'error') ||
        (method === 'Network.requestWillBeSent' && /^https?:/.test(params.request.url))) record.errors.push(method)
  }
})
async function evaluate(fn) {
  const {result, exceptionDetails} = await send('Runtime.evaluate', {expression: '(' + fn + ')()', returnByValue:true})
  if (exceptionDetails) throw Error(exceptionDetails.text)
  return result.value
}
async function shot(name) {
  const bytes = Buffer.from((await send('Page.captureScreenshot', {format:'png'})).data, 'base64')
  writeFileSync(join(output, name + '.png'), bytes, {flag:'wx'})
  record.screenshots[name] = hash(bytes)
}
async function key(key, code) {
  for (const type of ['keyDown','keyUp']) {
    const text = type === 'keyDown' && key === 'Enter' ? '\r' : ''
    await send('Input.dispatchKeyEvent', {type, key, text, unmodifiedText:text, code:key, windowsVirtualKeyCode:code})
  }
}
async function state() {
  const view = await evaluate(() => {
    const art = document.querySelector('#artwork')
    const rect = art.getBoundingClientRect()
    const controls = [...document.querySelectorAll('[data-plate]')]
    const active = controls.filter(el => el.getAttribute('aria-pressed') === 'true')
    const target = controls.find(el => el !== active[0])
    const box = target.getBoundingClientRect()
    return {
      width:innerWidth, height:innerHeight, scrollWidth:document.documentElement.scrollWidth,
      scrollHeight:document.documentElement.scrollHeight, title:document.querySelector('#plate-title').textContent.trim(),
      active:active.length === 1 ? controls.indexOf(active[0]) : -1, controls:controls.length,
      art:art.querySelector('canvas')?.toDataURL() ?? art.outerHTML,
      visible:art.checkVisibility({checkOpacity:true, checkVisibilityCSS:true}) && rect.width > 0 && rect.height > 0,
      x:box.x + box.width/2, y:box.y + box.height/2, reduced:matchMedia('(prefers-reduced-motion: reduce)').matches,
      animations:document.getAnimations().filter(a => a.playState === 'running').length,
      loadMs:performance.getEntriesByType('navigation')[0].loadEventEnd
    }
  })
  view.art = hash(view.art)
  return view
}
const changed = (a, b) => b.active >= 0 && a.active !== b.active && b.title && a.title !== b.title && a.art !== b.art
try {
  record.browser = (await send('Browser.getVersion')).product
  const {targetId} = await send('Target.createTarget', {url:'about:blank'})
  ;({sessionId} = await send('Target.attachToTarget', {targetId, flatten:true}))
  for (const domain of ['Page','Runtime','Network']) await send(domain + '.enable')
  await send('Network.setBlockedURLs', {urls:['http://*','https://*']})
  for (const [name,width,height] of [['desktop',1440,900],['mobile',390,844],['narrow',320,740]]) {
    const mobile = width < 500
    await send('Emulation.setDeviceMetricsOverride', {width,height,deviceScaleFactor:1,mobile})
    await send('Emulation.setEmulatedMedia', {features:[{name:'prefers-reduced-motion', value:mobile?'reduce':'no-preference'}]})
    const {errorText} = await send('Page.navigate', {url})
    if (errorText) throw Error(errorText)
    await wait(1100)
    const start = await state()
    record.viewport.push({name, ...start})
    record.checks[name] = start.width === width && start.scrollWidth <= width && start.visible &&
      !!start.title && start.active >= 0 && start.controls >= 2 && start.reduced === mobile && (!mobile || !start.animations)
    await shot(name)
    if (name === 'desktop') {
      for (let n = 0; n < 16; n++) {
        await key('Tab',9)
        if (await evaluate(() => document.activeElement.matches('[data-plate][aria-pressed="false"]:focus-visible'))) {
          record.checks.focus = true
          break
        }
      }
      if (!record.checks.focus) throw Error('No inactive plate keyboard focus')
      await key('Enter',13)
      await wait(950)
      record.checks.keyboard = !!changed(start, await state())
      await shot('keyboard')
    } else {
      await evaluate(() => document.querySelector('[data-plate][aria-pressed="false"]').scrollIntoView({block:'center',behavior:'instant'}))
      const {x,y} = await state()
      for (const type of ['mousePressed','mouseReleased']) await send('Input.dispatchMouseEvent', {type,x,y,button:'left',clickCount:1})
      await wait(350)
      record.checks[name+'Click'] = !!changed(start, await state())
      await shot(name+'-changed')
    }
  }
} catch (error) {
  record.errors.push(error.message.slice(0,180))
} finally {
  const watchdog = setTimeout(() => chrome.kill(), 3000).unref()
  if (chrome.exitCode === null) await send('Browser.close', {}, null).catch(() => chrome.kill())
  record.pass = !record.errors.length && Object.keys(record.checks).length === 7 && Object.values(record.checks).every(Boolean)
  const summary = JSON.stringify(record, null, 2)
  writeFileSync(join(output, 'report.json'), summary, {flag:'wx'})
  console.log(summary)
  if (!record.pass) process.exitCode = 1
}
