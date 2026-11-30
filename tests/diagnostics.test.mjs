import test from 'node:test';
import assert from 'node:assert/strict';
import {safeTarget,sanitizeTargets,probeWebsite,parseRemoteAddress,parseCandidate,probeSTUN,runSpeedTest,speedMbps} from '../public/lib/diagnostics.js';
import {normalizeQuality,qualityDisplay,globePoint} from '../public/lib/quality.js';
import {normalizeGeo,createServer} from '../server.mjs';

test('custom target validation, hostname dedupe and list cap',()=>{
  for(const url of ['http://example.com','https://localhost','https://127.0.0.1','https://[::1]','https://a:b@example.com','https://example.com:444','javascript:alert(1)','https://0x7f000001','https://router.local'])assert.equal(safeTarget(url),null,url);
  assert.equal(safeTarget('https://example.com/a#b'),'https://example.com/a');
  assert.equal(sanitizeTargets([{name:'one',url:'https://example.com/a'},{name:'two',url:'https://example.com/b'}]).length,1);
  assert.equal(sanitizeTargets(Array.from({length:100},(_,i)=>({name:`test${i}`,url:`https://t${i}.example.com/` }))).length,60);
});
test('connectivity accepts opaque response and does not invent measurements on failure',async()=>{
  let clock=0;const result=await probeWebsite('https://example.com/',{clock:()=>clock+=25,fetcher:async(url,init)=>{assert.equal(init.mode,'no-cors');assert.equal(init.credentials,'omit');return {type:'opaque',status:0};}});
  assert.deepEqual(result,{status:'ok',ms:25});
  assert.deepEqual(await probeWebsite('https://example.com/',{fetcher:async()=>{throw new TypeError('network');}}),{status:'error',ms:null});
});
test('DNS parser preserves IPv6 and rejects local or malformed answers',()=>{
  assert.equal(parseRemoteAddress('udp:2607:f8b0:4004:1001::129:41321'),'2607:f8b0:4004:1001::129');
  assert.equal(parseRemoteAddress('udp:8.8.8.8:1234'),'8.8.8.8');
  assert.equal(parseRemoteAddress('udp:192.168.0.1:1234'),null);assert.equal(parseRemoteAddress('bad'),null);
});
test('WebRTC distinguishes host-only ICE from successful STUN and always closes',async()=>{
  let closed=0;
  class FakePeer{
    createDataChannel(){} async createOffer(){return {sdp:'offer'};}
    async setLocalDescription(){this.onicecandidate({candidate:{candidate:'candidate:1 1 udp 1 192.168.1.1 99 typ host'}});this.onicecandidate({candidate:null});}
    close(){closed++;}
  }
  const result=await probeSTUN({id:'test',host:'example.com'},{Peer:FakePeer});assert.equal(result.ip,null);assert.equal(result.status,'empty');assert.equal(result.addresses[0].type,'host');assert.equal(closed,1);
  assert.equal(parseCandidate({candidate:'candidate:1 1 udp 1 8.8.8.8 99 typ srflx raddr 0.0.0.0 rport 0'}).address,'8.8.8.8');
});
test('missing reputation flags remain unknown and never become a 100 score',()=>{
  const missing=normalizeQuality({company:'ISP'});assert.equal(missing.score,null);assert.equal(missing.flags.isNative,null);assert.equal(missing.flags.isAbuser,null);
  const full=normalizeQuality({is_datacenter:true,is_proxy:false,is_vpn:false,is_tor:false,is_abuser:false});assert.equal(full.score,null);assert.match(full.method,/不计算质量分/);assert.equal(full.flags.isNative,null);
  const advanced=normalizeQuality({advancedData:{score:75,operatorType:'Business',tags:{isNative:false},dimensions:{reputation:{level:'none'}}}},'IPCheck.ing');assert.equal(advanced.score,75);assert.equal(advanced.flags.isNative,false);assert.equal(advanced.abuse,'未检测到');
  assert.equal(normalizeQuality({advancedData:'quota_exceeded'},'IPCheck.ing'),null);
});
test('geo handles anonymous/nested coordinates and globe projects hemispheres',()=>{
  const a=normalizeGeo({lat:0,lon:0,country:'Test'},'IPAPI.is');assert.equal(a.latitude,0);assert.equal(a.longitude,0);
  const b=normalizeGeo({location:{latitude:-33,longitude:151}},'IPAPI.is');assert.equal(b.longitude,151);
  assert.equal(normalizeGeo({latitude:999,longitude:'34'},'IP.sb').latitude,null);
  assert.deepEqual(globePoint(0,0),{x:170,y:111,visible:true});assert.ok(globePoint(45,45).x>170);assert.ok(globePoint(45,45).y<111);assert.equal(globePoint(180,0).visible,false);assert.equal(globePoint(null,0),null);
});

test('risk display hides absent attributes while retaining explicit negative results',()=>{
  const partial=qualityDisplay(normalizeQuality({is_proxy:false,is_vpn:true}));
  assert.deepEqual(partial.fields,[['代理','未检测到'],['VPN','检测到']]);
  assert.deepEqual(partial.attributes,[['代理','否'],['VPN','是']]);
  assert.deepEqual(qualityDisplay(null),{fields:[],attributes:[]});
  const full=qualityDisplay(normalizeQuality({is_proxy:false,is_vpn:false,is_tor:false}));
  assert.deepEqual(full.fields,[['代理','未检测到'],['VPN','未检测到'],['Tor','未检测到']]);
});
test('speed measurement consumes response bytes, uses bounded payloads and handles cancellation',async()=>{
  const updates=[],calls=[];let now=0;
  const controller=new AbortController();const result=await runSpeedTest({target:'server',signal:controller.signal,onUpdate:value=>updates.push(value),clock:()=>now+=100,fetcher:async(url,init)=>{calls.push({url,init});const bytes=init.method==='POST'?0:Number(new URL(url,'https://test/').searchParams.get('bytes'));return new Response(new Uint8Array(bytes));}});
  assert.equal(result.status,'complete');assert.equal(result.bytes,16250000);assert.equal(calls.length,11);assert.equal(result.progress,100);assert.ok(result.download>0);assert.equal(speedMbps(1000000,1000),8);
  controller.abort();const cancelled=await runSpeedTest({signal:controller.signal,onUpdate:()=>{},fetcher:async()=>{throw new DOMException('cancel','AbortError');}});assert.equal(cancelled.status,'cancelled');assert.equal(cancelled.download,null);
});
test('same-origin speed API rejects oversize and cross-site requests; transfers exact bytes',async t=>{
  const server=createServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base=`http://127.0.0.1:${server.address().port}`;
  assert.equal((await fetch(base+'/api/speed/download?bytes=8000001')).status,413);
  assert.equal((await fetch(base+'/api/speed/download?bytes=1',{headers:{'sec-fetch-site':'cross-site'}})).status,403);
  const response=await fetch(base+'/api/speed/download?bytes=1000');assert.equal((await response.arrayBuffer()).byteLength,1000);assert.equal(response.headers.get('cache-control'),'no-store');
  const upload=await fetch(base+'/api/speed/upload',{method:'POST',body:new Uint8Array(1234)});assert.equal((await upload.json()).received,1234);
});

test('slow links stop growing payloads and still measure both download and upload',async()=>{
  let now=0;const calls=[];
  const result=await runSpeedTest({signal:new AbortController().signal,onUpdate:()=>{},clock:()=>now+=2000,fetcher:async(url,init)=>{calls.push(url);return new Response(new Uint8Array(init.method==='POST'?0:Number(new URL(url).searchParams.get('bytes'))));}});
  assert.equal(result.status,'complete');assert.equal(result.progress,100);assert.equal(result.bytes,1250000);assert.equal(calls.length,7);assert.ok(result.download>0);assert.ok(result.upload>0);assert.ok(!calls.some(url=>url.includes('bytes=8000000')));
});
