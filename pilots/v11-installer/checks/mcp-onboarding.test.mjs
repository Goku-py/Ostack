import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {validateSpec,validateSpecs,serverConfig,editMcp} from '../src/mcp.mjs';

test('reviewed local recipes and provider environment references produce native OpenCode config',()=>{
 const local=validateSpec({name:'playwright',local:'playwright'});
 assert.deepEqual(serverConfig(local),{type:'local',command:['npx','-y','@playwright/mcp@0.0.88']});
 const mark=validateSpec({name:'markitdown',local:'markitdown'});
 assert.deepEqual(serverConfig(mark).command,['uvx','--from','markitdown-mcp==0.0.1a9','markitdown-mcp']);
 const remote=validateSpec({name:'firecrawl',url:'https://mcp.firecrawl.dev/v2/mcp',auth:{env:'FIRECRAWL_API_KEY'}});
 assert.deepEqual(serverConfig(remote),{type:'remote',url:remote.url,oauth:false,
  headers:{Authorization:'Bearer {env:FIRECRAWL_API_KEY}'}});
 const context=validateSpec({name:'context7',url:'https://mcp.context7.com/mcp',auth:{env:'CONTEXT7_API_KEY'}});
 assert.deepEqual(serverConfig(context),{type:'remote',url:context.url,oauth:false,
  headers:{Authorization:'Bearer {env:CONTEXT7_API_KEY}'}});
 const github=validateSpec({name:'github',url:'https://api.githubcopilot.com/mcp/',auth:{env:'GITHUB_PERSONAL_ACCESS_TOKEN'}});
 assert.deepEqual(serverConfig(github),{type:'remote',url:github.url,oauth:false,
  headers:{Authorization:'Bearer {env:GITHUB_PERSONAL_ACCESS_TOKEN}'}});
});

test('rejects arbitrary commands, credentials and endpoint substitution',()=>{
 for(const spec of [{name:'x',local:'playwright'}, {name:'playwright',local:'evil'},
  {name:'x',url:'https://evil.example/mcp',auth:{env:'FIRECRAWL_API_KEY'}},
  {name:'firecrawl',url:'https://mcp.firecrawl.dev/v2/mcp',auth:{env:'actual-secret'}},
  {name:'x',local:'playwright',command:['evil']}]) assert.throws(()=>validateSpec(spec));
 assert.throws(()=>validateSpecs([{name:'playwright',local:'playwright'},{name:'playwright',local:'playwright'}]));
});

test('text-preserving edits retain other settings and reject other platforms',()=>{
 const spec=validateSpec({name:'markitdown',local:'markitdown'});
 const before='{ "other": 3, "mcp": {"servers":{"existing":{"type":"remote","url":"https://example.test/mcp"}}} }';
 const result=editMcp('opencode',before,spec,null,false,'v2',false,true);
 assert.equal(JSON.parse(result.text).other,3);
 assert.ok(JSON.parse(result.text).mcp.servers.existing);
 assert.deepEqual(JSON.parse(result.text).mcp.servers.markitdown,serverConfig(spec));
 const removed=editMcp('opencode',result.text,spec,result.hash,true,'v2',false,true);
 assert.deepEqual(JSON.parse(removed.text),JSON.parse(before));
 assert.throws(()=>editMcp('claude',null,spec));
});

test('standalone MCP transaction never reinstalls agents and rolls back global config',()=>{
 const home=fs.mkdtempSync(path.join(os.tmpdir(),'ostack-mcp-transaction-'));
 const cli=fileURLToPath(new URL('../bin/factory.mjs',import.meta.url));
 const run=(args)=> {
  const p=spawnSync(process.execPath,[cli,...args,'--home',home],{encoding:'utf8',timeout:30000});
  assert.equal(p.status,0,p.stderr);
  if (/"status": "applied"/.test(p.stdout)) return {status:'applied'};
  return JSON.parse(p.stdout);
 };
 const approve=(args,preview)=>run([...args,'--approve',preview.plan,...(preview.mcp?['--approve-mcp',preview.mcp.specSha256]:[])]);
 try {
  const setup=['setup','--platform','opencode'];
  assert.equal(approve(setup,run([...setup,'--dry-run'])).status,'applied');
  const config=path.join(home,'.config/opencode/opencode.json');
  const before=fs.readFileSync(config,'utf8');
  const spec=path.join(home,'specs.json');
  fs.writeFileSync(spec,JSON.stringify([{name:'playwright',local:'playwright'},
   {name:'firecrawl',url:'https://mcp.firecrawl.dev/v2/mcp',auth:{env:'FIRECRAWL_API_KEY'}}]));
  const args=['mcp','--platform','opencode','--mcp-specs',spec], preview=run([...args,'--dry-run']);
  assert.deepEqual(preview.changes.map(x=>x.file),[config]);
  assert.equal(approve(args,preview).status,'applied');
  const servers=JSON.parse(fs.readFileSync(config,'utf8')).mcp.servers;
  assert.equal(servers.playwright.type,'local');
  assert.equal(servers.firecrawl.headers.Authorization,'Bearer {env:FIRECRAWL_API_KEY}');
  const rollback=run(['rollback','--dry-run']);
  assert.equal(approve(['rollback'],rollback).status,'applied');
  assert.equal(fs.readFileSync(config,'utf8'),before);
 } finally { fs.rmSync(home,{recursive:true,force:true}); }
});
