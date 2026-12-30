import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {executable} from './os.mjs';

// This placement is qualified only for the observed Windows CLI version.
// Other versions follow the documented location until natively qualified.
export function codexPlacement(platform, version, override='auto') {
 if(!['auto','agents','codex'].includes(override)) throw Error('Unknown Codex skill placement');
 if(override!=='auto') return {root:override,version:version||null,source:'explicit override'};
 if(platform==='win32' && version==='0.180.0')
  return {root:'codex',version,source:'Windows 0.180.0 native skills/list qualification'};
 return {root:'agents',version:version||null,source:'documented fallback; native discovery unverified'};
}

// Windows npm shims cannot be executed directly by spawn. Resolve the
// accompanying official npm entry point without passing a shell command.
export function codexCommand() {
 const exe=executable('codex');
 if(!exe) return null;
 if(process.platform==='win32' && /\.(cmd|bat)$/i.test(exe)) {
  const entry=path.join(path.dirname(exe),'node_modules','@openai','codex','bin','codex.js');
  return fs.existsSync(entry)?[process.execPath,[entry]]:null;
 }
 return [exe,[]];
}
export function codexVersion() {
 const command=codexCommand();
 if(!command) return null;
 // Read npm package metadata without launching Codex. Even --version may
 // create runtime state, which would violate a write-free dry run.
 const [exe,prefix]=command;
 try {
  const entry=fs.realpathSync(prefix[0]||exe);
  if(path.basename(entry)!=='codex.js' || path.basename(path.dirname(entry))!=='bin') return null;
  const pkg=JSON.parse(fs.readFileSync(path.join(path.dirname(entry),'..','package.json'),'utf8'));
  return pkg.name==='@openai/codex' && /^\d+\.\d+\.\d+$/.test(pkg.version) ? pkg.version : null;
 } catch {return null;}
}
// A Windows npm launcher spawns a native child. Use that child directly
// for an opt-in protocol probe so termination cannot orphan the server.
export function codexNativeCommand() {
 const command=codexCommand();
 if(!command || process.platform!=='win32' || !command[1].length) return command;
 try {
  const entry=command[1][0], require=createRequire(entry);
  const pkg=require.resolve('@openai/codex-win32-'+process.arch+'/package.json');
  const triple={x64:'x86_64-pc-windows-msvc',arm64:'aarch64-pc-windows-msvc'}[process.arch];
  if(!triple) return null;
  const exe=path.join(path.dirname(pkg),'vendor',triple,'bin','codex.exe');
  return fs.existsSync(exe)?[exe,[]]:null;
 } catch {return null;}
}
export function skillPath(env,root) {
 return path.join(root==='codex'?env.codex:env.agents,'skills');
}
export function checkAlternateSkills(env,root,skills,managed) {
 const alternative=skillPath(env,root==='codex'?'agents':'codex');
 for(const skill of skills) {
  const file=path.join(alternative,'factory-'+skill,'SKILL.md');
  // An owned previous location is migrated by the normal transaction.
  if(fs.existsSync(file) && !managed[file]) throw Error('Existing alternate Codex skill preserved: '+file);
 }
}
