import {hash} from './files.mjs';
export function validateSpec(s) {
 if(!s || !/^[a-z][a-z0-9_-]{0,47}$/.test(s.name||'') || !['https:'].includes(new URL(s.url).protocol)) throw Error('MCP requires name and HTTPS URL');
 const u=new URL(s.url);
 if(u.username||u.password||u.search||u.hash) throw Error('Credentials, queries and fragments are forbidden in MCP URLs');
 if(Object.keys(s).some(k=>!['name','url'].includes(k))) throw Error('Only name and url are supported');
 return {name:s.name,url:s.url};
}
export function editMcp(format,source,spec,previous=null,remove=false,schema='v2',pruneEmpty=false) {
 const name=spec.name;
 if(format==='toml') {
  const start='# software-factory begin '+name+'\n', end='# software-factory end '+name+'\n';
  let text=source||'', old=null, a=text.indexOf(start), b=text.indexOf(end);
  if(a>=0 && b>=a) old=text.slice(a,b+end.length);
  else if(a>=0||b>=0) throw Error('Malformed managed TOML block');
  if(previous ? !old||hash(old)!==previous : old!==null) throw Error('MCP ownership conflict '+name);
  const stripped=old ? text.slice(0,a)+text.slice(b+end.length) : text;
  // Accept only unambiguous, conventional headers for other servers.
  // Quoted keys, dotted assignments and inline tables require manual editing.
  const remaining=stripped.replace(/^[ \t]*\[mcp_servers\.([a-zA-Z0-9_-]+)(?:\.[a-zA-Z0-9_-]+)*\][ \t]*(?:#.*)?$/gm,(line,other)=>other===name?line:'');
  if(/mcp_servers/i.test(remaining) || /^[ \t]*(?:\[+[ \t]*|)["'][^"'\r\n]*\\[^"'\r\n]*["']/m.test(remaining))
   throw Error('Existing or ambiguous MCP configuration; edit manually');
  const block=start+'[mcp_servers.'+name+']\nurl = '+JSON.stringify(spec.url)+'\n'+end;
  return {text:remove ? stripped : stripped+(stripped && !stripped.endsWith('\n')?'\n':'')+block,hash:remove?null:hash(block)};
 }
 let obj=source===null?{}:JSON.parse(source);
 if(!obj || Array.isArray(obj)||typeof obj!=='object') throw Error('Invalid configuration object');
  const keys=format==='claude'?['mcpServers']:schema==='v1'?['mcp']:['mcp','servers'];
 let target=obj;
 for(const k of keys) {if(target[k]===undefined) target[k]={}; if(!target[k]||Array.isArray(target[k])||typeof target[k]!=='object') throw Error('Invalid MCP configuration'); target=target[k];}
 const old=target[name];
 if(previous ? old===undefined||hash(JSON.stringify(old))!==previous : old!==undefined) throw Error('MCP ownership conflict '+name);
  if(remove) delete target[name];
  else target[name]=format==='claude'?{type:'http',url:spec.url}:{type:'remote',url:spec.url};
  if(remove && pruneEmpty && Object.keys(target).length===0) {
   if(format==='claude') delete obj.mcpServers;
   else if(schema==='v2') {delete obj.mcp.servers;if(Object.keys(obj.mcp).length===0) delete obj.mcp;}
   else delete obj.mcp;
  }
 return {text:JSON.stringify(obj,null,2)+'\n',hash:remove?null:hash(JSON.stringify(target[name]))};
}

