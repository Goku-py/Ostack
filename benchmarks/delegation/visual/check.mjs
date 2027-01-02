import {spawn} from 'node:child_process';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const profile=mkdtempSync(join(tmpdir(),'ostack-visual-'));
const chrome=spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new',...(process.env.CHROME_NO_SANDBOX === '1' ? ['--no-sandbox'] : []),'--disable-background-networking','--disable-gpu','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:['ignore','ignore','pipe']});
let stderr='';
try {
const endpoint=await new Promise((res,rej)=>{const timer=setTimeout(()=>rej(Error('Chrome startup timed out '+stderr.slice(-400))),15000);chrome.stderr.on('data',d=>{stderr+=d;let m=stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);if(m){clearTimeout(timer);res(m[1])}});chrome.on('error',rej)});
const base=endpoint.replace(/^ws:/,'http:').split('/devtools/')[0];
const target=await (await fetch(base+'/json/new?about:blank',{method:'PUT'})).json();
const ws=new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
let id=0;const pending=new Map();
ws.onmessage=e=>{let x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){let [r,j]=pending.get(x.id);pending.delete(x.id);x.error?j(Error(JSON.stringify(x.error))):r(x.result)}};
const call=(method,params={})=>new Promise((r,j)=>{const n=++id;pending.set(n,[r,j]);ws.send(JSON.stringify({id:n,method,params}))});
await call('Page.enable');await call('Runtime.enable');
const results=[];
for(const width of [1280,390,320]){
await call('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
await call('Page.navigate',{url:pathToFileURL(resolve('index.html')).href});
for(let i=0;i<100;i++){const r=await call('Runtime.evaluate',{expression:'document.readyState',returnByValue:true});if(r.result.value==='complete')break;await new Promise(r=>setTimeout(r,50))}
const expr='JSON.stringify({viewport:innerWidth,documentWidth:document.documentElement.scrollWidth,cards:[...document.querySelectorAll("article")].map(e=>{let r=e.getBoundingClientRect();return {x:Math.round(r.x),y:Math.round(r.y),width:Math.round(r.width),height:Math.round(r.height)}}),title:document.querySelector("h1").textContent})';
const raw=await call('Runtime.evaluate',{expression:expr,returnByValue:true});
const data=JSON.parse(raw.result.value);results.push(data);
assert.equal(data.documentWidth, width, 'horizontal overflow');
assert.equal(data.cards.length, 3);
if (width <= 650) {
  assert.ok(data.cards.every(c => c.x === data.cards[0].x), 'mobile cards must stack');
  assert.ok(data.cards[0].y < data.cards[1].y && data.cards[1].y < data.cards[2].y);
} else {
  assert.ok(data.cards.every(c => c.y === data.cards[0].y), 'desktop cards must share a row');
}
const shot=await call('Page.captureScreenshot',{format:'png'});writeFileSync('viewport-'+width+'.png',Buffer.from(shot.data,'base64'));
}
writeFileSync('results.json',JSON.stringify(results,null,2));console.log(JSON.stringify(results,null,2));ws.close();
}finally{chrome.kill();setTimeout(()=>{try{rmSync(profile,{recursive:true,force:true})}catch{}},500)}

