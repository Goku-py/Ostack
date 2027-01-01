import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {hash,read} from './files.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../assets');
const names=['understand','investigate','plan','build','verify','design','critique','design-references','garden'];
const roles=['director','builder','verifier','gardener'];
export const assetNames=[...names.map(n=>'skills/'+n+'.md'),...roles.map(n=>'roles/'+n+'.md'),'reference.json'];
export const version='1.1.5';
export function bundled() {return {version,files:Object.fromEntries(assetNames.map(n=>[n,fs.readFileSync(path.join(root,n),'utf8').replace(/\r\n/g,'\n')]))};}
export function pack() {const b=bundled(); return JSON.stringify({format:'factory-release-1',...b,hashes:Object.fromEntries(Object.entries(b.files).map(([k,v])=>[k,hash(v)]))});}
export function verified(file,digest) {
 if(!/^[a-f0-9]{64}$/i.test(digest||'')) throw Error('Independent SHA-256 required');
 const bytes=fs.readFileSync(file); if(hash(bytes)!==digest.toLowerCase()) throw Error('Archive digest mismatch');
 const a=JSON.parse(bytes.toString('utf8'));
 if(a.format!=='factory-release-1'||!/^\d+\.\d+\.\d+$/.test(a.version)) throw Error('Invalid release');
 if(!a.files || Object.keys(a.files).length!==assetNames.length) throw Error('Unexpected archive files');
 for(const n of assetNames) if(typeof a.files[n]!=='string'||hash(a.files[n])!==a.hashes?.[n]) throw Error('Invalid archive member '+n);
 reference(a.files['reference.json']);
 return a;
}
export function reference(content) {
 const ref=JSON.parse(content);
 const expected=JSON.parse(fs.readFileSync(path.join(root,'reference.json'),'utf8'));
 if(!ref || Array.isArray(ref) || Object.keys(ref).sort().join('\n')!==Object.keys(expected).sort().join('\n')) throw Error('Unsupported reference layout');
 for(const [name,value] of Object.entries(ref)) {
  if(!/^(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.(?:md|json)$/.test(name)||typeof value!=='string') throw Error('Invalid reference member');
 }
 return ref;
}

