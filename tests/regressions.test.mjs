import test from 'node:test';
import assert from 'node:assert/strict';
import {requestId,requestScope} from '../public/lib/compat.js';
import {sampleRounds,connectivitySettings,restoreHistory,appendSample} from '../public/lib/connectivity.js';
import {probeDNS,runSpeedWithFallback} from '../public/lib/diagnostics.js';
import {createIPAPIClient,normalizeGeo} from '../server.mjs';

test('request IDs work without randomUUID or crypto, and remain valid unique DNS labels',()=>{
  for(const crypto of [null,{}, {getRandomValues:bytes=>bytes.fill(1)}]){
    const values=Array.from({length:100},()=>requestId(crypto));assert.equal(new Set(values).size,100);
    for(const value of values)assert.match(value,/^[a-z0-9]{1,63}$/);
  }
});
test('DNS completes with an HTTP-compatible ID generator',async()=>{
  let requested;
  const result=await probeDNS({id:'test',name:'Test',url:label=>`https://${label}.example.com/`,parse:d=>d.ip},{id:()=>requestId(null),reader:async url=>{requested=url;return {ip:'8.8.8.8'};}});
  assert.equal(result.status,'ok');assert.equal(result.ip,'8.8.8.8');assert.ok(requested.startsWith('https://'));
});
test('abort scopes propagate cancellation without AbortSignal.any/timeout',()=>{
  const parent=new AbortController(),scope=requestScope(parent.signal,10000);parent.abort();assert.equal(scope.signal.aborted,true);assert.equal(scope.timedOut,false);scope.close();
});
test('multi-round scheduler covers every website each round and preserves requested order',async()=>{
  const targets=[{url:'https://one.example.com/'},{url:'https://two.example.com/'}],results=[],rounds=[];
  await sampleRounds(targets,{rounds:4,interval:1000,wait:async ms=>assert.equal(ms,1000),probe:async()=>({status:'ok',ms:10}),onSample:(t,s)=>results.push({url:t.url,...s}),onRound:r=>rounds.push(r)});
  assert.equal(results.length,8);assert.deepEqual(rounds,[1,2,3,4]);
  assert.deepEqual(results.map(s=>s.round),[1,1,2,2,3,3,4,4]);assert.equal(new Set(results.map(s=>s.run)).size,1);
  assert.equal(connectivitySettings({rounds:0}).rounds,10);assert.equal(connectivitySettings({rounds:61}).rounds,10);
});
test('stopped sampling does not schedule further rounds or discard historical data',async()=>{
  const controller=new AbortController(),map=new Map(),target={url:'https://one.example.com/'};
  appendSample(map,target.url,{status:'ok',ms:12,at:new Date().toISOString(),run:'old',round:1});
  await sampleRounds([target],{rounds:10,signal:controller.signal,probe:async()=>({status:'ok',ms:20}),onSample:(t,s)=>{appendSample(map,t.url,s);controller.abort();}});
  assert.equal(map.get(target.url).length,2);assert.equal(map.get(target.url)[0].run,'old');
  const restored=restoreHistory(JSON.parse(JSON.stringify([...map])),[target]);assert.deepEqual(restored,map);
  for(let i=0;i<150;i++)appendSample(map,target.url,{status:'ok',ms:10,at:new Date().toISOString(),run:'test',round:1});assert.equal(map.get(target.url).length,100);
  assert.equal(restoreHistory([['https://bad.example.com/',map.get(target.url)]],[target]).size,0);
});
test('automatic speed fallback clears primary measurements and identifies actual node',async()=>{
  const updates=[];let now=0;
  const result=await runSpeedWithFallback({target:'auto',signal:new AbortController().signal,onUpdate:v=>updates.push(v),clock:()=>now+=2000,fetcher:async(url,init)=>{
    if(url.startsWith('https:'))throw new TypeError('CORS');
    return new Response(new Uint8Array(init.method==='POST'?0:Number(new URL(url,'https://test/').searchParams.get('bytes'))));
  }});
  assert.equal(result.status,'complete');assert.equal(result.target,'server');assert.equal(result.fallbackFrom,'cloudflare');assert.equal(result.bytes,1250000);assert.ok(updates.at(-1).upload>0);
});
test('cancellation never starts another speed node',async()=>{
  const controller=new AbortController();let requests=0;
  const result=await runSpeedWithFallback({target:'auto',signal:controller.signal,onUpdate:()=>{},fetcher:async()=>{requests++;controller.abort();throw new DOMException('stopped','AbortError');}});
  assert.equal(result.status,'cancelled');assert.equal(requests,1);
});
test('API key is sent only in POST body and keyed flags normalize without exposing it',async()=>{
  const client=createIPAPIClient(async(url,init)=>{assert.equal(url,'https://api.ipapi.is/');assert.equal(init.method,'POST');assert.deepEqual(JSON.parse(init.body),{q:'1.1.1.1',key:'test-only-key'});return new Response(JSON.stringify({key:'test-only-key',country:'Example',is_datacenter:true,is_vpn:false,is_proxy:false,is_tor:false,is_abuser:false,is_satellite:true,is_crawler:'ExampleBot'}));},'test-only-key');
  const geo=normalizeGeo(await(await client('1.1.1.1')).json(),'IPAPI.is');assert.equal(geo.quality.score,null);assert.equal(geo.quality.flags.isSatellite,true);assert.equal(geo.quality.flags.isCrawler,true);assert.ok(!JSON.stringify(geo).includes('test-only-key'));
});
test('IPAPI rate limits back off instead of repeatedly spending quota or triggering blocks',async()=>{
  let requests=0,now=100000;
  const client=createIPAPIClient(async()=>{requests++;return new Response('{}',{status:429,headers:{'Retry-After':'120'}});},'test-key',()=>now);
  await client('1.1.1.1');assert.equal(await client('8.8.8.8'),null);assert.equal(requests,1);now+=120001;await client('8.8.8.8');assert.equal(requests,2);
});

test('keyed IPAPI transport failures use only its official regional fallback',async()=>{
  const requests=[];
  const client=createIPAPIClient(async(url,init)=>{requests.push(url);assert.equal(JSON.parse(init.body).key,'test-key');if(requests.length===1)throw new TypeError('network');return new Response('{}');},'test-key');
  assert.equal((await client('1.1.1.1')).status,200);assert.deepEqual(requests,['https://api.ipapi.is/','https://sg.ipapi.is/']);
  let calls=0;const denied=createIPAPIClient(async()=>{calls++;return new Response('{}',{status:403});},'test-key');await denied('1.1.1.1');assert.equal(calls,1);
});
