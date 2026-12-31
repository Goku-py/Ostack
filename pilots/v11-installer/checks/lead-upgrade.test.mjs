import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {environment} from '../src/os.mjs';
import {hash} from '../src/files.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
test('owned legacy OpenCode Lead upgrades and rolls back without changing other settings',()=>{
  const home=fs.mkdtempSync(path.join(root,'checks','.scratch-lead-'));
  const call=args=>spawnSync(process.execPath,[path.join(root,'bin','factory.mjs'),...args,'--home',home],{encoding:'utf8'});
  const apply=args=>{
    const preview=call([...args,'--dry-run']); assert.equal(preview.status,0,preview.stderr);
    const result=call([...args,'--approve',JSON.parse(preview.stdout).plan]);
    assert.equal(result.status,0,result.stderr);
  };
  try {
    apply(['setup','--platform','opencode']);
    const env=environment({},process.platform,home);
    const stateFile=path.join(env.state,'global','state.json');
    const state=JSON.parse(fs.readFileSync(stateFile,'utf8'));
    const lead=path.join(env.opencode,'agents','lead.md');
    const legacy=path.join(env.opencode,'agents','factory-director.md');
    const legacyText=fs.readFileSync(lead,'utf8').replaceAll('name: lead','name: factory-director');
    fs.unlinkSync(lead); fs.writeFileSync(legacy,legacyText);
    state.managed[legacy]={...state.managed[lead],hash:hash(legacyText)};
    delete state.managed[lead]; state.version='1.1.1'; state.preexistingDefault=true;
    fs.writeFileSync(stateFile,JSON.stringify(state,null,2));
    const config=state.defaultAgent;
    const original='{"nested":{"default_agent":"factory-director"},"default_agent":"factory-director","theme":"dark"}\n';
    fs.writeFileSync(config,original);
    apply(['sync','--platform','opencode']);
    assert.equal(JSON.parse(fs.readFileSync(config,'utf8')).default_agent,'lead');
    assert.equal(JSON.parse(fs.readFileSync(config,'utf8')).nested.default_agent,'factory-director');
    assert.ok(fs.existsSync(lead)); assert.ok(!fs.existsSync(legacy));
    apply(['rollback']);
    assert.equal(fs.readFileSync(config,'utf8'),original);
    assert.equal(fs.readFileSync(legacy,'utf8'),legacyText);
    assert.ok(!fs.existsSync(lead));
    apply(['sync','--platform','opencode']); apply(['uninstall']);
    assert.equal(fs.readFileSync(config,'utf8'),original);
  } finally {fs.rmSync(home,{recursive:true,force:true});}
});
