import {hash} from './files.mjs';
// Reviewed, pinned stdio launch recipes. Package retrieval occurs on first
// OpenCode launch, after the user reviews the configuration and network access.
export const LOCAL_RECIPES = Object.freeze({
 playwright: ['npx','-y','@playwright/mcp@0.0.88'],
 markitdown: ['uvx','--from','markitdown-mcp==0.0.1a9','markitdown-mcp'],
});
const ENV_HEADERS = Object.freeze({
 GITHUB_PERSONAL_ACCESS_TOKEN: ['Authorization','Bearer ','https://api.githubcopilot.com/mcp/'],
 FIRECRAWL_API_KEY: ['Authorization','Bearer ','https://mcp.firecrawl.dev/v2/mcp'],
 CONTEXT7_API_KEY: ['Authorization','Bearer ','https://mcp.context7.com/mcp'],
});
export function serverConfig(spec) {
 if(spec.local) return {type:'local',command:[...LOCAL_RECIPES[spec.local]]};
 const config={type:'remote',url:spec.url};
 if(spec.auth) {
  const [header,prefix]=ENV_HEADERS[spec.auth.env];
  config.oauth=false;
  config.headers={[header]:prefix+'{env:'+spec.auth.env+'}'};
 }
 return config;
}
export function validateSpec(s) {
 if(!s || !/^[a-z][a-z0-9_-]{0,47}$/.test(s.name||'')) throw Error('Invalid MCP name');
 if(Object.hasOwn(s,'local')) {
  if(Object.keys(s).sort().join(',')!=='local,name' || !Object.hasOwn(LOCAL_RECIPES,s.local) || s.name!==s.local)
   throw Error('Unsupported local MCP recipe');
  return {name:s.name,local:s.local};
 }
 if(!['https:'].includes(new URL(s.url).protocol)) throw Error('MCP requires an HTTPS URL');
 const u=new URL(s.url);
 if(u.username||u.password||u.search||u.hash) throw Error('Credentials, queries and fragments are forbidden in MCP URLs');
 if(Object.keys(s).some(k=>!['name','url','auth'].includes(k))) throw Error('Unsupported MCP fields');
 if(s.auth) {
  if(typeof s.auth!=='object' || Object.keys(s.auth).join(',')!=='env' || !Object.hasOwn(ENV_HEADERS,s.auth.env))
   throw Error('Unsupported environment credential reference');
  if(s.url!==ENV_HEADERS[s.auth.env][2]) throw Error('Credential reference does not match approved provider endpoint');
  return {name:s.name,url:s.url,auth:{env:s.auth.env}};
 }
 return {name:s.name,url:s.url};
}
export function validateSpecs(value) {
 if(!Array.isArray(value) || value.length<1 || value.length>16) throw Error('MCP batch requires 1 to 16 specs');
 const specs=value.map(validateSpec);
 if(new Set(specs.map(s=>s.name)).size!==specs.length) throw Error('Duplicate MCP name');
 return specs;
}
// Parse strict JSON with source offsets so unrelated settings retain their
// original bytes. JSONC comments and trailing commas are intentionally refused.
function sourceTree(source) {
 JSON.parse(source);
 const tokens=[...source.matchAll(/"(?:\\.|[^"\\])*"|[{}\[\],:]|[^\s{}\[\],:]+/g)];
 let i=0;
 function value() {
  const token=tokens[i++], text=token[0], node={start:token.index,end:token.index+text.length};
  if(text==='{') {
   node.props=new Map();
   while(tokens[i][0]!=='}') {
    const key=tokens[i++], name=JSON.parse(key[0]);
    if(node.props.has(name)) throw Error('Duplicate OpenCode configuration key');
    i++; const child=value(); node.props.set(name,{start:key.index,child});
    if(tokens[i][0]===',') i++;
   }
   const close=tokens[i++];node.close=close.index;node.end=close.index+1;
  } else if(text==='[') {
   while(tokens[i][0]!==']') {value();if(tokens[i][0]===',') i++;}
   const close=tokens[i++];node.end=close.index+1;
  }
  return node;
 }
 return value();
}
function editSourceProperty(source,keys,replacement,remove) {
 const root=sourceTree(source);
 let node=root;
 for(let i=0;i<keys.length;i++) {
  if(!node.props) throw Error('Invalid MCP configuration');
  const key=keys[i], prop=node.props.get(key);
  if(!prop) {
   if(remove) throw Error('MCP ownership conflict '+keys.at(-1));
   const nested=keys.slice(i+1).reverse().reduce((v,k)=>({[k]:v}),replacement);
   const prefix=source.slice(0,node.close), whitespace=prefix.match(/\s*$/)[0], at=node.close-whitespace.length;
   return source.slice(0,at)+(node.props.size?',':'')+JSON.stringify(key)+':'+JSON.stringify(nested)+source.slice(at);
  }
  if(i===keys.length-1) {
   if(!remove) return source.slice(0,prop.child.start)+JSON.stringify(replacement)+source.slice(prop.child.end);
   const props=[...node.props.values()], index=props.indexOf(prop);
   const start=index?props[index-1].child.end:prop.start;
   const end=index?prop.child.end:(props.length>1?props[1].start:prop.child.end);
   return source.slice(0,start)+source.slice(end);
  }
  node=prop.child;
 }
 throw Error('Invalid MCP property');
}
export function editMcp(format,source,spec,previous=null,remove=false,schema='v2',pruneEmpty=false,preserveText=false) {
 if(format!=='opencode' && (spec.local||spec.auth)) throw Error('Extended MCP recipes require OpenCode');
 if(preserveText && source!==null) {
  if(format!=='opencode') throw Error('Text-preserving MCP edit requires OpenCode');
  // Reuse the ordinary editor's ownership and schema checks.
  const checked=editMcp(format,source,spec,previous,remove,schema,pruneEmpty);
  const keys=schema==='v1'?['mcp',spec.name]:['mcp','servers',spec.name];
  let text=editSourceProperty(source,keys,serverConfig(spec),remove);
  if(remove && pruneEmpty) {
   const obj=JSON.parse(text);
   const target=schema==='v1'?obj.mcp:obj.mcp?.servers;
   if(target && Object.keys(target).length===0) {
    text=editSourceProperty(text,schema==='v1'?['mcp']:['mcp','servers'],null,true);
    const after=JSON.parse(text);
    if(schema!=='v1' && after.mcp && Object.keys(after.mcp).length===0)
     text=editSourceProperty(text,['mcp'],null,true);
   }
  }
  return {text,hash:checked.hash};
 }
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
  else target[name]=format==='claude'?{type:'http',url:spec.url}:serverConfig(spec);
  if(remove && pruneEmpty && Object.keys(target).length===0) {
   if(format==='claude') delete obj.mcpServers;
   else if(schema==='v2') {delete obj.mcp.servers;if(Object.keys(obj.mcp).length===0) delete obj.mcp;}
   else delete obj.mcp;
  }
 return {text:JSON.stringify(obj,null,2)+'\n',hash:remove?null:hash(JSON.stringify(target[name]))};
}

