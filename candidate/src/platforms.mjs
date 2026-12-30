import path from 'node:path';
const roles = ['director','builder','verifier','gardener'];
export const profiles = {
 core:['understand','investigate','plan','build','verify'],
 full:['understand','investigate','plan','build','verify','design','critique','garden'],
 design:['design','critique','design-references'],
 integration:['understand','investigate','plan','verify']
};
export const adapters = {
 codex: e => ({skills:path.join(e.codexSkillsPlacement==='codex'?e.codex:e.agents,'skills'),agents:path.join(e.codex,'agents'),config:path.join(e.codex,'config.toml'),format:'toml'}),
 claude: e => ({skills:path.join(e.claude,'skills'),agents:path.join(e.claude,'agents'),config:path.join(e.home,'.claude.json'),format:'claude'}),
 opencode: e => ({skills:path.join(e.opencode,'skills'),agents:path.join(e.opencode,'agents'),config:path.join(e.opencode,'opencode.json'),format:'opencode'})
};
export function assetsFor(name,e,profile,readAsset,library) {
 const a=adapters[name](e), out=[];
 const preamble=relative=>library ? 'Read the Factory constitution at '+JSON.stringify(path.join(library,'core','constitution.md'))+' and follow '+JSON.stringify(path.join(library,relative))+'.\n\n' : '';
 for(const skill of profiles[profile]) {
  const id='factory-'+(name==='codex'?'':name+'-')+skill;
  out.push({path:path.join(a.skills,id,'SKILL.md'), content:'---\nname: '+id+'\ndescription: Software Factory '+skill+' workflow\n---\n\n'+preamble('core/skills/'+skill+'.md')+readAsset('skills/'+skill+'.md')});
 }
 for(const role of roles) {
  const id='factory-'+role, body=preamble('core/roles/'+role+'.md')+readAsset('roles/'+role+'.md');
  const content=a.format==='toml' ? 'name = '+JSON.stringify(id)+'\ndescription = '+JSON.stringify('Software Factory '+role)+'\ndeveloper_instructions = '+JSON.stringify(body)+'\n' :
    '---\n'+(name==='claude'?'name: '+id+'\n':'')+'description: Software Factory '+role+'\n'+(name==='opencode'?'mode: subagent\n':'')+'---\n\n'+body;
  out.push({path:path.join(a.agents,id+(a.format==='toml'?'.toml':'.md')),content});
 }
 return out;
}

