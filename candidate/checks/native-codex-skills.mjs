// Opt-in local qualification. No model request or MCP connection is made.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import {spawn,spawnSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {codexNativeCommand} from '../src/codex-skills.mjs';

const cli=fileURLToPath(new URL('../bin/factory.mjs',import.meta.url));
function isolatedEnv(home,profile=home,codex=path.join(home,'.codex')) {
 return {PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,ComSpec:process.env.ComSpec,
  HOME:home,USERPROFILE:profile,CODEX_HOME:codex,
  APPDATA:path.join(profile,'AppData','Roaming'),LOCALAPPDATA:path.join(profile,'AppData','Local'),
  XDG_CONFIG_HOME:path.join(home,'.config'),XDG_STATE_HOME:path.join(home,'.local','state'),
  XDG_CACHE_HOME:path.join(home,'.cache'),XDG_DATA_HOME:path.join(home,'.local','share'),
  TEMP:path.join(home,'tmp'),TMP:path.join(home,'tmp'),DISABLE_TELEMETRY:'1',
  HTTP_PROXY:'http://127.0.0.1:9',HTTPS_PROXY:'http://127.0.0.1:9',ALL_PROXY:'http://127.0.0.1:9',
  NO_PROXY:'localhost,127.0.0.1'};
}
function mkdir(p) {fs.mkdirSync(p,{recursive:true});}
export async function listSkills(command,cwd,env) {
 const [exe,prefix]=command;
 const child=spawn(exe,[...prefix,'app-server','--stdio'],{cwd,env,windowsHide:true,stdio:['pipe','pipe','pipe']});
 const lines=readline.createInterface({input:child.stdout});
 const send=o=>child.stdin.write(JSON.stringify(o)+'\n');
 return await new Promise((resolve,reject)=>{
  let done=false;
  const finish=(err,data)=>{
   if(done)return;done=true;clearTimeout(timer);lines.close();
   if(child.exitCode!==null || child.signalCode!==null) {err?reject(err):resolve(data);return;}
   child.once('close',()=>err?reject(err):resolve(data));
   child.kill();
  };
  const timer=setTimeout(()=>finish(Error('Codex skills/list timed out')),20000);
  child.on('error',e=>finish(e));
  child.on('close',code=>{if(!done)finish(Error('Codex app-server exited '+code));});
  child.stderr.resume();
  lines.on('line',line=>{
   let msg;try {msg=JSON.parse(line);} catch {return;}
   if(msg.id===1) {
    if(msg.error) return finish(Error('Codex initialization failed'));
    send({method:'initialized'});
    send({id:2,method:'skills/list',params:{cwds:[cwd],forceReload:true}});
   }
   if(msg.id===2) {
    if(msg.error) return finish(Error('Codex skills/list failed'));
    finish(null,msg.result?.data?.flatMap(d=>d.skills||[])||[]);
   }
  });
  send({id:1,method:'initialize',params:{clientInfo:{name:'factory-qualification',version:'1.0.0'}}});
 });
}
async function main() {
 const command=codexNativeCommand();
 if(!command) {console.error('UNSUPPORTED: Codex executable unavailable');process.exitCode=2;return;}
 const flag=process.argv.indexOf('--placement');
 const placement=flag<0?null:process.argv[flag+1];
 if(flag>=0 && !['agents','codex'].includes(placement)) throw Error('Use --placement agents|codex');
 const placementArgs=placement?['--codex-skill-placement',placement]:[];
 const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'factory-codex-qualification-'));
 const home=path.join(scratch,'home'),cwd=path.join(scratch,'unrelated');
 mkdir(path.join(home,'tmp'));mkdir(cwd);
 const env=isolatedEnv(home);
 const run=args=>{
  const r=spawnSync(process.execPath,[cli,...args,'--home',home],{cwd,env,encoding:'utf8',timeout:30000});
  if(r.status!==0) throw Error('Factory command failed: '+args[0]+' '+r.stderr);
  return args.includes('--approve') ? {status:'applied'} : JSON.parse(r.stdout);
 };
 const approve=args=>{
  const preview=run([...args,'--dry-run']);
  if(!preview.plan) throw Error('Expected change plan: '+args[0]);
  return run([...args,'--approve',preview.plan]);
 };
 try {
  approve(['setup','--platform','codex','--profile','core',...placementArgs]);
  const found=await listSkills(command,cwd,env);
  const expected=['understand','investigate','plan','build','verify'].map(n=>'factory-'+n);
  const matched=found.filter(s=>expected.includes(s.name)&&s.enabled!==false);
  const duplicates=expected.filter(n=>matched.filter(s=>s.name===n).length!==1);
  if(duplicates.length) throw Error('Native discovery missing or duplicated: '+duplicates.join(','));
  for(const skill of matched) {
   const candidates=['.codex','.agents'].map(root=>path.join(home,root,'skills',skill.name,'SKILL.md'));
   const normalize=p=>process.platform==='win32'?path.resolve(p).toLowerCase():path.resolve(p);
   if(skill.scope!=='user' || !candidates.some(p=>fs.existsSync(p)&&normalize(p)===normalize(skill.path)))
    throw Error('Native discovery did not recognize the installed user skill: '+skill.name);
  }
  if(run(['sync',...placementArgs]).status!=='unchanged') throw Error('Sync was not idempotent');
  approve(['rollback']);approve(['setup','--platform','codex',...placementArgs]);approve(['uninstall']);
  console.log(JSON.stringify({status:'PASS',nativeSkills:matched.map(s=>({name:s.name,scope:s.scope})),lifecycle:'PASS'},null,2));
 } finally {
  // Remove only the unique temporary directory created above.
  fs.rmSync(scratch,{recursive:true,force:true,maxRetries:10,retryDelay:100});
 }
}
if(process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url) {
 main().catch(e=>{console.error(e.message);process.exitCode=1;});
}
