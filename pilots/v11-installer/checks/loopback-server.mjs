import http from 'node:http';

const server=http.createServer((request,response)=>{
 if(request.headers.authorization!=='Bearer '+process.env.FACTORY_TEST_PASSWORD) {
  response.writeHead(401);response.end();return;
 }
 const chunks=[];
 request.on('data',chunk=>chunks.push(chunk));
 request.on('end',()=>{
  const message=JSON.parse(Buffer.concat(chunks).toString()||'{}');
  response.setHeader('Content-Type','application/json');
  if(message.method==='initialize')
   response.end(JSON.stringify({jsonrpc:'2.0',id:message.id,result:{protocolVersion:'2025-03-26',capabilities:{tools:{}},serverInfo:{name:'factory-loopback-test',version:'1.0.0'}}}));
  else if(message.method==='tools/list')
   response.end(JSON.stringify({jsonrpc:'2.0',id:message.id,result:{tools:[]}}));
  else {response.statusCode=202;response.end();}
 });
});
server.listen(0,'127.0.0.1',()=>console.log(JSON.stringify({address:server.address().address,port:server.address().port})));
process.on('SIGTERM',()=>server.close());
