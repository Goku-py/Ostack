import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {environment} from '../src/os.mjs';
import {hash} from '../src/files.mjs';
import {bundled,pack,verified} from '../src/archive.mjs';
import {editMcp,validateSpec} from '../src/mcp.mjs';
import {connectionStatus} from '../src/cli.mjs';
import {codexPlacement} from '../src/codex-skills.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
function fixture() {return fs.mkdtempSync(path.join(root,'checks','.scratch-'));}
function call(home,args) {
 const r=spawnSync(process.execPath,[path.join(root,'bin','factory.mjs'),...args,'--home',home,'--codex-skill-placement','agents'],{encoding:'utf8',env:{...process.env}});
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
 assert.match(environment({},'win32','C:\\Users\\A').state,/SoftwareFactory/);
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
test('Codex placement is qualified by version and platform',()=>{
 assert.equal(codexPlacement('win32','0.180.0').root,'codex');
 assert.equal(codexPlacement('linux','0.180.0').root,'agents');
 assert.equal(codexPlacement('win32','0.181.0').root,'agents');
 assert.equal(codexPlacement('win32',null,'codex').root,'codex');
 assert.throws(()=>codexPlacement('win32',null,'invalid'));
});
test('managed Codex placement migration is reversible and preserves conflicts',()=>{
 const h=fixture();
 const invoke=(args)=>spawnSync(process.execPath,[path.join(root,'bin','factory.mjs'),...args,'--home',h],{encoding:'utf8'});
 const approve=args=>{
  const preview=invoke([...args,'--dry-run']);assert.equal(preview.status,0,preview.stderr);
  const plan=JSON.parse(preview.stdout).plan;assert.ok(plan);
  const result=invoke([...args,'--approve',plan]);assert.equal(result.status,0,result.stderr);
 };
 try {
  approve(['setup','--platform','codex','--codex-skill-placement','agents']);
  const old=path.join(h,'.agents','skills','factory-plan','SKILL.md');
  const target=path.join(h,'.codex','skills','factory-plan','SKILL.md');
  approve(['sync','--codex-skill-placement','codex']);
  assert.ok(!fs.existsSync(old));assert.ok(fs.existsSync(target));
  approve(['rollback']);assert.ok(fs.existsSync(old));assert.ok(!fs.existsSync(target));
  const original=fs.readFileSync(old,'utf8');
  fs.appendFileSync(old,'\nUser customization');
  const modified=invoke(['sync','--codex-skill-placement','codex','--dry-run']);
  assert.notEqual(modified.status,0);assert.match(modified.stderr,/preserved/);
  assert.match(fs.readFileSync(old,'utf8'),/User customization/);
  fs.writeFileSync(old,original);
  fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,'user skill');
  const conflict=invoke(['sync','--codex-skill-placement','agents','--dry-run']);
  assert.notEqual(conflict.status,0);assert.match(conflict.stderr,/alternate Codex skill preserved/);
  assert.equal(fs.readFileSync(target,'utf8'),'user skill');
  fs.unlinkSync(target);
  approve(['uninstall']);assert.ok(!fs.existsSync(old));
 } finally {fs.rmSync(h,{recursive:true,force:true});}
});

