import path from 'node:path';
import { read, hash, fingerprint } from './files.mjs';
import { plan } from './transaction.mjs';

function scope(root, project) {
  return project ? path.join(root, 'projects', hash(project)) : path.join(root, 'global');
}
function inside(root, file) {
  const rel = path.relative(root, file);
  return rel !== '' && rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel);
}
export function rewriteStateReferences(text, from, to) {
  const pairs = [
    [JSON.stringify(from).slice(1,-1), JSON.stringify(to).slice(1,-1)],
    [from, to],
    [from.replace(/\\/g,'/'), to.replace(/\\/g,'/')],
  ];
  for (const [a,b] of pairs) if (a !== b) text = text.replaceAll(a,b);
  return text;
}
export function chooseStateDir(e, project) {
  const current = scope(e.state, project), legacy = scope(e.legacyState, project);
  const currentState = read(path.join(current,'state.json'));
  const legacyState = read(path.join(legacy,'state.json'));
  if (legacyState === null) return current;
  if (currentState !== null) {
    const parsed = JSON.parse(currentState);
    if (parsed.version || parsed.migratedFrom) return current;
  }
  return legacy;
}
export function migrationPlan(e, project) {
  const from = scope(e.legacyState, project), to = scope(e.state, project);
  const source = read(path.join(from,'state.json'));
  if (source === null) throw Error('No legacy installation to migrate');
  if (read(path.join(from,'lock')) !== null || read(path.join(from,'journal.json')) !== null)
    throw Error('Legacy installation has an active or interrupted transaction');
  const target = read(path.join(to,'state.json'));
  if (target !== null) {
    const existing = JSON.parse(target);
    if (existing.version || existing.migratedFrom || Object.keys(existing.managed || {}).length)
      throw Error('Ostack installation already exists; migration refused');
  }
  const old = JSON.parse(source), next = structuredClone(old), changes = [], sources = [];
  next.managed = {};
  for (const [file, metadata] of Object.entries(old.managed || {})) {
    if (!path.isAbsolute(file)) throw Error('Invalid legacy managed path');
    const before = read(file), internal = inside(from,file);
    if (before === null) {
      if (internal) throw Error('Missing legacy runtime file: '+file);
      next.managed[file] = metadata; // setup can repair missing OpenCode files afterward
      continue;
    }
    if (fingerprint(before) !== metadata.hash) throw Error('Modified legacy file preserved: '+file);
    sources.push({file, before});
    const destination = internal ? path.join(to,path.relative(from,file)) : file;
    const after = rewriteStateReferences(before,from,to);
    const existing = internal ? read(destination) : before;
    if (internal && existing !== null) throw Error('Ostack destination already exists: '+destination);
    if (existing !== after) changes.push({file:destination,before:existing,after});
    next.managed[destination] = {...metadata,hash:hash(after)};
  }
  next.migratedFrom = {stateHash:hash(source)};
  next.last = hash(JSON.stringify({operation:'migrate',source:hash(source),changes:changes.map(c=>[c.file,fingerprint(c.before),fingerprint(c.after)])}));
  next.generation = (old.generation || 0) + 1;
  const proposal = plan(to,changes,next,'migrate');
  return {dir:to,proposal,from,to,source,sources};
}
export function checkMigrationSources(migration) {
  if (read(path.join(migration.from,'state.json')) !== migration.source ||
      read(path.join(migration.from,'lock')) !== null || read(path.join(migration.from,'journal.json')) !== null)
    throw Error('Legacy state changed since preview');
  for (const s of migration.sources) if (read(s.file) !== s.before) throw Error('Legacy file changed since preview: '+s.file);
}
