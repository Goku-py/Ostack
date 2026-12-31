import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {read,write,hash,fingerprint,json,safePath} from './files.mjs';
export function load(dir) {return json(path.join(dir,'state.json'),{version:null,managed:{},generation:0});}
export function plan(dir, changes, next, operation) {
 const unique=new Set();
 for(const c of changes) { if(unique.has(c.file)) throw Error('Duplicate path '+c.file); unique.add(c.file); }
 const state=read(path.join(dir,'state.json'));
 const visible=changes.map(c=>({file:c.file,before:fingerprint(c.before),after:fingerprint(c.after)}));
 const id=hash(JSON.stringify({operation,state:fingerprint(state),visible,next}));
 return {id,operation,visible,changes,next,state};
}
export function apply(dir,p) {
 safePath(dir); fs.mkdirSync(dir,{recursive:true,mode:0o700});
 const lock=path.join(dir,'lock'); let fd;
 try {fd=fs.openSync(lock,'wx',0o600); fs.writeFileSync(fd,String(process.pid));} catch(e) {throw Error('State locked; inspect interrupted transaction before recovery');}
 try {
  if(read(path.join(dir,'journal.json'))!==null) throw Error('Pending transaction; run rollback first');
  if(read(path.join(dir,'state.json'))!==p.state) throw Error('State changed since preview');
  for(const c of p.changes) if(read(c.file)!==c.before) throw Error('File changed since preview: '+c.file);
  const id=p.operation==='rollback'?crypto.randomUUID():p.next.last, record=path.join(dir,'history',id+'.json');
  const journal={id,changes:p.changes,state:p.state,next:JSON.stringify(p.next,null,2),record};
  write(path.join(dir,'journal.json'),JSON.stringify(journal));
  try {
   for(const c of p.changes) {if(read(c.file)!==c.before) throw Error('Concurrent change: '+c.file); write(c.file,c.after);}
   write(path.join(dir,'state.json'),journal.next);
   write(record,JSON.stringify(journal)); write(path.join(dir,'journal.json'),null);
  } catch(e) { recover(dir,true); throw e; }
  return id;
 } finally {if(fd!==undefined) fs.closeSync(fd); write(lock,null);}
}
export function recover(dir,owned=false) {
 const lock=path.join(dir,'lock');
 if(!owned) {
  const pid=read(lock);
  if(pid!==null) {
   if(!/^\d+$/.test(pid)) throw Error('Invalid lock; manual inspection required');
   try {process.kill(Number(pid),0); throw Error('Transaction process still active');} catch(e) {if(e.code!=='ESRCH') throw e;}
   write(lock,null);
  }
 }
 const j=json(path.join(dir,'journal.json'),null);
 if(!j) return false;
 restore(dir,j); write(path.join(dir,'journal.json'),null); return true;
}
function restore(dir,j) {
 for(const c of j.changes) {const actual=read(c.file); if(actual!==c.before && actual!==c.after) throw Error('Recovery conflict: '+c.file);}
 const state=read(path.join(dir,'state.json'));
 if(state!==j.state && state!==j.next) throw Error('Recovery state conflict');
 for(const c of [...j.changes].reverse()) if(read(c.file)===c.after) write(c.file,c.before);
 write(path.join(dir,'state.json'),j.state);
}
export function rollbackPlan(dir) {
 const s=load(dir); if(!s.last) throw Error('No transaction to roll back');
 const j=json(path.join(dir,'history',s.last+'.json'),null); if(!j) throw Error('Missing history');
 if(read(path.join(dir,'state.json'))!==j.next) throw Error('History state conflict');
 for(const c of j.changes) if(read(c.file)!==c.after) throw Error('Rollback conflict: '+c.file);
 return plan(dir,j.changes.map(c=>({file:c.file,before:c.after,after:c.before})),JSON.parse(j.state || '{"version":null,"managed":{},"generation":0}'),'rollback');
}



