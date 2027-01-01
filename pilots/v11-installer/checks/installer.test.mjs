import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn,spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import net from 'node:net';
import {environment} from '../src/os.mjs';
import {hash} from '../src/files.mjs';
import {bundled,pack,verified} from '../src/archive.mjs';
import {editMcp,validateSpec,validateSpecs} from '../src/mcp.mjs';
import {connectionStatus,mcpReadinessStatus,waitForMcpReadiness} from '../src/cli.mjs';
import {OPENCODE_AGENT_IDS,OPENCODE_ALL_SKILLS,OPENCODE_CORE_SKILLS,OPENCODE_PSTACK_SKILLS,toPosix} from '../src/opencode.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
function fixture() {return fs.mkdtempSync(path.join(root,'checks','.scratch-'));}
function call(home,args) {
 const r=spawnSync(process.execPath,[path.join(root,'bin','factory.mjs'),...args,'--home',home],{encoding:'utf8',env:{...process.env}});
 return {status:r.status,out:r.stdout,err:r.stderr};
}
function approved(home,args) {
 const preview=call(home,[...args,'--dry-run']); assert.equal(preview.status,0,preview.err);
 const p=JSON.parse(preview.out); assert.ok(p.plan,p.out);
 const result=call(home,[...args,'--approve',p.plan]); assert.equal(result.status,0,result.err);return result;
}
test('isolated lifecycle and customized skill protection',()=>{
 const h=fixture();
 try {
  const preview=call(h,['setup','--platform','codex,claude,opencode','--dry-run']);
  assert.equal(preview.status,0,preview.err); assert.deepEqual(fs.readdirSync(h),[]);
  approved(h,['setup','--platform','codex,claude,opencode']);
  assert.match(call(h,['setup','--platform','codex,claude,opencode']).out,/unchanged/);
  assert.equal(call(h,['verify']).status,0);
  const skill=path.join(h,'.agents','skills','factory-plan','SKILL.md');
  fs.appendFileSync(skill,'\nuser customization');
  const blocked=call(h,['sync','--dry-run']);assert.notEqual(blocked.status,0);assert.match(blocked.err,/preserved/);
  assert.match(fs.readFileSync(skill,'utf8'),/user customization/);
 } finally {fs.rmSync(h,{recursive:true,force:true});}
});
test('rollback and uninstall preserve unrelated files',()=>{
 const h=fixture();
 try {
  fs.mkdirSync(path.join(h,'.claude'),{recursive:true});
  const own=path.join(h,'.claude','personal.md');fs.writeFileSync(own,'personal');
  approved(h,['setup','--platform','claude']); approved(h,['rollback']);
  assert.equal(fs.readFileSync(own,'utf8'),'personal');
  approved(h,['setup','--platform','claude']); approved(h,['uninstall']);
  assert.equal(fs.readFileSync(own,'utf8'),'personal');
 } finally {fs.rmSync(h,{recursive:true,force:true});}
});
test('project initialization uses isolated project paths',()=>{
 const h=fixture();
 try {
  const project=path.join(h,'project');fs.mkdirSync(project);
  approved(h,['init','--project',project,'--platform','codex,claude,opencode']);
  assert.ok(fs.existsSync(path.join(project,'.agents','skills','factory-plan','SKILL.md')));
  assert.ok(fs.existsSync(path.join(project,'.claude','agents','factory-builder.md')));
  assert.ok(fs.existsSync(path.join(project,'.opencode','agents','factory-builder.md')));
 } finally {fs.rmSync(h,{recursive:true,force:true});}
});
test('offline archive requires independent digest and validates content',()=>{
 const h=fixture();
 try {
  const file=path.join(h,'release.json'), bytes=pack();fs.writeFileSync(file,bytes);
  assert.throws(()=>verified(file,'0'.repeat(64)),/mismatch/);
  assert.equal(verified(file,hash(bytes)).version,bundled().version);
 } finally {fs.rmSync(h,{recursive:true,force:true});}
});
test('MCP editing preserves existing settings and rejects collisions',()=>{
 const spec=validateSpec({name:'factory-docs',url:'https://example.org/mcp'});
 const original=JSON.stringify({theme:'dark',mcpServers:{personal:{type:'http',url:'https://example.org'}}});
 const edit=editMcp('claude',original,spec);
 const removed=editMcp('claude',edit.text,spec,edit.hash,true);
 assert.deepEqual(JSON.parse(removed.text),JSON.parse(original));
 assert.throws(()=>editMcp('claude',edit.text,spec),/conflict/);
 assert.throws(()=>validateSpec({name:'x',url:'https://user:pass@example.org'}));
});
test('OS conventions and overrides',()=>{
 assert.equal(environment({XDG_CONFIG_HOME:'/tmp/config'},'linux','/home/a').opencode,'/tmp/config/opencode');
 assert.equal(environment({CLAUDE_CONFIG_DIR:'/custom'},'darwin','/Users/a').claude,'/custom');
 assert.match(environment({},'win32','C:\\Users\\A').state,/Ostack/);
 assert.match(environment({},'win32','C:\\Users\\A').legacyState,/SoftwareFactory/);
});
test('empty installation is not a verification pass',()=>{
 const h=fixture();
 try {
  const r=call(h,['verify']);assert.notEqual(r.status,0);assert.equal(JSON.parse(r.out).status,'NOT INSTALLED');
 } finally {fs.rmSync(h,{recursive:true,force:true});}
});
test('stale lock without a journal can be recovered, live lock cannot',()=>{
 const h=fixture();
 try {
  const e=environment({},process.platform,h), dir=path.join(e.state,'global');
  fs.mkdirSync(dir,{recursive:true});
  const lock=path.join(dir,'lock');fs.writeFileSync(lock,String(process.pid));
  assert.notEqual(call(h,['rollback','--approve','recover']).status,0);
  assert.ok(fs.existsSync(lock));
  const child=spawnSync(process.execPath,['-e',''],{encoding:'utf8'});
  fs.writeFileSync(lock,String(child.pid));
  const r=call(h,['rollback','--approve','recover']);assert.equal(r.status,0,r.err);
  assert.ok(!fs.existsSync(lock));approved(h,['setup','--platform','codex']);
 } finally {fs.rmSync(h,{recursive:true,force:true});}
});
test('ambiguous TOML definitions are refused and conventional unrelated servers survive',()=>{
 const spec={name:'factory-docs',url:'https://new.example/mcp'};
 for(const source of [
  '[mcp_servers."factory-docs"]\nurl = "https://existing.example/mcp"\n',
  'mcp_servers.factory-docs.url = "https://existing.example/mcp"\n',
  '[mcp_servers]\nfactory-docs = {url = "https://existing.example/mcp"}\n',
  '["mcp_\\u0073ervers"."factory-docs"]\n'
 ]) assert.throws(()=>editMcp('toml',source,spec),/ambiguous/);
 const original='[mcp_servers.personal]\nurl = "https://existing.example/mcp"\n';
 const added=editMcp('toml',original,spec);
 assert.ok(added.text.startsWith(original));
 assert.equal(editMcp('toml',added.text,spec,added.hash,true).text,original);
});
test('MCP connection status requires an explicit status line',()=>{
 assert.equal(connectionStatus('Name: connected\nURL: https://connected.example'),'UNCONFIRMED');
 assert.equal(connectionStatus('Status: Disconnected'),'UNCONFIRMED');
 assert.equal(connectionStatus('Status: ✓ Connected'),'CONNECTED');
});
test('OpenCode MCP readiness polls startup and separates exact server, missing, failed and timed-out states',async()=>{
 const response=(stdout,status=0)=>({stdout,status});
 assert.equal(mcpReadinessStatus('factory-loopback connected','factory-loopback'),'CONNECTED');
 for(const wording of ['factory-loopback not connected','factory-loopback disconnected','factory-loopback failed','factory-loopback error'])
  assert.equal(mcpReadinessStatus(wording,'factory-loopback'),'CONNECTION_FAILED',wording);
 assert.equal(mcpReadinessStatus('factory-loopback-shadow connected','factory-loopback'),'EMPTY');
 const emptyThenConnected=[response(''),response('factory-loopback pending'),response('factory-loopback connected')];
 let calls=0,clock=0;
 assert.deepEqual(await waitForMcpReadiness('factory-loopback',async()=>emptyThenConnected[calls++],{
  intervalMs:2,timeoutMs:10,now:()=>clock,sleep:async ms=>{clock+=ms}
 }),{status:'CONNECTED'});
 assert.equal(calls,3);
 calls=0;clock=0;
 assert.equal((await waitForMcpReadiness('factory-loopback',async()=>{calls++;return response('factory-loopback-shadow connected');},{
  intervalMs:2,timeoutMs:3,now:()=>clock,sleep:async ms=>{clock+=ms}
 })).status,'CONFIGURATION_MISSING');
 assert.ok(calls>1);
 calls=0;clock=0;
 assert.deepEqual(await waitForMcpReadiness('factory-loopback',async()=>{calls++;return response('No MCP servers configured');},{
  intervalMs:2,timeoutMs:5,now:()=>clock,sleep:async ms=>{clock+=ms}
 }),{status:'CONFIGURATION_MISSING'});
 assert.ok(calls>1);
 assert.deepEqual(await waitForMcpReadiness('factory-loopback',async()=>response('factory-loopback disconnected'),{
  intervalMs:2,timeoutMs:5
 }),{status:'CONNECTION_FAILED'});
 calls=0;clock=0;
 assert.deepEqual(await waitForMcpReadiness('factory-loopback',async()=>{calls++;return response('factory-loopback pending');},{
  intervalMs:2,timeoutMs:5,now:()=>clock,sleep:async ms=>{clock+=ms}
 }),{status:'READINESS_TIMEOUT'});
 assert.ok(calls>1);
});
test('shared profile and release changes require all installed platforms',()=>{
 const h=fixture();
 try {
  approved(h,['setup','--platform','codex,claude']);
  const partial=call(h,['sync','--platform','codex','--profile','design','--dry-run']);
  assert.notEqual(partial.status,0);assert.match(partial.err,/all installed platforms/);
  assert.equal(call(h,['verify']).status,0);
  assert.match(call(h,['sync','--dry-run']).out,/unchanged/);
  const archive=JSON.parse(pack());
  archive.files['skills/plan.md']+='\\nUpdated release content';
  archive.hashes['skills/plan.md']=hash(archive.files['skills/plan.md']);
  const file=path.join(h,'new.json'),bytes=JSON.stringify(archive);
  fs.writeFileSync(file,bytes);
  const changed=call(h,['sync','--platform','codex','--archive',file,'--sha256',hash(bytes),'--dry-run']);
  assert.notEqual(changed.status,0);assert.match(changed.err,/all installed platforms/);
  approved(h,['sync','--platform','codex,claude','--profile','design']);
  assert.equal(call(h,['verify']).status,0);
  assert.match(call(h,['sync','--dry-run']).out,/unchanged/);
 } finally {fs.rmSync(h,{recursive:true,force:true});}
});
test('OpenCode installs Lead as the default primary with bounded workers and discoverable skills',()=>{
 const h=fixture();
 try {
  const project=path.join(h,'project');fs.mkdirSync(project);
  fs.writeFileSync(path.join(project,'opencode.json'),JSON.stringify({theme:'dark',mcp:{personal:{type:'remote',url:'https://example.org/mcp'}}}));
  approved(h,['init','--project',project,'--platform','opencode','--profile','full']);
  const cfg=JSON.parse(fs.readFileSync(path.join(project,'opencode.json'),'utf8'));
  assert.equal(cfg.default_agent,'lead');assert.equal(cfg.theme,'dark');assert.ok(cfg.mcp.personal);
  const agents=path.join(project,'.opencode','agents');
  const director=fs.readFileSync(path.join(agents,'lead.md'),'utf8');
  assert.match(director,/description: Ostack Lead\./);
  assert.match(director,/mode: primary/);
  for(const action of ['webfetch','websearch'])
   assert.match(director,new RegExp('action: '+action+'\\n    resource: "\\*"\\n    effect: ask'));
  assert.match(director,/Global MCP discovery/);
  for(const child of OPENCODE_AGENT_IDS.filter(id=>id!=='lead'))
   assert.match(director,new RegExp('resource: "'+child+'"\\n    effect: allow'));
  assert.match(director,/action: subagent\n    resource: "\*"\n    effect: deny/);
  for(const role of ['builder','verifier','gardener','research-engineer','design-engineer','systems-architect','performance-engineer']) {
   const body=fs.readFileSync(path.join(agents,'factory-'+role+'.md'),'utf8');
   assert.match(body,/mode: subagent/);
   assert.match(body,/action: subagent\n    resource: "\*"\n    effect: deny/);
   const webEffect=['research-engineer','design-engineer'].includes(role)?'ask':'deny';
   assert.match(body,new RegExp('action: webfetch\\n    resource: "\\*"\\n    effect: '+webEffect));
  }
  assert.match(fs.readFileSync(path.join(agents,'factory-builder.md'),'utf8'),/resource: "\.opencode\/\*\*"\n    effect: deny/);
  assert.match(fs.readFileSync(path.join(agents,'factory-verifier.md'),'utf8'),/action: edit\n    resource: "\*"\n    effect: deny/);
  for(const name of ['understand','investigate','plan','build','verify','design','critique','garden',...OPENCODE_PSTACK_SKILLS])
   assert.ok(fs.existsSync(path.join(project,'.opencode','skills','factory-'+name,'SKILL.md')),name);
  assert.ok(fs.existsSync(path.join(project,'.opencode','commands','factory.md')));
  const designSkill=fs.readFileSync(path.join(project,'.opencode','skills','factory-design','SKILL.md'),'utf8');
  assert.match(designSkill,/factory-design/);
  assert.match(director,/do not install\/configure MCP without explicit approval/i);
  assert.match(director,/skip routine backend work/i);
  assert.equal(call(h,['verify','--project',project]).status,0);
  approved(h,['sync','--project',project,'--platform','opencode','--profile','design']);
  assert.ok(fs.existsSync(path.join(project,'.opencode','skills','factory-design-references','SKILL.md')));
  assert.ok(!fs.existsSync(path.join(project,'.opencode','skills','factory-build','SKILL.md')));
  approved(h,['rollback','--project',project]);
  assert.ok(fs.existsSync(path.join(project,'.opencode','skills','factory-build','SKILL.md')));
  approved(h,['uninstall','--project',project]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(project,'opencode.json'),'utf8')),{theme:'dark',mcp:{personal:{type:'remote',url:'https://example.org/mcp'}}});
 } finally {fs.rmSync(h,{recursive:true,force:true});}
});
test('global OpenCode setup installs all 8 agents, 17 skills, /factory command, shared runtime and preserves user config',()=>{
 const h=fixture();
 try {
  const e=environment({},process.platform,h);
  const configDir=e.opencode, runtimeDir=path.join(e.state,'global','opencode-runtime');
  const rtPosix=toPosix(runtimeDir), cfgPosix=toPosix(configDir);
  const customSkill=path.join(configDir,'skills','my-custom','SKILL.md');
  fs.mkdirSync(path.dirname(customSkill),{recursive:true});
  fs.writeFileSync(customSkill,'---\nname: my-custom\ndescription: Custom\n---\n\nKeep me.\n');
  const configFile=path.join(configDir,'opencode.json');
  fs.writeFileSync(configFile,JSON.stringify({theme:'nord',mcp:{servers:{personal:{type:'remote',url:'https://example.org/mcp'}}}}));

  // Default core profile still installs ALL 17 skills globally
  approved(h,['setup','--platform','opencode']);
  assert.match(call(h,['setup','--platform','opencode']).out,/unchanged/);
  assert.equal(call(h,['verify']).status,0);

  const cfg=JSON.parse(fs.readFileSync(configFile,'utf8'));
  assert.equal(cfg.default_agent,'lead');
  assert.equal(cfg.theme,'nord');
  assert.ok(cfg.mcp.servers.personal);
  assert.equal(fs.readFileSync(customSkill,'utf8'),'---\nname: my-custom\ndescription: Custom\n---\n\nKeep me.\n');

  for(const id of OPENCODE_AGENT_IDS)
   assert.ok(fs.existsSync(path.join(configDir,'agents',id+'.md')),id);
  for(const skill of OPENCODE_ALL_SKILLS)
   assert.ok(fs.existsSync(path.join(configDir,'skills','factory-'+skill,'SKILL.md')),skill);
  assert.equal(OPENCODE_CORE_SKILLS.length,9);
  assert.equal(OPENCODE_PSTACK_SKILLS.length,8);
  assert.equal(OPENCODE_ALL_SKILLS.length,17);
  assert.ok(fs.existsSync(path.join(configDir,'commands','factory.md')));
  assert.ok(fs.existsSync(path.join(runtimeDir,'FACTORY.md')));
  assert.ok(fs.existsSync(path.join(runtimeDir,'opencode','validate-advisory.mjs')));
  assert.ok(fs.existsSync(path.join(runtimeDir,'opencode','validate-plan.mjs')));

  // Verify permission boundaries in rendered agents
  const director=fs.readFileSync(path.join(configDir,'agents','lead.md'),'utf8');
  assert.match(director,/action: subagent\n    resource: "\*"\n    effect: deny/);
  assert.doesNotMatch(director,/resource: "lead"\n    effect: allow/);
  assert.doesNotMatch(director,/resource: "general"\n    effect: allow/);
  for(const child of OPENCODE_AGENT_IDS.filter(id=>id!=='lead'))
   assert.match(director,new RegExp('resource: "'+child+'"\\n    effect: allow'));
  for(const cmd of [
   'node "'+rtPosix+'/adapters/opencode/routing.mjs" *',
   'node "'+rtPosix+'/tools/factory.mjs" revision *',
   'node "'+rtPosix+'/opencode/validate-advisory.mjs"',
   'node "'+rtPosix+'/opencode/validate-plan.mjs"',
  ]) assert.ok(director.includes(JSON.stringify(cmd)),cmd);

  const builder=fs.readFileSync(path.join(configDir,'agents','factory-builder.md'),'utf8');
  const rtDenyIdx=builder.indexOf('resource: '+JSON.stringify(rtPosix+'/**')+'\n    effect: deny');
  const cfgDenyIdx=builder.indexOf('resource: '+JSON.stringify(cfgPosix+'/**')+'\n    effect: deny');
  const allowIdx=builder.indexOf('resource: "evidence/observations/*/builder/**"');
  assert.ok(rtDenyIdx!==-1,'builder denies runtimeDir');
  assert.ok(cfgDenyIdx!==-1,'builder denies configDir');
  assert.ok(rtDenyIdx<allowIdx && cfgDenyIdx<allowIdx,'deny rules precede builder evidence allow');

  for(const id of ['factory-verifier','factory-gardener','factory-research-engineer','factory-design-engineer','factory-systems-architect','factory-performance-engineer']) {
   const txt=fs.readFileSync(path.join(configDir,'agents',id+'.md'),'utf8');
   assert.match(txt,/action: edit\n    resource: "\*"\n    effect: deny/,id);
   for(const action of ['subagent','webfetch','websearch','browser','question']) {
    const asks=(['factory-research-engineer','factory-design-engineer'].includes(id) && ['webfetch','websearch','browser'].includes(action)) || (id==='factory-verifier' && action==='browser');
    assert.match(txt,new RegExp('action: '+action+'\\n    resource: "\\*"\\n    effect: '+(asks?'ask':'deny')),id+' '+action);
   }
   if(id!=='factory-gardener')
    assert.ok(txt.includes(JSON.stringify('node "'+rtPosix+'/tools/factory.mjs" revision *')),id+' revision allow');
  }

  // Verify rewritten refs resolve to existing runtime files, no double prefixes, URLs & evidence untouched
  const renderedFiles=[
   ...OPENCODE_AGENT_IDS.map(id=>path.join(configDir,'agents',id+'.md')),
   ...OPENCODE_ALL_SKILLS.map(s=>path.join(configDir,'skills','factory-'+s,'SKILL.md')),
   path.join(configDir,'commands','factory.md'),
  ];
  const escapedRt=rtPosix.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const doublePrefix=new RegExp(escapedRt+'/'+escapedRt);
  const resolvedRef=new RegExp(escapedRt+'/([A-Za-z0-9_./-]+)','g');
  for(const file of renderedFiles) {
   const raw=fs.readFileSync(file,'utf8');
   const body=raw.replace(/^---\n[\s\S]*?\n---\n/,'');
   assert.ok(!doublePrefix.test(body),'no double prefix in '+file);
   assert.ok(!body.includes('https://'+rtPosix),'no prefixed https url in '+file);
   assert.ok(!body.includes(rtPosix+'/evidence/observations/'),'evidence stays project-relative in '+file);
   for(const m of body.matchAll(resolvedRef)) {
    const rel=m[1].replace(/[.,;:]+$/,'');
    if(rel.includes('*')||rel.endsWith('/')) continue;
    assert.ok(fs.existsSync(path.join(runtimeDir,rel)),'missing runtime target '+rel+' referenced from '+file);
   }
  }
  assert.match(director,/evidence\/observations\/<run>\/director\//);

  // Conflict protection, rollback, and uninstall preserve custom skill and config
  const targetSkill=path.join(configDir,'skills','factory-plan','SKILL.md');
  const originalSkill=fs.readFileSync(targetSkill,'utf8');
  fs.appendFileSync(targetSkill,'\n# local edit');
  const blocked=call(h,['uninstall','--dry-run']);
  assert.notEqual(blocked.status,0);
  assert.match(blocked.err,/preserved/);
  assert.match(fs.readFileSync(targetSkill,'utf8'),/# local edit/);
  fs.writeFileSync(targetSkill,originalSkill);

  approved(h,['rollback']);
  assert.ok(!fs.existsSync(path.join(configDir,'commands','factory.md')));
  assert.ok(fs.existsSync(customSkill));
  assert.deepEqual(JSON.parse(fs.readFileSync(configFile,'utf8')),{theme:'nord',mcp:{servers:{personal:{type:'remote',url:'https://example.org/mcp'}}}});

  approved(h,['setup','--platform','opencode']);
  approved(h,['uninstall']);
  assert.ok(!fs.existsSync(path.join(configDir,'agents','lead.md')));
  assert.ok(!fs.existsSync(path.join(runtimeDir,'FACTORY.md')));
  assert.ok(fs.existsSync(customSkill));
  assert.deepEqual(JSON.parse(fs.readFileSync(configFile,'utf8')),{theme:'nord',mcp:{servers:{personal:{type:'remote',url:'https://example.org/mcp'}}}});
 } finally {fs.rmSync(h,{recursive:true,force:true});}
});
test('global OpenCode shared runtime works from unrelated projects and keeps evidence separate',()=>{
 const h=fixture();
 try {
  const e=environment({},process.platform,h);
  const runtimeDir=path.join(e.state,'global','opencode-runtime');
  approved(h,['setup','--platform','opencode']);

  const projA=path.join(h,'proj-a'), projB=path.join(h,'proj-b');
  const dirA=path.join(projA,'evidence','observations','run-1','director');
  const dirB=path.join(projB,'evidence','observations','run-1','director');
  fs.mkdirSync(dirA,{recursive:true}); fs.mkdirSync(dirB,{recursive:true});
  fs.writeFileSync(path.join(projA,'app.js'),'export const v = "A";\n');
  fs.writeFileSync(path.join(projB,'app.js'),'export const v = "B";\n');
  // Confirm neither project has local .opencode or opencode.json
  assert.ok(!fs.existsSync(path.join(projA,'.opencode')));
  assert.ok(!fs.existsSync(path.join(projA,'opencode.json')));

  // routing.mjs from unrelated project
  const routeRes=spawnSync(process.execPath,[path.join(runtimeDir,'adapters','opencode','routing.mjs'),'creative','--research','--motion'],{cwd:projA,encoding:'utf8'});
  assert.equal(routeRes.status,0,routeRes.stderr);
  const route=JSON.parse(routeRes.stdout);
  assert.equal(route.kind,'creative');
  assert.ok(route.specialists.includes('factory-design-engineer'));
  assert.ok(route.skills.includes('factory-design'));

  // revision check from two unrelated projects yields distinct 64-hex hashes
  const revA=spawnSync(process.execPath,[path.join(runtimeDir,'tools','factory.mjs'),'revision','app.js'],{cwd:projA,encoding:'utf8'});
  const revB=spawnSync(process.execPath,[path.join(runtimeDir,'tools','factory.mjs'),'revision','app.js'],{cwd:projB,encoding:'utf8'});
  assert.equal(revA.status,0,revA.stderr); assert.equal(revB.status,0,revB.stderr);
  const hashA=JSON.parse(revA.stdout).revision, hashB=JSON.parse(revB.stdout).revision;
  assert.match(hashA,/^[a-f0-9]{64}$/); assert.match(hashB,/^[a-f0-9]{64}$/);
  assert.notEqual(hashA,hashB);

  // validate-advisory.mjs
  const validAdvisory={records:[{
   context:{taskId:'t1',actor:'researcher-1',nativeAgentId:'factory-research-engineer',role:'verifier'},
   envelope:{runtime:'opencode',mode:'native',advisory:{taskId:'t1',actor:'researcher-1',agentId:'factory-research-engineer',decision:'ADVISORY',findings:['found fact'],recommendation:'use option A',evidence:['app.js'],limitations:['none observed']}}
  }]};
  fs.writeFileSync(path.join(dirA,'team-records.json'),JSON.stringify(validAdvisory));
  fs.writeFileSync(path.join(dirB,'team-records.json'),JSON.stringify({records:[]}));
  const advOk=spawnSync(process.execPath,[path.join(runtimeDir,'opencode','validate-advisory.mjs')],{cwd:dirA,encoding:'utf8'});
  assert.equal(advOk.status,0,advOk.stderr);
  assert.deepEqual(JSON.parse(advOk.stdout),{ok:true,count:1});
  const advBad=spawnSync(process.execPath,[path.join(runtimeDir,'opencode','validate-advisory.mjs')],{cwd:dirB,encoding:'utf8'});
  assert.notEqual(advBad.status,0);
  const advWrongCwd=spawnSync(process.execPath,[path.join(runtimeDir,'opencode','validate-advisory.mjs')],{cwd:projA,encoding:'utf8'});
  assert.notEqual(advWrongCwd.status,0);
  const advExtraArg=spawnSync(process.execPath,[path.join(runtimeDir,'opencode','validate-advisory.mjs'),'extra'],{cwd:dirA,encoding:'utf8'});
  assert.notEqual(advExtraArg.status,0);
  const rtFakeDir=path.join(runtimeDir,'evidence','observations','run-1','director');
  fs.mkdirSync(rtFakeDir,{recursive:true});
  fs.writeFileSync(path.join(rtFakeDir,'team-records.json'),JSON.stringify(validAdvisory));
  const advInsideRt=spawnSync(process.execPath,[path.join(runtimeDir,'opencode','validate-advisory.mjs')],{cwd:rtFakeDir,encoding:'utf8'});
  assert.notEqual(advInsideRt.status,0);

  // validate-plan.mjs
  const validPlan={
   approved:{writeRoots:['src'],tools:['read','edit','shell'],maxConcurrent:1,maxDispatches:2,director:'lead',roleTools:{builder:['read','edit','shell'],verifier:['read','shell'],gardener:['read']}},
   plan:{tasks:[{id:'build-1',actor:'builder-1',role:'builder',specialty:'frontend',objective:'Build UI',dependsOn:[],writePaths:['src/app.js'],tools:['read','edit'],criteria:['renders'],seconds:300}],completed:[]}
  };
  fs.writeFileSync(path.join(dirA,'dispatch-plan.json'),JSON.stringify(validPlan));
  fs.writeFileSync(path.join(dirB,'dispatch-plan.json'),JSON.stringify({approved:{},plan:{}}));
  const planOk=spawnSync(process.execPath,[path.join(runtimeDir,'opencode','validate-plan.mjs')],{cwd:dirA,encoding:'utf8'});
  assert.equal(planOk.status,0,planOk.stderr);
  assert.deepEqual(JSON.parse(planOk.stdout),{ok:true,order:['build-1'],ready:['build-1']});
  const planBad=spawnSync(process.execPath,[path.join(runtimeDir,'opencode','validate-plan.mjs')],{cwd:dirB,encoding:'utf8'});
  assert.notEqual(planBad.status,0);
  const planWrongCwd=spawnSync(process.execPath,[path.join(runtimeDir,'opencode','validate-plan.mjs')],{cwd:projA,encoding:'utf8'});
  assert.notEqual(planWrongCwd.status,0);
  const planExtraArg=spawnSync(process.execPath,[path.join(runtimeDir,'opencode','validate-plan.mjs'),'extra'],{cwd:dirA,encoding:'utf8'});
  assert.notEqual(planExtraArg.status,0);
  fs.writeFileSync(path.join(rtFakeDir,'dispatch-plan.json'),JSON.stringify(validPlan));
  const planInsideRt=spawnSync(process.execPath,[path.join(runtimeDir,'opencode','validate-plan.mjs')],{cwd:rtFakeDir,encoding:'utf8'});
  assert.notEqual(planInsideRt.status,0);
 } finally {fs.rmSync(h,{recursive:true,force:true});}
});
test('OpenCode MCP uses native mcp map and preserves unrelated config on uninstall',()=>{
 const h=fixture();
 try {
  const project=path.join(h,'project');fs.mkdirSync(project);
  const spec=path.join(h,'spec.json');fs.writeFileSync(spec,JSON.stringify({name:'factory-docs',url:'https://example.org/mcp'}));
  fs.writeFileSync(path.join(project,'opencode.json'),JSON.stringify({theme:'dark'}));
  const args=['init','--platform','opencode','--project',project,'--mcp-spec',spec];
  const digest=hash(JSON.stringify(validateSpec(JSON.parse(fs.readFileSync(spec,'utf8')))));
  approved(h,[...args,'--approve-mcp',digest]);
  const config=JSON.parse(fs.readFileSync(path.join(project,'opencode.json'),'utf8'));
  assert.equal(config.mcp.servers['factory-docs'].type,'remote');assert.equal(config.default_agent,'lead');
  approved(h,['uninstall','--project',project]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(project,'opencode.json'),'utf8')),{theme:'dark'});
  assert.throws(()=>validateSpec({name:'local',url:'http://127.0.0.1:1234/mcp'}),/HTTPS/);
 } finally {fs.rmSync(h,{recursive:true,force:true});}
});
test('OpenCode default ownership refuses existing selections and tampered managed defaults',()=>{
 const h=fixture();
 try {
  const project=path.join(h,'project');fs.mkdirSync(project);
  const config=path.join(project,'opencode.json');
  fs.writeFileSync(config,JSON.stringify({default_agent:'personal',theme:'dark'}));
  const denied=call(h,['init','--platform','opencode','--project',project,'--dry-run']);
  assert.notEqual(denied.status,0);assert.match(denied.err,/ownership conflict/);
  assert.equal(JSON.parse(fs.readFileSync(config,'utf8')).default_agent,'personal');
  fs.writeFileSync(config,JSON.stringify({theme:'dark'}));
  approved(h,['init','--platform','opencode','--project',project]);
  fs.writeFileSync(config,JSON.stringify({theme:'dark',default_agent:'personal'}));
  assert.notEqual(call(h,['uninstall','--project',project,'--dry-run']).status,0);
  assert.equal(JSON.parse(fs.readFileSync(config,'utf8')).default_agent,'personal');
  const clean=path.join(h,'clean');fs.mkdirSync(clean);
  approved(h,['init','--platform','opencode','--project',clean]);
  approved(h,['uninstall','--project',clean]);
  assert.equal(fs.existsSync(path.join(clean,'opencode.json')),false);
 } finally {fs.rmSync(h,{recursive:true,force:true});}
});

test('global OpenCode JSONC preserves settings and bytes through setup and rollback',()=>{
 const h=fixture();
 try {
  const e=environment({},process.platform,h), dir=e.opencode;
  fs.mkdirSync(path.join(dir,'skills','personal'),{recursive:true});
  const config=path.join(dir,'opencode.jsonc'), plain=path.join(dir,'opencode.json');
  const source='{\r\n  "experimental": {"mcp_apps": true},\r\n  "mcp": {"servers": {"personal": {"type":"remote","url":"https://example.org/mcp"}}},\r\n  "large": 9007199254740993\r\n}\r\n';
  fs.writeFileSync(config,source);
  const skill=path.join(dir,'skills','personal','SKILL.md');
  const other=path.join(h,'.claude.json');
  fs.writeFileSync(skill,'custom skill');fs.writeFileSync(other,'other platform');
  approved(h,['setup','--platform','opencode']);
  const installed=fs.readFileSync(config,'utf8');
  assert.equal(JSON.parse(installed).default_agent,'lead');
  assert.ok(installed.includes('9007199254740993'));
  assert.ok(installed.includes('"mcp": {"servers": {"personal": {"type":"remote","url":"https://example.org/mcp"}}}'));
  assert.equal(fs.existsSync(plain),false);
  assert.equal(fs.readFileSync(skill,'utf8'),'custom skill');
  assert.equal(fs.readFileSync(other,'utf8'),'other platform');
  assert.match(call(h,['sync','--dry-run']).out,/unchanged/);
  assert.equal(call(h,['verify']).status,0);
  approved(h,['rollback']);
  assert.deepEqual(fs.readFileSync(config),Buffer.from(source));
  assert.equal(fs.existsSync(plain),false);
  assert.equal(fs.readFileSync(skill,'utf8'),'custom skill');
  assert.equal(fs.readFileSync(other,'utf8'),'other platform');
 } finally {fs.rmSync(h,{recursive:true,force:true});}
});

test('global OpenCode refuses ambiguous or unsupported configuration without writes',()=>{
 const h=fixture();
 try {
  const dir=environment({},process.platform,h).opencode;
  fs.mkdirSync(dir,{recursive:true});
  const c=path.join(dir,'opencode.jsonc'), j=path.join(dir,'opencode.json');
  for(const source of ['{"default_agent":"personal"}','{"default_agent":"lead"}',
   '{/* comment */"theme":"dark"}','{"theme":"dark",}',
   '{"mcp":{"servers":{"a":1,"\\u0061":2}}}']) {
   fs.writeFileSync(c,source);
   const r=call(h,['setup','--platform','opencode','--dry-run']);
   assert.notEqual(r.status,0,source);assert.equal(fs.readFileSync(c,'utf8'),source);
   assert.equal(fs.existsSync(j),false);
  }
  fs.writeFileSync(c,'{"theme":"dark"}');fs.writeFileSync(j,'{"theme":"light"}');
  const r=call(h,['setup','--platform','opencode','--dry-run']);
  assert.notEqual(r.status,0);assert.match(r.err,/Conflicting global/);
  assert.equal(fs.readFileSync(c,'utf8'),'{"theme":"dark"}');
  assert.equal(fs.readFileSync(j,'utf8'),'{"theme":"light"}');
  assert.equal(fs.existsSync(path.join(dir,'agents')),false);
 } finally {fs.rmSync(h,{recursive:true,force:true});}
});

test('global JSONC uninstall preserves later settings and rollback refuses changed files',()=>{
 const h=fixture();
 try {
  const dir=environment({},process.platform,h).opencode;
  fs.mkdirSync(dir,{recursive:true});
  const c=path.join(dir,'opencode.jsonc');
  fs.writeFileSync(c,'{"theme":"dark"}\n');
  approved(h,['setup','--platform','opencode']);
  const installed=fs.readFileSync(c,'utf8');
  fs.writeFileSync(c,installed.replace('"dark"','"light"'));
  const r=call(h,['rollback','--dry-run']);
  assert.notEqual(r.status,0);assert.match(r.err,/Rollback conflict/);
  approved(h,['uninstall']);
  assert.deepEqual(JSON.parse(fs.readFileSync(c,'utf8')),{theme:'light'});
 } finally {fs.rmSync(h,{recursive:true,force:true});}
});

test('native OpenCode discovers isolated roles and connects only to the test-scoped loopback MCP',async t=>{
 const cli=process.platform==='win32'
  ?path.join(process.env.APPDATA||'', 'npm','node_modules','@opencode','cli','bin','opencode.exe')
  :spawnSync('which',['opencode'],{encoding:'utf8'}).stdout.trim();
 if(!cli || !fs.existsSync(cli)) {t.diagnostic('Native OpenCode CLI unavailable; native discovery is untested');return;}
   const h=fixture(), project=path.join(h,'project');fs.mkdirSync(project);
   const password=randomBytes(24).toString('hex'),opencodePassword=randomBytes(24).toString('hex');
   const env={PATH:process.env.PATH,Path:process.env.Path,SystemRoot:process.env.SystemRoot,
   HOME:h,USERPROFILE:h,APPDATA:path.join(h,'AppData','Roaming'),LOCALAPPDATA:path.join(h,'AppData','Local'),
   XDG_CONFIG_HOME:path.join(h,'.config'),XDG_DATA_HOME:path.join(h,'.local','share'),
   XDG_CACHE_HOME:path.join(h,'.cache'),XDG_STATE_HOME:path.join(h,'.local','state'),
    OPENCODE_DISABLE_AUTOUPDATE:'true',OPENCODE_DISABLE_LSP_DOWNLOAD:'true',OPENCODE_DISABLE_TELEMETRY:'true',
    FACTORY_TEST_PASSWORD:password,OPENCODE_PASSWORD:opencodePassword};
  let fixtureServer,opencodeServer,fixtureErr='',opencodeErr='';
  try {
  approved(h,['init','--platform','opencode','--project',project]);
  const agents=spawnSync(cli,['debug','agents','--standalone'],{cwd:project,env,encoding:'utf8',timeout:30000});
  assert.equal(agents.status,0,agents.stderr);
  for(const id of ['lead','factory-builder','factory-verifier','factory-gardener']) assert.ok(agents.stdout.includes(id),id);
  assert.match(agents.stdout,/Ostack Lead/);
  const configSources=spawnSync(cli,['debug','config','--standalone'],{cwd:project,env,encoding:'utf8',timeout:30000});
  assert.equal(configSources.status,0,configSources.stderr);
  assert.match(configSources.stdout,/"default_agent": "lead"/);
    fixtureServer=spawn(process.execPath,[path.join(root,'checks','loopback-server.mjs')],{cwd:project,env,stdio:['ignore','pipe','pipe']});
    fixtureServer.stderr.on('data',chunk=>{fixtureErr+=chunk.toString();});
    const address=await new Promise((resolve,reject)=>{
    let text='';
    fixtureServer.stdout.on('data',chunk=>{text+=chunk; if(text.includes('\n')) {try {resolve(JSON.parse(text.split('\n')[0]));} catch(error){reject(error);}}});
    fixtureServer.once('error',reject);fixtureServer.once('exit',code=>reject(Error('Loopback server exited: '+code)));
   });
  assert.equal(address.address,'127.0.0.1');assert.ok(address.port>0);
  const config=path.join(project,'opencode.json');
  const spec={name:'factory-loopback',url:`http://127.0.0.1:${address.port}/mcp`};
  // Only the isolated native fixture bypasses HTTPS validation; installer input never does.
   const configWithServer=JSON.parse(editMcp('opencode',fs.readFileSync(config,'utf8'),spec).text);
   configWithServer.mcp.servers['factory-loopback'].headers={Authorization:'Bearer {env:FACTORY_TEST_PASSWORD}'};
   fs.writeFileSync(config,JSON.stringify(configWithServer,null,2)+'\n');
    const portServer=net.createServer();
    await new Promise((resolve,reject)=>portServer.listen(0,'127.0.0.1',resolve).once('error',reject));
    const port=portServer.address().port;
    await new Promise(resolve=>portServer.close(resolve));
    const baseUrl=`http://127.0.0.1:${port}`;
    opencodeServer=spawn(cli,['serve','--hostname','127.0.0.1','--port',String(port)],{cwd:project,env,stdio:['ignore','ignore','pipe']});
    opencodeServer.stderr.on('data',chunk=>{opencodeErr+=chunk.toString();});
    const deadline=Date.now()+15000;
    while(Date.now()<deadline) {
     if(opencodeServer.exitCode!==null) throw Error(`Private OpenCode server exited (${opencodeServer.exitCode}): ${opencodeErr.replaceAll(opencodePassword,'[REDACTED]').slice(-1200)}`);
     try {
      await new Promise((resolve,reject)=>{
       const socket=net.createConnection({host:'127.0.0.1',port});
       socket.once('connect',()=>{socket.destroy();resolve();});
       socket.once('error',reject);
      });
      break;
     } catch {await new Promise(resolve=>setTimeout(resolve,100));}
    }
    assert.equal(opencodeServer.exitCode,null,'Private OpenCode server exited before readiness');
    let attempts=0,lastResult;
    const readiness=await waitForMcpReadiness('factory-loopback',async()=>{
     attempts++;
     lastResult=spawnSync(cli,['mcp','list','--server',baseUrl],{cwd:project,env,encoding:'utf8',timeout:30000});
     return {status:lastResult.status,stdout:lastResult.stdout||'',stderr:lastResult.stderr||''};
    },{intervalMs:500,timeoutMs:20000});
    const sanitizedOutput=(lastResult?.stdout||'').replaceAll(opencodePassword,'[REDACTED]').replaceAll(password,'[REDACTED]');
    const sanitizedError=(lastResult?.stderr||'').replaceAll(opencodePassword,'[REDACTED]').replaceAll(password,'[REDACTED]');
    t.diagnostic(`private server=${baseUrl}; fixture=127.0.0.1:${address.port}; readiness=${readiness.status}; attempts=${attempts}; output=${sanitizedOutput.trim()}; stderr=${sanitizedError.trim()}`);
    assert.equal(readiness.status,'CONNECTED',sanitizedError);
  } finally {
   for(const child of [opencodeServer,fixtureServer]) if(child) {
    const stopped=child.exitCode!==null?Promise.resolve({code:child.exitCode,signal:child.signalCode}):
     new Promise(resolve=>child.once('exit',(code,signal)=>resolve({code,signal})));
    if(child.exitCode===null) child.kill('SIGTERM');
    const outcome=await Promise.race([stopped,new Promise(resolve=>setTimeout(()=>resolve(null),5000))]);
    if(!outcome&&child.exitCode===null) {child.kill('SIGKILL');await stopped;}
    const logs=(child===opencodeServer?opencodeErr:fixtureErr).replaceAll(opencodePassword,'[REDACTED]').replaceAll(password,'[REDACTED]');
    t.diagnostic(`test-owned ${child===opencodeServer?'OpenCode':'fixture'} cleanup=${JSON.stringify(outcome)}; stderr=${logs.slice(-1200)}`);
   }
   fs.rmSync(h,{recursive:true,force:true});
  }
});



test('OpenCode upgrades an existing 1.1.0 installation to the current bundle and rolls back',()=>{
 const h=fixture();
 try {
  const old=JSON.parse(pack()); old.version='1.1.0';
  const ref=JSON.parse(old.files['reference.json']); ref['FACTORY.md']+='\nLegacy release fixture.\n';
  old.files['reference.json']=JSON.stringify(ref); old.hashes['reference.json']=hash(old.files['reference.json']);
  const archive=path.join(h,'legacy.json'), bytes=JSON.stringify(old); fs.writeFileSync(archive,bytes);
  approved(h,['setup','--platform','opencode','--archive',archive,'--sha256',hash(bytes)]);
  const stateFile=path.join(environment({},process.platform,h).state,'global','state.json');
  const prior=fs.readFileSync(stateFile,'utf8'); assert.equal(JSON.parse(prior).version,'1.1.0');
  approved(h,['setup','--platform','opencode']);
  assert.equal(JSON.parse(fs.readFileSync(stateFile,'utf8')).version,bundled().version);
  assert.equal(call(h,['verify']).status,0);
  approved(h,['rollback']); assert.equal(fs.readFileSync(stateFile,'utf8'),prior);
 } finally {fs.rmSync(h,{recursive:true,force:true});}
});

test('bundled release text uses platform-independent line endings',()=>{
 for(const value of Object.values(bundled().files)) assert.ok(!value.includes('\r\n'));
});

test('same-version altered release remains rejected',()=>{
 const h=fixture();
 try {
  approved(h,['setup','--platform','opencode']);
  const altered=JSON.parse(pack()); altered.files['skills/plan.md']+='\nChanged.\n';
  altered.hashes['skills/plan.md']=hash(altered.files['skills/plan.md']);
  const bytes=JSON.stringify(altered), file=path.join(h,'altered.json'); fs.writeFileSync(file,bytes);
  const result=call(h,['sync','--platform','opencode','--archive',file,'--sha256',hash(bytes),'--dry-run']);
  assert.notEqual(result.status,0); assert.match(result.err,/Release content changed without a version change/);
 } finally {fs.rmSync(h,{recursive:true,force:true});}
});


test('explicit global OpenCode conflict replacement restores original files and default on uninstall',()=>{
 const h=fixture();
 try {
  const cfg=path.join(environment({},process.platform,h).opencode);
  const agent=path.join(cfg,'agents','lead.md'), worker=path.join(cfg,'agents','factory-builder.md');
  fs.mkdirSync(path.dirname(agent),{recursive:true}); fs.writeFileSync(agent,'original lead\r\n');
  const config=path.join(cfg,'opencode.json'); const original='{"default_agent":"lead","theme":"dark"}\n'; fs.writeFileSync(config,original);
  assert.notEqual(call(h,['setup','--platform','opencode','--dry-run']).status,0);
  const preview=call(h,['setup','--platform','opencode','--replace-opencode-conflicts','--dry-run']); assert.equal(preview.status,0,preview.err);
  assert.equal(JSON.parse(preview.out).opencodeReplacements[0].file,agent); assert.equal(fs.readFileSync(agent,'utf8'),'original lead\r\n');
  approved(h,['setup','--platform','opencode','--replace-opencode-conflicts']);
  fs.writeFileSync(worker,'customized worker\n');
  assert.notEqual(call(h,['sync','--platform','opencode','--dry-run']).status,0);
  approved(h,['sync','--platform','opencode','--replace-opencode-conflicts']);
  assert.match(call(h,['sync','--platform','opencode']).out,/unchanged/);
  approved(h,['uninstall']);
  assert.equal(fs.readFileSync(agent,'utf8'),'original lead\r\n'); assert.equal(fs.readFileSync(worker,'utf8'),'customized worker\n');
  assert.equal(fs.readFileSync(config,'utf8'),original);
 } finally {fs.rmSync(h,{recursive:true,force:true});}
});

test('conflict replacement never overrides another default agent',()=>{
 const h=fixture();
 try {
  const cfg=environment({},process.platform,h).opencode; fs.mkdirSync(cfg,{recursive:true});
  const file=path.join(cfg,'opencode.json'), original='{"default_agent":"my-agent"}'; fs.writeFileSync(file,original);
  const result=call(h,['setup','--platform','opencode','--replace-opencode-conflicts','--dry-run']);
  assert.notEqual(result.status,0); assert.match(result.err,/ownership conflict/); assert.equal(fs.readFileSync(file,'utf8'),original);
 } finally {fs.rmSync(h,{recursive:true,force:true});}
});

test('repair missing managed OpenCode files and removed default without losing JSONC settings',()=>{
 const h=fixture();
 try {
  const cfg=environment({},process.platform,h).opencode; fs.mkdirSync(cfg,{recursive:true});
  const file=path.join(cfg,'opencode.jsonc'), original='{"theme":"dark","experimental":{"mcp_apps":true}}\n'; fs.writeFileSync(file,original);
  approved(h,['setup','--platform','opencode']);
  const missing=[path.join(cfg,'agents','lead.md'),path.join(cfg,'skills','factory-understand','SKILL.md'),path.join(cfg,'commands','factory.md')];
  for(const name of missing) fs.unlinkSync(name);
  fs.writeFileSync(file,original);
  const failed=call(h,['verify']); assert.equal(failed.status,1); assert.ok(JSON.parse(failed.out).static.some(x=>x.reason==='MISSING'));
  const preview=call(h,['sync','--platform','opencode','--replace-opencode-conflicts','--dry-run']); assert.equal(preview.status,0,preview.err);
  assert.equal(JSON.parse(preview.out).opencodeReplacements.filter(x=>x.action==='RECREATE_MISSING').length,3);
  approved(h,['sync','--platform','opencode','--replace-opencode-conflicts']);
  for(const name of missing) assert.ok(fs.existsSync(name));
  assert.equal(JSON.parse(fs.readFileSync(file,'utf8')).default_agent,'lead');
  assert.equal(call(h,['verify']).status,0); approved(h,['uninstall']);
  assert.equal(JSON.parse(fs.readFileSync(file,'utf8')).theme,'dark'); assert.equal(JSON.parse(fs.readFileSync(file,'utf8')).default_agent,undefined);
 } finally {fs.rmSync(h,{recursive:true,force:true});}
});

test('recover missing tracked JSONC without creating a conflicting JSON file',()=>{
 const h=fixture();
 try {
  const cfg=environment({},process.platform,h).opencode; fs.mkdirSync(cfg,{recursive:true});
  const jsonc=path.join(cfg,'opencode.jsonc'), plain=path.join(cfg,'opencode.json');
  fs.writeFileSync(jsonc,'{"theme":"dark"}\n'); approved(h,['setup','--platform','opencode']); fs.unlinkSync(jsonc);
  const preview=call(h,['setup','--platform','opencode','--replace-opencode-conflicts','--dry-run']); assert.equal(preview.status,0,preview.err);
  assert.equal(JSON.parse(preview.out).defaultConfigRecovery.selected,jsonc);
  approved(h,['setup','--platform','opencode','--replace-opencode-conflicts']);
  assert.equal(JSON.parse(fs.readFileSync(jsonc,'utf8')).default_agent,'lead'); assert.equal(fs.existsSync(plain),false);
  assert.equal(call(h,['verify']).status,0); approved(h,['uninstall']); assert.equal(fs.existsSync(jsonc),false);
 } finally {fs.rmSync(h,{recursive:true,force:true});}
});

test('recover a missing tracked JSONC into an existing plain config without overwriting settings',()=>{
 const h=fixture();
 try {
  const cfg=environment({},process.platform,h).opencode; fs.mkdirSync(cfg,{recursive:true});
  const jsonc=path.join(cfg,'opencode.jsonc'), plain=path.join(cfg,'opencode.json');
  fs.writeFileSync(jsonc,'{"theme":"old"}'); approved(h,['setup','--platform','opencode']); fs.unlinkSync(jsonc);
  fs.writeFileSync(plain,'{"theme":"new","experimental":{"mcp_apps":true}}\n');
  approved(h,['setup','--platform','opencode','--replace-opencode-conflicts']);
  assert.equal(JSON.parse(fs.readFileSync(plain,'utf8')).default_agent,'lead'); assert.equal(call(h,['verify']).status,0);
  approved(h,['uninstall']); const restored=JSON.parse(fs.readFileSync(plain,'utf8'));
  assert.equal(restored.theme,'new'); assert.equal(restored.experimental.mcp_apps,true); assert.equal(restored.default_agent,undefined);
 } finally {fs.rmSync(h,{recursive:true,force:true});}
});

test('migrate legacy state to Ostack with reversible reference updates',()=>{
 const h=fixture();
 try {
  const e=environment({},process.platform,h), old=path.join(e.legacyState,'global'), current=path.join(e.state,'global');
  const runtime=path.join(old,'library','test.md'), agent=path.join(e.opencode,'agents','lead.md');
  fs.mkdirSync(path.dirname(runtime),{recursive:true}); fs.mkdirSync(path.dirname(agent),{recursive:true});
  const agentText='Runtime '+old.replace(/\\/g,'/'); fs.writeFileSync(runtime,'legacy runtime'); fs.writeFileSync(agent,agentText);
  const state={version:'1.1.1',platforms:['opencode'],managed:{[runtime]:{hash:hash('legacy runtime'),platform:'library'},[agent]:{hash:hash(agentText),platform:'opencode'}}};
  fs.writeFileSync(path.join(old,'state.json'),JSON.stringify(state));
  const preview=call(h,['migrate','--dry-run']); assert.equal(preview.status,0,preview.err); assert.equal(fs.existsSync(current),false);
  approved(h,['migrate']);
  assert.equal(fs.readFileSync(path.join(current,'library','test.md'),'utf8'),'legacy runtime');
  assert.ok(fs.readFileSync(agent,'utf8').includes(current.replace(/\\/g,'/')));
  assert.equal(call(h,['verify']).status,0); assert.ok(fs.existsSync(path.join(old,'state.json')));
  approved(h,['rollback']); assert.equal(fs.readFileSync(agent,'utf8'),agentText); assert.equal(call(h,['verify']).status,0);
 } finally {fs.rmSync(h,{recursive:true,force:true});}
});

test('OpenCode MCP batch requires approvals and preserves unrelated servers through rollback and uninstall',()=>{
 const h=fixture();
 try {
  const e=environment({},process.platform,h), config=path.join(e.opencode,'opencode.json');
  fs.mkdirSync(e.opencode,{recursive:true});
  const original={theme:'dark',mcp:{servers:{personal:{type:'remote',url:'https://example.org/personal'}}}};
  fs.writeFileSync(config,JSON.stringify(original));
  const file=path.join(h,'specs.json'), specs=[{name:'docs',url:'https://example.org/docs'},{name:'issues',url:'https://example.org/issues'}];
  fs.writeFileSync(file,JSON.stringify(specs));
  const args=['setup','--platform','opencode','--mcp-specs',file];
  const preview=call(h,[...args,'--dry-run']); assert.equal(preview.status,0,preview.err);
  const plan=JSON.parse(preview.out); assert.equal(plan.mcp.specSha256,hash(JSON.stringify(validateSpecs(specs))));
  assert.deepEqual(JSON.parse(fs.readFileSync(config,'utf8')),original);
  const denied=call(h,[...args,'--approve',plan.plan]); assert.match(denied.out,/Review MCP access/);
  assert.deepEqual(JSON.parse(fs.readFileSync(config,'utf8')),original);
  const approvedArgs=[...args,'--approve-mcp',plan.mcp.specSha256];
  approved(h,approvedArgs);
  const installed=JSON.parse(fs.readFileSync(config,'utf8'));
  assert.equal(installed.default_agent,'lead');
  assert.deepEqual(Object.keys(installed.mcp.servers).sort(),['docs','issues','personal']);
  assert.equal(call(h,['verify']).status,0);
  assert.match(call(h,[...approvedArgs,'--dry-run']).out,/unchanged/);
  approved(h,['rollback']);
  assert.deepEqual(JSON.parse(fs.readFileSync(config,'utf8')),original);
  approved(h,approvedArgs);
  approved(h,['uninstall']);
  assert.deepEqual(JSON.parse(fs.readFileSync(config,'utf8')),original);
 } finally {fs.rmSync(h,{recursive:true,force:true});}
});

test('MCP batches reject duplicates, unsafe URLs and tampered managed entries',()=>{
 const h=fixture();
 try {
  assert.throws(()=>validateSpecs([]));
  assert.throws(()=>validateSpecs([{name:'a',url:'https://example.org'},{name:'a',url:'https://example.org/x'}]),/Duplicate/);
  assert.throws(()=>validateSpecs([{name:'a',url:'http://example.org'}]));
  assert.throws(()=>validateSpecs([{name:'a',url:'https://example.org/?token=secret'}]));
  const file=path.join(h,'specs.json'), specs=[{name:'docs',url:'https://example.org/docs'}];
  fs.writeFileSync(file,JSON.stringify(specs));
  const args=['setup','--platform','opencode','--mcp-specs',file,'--approve-mcp',hash(JSON.stringify(specs))];
  approved(h,args);
  const config=path.join(environment({},process.platform,h).opencode,'opencode.json');
  const data=JSON.parse(fs.readFileSync(config,'utf8')); data.mcp.servers.docs.url='https://example.org/changed';
  fs.writeFileSync(config,JSON.stringify(data));
  assert.notEqual(call(h,[...args,'--dry-run']).status,0);
  assert.notEqual(call(h,['uninstall','--dry-run']).status,0);
  assert.equal(JSON.parse(fs.readFileSync(config,'utf8')).mcp.servers.docs.url,'https://example.org/changed');
 } finally {fs.rmSync(h,{recursive:true,force:true});}
});

test('MCP batch interoperates with an existing single managed server',()=>{
 const h=fixture();
 try {
  const single=path.join(h,'single.json'), batch=path.join(h,'batch.json');
  const one={name:'docs',url:'https://example.org/docs'};
  fs.writeFileSync(single,JSON.stringify(one));
  approved(h,['setup','--platform','opencode','--mcp-spec',single,'--approve-mcp',hash(JSON.stringify(one))]);
  const specs=[{...one,url:'https://example.org/v2'},{name:'issues',url:'https://example.org/issues'}];
  fs.writeFileSync(batch,JSON.stringify(specs));
  approved(h,['setup','--platform','opencode','--mcp-specs',batch,'--approve-mcp',hash(JSON.stringify(specs))]);
  const config=path.join(environment({},process.platform,h).opencode,'opencode.json');
  assert.equal(JSON.parse(fs.readFileSync(config,'utf8')).mcp.servers.docs.url,specs[0].url);
  assert.equal(call(h,['verify']).status,0);
  approved(h,['uninstall']); assert.equal(fs.existsSync(config),false);
 } finally {fs.rmSync(h,{recursive:true,force:true});}
});

test('OpenCode strict JSONC MCP edits retain unrelated bytes and restore on rollback',()=>{
 const h=fixture();
 try {
  const dir=environment({},process.platform,h).opencode, config=path.join(dir,'opencode.jsonc');
  fs.mkdirSync(dir,{recursive:true});
  const original='{\r\n  "large": 9007199254740993,\r\n  "mcp": {"servers": {"personal":{"type":"remote","url":"https://example.org/personal"}}},\r\n  "theme": "dark"\r\n}\r\n';
  fs.writeFileSync(config,original);
  const specs=[{name:'docs',url:'https://example.org/docs'},{name:'issues',url:'https://example.org/issues'}];
  const file=path.join(h,'specs.json');fs.writeFileSync(file,JSON.stringify(specs));
  const args=['setup','--platform','opencode','--mcp-specs',file,'--approve-mcp',hash(JSON.stringify(specs))];
  approved(h,args);
  const installed=fs.readFileSync(config,'utf8');
  assert.ok(installed.includes('"large": 9007199254740993'));
  assert.ok(installed.includes('"mcp": {"servers": {"personal":{"type":"remote","url":"https://example.org/personal"}'));
  assert.deepEqual(Object.keys(JSON.parse(installed).mcp.servers).sort(),['docs','issues','personal']);
  assert.equal(call(h,['verify']).status,0);
  approved(h,['rollback']); assert.deepEqual(fs.readFileSync(config),Buffer.from(original));
  approved(h,args); approved(h,['uninstall']);
  assert.deepEqual(fs.readFileSync(config),Buffer.from(original));
 } finally {fs.rmSync(h,{recursive:true,force:true});}
});

test('OpenCode strict JSONC MCP refuses comments, trailing commas and duplicate keys',()=>{
 for(const source of ['{/*comment*/"theme":"dark"}','{"theme":"dark",}','{"mcp":{},"mcp":{}}']) {
  const h=fixture();
  try {
   const dir=environment({},process.platform,h).opencode, config=path.join(dir,'opencode.jsonc');
   fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(config,source);
   const spec={name:'docs',url:'https://example.org/docs'}, file=path.join(h,'spec.json');
   fs.writeFileSync(file,JSON.stringify(spec));
   const result=call(h,['setup','--platform','opencode','--mcp-spec',file,'--dry-run']);
   assert.notEqual(result.status,0);assert.equal(fs.readFileSync(config,'utf8'),source);
  } finally {fs.rmSync(h,{recursive:true,force:true});}
 }
});


test('visual reference guidance is bundled for global OpenCode and shared library',()=>{
 const canonical=fs.readFileSync(path.resolve(root,'../../core/skills/design-references.md'),'utf8');
 const runtime=fs.readFileSync(path.join(root,'assets/opencode/runtime/core/skills/design-references.md'),'utf8');
 const library=JSON.parse(fs.readFileSync(path.join(root,'assets/reference.json'),'utf8'))['core/skills/design-references.md'];
 assert.equal(runtime,canonical);
 assert.equal(library,canonical);
 for(const host of ['recordmee.com','3d.recordmee.com','lounchpad.com','motionin.design',
  'transitions.dev','bencho.dev','boardui.com','footer.design','wonderlist.design'])
  assert.ok(canonical.includes('https://'+host+'/'),host);
});
