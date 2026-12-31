import path from 'node:path';
const roles = ['director','builder','verifier','gardener'];
const rule=(action,resource,effect)=>({action,resource,effect});
const deny=(action,resource='*')=>rule(action,resource,'deny');
const allow=(action,resource)=>rule(action,resource,'allow');
const workerDenials=['subagent','webfetch','websearch','browser','question'].map(a=>deny(a));
const roleRules={
 director:[
  deny('edit'),allow('edit','evidence/observations/*/director/**'),
  deny('subagent'),...['builder','verifier','gardener'].map(r=>allow('subagent','factory-'+r)),
  deny('shell'),...['node tools/factory.mjs revision *','node ../../../../delegation/validate-plan.mjs','node --test *','node adapters/opencode/check.mjs*','opencode debug agents*','opencode session export *'].map(p=>allow('shell',p)),
  ...['webfetch','websearch','browser'].map(a=>deny(a))
 ],
 builder:[
  ...['core/**','tests/**','tools/**','runtime/**','delegation/**','.factory/**','.git/**','AGENTS.md','FACTORY.md','README.md','package.json','docs/**','evidence/**'].map(p=>deny('edit',p)),
  allow('edit','evidence/observations/*/builder/**'),...workerDenials,
  ...['git','git *','npm install*','npm i *','pnpm *','yarn *','pip *','winget *','choco *','curl *','wget *'].map(p=>deny('shell',p))
 ],
 verifier:[
  deny('edit'),allow('edit','evidence/observations/*/verifier/**'),deny('subagent'),deny('shell'),
  ...['node --test *','node tools/factory.mjs revision *','node adapters/opencode/check.mjs*','opencode debug agents*'].map(p=>allow('shell',p)),
  ...['webfetch','websearch','browser','question'].map(a=>deny(a))
 ],
 gardener:[
  deny('edit'),allow('edit','evidence/observations/*/gardener/**'),deny('subagent'),deny('shell'),
  ...['node --test *','node adapters/opencode/check.mjs*'].map(p=>allow('shell',p)),
  ...['webfetch','websearch','browser','question'].map(a=>deny(a))
 ]
};
export const profiles = {
 core:['understand','investigate','plan','build','verify'],
 full:['understand','investigate','plan','build','verify','design','critique','garden'],
 design:['design','critique','design-references'],
 integration:['understand','investigate','plan','verify']
};
export const adapters = {
 codex: e => ({skills:path.join(e.agents,'skills'),agents:path.join(e.codex,'agents'),config:path.join(e.codex,'config.toml'),format:'toml'}),
 claude: e => ({skills:path.join(e.claude,'skills'),agents:path.join(e.claude,'agents'),config:path.join(e.home,'.claude.json'),format:'claude'}),
 opencode: e => ({skills:path.join(e.opencode,'skills'),agents:path.join(e.opencode,'agents'),commands:path.join(e.opencode,'commands'),config:path.join(e.opencode,'opencode.json'),format:'opencode'})
};
export function assetsFor(name,e,profile,readAsset,library) {
 const a=adapters[name](e), out=[];
 const preamble=relative=>library ? 'Read the Factory constitution at '+JSON.stringify(path.join(library,'core','constitution.md'))+' and follow '+JSON.stringify(path.join(library,relative))+'.\n\n' : '';
 for(const skill of profiles[profile]) {
   const id='factory-'+skill;
  out.push({path:path.join(a.skills,id,'SKILL.md'), content:'---\nname: '+id+'\ndescription: Ostack '+skill+' workflow\n---\n\n'+preamble('core/skills/'+skill+'.md')+readAsset('skills/'+skill+'.md')});
 }
 for(const role of roles) {
  const id='factory-'+role, body=preamble('core/roles/'+role+'.md')+readAsset('roles/'+role+'.md');
   const title=role==='director'?'Lead':role;
   const content=a.format==='toml' ? 'name = '+JSON.stringify(id)+'\ndescription = '+JSON.stringify('Ostack '+title)+'\ndeveloper_instructions = '+JSON.stringify(body)+'\n' :
     '---\n'+(name==='claude'?'name: '+id+'\n':'')+'description: Ostack '+title+'\n'+(name==='opencode'?'mode: '+(role==='director'?'primary':'subagent')+'\npermissions:\n'+roleRules[role].map(r=>'  - action: '+r.action+'\n    resource: '+JSON.stringify(r.resource)+'\n    effect: '+r.effect+'\n').join(''):'')+'---\n\n'+body;
  out.push({path:path.join(a.agents,id+(a.format==='toml'?'.toml':'.md')),content});
 }
 return out;
}

