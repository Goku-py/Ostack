import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {parseArgs} from 'node:util';
import {spawnSync} from 'node:child_process';
import {environment,executable} from './os.mjs';
import {adapters,profiles,assetsFor} from './platforms.mjs';
import {read,hash,fingerprint,json} from './files.mjs';
import {load,plan,apply,recover,rollbackPlan} from './transaction.mjs';
import {bundled,verified,version,reference} from './archive.mjs';
import {validateSpec,editMcp} from './mcp.mjs';
import {codexPlacement,codexVersion,checkAlternateSkills} from './codex-skills.mjs';

const help=`factory doctor | setup | init | sync | verify | uninstall | rollback
  --platform codex,claude,opencode  --profile core|full|design|integration
  --project PATH  (init)  --dry-run  --json  --approve PLAN_SHA256
  --needs browser,github,figma  (recommendations only)
  --version-pin X.Y.Z  --archive FILE --sha256 SHA256
  --mcp-spec FILE --approve-mcp SPEC_SHA256 --mcp-schema v1|v2
  --native --approve-native  --connect-mcp claude --approve-connect
  --home ISOLATED_TEST_HOME
  --codex-skill-placement auto|agents|codex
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
 const args=n==='claude'?['agents']:['agent','list'];
 const env=isolated?{...process.env,HOME:e.home,USERPROFILE:e.home,CLAUDE_CONFIG_DIR:e.claude,CODEX_HOME:e.codex,XDG_CONFIG_HOME:e.config}:process.env;
 const r=spawnSync(exe,args,{encoding:'utf8',timeout:15000,windowsHide:true,env,cwd:project||e.home});
 if(r.status!==0) return {status:'BLOCKED',reason:'Native agent listing failed'};
 const roles=['director','builder','verifier','gardener'];
 return {status:roles.every(role=>r.stdout.includes('factory-'+role))?'PASS':'INCOMPLETE',agents:Object.fromEntries(roles.map(role=>[role,r.stdout.includes('factory-'+role)]))};
}
export function connectionStatus(text) {
 return /^\s*(?:status|connection status)\s*:\s*(?:[✓✔]\s*)?connected\s*$/im.test(text) ? 'CONNECTED' : 'UNCONFIRMED';
}
function projectEnv(e,root) {
 return {...e,agents:root,codex:path.join(root,'.codex'),claude:path.join(root,'.claude'),opencode:path.join(root,'.opencode')};
}
function locations(n,e,project) {
 const a=adapters[n](e);
 if(project && n==='codex') a.skills=path.join(project,'.agents','skills');
 if(project && n==='opencode') a.config=path.join(project,'opencode.json');
 if(project && n==='claude') a.config=path.join(project,'.mcp.json');
 return a;
}
export async function main(args) {
 const {values:v,positionals}=parseArgs({args,allowPositionals:true,options:{
  help:{type:'boolean'},json:{type:'boolean'},'dry-run':{type:'boolean'},platform:{type:'string'},profile:{type:'string'},needs:{type:'string'},
  project:{type:'string'},home:{type:'string'},approve:{type:'string'},'version-pin':{type:'string'},archive:{type:'string'},sha256:{type:'string'},
  'mcp-spec':{type:'string'},'approve-mcp':{type:'string'},'mcp-schema':{type:'string'},'codex-skill-placement':{type:'string'},native:{type:'boolean'},'approve-native':{type:'boolean'},'connect-mcp':{type:'string'},'approve-connect':{type:'boolean'},version:{type:'boolean'}
 }});
 const cmd=positionals[0];
 if(v.version) {console.log(version);return;}
 if(v.help||!cmd) {console.log(help);return;}
 if(positionals.length!==1||!['doctor','setup','init','sync','verify','uninstall','rollback'].includes(cmd)) throw Error('Unknown command');
 if(v.home && !path.isAbsolute(v.home)) throw Error('--home must be absolute');
 const e=environment(v.home?{}:process.env,process.platform,v.home||os.homedir());
 const project=cmd==='init' ? (v.project && path.resolve(v.project)) : v.project ? path.resolve(v.project) : null;
 if(cmd==='init' && !project) throw Error('init requires --project');
 if(project && !fs.statSync(project).isDirectory()) throw Error('Project must exist');
 const dir=project?path.join(e.state,'projects',hash(project)):path.join(e.state,'global');
 const out=x=>console.log(JSON.stringify(x,null,2));
 if(cmd==='doctor') {out(detect(e));return;}
 const catalogue=JSON.parse(fs.readFileSync(new URL('../catalog/mcp.json',import.meta.url),'utf8'));
 const needs=(v.needs||'').split(',').filter(Boolean);
 const recommendations=catalogue.candidates.filter(c=>needs.includes(c.id)).map(c=>({...c,status:'UNVERIFIED LEAD',setup:'Review official documentation and authentication requirements before connecting'}));
 const state=load(dir), active=project?projectEnv(e,project):e;
 if(cmd==='verify') {
  if(!state.version || !Object.keys(state.managed).length) {
   out({status:'NOT INSTALLED',static:[],native:{status:'BLOCKED'}});process.exitCode=1;return;
  }
  const files=Object.entries(state.managed).map(([file,m])=>({file,status:fingerprint(read(file))===m.hash?'PASS':'FAIL'}));
  const native={status:'NOT RUN',skills:'Manual native discovery required where no listing API exists',connectivity:'NOT RUN'};
  const mcp=Object.entries(state.mcp||{}).map(([n,m])=>{
   try {editMcp(m.format,read(m.file),m.spec,m.hash,true,m.schema);return {platform:n,status:'CONFIGURATION PASS'};}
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
 let p,mcpReview;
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
  const change=(file,before,after)=>{if(before!==after) changes.push({file,before,after});};
  if(cmd==='uninstall') {
   for(const [file,m] of Object.entries(next.managed)) {
    const before=read(file); if(fingerprint(before)!==m.hash) throw Error('Modified managed file preserved: '+file);
    change(file,before,null); delete next.managed[file];
   }
   for(const [n,m] of Object.entries(next.mcp)) {
    const before=read(m.file), edit=editMcp(m.format,before,m.spec,m.hash,true,m.schema);
    change(m.file,before,edit.text); delete next.mcp[n];
   }
   next.platforms=[]; next.version=null; delete next.codexPlacement;
  } else {
   if(cmd==='setup' && project) throw Error('Use init for a project');
   const selected=(v.platform||((state.platforms||[]).join(','))||'').split(',').filter(Boolean);
   if(!selected.length) {
    for(const n of Object.keys(adapters)) if(executable(n==='claude'?'claude':n)) selected.push(n);
   }
   if(!selected.length || selected.some(n=>!Object.hasOwn(adapters,n))) throw Error('Select installed platform(s) with --platform');
   const profile=v.profile||state.profile||'core'; if(!Object.hasOwn(profiles,profile)) throw Error('Unknown profile');
   if(!project && selected.includes('codex')) {
    const override=v['codex-skill-placement']||'auto', detected=codexVersion();
    let placement=codexPlacement(process.platform,detected,override);
    if(!v['codex-skill-placement'] && state.codexPlacement?.source==='explicit override'
      && detected && state.codexPlacement.version===detected)
     placement=state.codexPlacement;
    if(override==='auto' && placement.root!=='codex' && placement.source!=='explicit override') {
     if(state.codexPlacement?.source==='explicit override' && detected && state.codexPlacement.version===detected)
      placement=state.codexPlacement;
     else throw Error('Codex global skill discovery is unverified for this version. Qualify it and select --codex-skill-placement agents|codex explicitly.');
    }
    checkAlternateSkills(e,placement.root,profiles[profile],next.managed);
    active.codexSkillsPlacement=placement.root;
    // Keep the placement in state so a change becomes part of the reviewed plan.
    next.codexPlacement=placement;
   }
   const bundle=v.archive?verified(v.archive,v.sha256):bundled();
   const pin=v['version-pin']||state.version||bundle.version;
   if(pin!==bundle.version) throw Error('Pinned version unavailable; supply matching verified archive');
   const bundleHash=hash(JSON.stringify(bundle.files));
   const changesSharedState=Boolean(state.version && (pin!==state.version || profile!==state.profile || bundleHash!==state.bundleHash));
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
    const items=assetsFor(n,active,profile,k=>bundle.files[k],library);
    // Project skill roots are shared only for Codex.
    if(project && n==='codex') for(const item of items) {
     const old=path.join(active.agents,'skills')+path.sep;
     if(item.path.startsWith(old)) item.path=path.join(a.skills,item.path.slice(old.length));
    }
    const desired=new Set(items.map(i=>i.path));
    for(const [file,m] of Object.entries(next.managed)) if(m.platform===n && !desired.has(file)) {
     const before=read(file); if(fingerprint(before)!==m.hash) throw Error('Modified managed file preserved: '+file);
     change(file,before,null);delete next.managed[file];
    }
    for(const item of items) {
     const before=read(item.path), owned=next.managed[item.path];
     if(owned ? fingerprint(before)!==owned.hash : before!==null) throw Error('Existing or modified skill/agent preserved: '+item.path);
     change(item.path,before,item.content);
     next.managed[item.path]={hash:hash(item.content),platform:n};
    }
   }
   if(v['mcp-spec']) {
    if(selected.length!==1) throw Error('MCP configuration requires exactly one platform');
    const spec=validateSpec(json(path.resolve(v['mcp-spec']),null));
    const digest=hash(JSON.stringify(spec));
    const n=selected[0], a=locations(n,active,project), previous=next.mcp[n];
    mcpReview={platform:n,...spec,specSha256:digest,approvalRequired:v['approve-mcp']!==digest,note:'Remote access and authentication require separate provider approval'};
    if(previous && previous.spec.name!==spec.name) throw Error('Remove existing managed MCP first');
    const schema=v['mcp-schema']||'v2'; if(!['v1','v2'].includes(schema)) throw Error('Unknown MCP schema');
    const before=read(a.config), edit=editMcp(a.format,before,spec,previous?.hash||null,false,schema);
    change(a.config,before,edit.text);next.mcp[n]={file:a.config,format:a.format,spec,hash:edit.hash,schema};
   }
  }
  next.generation=(state.generation||0)+1;
  // Keep repeated setup and sync genuinely unchanged.
  if(JSON.stringify({...next,generation:0,last:null})===JSON.stringify({...state,generation:0,last:null}) && changes.length===0) {out({status:'unchanged'});return;}
  next.last=hash(JSON.stringify({cmd,state,changes:changes.map(c=>[c.file,fingerprint(c.before),fingerprint(c.after)])}));
  p=plan(dir,changes,next,cmd);
 }
 out({operation:p.operation,plan:p.id,changes:p.visible,...(mcpReview?{mcp:mcpReview}:{}),...(needs.length?{recommendations}: {})});
 if(mcpReview?.approvalRequired && !v['dry-run']) {console.log('Review MCP access and repeat with --approve-mcp '+mcpReview.specSha256);return;}
 if(v['dry-run']||v.approve!==p.id) {
  if(!v['dry-run']) console.log('Review changes, then repeat with --approve '+p.id);
  return;
 }
 const id=apply(dir,p);out({status:'applied',transaction:id});
}


