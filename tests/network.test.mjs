import test from 'node:test';
import assert from 'node:assert/strict';
import { isValidIP, isUsablePublicIP } from '../public/lib/valid-ip.js';
import { parseTrace } from '../public/lib/parse-trace.js';
import { SOURCES, IPV6_SOURCE, probe, readResponse, compareSources, summarizeSamples, maskIP } from '../public/lib/network.js';

test('IP validation rejects ambiguous, malformed and reserved lookup targets',()=>{
  for(const ip of ['1.1.1.1','8.8.8.8','2606:4700:4700::1111'])assert.equal(isUsablePublicIP(ip),true,ip);
  for(const ip of ['127.0.0.1','10.1.2.3','192.168.1.1','169.254.169.254','100.64.0.1','198.51.100.1','::1','fe80::1','2001:db8::1','3fff::1'])assert.equal(isUsablePublicIP(ip),false,ip);
  for(const ip of ['1.2.3.999','01.2.3.4','https://1.1.1.1','1.1.1.1/x','<script>','2001:::1','1::2::3',null,''])assert.equal(isValidIP(ip),false,String(ip));
});
test('trace parser preserves values with equals and normalizes CRLF',()=>{
  assert.deepEqual(parseTrace('ip=1.1.1.1\r\nloc=US\r\ntest=a=b\ninvalid'),{ip:'1.1.1.1',loc:'US',test:'a=b'});
  assert.deepEqual(parseTrace(null),{});
});
test('source comparison separates IPv4 from IPv6 and needs two successful v4 sources',()=>{
  const ok=ip=>({ip,status:'success'});
  assert.match(compareSources([ok('1.1.1.1'),ok('2606:4700::1111')]),/至少需要/);
  assert.match(compareSources([ok('1.1.1.1'),ok('1.1.1.1')]),/地址一致/);
  assert.match(compareSources([ok('1.1.1.1'),ok('8.8.8.8')]),/不同 IPv4/);
});
test('samples exclude missing/invalid measurements without inventing values',()=>{
  assert.deepEqual(summarizeSamples([]),{count:0,average:null,min:null,max:null});
  assert.deepEqual(summarizeSamples([10,30,null,NaN,-1]),{count:2,average:20,min:10,max:30});
  assert.equal(maskIP('1.1.1.1',true),'•••.•••.•••.•••');assert.equal(maskIP(null,false),'—');
});
test('provider errors are isolated; protocol-mismatched replies are rejected',async t=>{
  t.mock.method(globalThis,'fetch',async()=>new Response(JSON.stringify({ip:'1.1.1.1'}),{status:200}));
  const result=await probe(SOURCES[0]);assert.equal(result.status,'success');assert.equal(result.ip,'1.1.1.1');assert.ok(result.ms>=0);
  const wrong=await probe(IPV6_SOURCE);assert.equal(wrong.status,'error');assert.equal(wrong.ip,null);
});
test('429 errors surface as retryable provider limits',async t=>{
  t.mock.method(globalThis,'fetch',async()=>new Response('{}',{status:429}));
  assert.match((await probe(SOURCES[0])).error,/限流/);
});
test('Cloudflare trace provides a country-only fallback without inventing a city',async t=>{
  t.mock.method(globalThis,'fetch',async()=>new Response('ip=1.1.1.1\r\nloc=US\r\ncolo=LAX\r\n',{status:200}));
  const result=await probe(SOURCES[1]);assert.equal(result.status,'success');assert.equal(result.countryCode,'US');assert.equal(result.city,undefined);
});
test('local API error messages remain actionable in the UI',async t=>{
  t.mock.method(globalThis,'fetch',async()=>new Response(JSON.stringify({error:'地理服务暂不可用或额度已用尽，请稍后重试'}),{status:502}));
  await assert.rejects(readResponse('/api/geo?ip=1.1.1.1'),/地理服务暂不可用/);
});
test('deadline includes stalled response body and aborts its request',async t=>{
  t.mock.method(globalThis,'fetch',async(_url,{signal})=>({ok:true,json:()=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(new DOMException('aborted','AbortError')),{once:true}))}));
  await assert.rejects(readResponse('https://example.com',{timeoutMs:15}),/请求超时/);
});
