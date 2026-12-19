// Isolated static preview for empty and unavailable states. No production configuration.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
const files={'/index.html':'text/html','/app.js':'text/javascript','/styles.css':'text/css','/favicon.svg':'image/svg+xml','/legal.html':'text/html'};
for(const [port,app] of [[8941,'public-portal'],[8942,'admin-hq'],[8943,'public-portal']]){
  const server=createServer(async(req,res)=>{
    const path=new URL(req.url,'http://localhost').pathname;
    res.setHeader('Content-Security-Policy',"default-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'");
    if(path==='/config.js')return res.writeHead(200,{'content-type':'text/javascript'}).end('window.HITL_CONFIG={API_BASE:""};');
    if(path==='/api/deals' && port===8941)return res.writeHead(200,{'content-type':'application/json'}).end('{"deals":[]}');
    const file=path==='/'?'/index.html':path;
    if(!Object.hasOwn(files,file)) return res.writeHead(404).end();
    try {
      const data=await readFile(new URL('../apps/'+app+'/dist'+file,import.meta.url));
      res.writeHead(200,{'content-type':files[file]+'; charset=utf-8'}).end(data);
    } catch {res.writeHead(404).end();}
  }).listen(port,'127.0.0.1',()=>console.log('http://127.0.0.1:'+port+'/'));
  setTimeout(()=>server.close(),240000).unref();
}
