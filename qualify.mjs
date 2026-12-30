import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const here=path.dirname(fileURLToPath(import.meta.url));
const candidate=path.join(here,'candidate');
const expected='06a385479c234232d09da0284773c35fbd6d0b42e4127047e3fa2a811d5f91b4';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function digest(root) {
 const walk=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(x=>x.isDirectory()?walk(path.join(d,x.name)):[path.join(d,x.name)]);
 const pairs=walk(root).map(f=>[path.relative(root,f).split(path.sep).join('/'),sha(fs.readFileSync(f))]).sort(([a],[b])=>a<b?-1:a>b?1:0);
 return {files:pairs.length,sha256:sha(JSON.stringify(pairs))};
}
const before=digest(candidate);
assert.equal(before.sha256,expected,'Candidate differs from verified revision');
const output=process.env.FACTORY_QUALIFICATION_OUTPUT || process.env.RUNNER_TEMP || here;
const root=path.join(output,'observation-'+crypto.randomUUID()),home=path.join(root,'home'),prefix=path.join(root,'prefix'),project=path.join(root,'project');
for(const p of [home,project,path.join(root,'tmp'),path.join(home,'AppData','Roaming'),path.join(home,'AppData','Local')]) fs.mkdirSync(p,{recursive:true});
// Keep the invocation directory outside the checkout and record its location.
const externalCwd=fs.mkdtempSync(path.join(os.tmpdir(),'factory-cross-cli-'));
const env={PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,ComSpec:process.env.ComSpec,PATHEXT:process.env.PATHEXT,
 HOME:home,USERPROFILE:home,APPDATA:path.join(home,'AppData','Roaming'),LOCALAPPDATA:path.join(home,'AppData','Local'),
 CODEX_HOME:path.join(home,'.codex'),CLAUDE_CONFIG_DIR:path.join(home,'.claude'),
 XDG_CONFIG_HOME:path.join(home,'.config'),XDG_STATE_HOME:path.join(home,'.local','state'),
 XDG_CACHE_HOME:path.join(home,'.cache'),XDG_DATA_HOME:path.join(home,'.local','share'),
 OPENCODE_CONFIG_DIR:path.join(home,'.config','opencode'),
 TEMP:path.join(root,'tmp'),TMP:path.join(root,'tmp'),TMPDIR:path.join(root,'tmp'),
 npm_config_cache:path.join(root,'npm-cache'),npm_config_userconfig:path.join(root,'empty-npmrc'),
 npm_config_globalconfig:path.join(root,'empty-global-npmrc'),npm_config_offline:'true',
 npm_config_ignore_scripts:'true',npm_config_update_notifier:'false',
 OPENCODE_DISABLE_AUTOUPDATE:'1',OPENCODE_DISABLE_MODELS_FETCH:'1',OPENCODE_DISABLE_DEFAULT_PLUGINS:'1',DISABLE_TELEMETRY:'1',
 HTTP_PROXY:'http://127.0.0.1:9',HTTPS_PROXY:'http://127.0.0.1:9',ALL_PROXY:'http://127.0.0.1:9',NO_PROXY:'localhost,127.0.0.1'};
const results=[];
function run(label,exe,args,cwd=process.cwd()) {
 const r=spawnSync(exe,args,{cwd,env,encoding:'utf8',timeout:90000,windowsHide:true,maxBuffer:16e6});
 results.push({label,command:[exe,...args],status:r.status,stderr:r.stderr?.slice(0,2500),error:r.error?.message});
 assert.equal(r.status,0,label+': '+(r.stderr||r.error?.message));
 return r.stdout;
}
function npmPath() {
 return [path.join(path.dirname(process.execPath),'node_modules','npm','bin','npm-cli.js'),
  path.resolve(path.dirname(process.execPath),'../lib/node_modules/npm/bin/npm-cli.js'),
  path.resolve(path.dirname(process.execPath),'../share/nodejs/npm/bin/npm-cli.js')].find(p=>fs.existsSync(p));
}
try {
 // Test fixtures are generated beside the test source, so use an exact byte copy.
 const copy=path.join(root,'candidate-copy');fs.cpSync(candidate,copy,{recursive:true});
 assert.equal(digest(copy).sha256,expected);
 run('installer regression',process.execPath,['--test',path.join(copy,'checks','installer.test.mjs')]);
 const npm=npmPath();assert.ok(npm,'npm CLI unavailable');
 run('offline pack',process.execPath,[npm,'pack','--offline','--ignore-scripts','--pack-destination',root],copy);
 const archive=path.join(root,'software-factory-cli-1.1.0.tgz'),hash=sha(fs.readFileSync(archive));
 run('isolated bootstrap',process.execPath,[path.join(copy,'bin','bootstrap.mjs'),archive,hash,prefix,hash]);
 const bin=process.platform==='win32'?path.join(prefix,'factory.cmd'):path.join(prefix,'bin','factory');
 assert.ok(fs.existsSync(bin),'CLI shim missing');
 // Unrelated working directory under the new observation directory.
 const cwd=externalCwd;
 if(process.platform==='win32') {
  env.PATH=[prefix,path.dirname(process.execPath),env.PATH].join(';');
  assert.equal(run('outside checkout',env.ComSpec,['/d','/c','factory --version'],cwd).trim(),'1.1.0');
 } else assert.equal(run('outside checkout',bin,['--version'],cwd).trim(),'1.1.0');
 const cli=process.platform==='win32'?path.join(prefix,'node_modules','software-factory-cli','bin','factory.mjs'):
  path.join(prefix,'lib','node_modules','software-factory-cli','bin','factory.mjs');
 const invoke=(label,args)=>run(label,process.execPath,[cli,...args,'--home',home],cwd);
 const apply=(label,args)=>{
  const preview=JSON.parse(invoke(label+' preview',[...args,'--dry-run']));
  if(preview.status==='unchanged') return;
  assert.ok(preview.plan);assert.match(invoke(label+' apply',[...args,'--approve',preview.plan,...(preview.mcp?['--approve-mcp',preview.mcp.specSha256]:[])]),/"status": "applied"/);
 };
 const personal=path.join(home,'.claude','personal.md');fs.mkdirSync(path.dirname(personal),{recursive:true});fs.writeFileSync(personal,'user content');
 const cfgs=[
  [path.join(home,'.codex','config.toml'),'model = "personal-model"\n'],
  [path.join(home,'.claude.json'),JSON.stringify({theme:'dark',mcpServers:{personal:{type:'http',url:'https://example.invalid/mcp'}}})],
  [path.join(home,'.config','opencode','opencode.json'),JSON.stringify({theme:'dark',mcp:{servers:{personal:{type:'remote',url:'https://example.invalid/mcp'}}}})]
 ];
 for(const [file,content] of cfgs) {fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,content);}
 const placement=['--codex-skill-placement',process.platform==='win32'?'codex':'agents'];
 apply('setup',['setup','--platform','codex,claude,opencode',...placement]);
 apply('repeat setup',['setup','--platform','codex,claude,opencode',...placement]);
 // Static configuration only. The reserved .invalid URL is never connected.
 for(const platform of ['codex','claude','opencode']) {
  const spec=path.join(root,'spec-'+platform+'.json');
  fs.writeFileSync(spec,JSON.stringify({name:'factory-test',url:'https://example.invalid/factory-mcp'}));
  apply(platform+' MCP',['setup','--platform',platform,'--mcp-spec',spec,...placement]);
 }
 invoke('verify',['verify']);
 apply('sync',['sync','--profile','design',...placement]);apply('rollback',['rollback']);
 apply('init',['init','--project',project,'--platform','codex,claude,opencode']);
 invoke('project verify',['verify','--project',project]);apply('project uninstall',['uninstall','--project',project]);
 apply('uninstall',['uninstall']);assert.equal(fs.readFileSync(personal,'utf8'),'user content');
 for(const [file,content] of cfgs) {
  const actual=fs.readFileSync(file,'utf8');
  if(file.endsWith('.toml')) assert.equal(actual,content);
  else assert.deepEqual(JSON.parse(actual),JSON.parse(content));
 }
 results.push({qualification:'PASS',preservation:'PASS'});
 if(process.argv.includes('--native')) {
  run('native Codex discovery',process.execPath,[path.join(copy,'checks','native-codex-skills.mjs')],cwd);
 } else results.push({nativeCodex:'NOT RUN',reason:'Requires separately provisioned runtime and approved native placement'});
} catch(e) {results.push({qualification:'FAIL',error:e.message});process.exitCode=1;}
finally {
 const after=digest(candidate);
 if(after.sha256!==expected) process.exitCode=1;
 fs.writeFileSync(path.join(root,'results.json'),JSON.stringify({os:process.platform,arch:process.arch,node:process.version,externalCwd,before,after,results},null,2));
 console.log(root);
}
