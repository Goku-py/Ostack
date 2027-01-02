import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { AGENT_IDS, PSTACK_WRAPPERS, TASK_KINDS, ROUTE_FLAGS, routeTask, parseRouteArgs } from './routing.mjs';
const catalog = JSON.parse(readFileSync(new URL('./pstack-catalog.json',import.meta.url),'utf8'));
const stage = (result, id) => result.stages.find(item => item.id === id);
const has = (items, ...expected) => expected.forEach(item => assert.ok(items.includes(item), item));
const args = new URL('./routing.mjs',import.meta.url);
const matches = (content, name) => content.split(/\r?\n/).includes('name: ' + name);

test('skill name matching accepts LF and CRLF without matching other names', () => {
  assert.equal(matches('---\nname: factory-test\n---\n', 'factory-test'), true);
  assert.equal(matches('---\r\nname: factory-test\r\n---\r\n', 'factory-test'), true);
  assert.equal(matches('name: factory-other\r\n', 'factory-test'), false);
});

test('full source inventory pinned; native grouped wrappers exist with exact provenance', () => {
  assert.equal(catalog.skills.length,60);
  assert.equal(new Set(catalog.skills.map(item=>item.id)).size,60);
  assert.equal(PSTACK_WRAPPERS.length,8);
  for (const item of catalog.skills) {
    assert.equal(item.source,`https://github.com/cursor/plugins/blob/${catalog.source.commit}/pstack/skills/${item.id}/SKILL.md`);
    assert.ok(['conditional','manual','unsupported'].includes(item.activation));
    if (item.activation === 'unsupported') assert.equal(item.wrapper,null);
    else {
      assert.ok(PSTACK_WRAPPERS.includes(item.wrapper));
      const path = new URL(`../../.opencode/skills/${item.wrapper}/SKILL.md`,import.meta.url);
      const content = readFileSync(path,'utf8');
      assert.ok(matches(content, item.wrapper));
      assert.ok(content.includes(item.source));
    }
  }
});

test('routine quick change uses no optional specialist or learning ritual', () => {
  const result = routeTask({kind:'quick'});
  assert.deepEqual(result.specialists,[]);
  assert.deepEqual(result.stages.map(item=>item.id),['understand-and-route','build','verification']);
  assert.equal(stage(result,'understand-and-route').agent,'engineering-manager');
  assert.equal(stage(result,'build').agent,'executor');
  assert.equal(stage(result,'verification').agent,'factory-reviewer');
  assert.equal(result.selectedPstackSkills.includes('arena'),false);
  assert.equal(result.selectedPstackSkills.includes('reflect'),false);
  assert.deepEqual(routeTask({kind:'quick',implement:false}).stages.map(item=>item.id),['understand-and-route']);
});

test('creative route coordinates research, materially distinct design, independent concept critique and approval', () => {
  const result = routeTask({kind:'creative', ambiguous:true, research:true});
  assert.deepEqual(result.specialists,['research','formalizer']);
  const stages = result.stages.map(item=>item.id);
  assert.deepEqual(stages,['understand-and-route','research','creative-directions','concept-critique','creative-approval','build','verification']);
  has(stage(result,'creative-directions').skills,'factory-design','factory-design-references','factory-pstack-design');
  has(stage(result,'creative-directions').selectedPstackSkills,'arena','principle-experience-first','principle-exhaust-the-design-space');
  assert.equal(stage(result,'concept-critique').agent,'factory-reviewer');
  assert.match(stage(result,'build').gate,/approved-creative-brief/);
  assert.ok(stage(result,'verification').gate.includes('exact-candidate'));
  assert.ok(!routeTask({kind:'creative',implement:false}).stages.some(item=>item.id==='build'));
  assert.ok(routeTask({kind:'creative'}).skills.includes('factory-design-references'));
  assert.ok(!routeTask({kind:'creative',research:false}).skills.includes('factory-design-references'));
});

test('bug routing uses focused root-cause and behavior checks without unrelated specialists', () => {
  const result = routeTask({kind:'bug'});
  assert.deepEqual(result.specialists,[]);
  has(stage(result,'build').selectedPstackSkills,'tdd','principle-fix-root-causes');
  has(stage(result,'verification').selectedPstackSkills,'principle-test-behavior-not-implementation');
  has(result.references,'core/engineering/debugging.md','core/engineering/testing.md');
  assert.equal(result.skills.includes('factory-design'),false);
});

test('architecture challenge remains read-only by default; repeat failures challenge the premise', () => {
  const result = routeTask({kind:'architecture', repeatedFailure:true, migration:true, apiBoundary:true});
  has(result.specialists,'researcher');
  has(stage(result,'architecture').selectedPstackSkills,'architect','blast-radius','principle-attack-the-premise','principle-redesign-from-first-principles','principle-migrate-callers-then-delete-legacy-apis');
  assert.ok(stage(result,'verification'));
  assert.ok(!stage(result,'build'));
  assert.ok(stage(result,'architecture').gate.includes('read-only'));
});

test('performance routed from measurable work or motion risk; no automatic performance work for plain feature', () => {
  const result = routeTask({kind:'performance'});
  assert.deepEqual(result.specialists,['perf-demon']);
  has(stage(result,'performance').selectedPstackSkills,'benchmark-checklist','principle-explain-the-number');
  assert.ok(!stage(result,'build'));
  const motion = routeTask({kind:'creative', motion:true});
  has(motion.specialists,'perf-demon');
  has(motion.references,'core/creative/motion-design.md','core/engineering/performance.md');
  assert.ok(motion.stages.indexOf(stage(motion,'performance'))>motion.stages.indexOf(stage(motion,'build')));
  assert.ok(!routeTask({kind:'feature'}).specialists.includes('perf-demon'));
});

test('learning needs verified evidence and never automatically activates policy',()=>{
  const result=routeTask({kind:'bug',learning:true});
  assert.equal(result.stages.at(-1).agent,'jenny');
  has(stage(result,'learning').selectedPstackSkills,'reflect','correct','principle-encode-lessons-in-structure');
  assert.match(stage(result,'learning').gate,/verified-evidence-only; proposal-not-activation/);
  assert.ok(!stage(routeTask({kind:'learning'}),'build'));
});

test('manual skills can be selected only explicitly, unsupported and automatic entries are rejected as manual',()=>{
  const normal=routeTask({kind:'help'});
  assert.deepEqual(normal.stages.map(item=>item.id),['understand-and-route']);
  assert.deepEqual(normal.manualSkills,[]);
  assert.ok(!normal.selectedPstackSkills.includes('poteto-help'));
  const manual=routeTask({kind:'help',manualSkills:['poteto-help','teach','poteto-help']});
  assert.deepEqual(manual.manualSkills,['poteto-help','teach']);
  assert.deepEqual(stage(manual,'explicit-manual-request').selectedPstackSkills,['poteto-help','teach']);
  assert.ok(!stage(manual,'build'));
  assert.throws(()=>routeTask({kind:'help',manualSkills:['make-bot-ui']}),/manual catalog IDs/);
  assert.throws(()=>routeTask({kind:'quick',manualSkills:['tdd']}),/manual catalog IDs/);
  assert.throws(()=>routeTask({kind:'help',manualSkills:'teach'}),/manual catalog IDs/);
});

test('every conditional catalog item is reachable by some declared facts; none of the manual/unsupported entries are picked',()=>{
  const observed = new Set();
  const flags=Object.fromEntries(ROUTE_FLAGS.filter(flag=>flag!=='implement').map(flag=>[flag,true]));
  for (const kind of TASK_KINDS) {
    const result=routeTask({kind,...flags});
    for (const item of result.selectedPstackSkills) observed.add(item);
    for (const s of result.stages) assert.ok(AGENT_IDS.includes(s.agent));
    for (const ref of result.references) assert.ok(existsSync(new URL(`../../${ref}`,import.meta.url)),ref);
  }
  assert.deepEqual([...observed].sort(),catalog.skills.filter(item=>item.activation==='conditional').map(item=>item.id).sort());
});

test('rejects unknown input, invalid flags and requests outside read-only route semantics',()=>{
  for (const input of [null,[],{}, {kind:'anything'}, {kind:'bug',network:true}, {kind:'bug',motion:'yes'}, {kind:'review',implement:true}]) assert.throws(()=>routeTask(input));
  assert.throws(()=>parseRouteArgs(['quick','--shell=node -e bad']));
  assert.throws(()=>parseRouteArgs(['creative','--motion','--motion']));
  assert.throws(()=>parseRouteArgs(['creative','--implement','--no-implement']));
  assert.deepEqual(parseRouteArgs(['creative','--motion','--performance-risk','--manual=teach','--no-implement']),{kind:'creative',motion:true,performanceRisk:true,manualSkills:['teach'],implement:false});
});

test('CLI produces deterministic JSON from allowed facts and rejects unknown arguments',()=>{
  const path=fileURLToPath(args);
  const result=spawnSync(process.execPath,[path,'creative','--motion'],{encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
  assert.deepEqual(JSON.parse(result.stdout),routeTask({kind:'creative',motion:true}));
  const rejected=spawnSync(process.execPath,[path,'unknown'],{encoding:'utf8'});
  assert.equal(rejected.status,1);
  assert.match(rejected.stderr,/Unknown task kind/);
});
