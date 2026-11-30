// Multi-round sampling follows MyIP's default 10 rounds with a 500 ms interval.
import {probeWebsite,safeTarget} from './diagnostics.js';
import {pause,requestId} from './compat.js';
export const HISTORY_LIMIT=100;
export function connectivitySettings(value={}) {
  if(!value||typeof value!=='object')value={};
  return {rounds:Number.isInteger(Number(value.rounds))&&Number(value.rounds)>=1&&Number(value.rounds)<=60?Number(value.rounds):10,
    interval:[500,1000,2000,5000].includes(Number(value.interval))?Number(value.interval):500,
    retain:value.retain!==false};
}
export function restoreHistory(value,targets) {
  const allowed=new Set(targets.map(t=>t.url));const map=new Map();
  if(!Array.isArray(value))return map;
  for(const entry of value.slice(0,60)){
    if(!Array.isArray(entry)||!allowed.has(entry[0])||!safeTarget(entry[0])||!Array.isArray(entry[1]))continue;
    const samples=entry[1].filter(s=>s&&['ok','error','timeout','cancelled'].includes(s.status)&&
      (s.status==='ok'?typeof s.ms==='number'&&Number.isFinite(s.ms)&&s.ms>0&&s.ms<=60000:s.ms===null)&&
      typeof s.at==='string'&&Number.isFinite(Date.parse(s.at))&&typeof s.run==='string'&&/^[a-z0-9]{1,60}$/.test(s.run)&&Number.isInteger(s.round)&&s.round>=1&&s.round<=60)
      .slice(-HISTORY_LIMIT).map(({status,ms,at,run,round})=>({status,ms,at,run,round}));
    map.set(entry[0],samples);
  }
  return map;
}
export function appendSample(map,url,sample){map.set(url,[...(map.get(url)||[]),sample].slice(-HISTORY_LIMIT));}
export async function sampleRounds(targets,{rounds=10,interval=500,signal,onSample=()=>{},onRound=()=>{},probe=probeWebsite,wait=pause,run=requestId()}={}){
  const options=connectivitySettings({rounds,interval});
  for(let round=1;round<=options.rounds&&!signal?.aborted;round++){
    const queue=[...targets];
    await Promise.all(Array.from({length:Math.min(4,queue.length)},async()=>{
      while(queue.length&&!signal?.aborted){
        const target=queue.shift();let result;
        try{result=await probe(target.url,{signal});}catch{result={status:signal?.aborted?'cancelled':'error',ms:null};}
        onSample(target,{...result,at:new Date().toISOString(),run,round});
      }
    }));
    onRound(round);
    if(round<options.rounds&&!signal?.aborted)await wait(options.interval,signal);
  }
}
