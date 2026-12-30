import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
export const hash = data => crypto.createHash('sha256').update(data).digest('hex');
export function safePath(file) {
 if(!path.isAbsolute(file)) throw Error('Absolute path required');
 let current=path.parse(file).root;
 for(const part of path.relative(current,file).split(path.sep).filter(Boolean)) {
  current=path.join(current,part);
  try { if(fs.lstatSync(current).isSymbolicLink()) throw Error('Symlink refused: '+current); }
  catch(e) { if(e.code!=='ENOENT') throw e; }
 }
}
export function read(file) {
 safePath(file);
 try { return fs.readFileSync(file,'utf8'); } catch(e) { if(e.code==='ENOENT') return null; throw e; }
}
export const fingerprint = value => value===null ? null : hash(value);
export function write(file,value) {
 safePath(file);
 if(value===null) { try {fs.unlinkSync(file)} catch(e) {if(e.code!=='ENOENT') throw e} return; }
 fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700}); safePath(file);
 const tmp=file+'.factory-'+crypto.randomUUID();
 try { fs.writeFileSync(tmp,value,{flag:'wx',mode:0o600}); fs.renameSync(tmp,file); }
 finally { try {fs.unlinkSync(tmp)} catch(e) {if(e.code!=='ENOENT') throw e} }
}
export function json(file,fallback) {const s=read(file); return s===null ? fallback : JSON.parse(s);}

