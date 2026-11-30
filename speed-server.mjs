// Bounded, same-origin speed measurements. AGPL-3.0-only.
import {randomBytes} from 'node:crypto';
const clients=new Map();let globalWindow={until:0,bytes:0};
export async function handleSpeed(req,res,url,client){
  const reply=(status,message)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify({error:message}));};
  const download=url.pathname==='/api/speed/download',upload=url.pathname==='/api/speed/upload';
  if(!download&&!upload){reply(404,'接口不存在');return;}
  if(download&&req.method!=='GET'||upload&&req.method!=='POST'){reply(405,'不支持的测速请求方法');return;}
  // Fetch Metadata blocks cross-site browser clients from consuming this host's bandwidth.
  if(req.headers['sec-fetch-site']==='cross-site'){reply(403,'仅供本站发起测速');return;}
  const amount=download?url.searchParams.get('bytes'):req.headers['content-length'];
  if(!/^(0|[1-9][0-9]{0,7})$/.test(amount||'')){reply(400,'缺少有效数据长度');return;}
  const bytes=Number(amount),maximum=download?8000000:2000000;
  if(bytes>maximum){reply(413,'超过单次测速数据限制');return;}
  const now=Date.now();for(const [id,value]of clients)if(value.until<now)clients.delete(id);
  if(globalWindow.until<now)globalWindow={until:now+60000,bytes:0};
  const entry=clients.get(client)||{until:now+60000,bytes:0,count:0};
  if(clients.size>=1000&&!clients.has(client)||entry.count>=30||entry.bytes+bytes>50000000||globalWindow.bytes+bytes>200000000){res.setHeader('Retry-After','60');reply(429,'测速额度暂时用尽，请一分钟后重试');return;}
  entry.count++;entry.bytes+=bytes;globalWindow.bytes+=bytes;clients.set(client,entry);
  if(download){res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':bytes,'Content-Encoding':'identity'});res.end(randomBytes(bytes));return;}
  const timeout=setTimeout(()=>req.destroy(),15000);let received=0;
  try{
    for await(const chunk of req){received+=chunk.length;if(received>maximum){req.destroy();return;}}
    if(received!==bytes){reply(400,'上传长度不匹配');return;}
    res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({received}));
  }catch{if(!res.destroyed)res.destroy();}finally{clearTimeout(timeout);}
}
