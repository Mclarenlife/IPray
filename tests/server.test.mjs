import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer, normalizeGeo, clientAddress } from '../server.mjs';

test('only explicitly trusted loopback proxy can supply the rate-limit address',()=>{
  const req={socket:{remoteAddress:'127.0.0.1'},headers:{'x-real-ip':'8.8.8.8'}};
  assert.equal(clientAddress(req,''),'127.0.0.1');
  assert.equal(clientAddress(req,'loopback'),'8.8.8.8');
  assert.equal(clientAddress({...req,socket:{remoteAddress:'9.9.9.9'}},'loopback'),'9.9.9.9');
  assert.equal(clientAddress({...req,headers:{'x-real-ip':'8.8.8.8, 9.9.9.9'}},'loopback'),'127.0.0.1');
});

test('normalizes anonymous and authenticated IPAPI.is without exposing raw addresses or secrets',()=>{
  const anonymous=normalizeGeo({ip:'1.1.1.1',company:'Example ISP',asn:'AS13335 Example',city:'Example City',country:'Example Country',region:'Region',timezone:'UTC',key:'secret'},'IPAPI.is');
  assert.equal(anonymous.isp,'Example ISP');assert.equal(anonymous.asn,'AS13335 Example');assert.equal(anonymous.ip,undefined);assert.equal(anonymous.key,undefined);
  const full=normalizeGeo({company:{name:'Example ISP'},asn:{asn:13335,org:'Example'},location:{country:'Example Country',city:'Example City',state:'Region',timezone:'UTC'}},'IPAPI.is');
  assert.equal(full.country,'Example Country');assert.equal(full.asn,'AS13335 · Example');
  assert.throws(()=>normalizeGeo({error:'quota'},'IPAPI.is'));
});
test('server enforces security headers, rejects local IPs, falls back only to fixed providers',async t=>{
  const requests=[];
  const server=createServer({fetcher:async(url)=>{requests.push(String(url));if(String(url).includes('ipapi.is'))return new Response('{}',{status:429});return new Response(JSON.stringify({ip:'9.9.9.9',country:'Example Country',city:'Example City',isp:'Example Network',asn:19281,timezone:'UTC'}),{status:200});}});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base=`http://127.0.0.1:${server.address().port}`;
  let response=await fetch(base+'/');assert.equal(response.status,200);assert.match(response.headers.get('content-security-policy'),/frame-ancestors 'none'/);assert.equal(response.headers.get('x-content-type-options'),'nosniff');
  for(const ip of ['127.0.0.1','169.254.169.254','::1','https://internal.example']){response=await fetch(base+'/api/geo?ip='+encodeURIComponent(ip));assert.equal(response.status,400);}
  assert.equal(requests.length,0);
  response=await fetch(base+'/api/geo?ip=9.9.9.9');assert.equal(response.status,200);assert.equal((await response.json()).provider,'IP.sb');assert.equal(requests.length,2);assert.ok(requests[0].startsWith('https://api.ipapi.is/'));assert.equal(requests[1],'https://api.ip.sb/geoip/9.9.9.9');
  await fetch(base+'/api/geo?ip=9.9.9.9');assert.equal(requests.length,2,'repeat query is cached');
  response=await fetch(base+'/.env');assert.equal(response.status,403);
  response=await fetch(base+'/%2e%2e%5cserver.mjs');assert.equal(response.status,403);
  response=await fetch(base+'/',{method:'POST'});assert.equal(response.status,405);
  response=await fetch(base+'/missing.js');assert.equal(response.status,404);
});
