import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {parseArgs} from 'node:util';
import {spawnSync} from 'node:child_process';
import {environment,executable} from './os.mjs';
import {adapters,profiles,assetsFor} from './platforms.mjs';
import {OPENCODE_AGENT_IDS,openCodeAssets} from './opencode.mjs';
import {read,hash,fingerprint,json} from './files.mjs';
import {load,plan,apply,recover,rollbackPlan} from './transaction.mjs';
import {bundled,verified,version,reference} from './archive.mjs';
import {validateSpec,validateSpecs,editMcp} from './mcp.mjs';
import {chooseStateDir,migrationPlan,checkMigrationSources} from './migration.mjs';

const help=`ostack doctor | setup | init | sync | verify | uninstall | rollback | migrate
  --platform codex,claude,opencode  --profile core|full|design|integration
  --project PATH  (init)  --dry-run  --json  --approve PLAN_SHA256
  --needs browser,github,figma  (recommendations only)
  --version-pin X.Y.Z  --archive FILE --sha256 SHA256
  --mcp-spec FILE | --mcp-specs FILE  --approve-mcp SPEC_SHA256 --mcp-schema v1|v2
  --native --approve-native  --connect-mcp claude --approve-connect
  --replace-opencode-conflicts  Back up and replace conflicting global OpenCode files
  --home ISOLATED_TEST_HOME
`;
function probe(name,args) {
 const exe=executable(name);
 if(!exe) return {status:'not found'};
 // Windows command shims require cmd.exe. Never execute arbitrary shell arguments.
 const winShim=process.platform==='win32' && /\.(cmd|bat)$/i.test(exe);
 if(winShim) return {status:'found',path:exe,version:'unprobed Windows shim'};
 const r=spawnSync(exe,args,{encoding:'utf8',timeout:8000,windowsHide:true});
 return {status:r.status===0?'found':'probe failed',path:exe,version:r.status===0?r.stdout.trim().slice(0,160):null};
}
function detect(e) {return {os:e.platform,arch:e.arch,shell:e.shell,node:process.version,git:probe('git',['--version']),platforms:Object.fromEntries(Object.keys(adapters).map(n=>[n,{...probe(n==='claude'?'claude':n,['--version']),config:adapters[n](e).config}]))};}
function nativeAgents(n,e,project,isolated) {
 const exe=executable(n==='claude'?'claude':n);
 if(!exe) return {status:'UNSUPPORTED',reason:'Runtime unavailable'};
 if(n==='codex' || (process.platform==='win32' && /\.(cmd|bat)$/i.test(exe)))
  return {status:'UNSUPPORTED',reason:'No safe agent listing probe for this runtime or shim'};
 const args=n==='claude'?['agents']:['debug','agents','--standalone'];
 const timeout=n==='opencode'?60000:15000;
 const env=isolated?{...process.env,HOME:e.home,USERPROFILE:e.home,CLAUDE_CONFIG_DIR:e.claude,CODEX_HOME:e.codex,XDG_CONFIG_HOME:e.config,...(n==='opencode'?{LOCALAPPDATA:path.join(e.home,'AppData','Local'),APPDATA:path.join(e.home,'AppData','Roaming'),XDG_DATA_HOME:path.join(e.home,'.local','share'),XDG_CACHE_HOME:path.join(e.home,'.cache'),XDG_STATE_HOME:path.join(e.home,'.local','state')}:{})}:process.env;
 const r=spawnSync(exe,args,{encoding:'utf8',timeout,windowsHide:true,env,cwd:project||e.home});
 if(r.status!==0) return {status:'BLOCKED',reason:'Native agent listing failed'};
 const expected=n==='opencode'?OPENCODE_AGENT_IDS:['director','builder','verifier','gardener'].map(role=>'factory-'+role);
 return {status:expected.every(id=>r.stdout.includes(id))?'PASS':'INCOMPLETE',agents:Object.fromEntries(expected.map(id=>[id,r.stdout.includes(id)]))};
}
export function connectionStatus(text) {
 return /^\s*(?:status|connection status)\s*:\s*(?:[✓✔]\s*)?connected\s*$/im.test(text) ? 'CONNECTED' : 'UNCONFIRMED';
}
export function mcpReadinessStatus(text,name) {
 const lines=String(text).split(/\r?\n/).filter(line=>line.trim().split(/\s+/).includes(name));
 if(!lines.length) return 'EMPTY';
 if(lines.some(line=>/\b(?:not\s+connected|disconnected|failed|failure|error)\b/i.test(line))) return 'CONNECTION_FAILED';
 if(lines.some(line=>/\bconnected\b/i.test(line))) return 'CONNECTED';
 return 'PENDING';
}
export async function waitForMcpReadiness(name,probe,{intervalMs=500,timeoutMs=15000,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms)),now=Date.now}={}) {
 const deadline=now()+timeoutMs;
 let last='EMPTY';
 do {
  const result=await probe();
  last=result.status===0 ? mcpReadinessStatus(result.stdout,name) : 'CONNECTION_FAILED';
  if(last==='CONNECTED' || last==='CONNECTION_FAILED') return {status:last};
  if(now()>=deadline) break;
  await sleep(Math.min(intervalMs,Math.max(0,deadline-now())));
 } while(now()<=deadline);
 return {status:last==='EMPTY'?'CONFIGURATION_MISSING':'READINESS_TIMEOUT'};
}
function projectEnv(e,root) {
 return {...e,agents:root,codex:path.join(root,'.codex'),claude:path.join(root,'.claude'),opencode:path.join(root,'.opencode')};
}
// JSON.parse alone silently accepts duplicate keys. Check every object after
// validating the grammar, including nested MCP settings.
function parseUniqueJson(source) {
 const value=JSON.parse(source);
 const tokens=source.match(/"(?:\\.|[^"\\])*"|[{}\[\],:]|[^\s{}\[\],:]+/g)||[];
 let pos=0;
 function visit() {
  const token=tokens[pos++];
  if(token==='{') {
   const keys=new Set();
   while(tokens[pos]!=='}') {
    const key=JSON.parse(tokens[pos++]);
    if(keys.has(key)) throw Error('Duplicate OpenCode configuration key');
    keys.add(key);pos++;visit();
    if(tokens[pos]===',') pos++;
   }
   pos++;
  } else if(token==='[') {
   while(tokens[pos]!==']') {visit();if(tokens[pos]===',') pos++;}
   pos++;
  }
 }
 visit();
 return value;
}
function globalOpenCodeConfig(config) {
 const jsonc=path.join(path.dirname(config),'opencode.jsonc');
 const plain=read(config), commented=read(jsonc);
 if(plain!==null && commented!==null) throw Error('Conflicting global OpenCode configuration files');
 const source=commented??plain;
 if(source!==null) {
  const file=commented!==null?jsonc:config;
  if(!fs.readFileSync(file).equals(Buffer.from(source,'utf8'))) throw Error('OpenCode configuration must be valid UTF-8');
  parseUniqueJson(source);
 }
 return commented!==null?jsonc:config;
}
function samePath(a,b) {
 const norm=x=>process.platform==='win32'?path.resolve(x).toLowerCase():path.resolve(x);
 return typeof a==='string' && typeof b==='string' && norm(a)===norm(b);
}
function editFileMcp(file,format,source,spec,previous=null,remove=false,schema='v2',pruneEmpty=false) {
 const preserve=format==='opencode' && file.toLowerCase().endsWith('.jsonc');
 if(preserve) {
  const original=read(file);
  if(original!==null && !fs.readFileSync(file).equals(Buffer.from(original,'utf8'))) throw Error('OpenCode configuration must be valid UTF-8');
 }
 return editMcp(format,source,spec,previous,remove,schema,pruneEmpty,preserve);
}
function locations(n,e,project) {
 const a=adapters[n](e);
 if(project && n==='codex') a.skills=path.join(project,'.agents','skills');
 if(project && n==='opencode') a.config=path.join(project,'opencode.json');
 if(!project && n==='opencode') a.config=globalOpenCodeConfig(a.config);
 if(project && n==='claude') a.config=path.join(project,'.mcp.json');
 return a;
}
// Replace only the top-level value while preserving unrelated JSONC bytes.
function replaceDefaultAgent(source,value) {
  parseUniqueJson(source);
  const tokens=[...source.matchAll(/"(?:\\.|[^"\\])*"|[{}\[\],:]|[^\s{}\[\],:]+/g)];
  let depth=0;
  for(let i=0;i<tokens.length;i++) {
    const t=tokens[i][0];
    if(t==='{' || t==='[') depth++;
    else if(t==='}' || t===']') depth--;
    else if(depth===1 && t.startsWith('"') && JSON.parse(t)==='default_agent' && tokens[i+1]?.[0]===':') {
      const v=tokens[i+2];
      return source.slice(0,v.index)+JSON.stringify(value)+source.slice(v.index+v[0].length);
    }
  }
  throw Error('OpenCode default agent ownership conflict');
}
function editDefaultAgent(source,owned,remove=false,preserveText=false) {
  const obj=source===null?{}:JSON.parse(source);
  if(!obj || Array.isArray(obj) || typeof obj!=='object') throw Error('Invalid OpenCode configuration');
  if(owned ? !['lead','factory-director'].includes(obj.default_agent) : obj.default_agent!==undefined)
    throw Error('OpenCode default agent ownership conflict');
  if(preserveText && source!==null) {
   parseUniqueJson(source);
   if(owned && !remove) {
       if(obj.default_agent==='lead') return source;
       return replaceDefaultAgent(source,'lead');
     }
   if(remove) {
    const tokens=[...source.matchAll(/"(?:\\.|[^"\\])*"|[{}\[\],:]|[^\s{}\[\],:]+/g)];
    let depth=0;
    for(let i=0;i<tokens.length;i++) {
     const t=tokens[i][0];
     if(t==='{' || t==='[') depth++;
     else if(t==='}' || t===']') depth--;
     else if(depth===1 && t.startsWith('"') && JSON.parse(t)==='default_agent' && tokens[i+1]?.[0]===':') {
      let start=tokens[i].index, end=tokens[i+2].index+tokens[i+2][0].length;
      if(tokens[i-1]?.[0]===',') start=tokens[i-1].index;
      else if(tokens[i+3]?.[0]===',') end=tokens[i+3].index+1;
      return source.slice(0,start)+source.slice(end);
     }
    }
    throw Error('OpenCode default agent ownership conflict');
   }
   const close=source.lastIndexOf('}'), prefix=source.slice(0,close);
   const whitespace=prefix.match(/\s*$/)[0], at=close-whitespace.length;
   const entry='"default_agent": "lead"';
   return source.slice(0,at)+(Object.keys(obj).length?', ':'')+entry+source.slice(at);
  }
  if(remove) delete obj.default_agent;
  else obj.default_agent='lead';
  return JSON.stringify(obj,null,2)+'\n';
}
export async function main(args) {
 const {values:v,positionals}=parseArgs({args,allowPositionals:true,options:{
  help:{type:'boolean'},json:{type:'boolean'},'dry-run':{type:'boolean'},platform:{type:'string'},profile:{type:'string'},needs:{type:'string'},
  project:{type:'string'},home:{type:'string'},approve:{type:'string'},'version-pin':{type:'string'},archive:{type:'string'},sha256:{type:'string'},
  'replace-opencode-conflicts':{type:'boolean'},'mcp-spec':{type:'string'},'mcp-specs':{type:'string'},'approve-mcp':{type:'string'},'mcp-schema':{type:'string'},native:{type:'boolean'},'approve-native':{type:'boolean'},'connect-mcp':{type:'string'},'approve-connect':{type:'boolean'},version:{type:'boolean'}
 }});
 const cmd=positionals[0];
 if(v.version) {console.log(version);return;}
 if(v.help||!cmd) {console.log(help);return;}
 if(positionals.length!==1||!['doctor','setup','init','sync','verify','uninstall','rollback','migrate','mcp'].includes(cmd)) throw Error('Unknown command');
 if(v['mcp-spec'] && v['mcp-specs']) throw Error('Choose --mcp-spec or --mcp-specs, not both');
 if(cmd==='mcp' && (v.project || !v['mcp-spec'] && !v['mcp-specs'] ||
    v.platform && v.platform!=='opencode')) throw Error('mcp requires global OpenCode specs');
 if(v.home && !path.isAbsolute(v.home)) throw Error('--home must be absolute');
 const e=environment(v.home?{}:process.env,process.platform,v.home||os.homedir());
 const project=cmd==='init' ? (v.project && path.resolve(v.project)) : v.project ? path.resolve(v.project) : null;
 if(cmd==='init' && !project) throw Error('init requires --project');
 if(project && !fs.statSync(project).isDirectory()) throw Error('Project must exist');
 const dir=chooseStateDir(e,project);
 const out=x=>console.log(JSON.stringify(x,null,2));
 if(cmd==='doctor') {out(detect(e));return;}
 if(cmd==='migrate') {
  const migration=migrationPlan(e,project), p=migration.proposal;
  out({operation:p.operation,plan:p.id,source:migration.from,destination:migration.to,changes:p.visible});
  if(v['dry-run'] || v.approve!==p.id) return;
  checkMigrationSources(migration);
  const transaction=apply(migration.dir,p);out({status:'migrated',transaction});return;
 }
 const catalogue=JSON.parse(fs.readFileSync(new URL('../catalog/mcp.json',import.meta.url),'utf8'));
 const needs=(v.needs||'').split(',').filter(Boolean);
 const recommendations=catalogue.candidates.filter(c=>needs.includes(c.id)).map(c=>({...c,status:'UNVERIFIED LEAD',setup:'Review official documentation and authentication requirements before connecting'}));
 const state=load(dir), active=project?projectEnv(e,project):e;
 if(cmd==='verify') {
  if(!state.version || !Object.keys(state.managed).length) {
   out({status:'NOT INSTALLED',static:[],native:{status:'BLOCKED'}});process.exitCode=1;return;
  }
   const files=Object.entries(state.managed).map(([file,m])=>{const actual=read(file);return fingerprint(actual)===m.hash?{file,status:'PASS'}:{file,status:'FAIL',reason:actual===null?'MISSING':'MODIFIED'};});
   if(state.defaultAgent) {
    try {
     if(!project && !samePath(locations('opencode',active,project).config,state.defaultAgent)) throw Error('OpenCode default agent scope conflict');
     editDefaultAgent(read(state.defaultAgent),true,false,!project);
     files.push({file:state.defaultAgent,status:'PASS'});
    }
    catch {files.push({file:state.defaultAgent,status:'FAIL'});}
   }
  const native={status:'NOT RUN',skills:'Manual native discovery required where no listing API exists',connectivity:'NOT RUN'};
  const mcp=[...Object.entries(state.mcp||{}),...Object.entries(state.mcpMulti||{}).map(([name,m])=>['opencode:'+name,m])].map(([n,m])=>{
   try {editFileMcp(m.file,m.format,read(m.file),m.spec,m.hash,true,m.schema,m.pruneEmpty);return {platform:n,status:'CONFIGURATION PASS'};}
   catch {return {platform:n,status:'CONFIGURATION FAIL'};}
  });
  if(v.native) {
   if(!v['approve-native']) throw Error('Native probes require --approve-native');
   native.status='PARTIAL'; native.runtimes={};
   for(const n of state.platforms||[]) native.runtimes[n]=nativeAgents(n,e,project,Boolean(v.home));
   native.note='Agent listing where supported. Skill discovery and MCP connectivity require separate native confirmation.';
  }
  if(v['connect-mcp']) {
   if(!v.native || !v['approve-native'] || !v['approve-connect']) throw Error('Connectivity requires --native --approve-native --approve-connect');
   const n=v['connect-mcp'], managed=state.mcp?.[n];
   if(n!=='claude' || !managed) native.connectivity='UNSUPPORTED: only a managed Claude server supports this probe';
   else {
    const exe=executable('claude');
    if(!exe || (process.platform==='win32' && /\.(cmd|bat)$/i.test(exe))) native.connectivity='UNSUPPORTED';
    else {
     const env=v.home?{...process.env,HOME:e.home,USERPROFILE:e.home,CLAUDE_CONFIG_DIR:e.claude,CODEX_HOME:e.codex,XDG_CONFIG_HOME:e.config}:process.env;
     const r=spawnSync(exe,['mcp','get',managed.spec.name],{encoding:'utf8',timeout:15000,windowsHide:true,env,cwd:project||e.home});
     native.connectivity=r.status!==0?'BLOCKED':connectionStatus(r.stdout);
    }
   }
  }
  out({static:files,mcp,native});
  if(files.some(f=>f.status==='FAIL') || mcp.some(m=>m.status==='CONFIGURATION FAIL')) process.exitCode=1;
  return;
 }
 let p,mcpReview,defaultConfigRecovery; const opencodeReplacements=[];
 if(cmd==='rollback') {
  if(read(path.join(dir,'journal.json'))!==null || read(path.join(dir,'lock'))!==null) {
   if(v['dry-run']) {out({operation:'recover',status:'PENDING',note:'Use rollback with approval to recover journal'});return;}
   if(v.approve!=='recover') {out({operation:'recover',approval:'--approve recover'});return;}
   recover(dir);out({status:'recovered'});return;
  }
  p=rollbackPlan(dir);
 } else {
  const next=structuredClone(state), changes=[];
  next.managed ||= {}; next.mcp ||= {};
   const change=(file,before,after)=>{
    const existing=changes.find(c=>c.file===file);
    if(existing) {if(existing.after!==before) throw Error('Concurrent planned change: '+file);existing.after=after;}
    else if(before!==after) changes.push({file,before,after});
   };
   const staged=file=>changes.find(c=>c.file===file)?.after ?? read(file);
  if(cmd==='uninstall') {
   for(const [file,m] of Object.entries(next.managed)) {
    const before=read(file); if(fingerprint(before)!==m.hash) throw Error('Modified managed file preserved: '+file);
    change(file,before,m.restoreOnUninstall??null); delete next.managed[file];
   }
    for(const [n,m] of Object.entries(next.mcp)) {
     const before=staged(m.file), edit=editFileMcp(m.file,m.format,before,m.spec,m.hash,true,m.schema,m.pruneEmpty);
     change(m.file,before,edit.text); delete next.mcp[n];
    }
    for(const m of Object.values(next.mcpMulti||{})) {
     const before=staged(m.file), edit=editFileMcp(m.file,m.format,before,m.spec,m.hash,true,m.schema,m.pruneEmpty);
     change(m.file,before,edit.text);
    }
    delete next.mcpMulti;
    if(next.defaultAgent) {
     if(!project && !samePath(locations('opencode',active,project).config,next.defaultAgent)) throw Error('OpenCode default agent scope conflict');
     const file=next.defaultAgent,before=staged(file);
     const after=editDefaultAgent(before,true,true,!project);
     change(file,before,next.preexistingDefault?(next.preexistingDefaultValue?replaceDefaultAgent(before,next.preexistingDefaultValue):before):(next.defaultCreated && Object.keys(JSON.parse(after)).length===0?null:after));
     delete next.defaultAgent;delete next.defaultCreated;delete next.preexistingDefault;delete next.preexistingDefaultValue;
    }
   next.platforms=[]; next.version=null;
  } else {
   const selected=cmd==='mcp'?['opencode']:(v.platform||((state.platforms||[]).join(','))||'').split(',').filter(Boolean);
   if(cmd==='mcp' && (!state.version || !(state.platforms||[]).includes('opencode')))
    throw Error('Install OpenCode support with setup before configuring managed MCPs');
   if(cmd!=='mcp') {
   if(cmd==='setup' && project) throw Error('Use init for a project');
   if(!selected.length) {
    for(const n of Object.keys(adapters)) if(executable(n==='claude'?'claude':n)) selected.push(n);
   }
   if(!selected.length || selected.some(n=>!Object.hasOwn(adapters,n))) throw Error('Select installed platform(s) with --platform');
   const profile=v.profile||state.profile||'core'; if(!Object.hasOwn(profiles,profile)) throw Error('Unknown profile');
   const bundle=v.archive?verified(v.archive,v.sha256):bundled();
   const pin=v['version-pin']||bundle.version;
   if(pin!==bundle.version) throw Error('Pinned version unavailable; supply matching verified archive');
   const bundleHash=hash(JSON.stringify(bundle.files));
   const changesSharedState=Boolean(state.version && (profile!==state.profile || bundleHash!==state.bundleHash));
   if(changesSharedState && (state.platforms||[]).some(n=>!selected.includes(n)))
    throw Error('Profile, version or release content changes require all installed platforms; include them in --platform');
   if(state.version===pin && state.bundleHash && state.bundleHash!==bundleHash)
    throw Error('Release content changed without a version change; use a new version');
   next.bundleHash=bundleHash;
   next.version=pin; next.profile=profile; next.platforms=[...new Set([...(state.platforms||[]),...selected])];
   const library=path.join(dir,'library');
   for(const [name,content] of Object.entries(reference(bundle.files['reference.json']))) {
    const file=path.join(library,name), before=read(file), owned=next.managed[file];
    if(owned ? fingerprint(before)!==owned.hash : before!==null) throw Error('Existing or modified reference preserved: '+file);
    change(file,before,content);
    next.managed[file]={hash:hash(content),platform:'library'};
   }
    for(const n of selected) {
    const a=locations(n,active,project);
    const items=n==='opencode'
     ? openCodeAssets({configDir:active.opencode,runtimeDir:path.join(dir,'opencode-runtime'),project:Boolean(project),profile,profiles})
     : assetsFor(n,active,profile,k=>bundle.files[k],library);
    // Project skill roots are shared only for Codex.
    if(project && n==='codex') for(const item of items) {
     const old=path.join(active.agents,'skills')+path.sep;
     if(item.path.startsWith(old)) item.path=path.join(a.skills,item.path.slice(old.length));
    }
    const desired=new Set(items.map(i=>i.path));
    for(const [file,m] of Object.entries(next.managed)) if(m.platform===n && !desired.has(file)) {
     const before=read(file); if(fingerprint(before)!==m.hash) throw Error('Modified managed file preserved: '+file);
     change(file,before,m.restoreOnUninstall??null);delete next.managed[file];
    }
    for(const item of items) {
     const before=read(item.path), owned=next.managed[item.path];
     const conflict=owned ? fingerprint(before)!==owned.hash : before!==null;
     const rel=path.relative(active.opencode,item.path).split(path.sep).join('/');
     const eligible=!project && n==='opencode' && /^(?:agents\/(?:lead|factory-[a-z0-9-]+)\.md|skills\/factory-[a-z0-9-]+\/SKILL\.md|commands\/factory\.md)$/.test(rel);
     if(conflict && !(v['replace-opencode-conflicts'] && eligible))
      throw Error('Existing or modified skill/agent preserved: '+item.path+' ('+(before===null?'missing managed file':'existing or modified file')+'; review with --replace-opencode-conflicts for global OpenCode files)');
     if(conflict) opencodeReplacements.push({file:item.path,previous:fingerprint(before),action:before===null?'RECREATE_MISSING':'BACKUP_AND_REPLACE',restoreOnUninstall:before!==null||typeof owned?.restoreOnUninstall==='string'});
     change(item.path,before,item.content);
     next.managed[item.path]={...owned,hash:hash(item.content),platform:n,...(conflict && before!==null?{restoreOnUninstall:before}:{})};
     }
    }
    if(next.platforms.includes('opencode')) {
     let file=locations('opencode',active,project).config;
     if(next.defaultAgent && !samePath(next.defaultAgent,file)) {
      const prior=next.defaultAgent;
      const localName=['opencode.json','opencode.jsonc'].includes(path.basename(prior).toLowerCase());
      const recover=!project && v['replace-opencode-conflicts'] && localName && samePath(path.dirname(prior),path.dirname(file)) && read(prior)===null;
      if(!recover) throw Error('OpenCode default agent scope conflict: recorded '+prior+'; detected '+file);
      const detected=file;
      if(read(file)===null) file=prior;
      defaultConfigRecovery={recorded:prior,detected,selected:file,action:read(file)===null?'RECREATE_MISSING':'USE_EXISTING'};
      delete next.defaultAgent;delete next.preexistingDefault;next.defaultCreated=read(file)===null;
     } else if(next.defaultAgent) file=next.defaultAgent;
     const before=staged(file);
     const currentDefault=before===null?undefined:JSON.parse(before).default_agent;
     const adoptDefault=!project && v['replace-opencode-conflicts'] && !next.defaultAgent && ['lead','factory-director'].includes(currentDefault);
     const repairDefault=!project && v['replace-opencode-conflicts'] && Boolean(next.defaultAgent) && currentDefault===undefined;
     if((adoptDefault || next.preexistingDefault) && currentDefault==='factory-director')
        next.preexistingDefaultValue=currentDefault;
       if(adoptDefault) next.preexistingDefault=true;
     if(repairDefault) {delete next.preexistingDefault;next.defaultCreated=before===null;}
     change(file,before,editDefaultAgent(before,(Boolean(next.defaultAgent)&&!repairDefault)||adoptDefault,false,!project));
     next.defaultAgent=file;
     if(!Object.hasOwn(next,'defaultCreated')) next.defaultCreated=read(file)===null;
    }
   }
    if(v['mcp-spec']) {
    if(selected.length!==1) throw Error('MCP configuration requires exactly one platform');
    const spec=validateSpec(json(path.resolve(v['mcp-spec']),null));
    const digest=hash(JSON.stringify(spec));
    const n=selected[0], a=locations(n,active,project), previous=next.mcp[n];
    if(n==='opencode' && next.mcpMulti?.[spec.name]) throw Error('MCP name already managed by batch; use --mcp-specs');
    if(previous && previous.file!==a.config) throw Error('MCP configuration scope conflict');
    mcpReview={platform:n,...spec,specSha256:digest,approvalRequired:v['approve-mcp']!==digest,note:'Remote access and authentication require separate provider approval'};
    if(previous && previous.spec.name!==spec.name) throw Error('Remove existing managed MCP first');
    const schema=v['mcp-schema']||'v2'; if(!['v1','v2'].includes(schema)) throw Error('Unknown MCP schema');
     const before=staged(a.config), edit=editFileMcp(a.config,a.format,before,spec,previous?.hash||null,false,schema);
     change(a.config,before,edit.text);
     const container=a.format==='claude'?'mcpServers':'mcp';
     next.mcp[n]={file:a.config,format:a.format,spec,hash:edit.hash,schema,pruneEmpty:previous?.pruneEmpty ?? !Object.hasOwn(JSON.parse(before||'{}'),container)};
   }
   if(v['mcp-specs']) {
    if(selected.length!==1 || selected[0]!=='opencode') throw Error('MCP batches require OpenCode only');
    const specs=validateSpecs(json(path.resolve(v['mcp-specs']),null));
    const digest=hash(JSON.stringify(specs));
    const a=locations('opencode',active,project), schema=v['mcp-schema']||'v2';
    if(!['v1','v2'].includes(schema)) throw Error('Unknown MCP schema');
    const legacy=next.mcp.opencode;
    if(legacy && (legacy.file!==a.config || legacy.schema!==schema)) throw Error('MCP configuration scope or schema conflict');
    next.mcpMulti ||= {};
    for(const m of Object.values(next.mcpMulti)) if(m.file!==a.config || m.schema!==schema)
     throw Error('MCP configuration scope or schema conflict');
    const initial=staged(a.config);
    const containerAbsent=!Object.hasOwn(JSON.parse(initial||'{}'),'mcp');
    const pruneEmpty=containerAbsent || Boolean(legacy?.pruneEmpty) || Object.values(next.mcpMulti).some(m=>m.pruneEmpty);
    for(const spec of specs) {
     const isLegacy=legacy?.spec.name===spec.name;
     const previous=isLegacy?legacy:next.mcpMulti[spec.name];
     const before=staged(a.config), edit=editFileMcp(a.config,a.format,before,spec,previous?.hash||null,false,schema);
     change(a.config,before,edit.text);
     const record={file:a.config,format:a.format,spec,hash:edit.hash,schema,pruneEmpty:previous?.pruneEmpty ?? pruneEmpty};
     if(isLegacy) next.mcp.opencode=record;
     else next.mcpMulti[spec.name]=record;
    }
    mcpReview={platform:'opencode',specs,specSha256:digest,approvalRequired:v['approve-mcp']!==digest,note:'Remote access and authentication require separate provider approval'};
   }
  }
  next.generation=(state.generation||0)+1;
  // Keep repeated setup and sync genuinely unchanged.
  if(JSON.stringify({...next,generation:0,last:null})===JSON.stringify({...state,generation:0,last:null}) && changes.length===0) {out({status:'unchanged'});return;}
  next.last=hash(JSON.stringify({cmd,state,changes:changes.map(c=>[c.file,fingerprint(c.before),fingerprint(c.after)])}));
  p=plan(dir,changes,next,cmd);
 }
 out({operation:p.operation,plan:p.id,changes:p.visible,...(defaultConfigRecovery?{defaultConfigRecovery}:{}),...(opencodeReplacements.length?{opencodeReplacements}:{}),...(mcpReview?{mcp:mcpReview}:{}),...(needs.length?{recommendations}: {})});
 if(mcpReview?.approvalRequired && !v['dry-run']) {console.log('Review MCP access and repeat with --approve-mcp '+mcpReview.specSha256);return;}
 if(v['dry-run']||v.approve!==p.id) {
  if(!v['dry-run']) console.log('Review changes, then repeat with --approve '+p.id);
  return;
 }
 const id=apply(dir,p);out({status:'applied',transaction:id});
}


