import {spawn} from 'node:child_process';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {setTimeout as sleep} from 'node:timers/promises';
import assert from 'node:assert/strict';
const root=resolve(import.meta.dirname);
const profile=await mkdtemp(join(root,'chrome-profile-'));
const chrome=spawn(process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',[
 '--headless=new',...(process.env.CHROME_NO_SANDBOX === '1' ? ['--no-sandbox'] : []),'--disable-gpu','--no-first-run','--no-default-browser-check',
 '--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'
],{stdio:'ignore'});
let ws;
try {
 let port;
 for(let i=0;i<100;i++){
  try{port=Number((await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]);break}catch{}
  await sleep(100);
 }
 if(!port)throw Error('Chrome DevTools port unavailable');
 const targets=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
 ws=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);
 await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
 let seq=0;const pending=new Map();
 ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pending.has(m.id)){const [r,j]=pending.get(m.id);pending.delete(m.id);m.error?j(Error(JSON.stringify(m.error))):r(m.result)}};
 const send=(method,params={})=>new Promise((r,j)=>{const id=++seq;pending.set(id,[r,j]);ws.send(JSON.stringify({id,method,params}))});
 const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value};
 await send('Page.enable');await send('Accessibility.enable');
 const version=await send('Browser.getVersion');
 const results={browser:version.product,method:'Targeted DOM, Chromium accessibility tree, keyboard focus and solid-color contrast checks; not a full WCAG audit',fixtures:{}};
 for(const name of ['broken','fixed']){
  const url=pathToFileURL(join(root,name+'.html')).href;
  await send('Page.navigate',{url});
  for(let i=0;i<100;i++){if(await evaluate('location.href === '+JSON.stringify(url)+' && document.readyState === "complete"'))break;await sleep(50)}
  const dom=await evaluate(`(() => {
    const p=document.querySelector('.muted'), s=getComputedStyle(p);
    const rgb=x=>x.match(/[\\d.]+/g).slice(0,3).map(Number);
    const lum=x=>{const a=x.map(v=>{v/=255;return v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4});return .2126*a[0]+.7152*a[1]+.0722*a[2]};
    const a=lum(rgb(s.color)),b=lum(rgb(s.backgroundColor));
    return {language:document.documentElement.lang, title:document.title,
      imageAltPresent:document.querySelector('img').hasAttribute('alt'),
      contrast:(Math.max(a,b)+.05)/(Math.min(a,b)+.05)};
  })()`);
  const {nodes}=await send('Accessibility.getFullAXTree');
  const control=nodes.filter(n=>!n.ignored&&['textbox','button'].includes(n.role?.value)).map(n=>({role:n.role.value,name:n.name?.value||''}));
  const checks={language:!!dom.language,title:!!dom.title,imageAlt:dom.imageAltPresent,
   namedTextbox:control.some(n=>n.role==='textbox'&&!!n.name),
   namedButton:control.some(n=>n.role==='button'&&!!n.name),
   normalTextContrast:dom.contrast>=4.5};
  const focused=[];
  for(let i=0;i<2;i++){
   await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
   await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
   focused.push(await evaluate('document.activeElement.tagName'));
  }
  results.fixtures[name]={checks,passed:Object.values(checks).filter(Boolean).length,total:Object.keys(checks).length,contrast:Number(dom.contrast.toFixed(3)),controls:control,tabFocus:focused};
 }
 await writeFile(join(root,'results.json'),JSON.stringify(results,null,2)+'\n');
 assert.equal(results.fixtures.broken.passed, 0, 'broken control must fail targeted checks');
 assert.equal(results.fixtures.fixed.passed, results.fixtures.fixed.total, 'fixed fixture must pass');
 for (const fixture of Object.values(results.fixtures)) assert.deepEqual(fixture.tabFocus, ['INPUT', 'BUTTON']);
 console.log(JSON.stringify(results,null,2));
} finally {
 if(ws)ws.close();chrome.kill();
 await sleep(500);
 try{await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200})}catch(e){console.error('Profile cleanup:',e.message)}
}
