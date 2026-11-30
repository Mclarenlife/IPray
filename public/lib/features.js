// IPRay diagnostics UI, AGPL-3.0-only, 2026-11-30.
import { DEFAULT_LIST_MEMBERS, IMPORT_LISTS, SYSTEM_IMPORT_LIST } from '../data/connectivity-import-lists.js';
import { sanitizeTargets, safeTarget, STUN_SERVERS, probeSTUN, DNS_PROVIDERS, probeDNS, runSpeedWithFallback } from './diagnostics.js';
import {connectivitySettings,restoreHistory,appendSample,sampleRounds,HISTORY_LIMIT} from './connectivity.js';
import {requestId} from './compat.js';
import { FLAG_LABELS, globePoint } from './quality.js';
import { readResponse } from './network.js';

const $ = id => document.getElementById(id);
const el = (tag,cls,text) => { const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n; };
const set = (id,text) => { $(id).textContent=text??'—'; };
const btn = (label,action,cls='button quiet') => {const b=el('button',cls,label);b.type='button';b.addEventListener('click',action);return b;};
const row = (label,value) => {const n=el('div');n.append(el('dt','',label),el('dd','',value??'未提供'));return n;};
const builtins = new Set([...DEFAULT_LIST_MEMBERS,...IMPORT_LISTS.flatMap(l=>l.members)].map(m=>m.id));

export function initFeatures({ getState, displayIP, toast, openDialog }) {
  let targets=sanitizeTargets(DEFAULT_LIST_MEMBERS), websiteBusy=false, siteController=null;
  let siteResults=new Map(), rtcResults=[], dnsResults=[], rtcBusy=false, dnsBusy=false, speed=null, speedController=null;
  let siteSettings=connectivitySettings(),activeRun=null,activeTargets=new Set(),finishedRound=0;
  const geoCache=new Map();
  let labels={}, land=null, currentGeo=null;
  try { const stored=localStorage.getItem('ipray.sites');if(stored!==null)targets=sanitizeTargets(JSON.parse(stored)); } catch {}
  try {siteSettings=connectivitySettings(JSON.parse(localStorage.getItem('ipray.connectivity.settings')||'{}'));if(siteSettings.retain)siteResults=restoreHistory(JSON.parse(localStorage.getItem('ipray.connectivity.history')||'[]'),targets);}catch{}
  function saveHistory(){try{localStorage.setItem('ipray.connectivity.settings',JSON.stringify(siteSettings));if(siteSettings.retain)localStorage.setItem('ipray.connectivity.history',JSON.stringify([...siteResults].filter(([url])=>targets.some(t=>t.url===url))));else localStorage.removeItem('ipray.connectivity.history');}catch{set('sites-progress','浏览器存储不可用，历史仅保留在当前页面');}}
  window.addEventListener('pagehide',()=>{saveHistory();siteController?.abort();speedController?.abort();});
  readResponse('./data/list-labels.json').then(data=>labels=data).catch(()=>{});
  readResponse('./data/land.geojson').then(data=>{land=data;drawGlobe();}).catch(()=>set('map-label','地图资源暂不可用'));
  const save = () => {try {localStorage.setItem('ipray.sites',JSON.stringify(targets));}catch{toast('列表仅保存在当前页面，浏览器存储不可用');}};
  const icon = target => {
    const node=el('span','website-icon',target.name.slice(0,1));
    if(builtins.has(target.id)){const img=el('img');img.src=`./favicons/${target.id}.png`;img.alt='';img.width=24;img.height=24;img.addEventListener('error',()=>img.remove(),{once:true});node.textContent='';node.append(img);}
    return node;
  };
  function renderSites() {
    const grid=$('site-grid');grid.replaceChildren();
    for(const target of targets){
      const samples=siteResults.get(target.url)||[], last=samples.at(-1);
      const running=websiteBusy&&activeTargets.has(target.url);
      const run=running?activeRun:last?.run;
      const current=samples.filter(s=>s.run===run),good=current.filter(s=>s.status==='ok');
      const card=el('article','card website-card');const heading=el('div','website-heading');heading.append(icon(target),el('h3','',target.name));
      const remove=btn('×',()=>{targets=targets.filter(t=>t.url!==target.url);save();renderSites();},'remove-site');remove.setAttribute('aria-label',`移除 ${target.name}`);remove.disabled=websiteBusy;heading.append(remove);
      const body=el('div','website-status');const status=good.length?'已响应':current.at(-1)?({timeout:'请求超时',error:'未响应',cancelled:'已取消'})[current.at(-1).status]:(running?'检测中':'等待检测');
      body.append(el('span',good.length?'ok-text':last?'warn-text':'muted',status),el('strong','',good.length?`${Math.min(...good.map(s=>s.ms))} ms`:'—'));
      const bars=el('div','website-bars');bars.setAttribute('role','img');bars.setAttribute('aria-label',`${samples.length} 个历史样本，最近一轮组 ${good.length} 次响应`);
      const max=Math.max(100,...samples.filter(s=>s.status==='ok').map(s=>s.ms));for(const sample of samples){const bar=el('i',(sample.status==='ok'?'ok':'failed')+(sample.run!==run?' past':''));bar.style.height=`${sample.ms?Math.max(4,Math.min(25,sample.ms/max*25)):4}px`;bar.title=`${new Date(sample.at).toLocaleString('zh-CN')} · 第 ${sample.round} 次 · ${sample.ms?sample.ms+' ms':({error:'未响应',timeout:'超时',cancelled:'已停止'})[sample.status]}`;bars.append(bar);}
      if(running)for(let i=current.length;i<siteSettings.rounds;i++){const placeholder=el('i','pending');placeholder.title=`本轮第 ${i+1} 次待采样`;bars.append(placeholder);}
      const caption=el('p','sample-caption',`${running?'本轮':'最近一轮组'} ${current.length}${running?` / ${siteSettings.rounds}`:''} 次 · 历史 ${samples.length} 次`);
      const foot=el('div','website-foot');foot.append(el('small','',new URL(target.url).hostname));const history=btn('历史',()=>showSiteHistory(target),'text-button');history.disabled=!samples.length;foot.append(history);const retry=btn('重测',()=>checkSites([target]),'text-button');retry.disabled=websiteBusy;foot.append(retry);
      card.append(heading,body,bars,caption,foot);grid.append(card);bars.scrollLeft=bars.scrollWidth;
    }
    const add=btn('+ 添加测试',showSiteManager,'add-site');add.disabled=websiteBusy;grid.append(add);
    $('manage-sites').disabled=websiteBusy;
    $('site-rounds').disabled=websiteBusy;$('site-interval').disabled=websiteBusy;$('site-retain').disabled=websiteBusy;$('clear-sites-history').disabled=websiteBusy||![...siteResults.values()].some(s=>s.length);
  }
  function showSiteHistory(target){
    const box=el('div','sample-history');box.append(el('p','',`${target.name} · 最近 ${HISTORY_LIMIT} 次采样；每格是一条真实请求结果。`));
    const table=el('table'),head=el('tr');for(const label of ['时间','轮次','结果'])head.append(el('th','',label));table.append(head);
    for(const sample of [...(siteResults.get(target.url)||[])].reverse()){const tr=el('tr');tr.append(el('td','',new Date(sample.at).toLocaleString('zh-CN')),el('td','',String(sample.round)),el('td',sample.ms?'ok-text':'warn-text',sample.ms?`${sample.ms} ms`:({error:'未响应',timeout:'超时',cancelled:'已停止'})[sample.status]));table.append(tr);}
    box.append(table);openDialog(`${target.name} 采样历史`,box);
  }
  async function checkSites(list=targets) {
    if(websiteBusy)return;
    if(!readSiteSettings())return;
    if(!list.length){toast('请先添加测试网站');return;}
    websiteBusy=true;siteController=new AbortController();$('check-sites').textContent='停止检测';
    activeRun=requestId();activeTargets=new Set(list.map(t=>t.url));finishedRound=0;
    if(!siteSettings.retain)for(const item of list)siteResults.set(item.url,[]);
    set('sites-progress',`正在采样 0 / ${siteSettings.rounds} 轮`);renderSites();
    try {
      await sampleRounds(list,{...siteSettings,run:activeRun,signal:siteController.signal,onSample:(target,sample)=>{appendSample(siteResults,target.url,sample);renderSites();},onRound:round=>{finishedRound=round;set('sites-progress',`已采样 ${round} / ${siteSettings.rounds} 轮`);saveHistory();}});
    } finally {const stopped=siteController.signal.aborted;websiteBusy=false;siteController=null;$('check-sites').textContent='重新检测';saveHistory();set('sites-progress',`${stopped?'已停止':'检测完成'} · ${finishedRound} / ${siteSettings.rounds} 轮 · ${siteSettings.retain?'历史已保留':'不保留历史'}`);renderSites();}
  }
  function showSiteManager() {
    const box=el('div','site-manager'), tabs=el('div','manager-tabs'), content=el('div','manager-content');
    const modes=['导入列表','添加自定义','当前列表'];
    function select(index){
      for(const [i,b] of [...tabs.children].entries()){b.setAttribute('aria-pressed',String(i===index));}
      content.replaceChildren();
      if(index===0){
        const packs=el('div','import-grid');
        for(const list of [...IMPORT_LISTS,SYSTEM_IMPORT_LIST]){
          const item=el('div','import-pack');const name=el('div');name.append(el('strong','',`${list.emoji} ${labels[list.id]||list.id}`),el('small','',`${list.members.length} 个网站`));
          const add=btn('添加',()=>{const before=targets.length;targets=sanitizeTargets([...targets,...list.members]);save();renderSites();status.textContent=`已添加 ${targets.length-before} 个网站，当前 ${targets.length} / 60；重复域名自动跳过。`;});
          add.setAttribute('aria-label',`导入${labels[list.id]||list.id}`);item.append(name,add);packs.append(item);
        }
        const status=el('p','manager-status',`当前 ${targets.length} / 60 个网站`);status.setAttribute('role','status');content.append(packs,status);
      }else if(index===1){
        const form=el('form','custom-site-form'), name=el('input'),url=el('input'),error=el('p','warn-text');
        name.id='custom-site-name';name.required=true;name.maxLength=50;name.placeholder='例如：维基百科';url.id='custom-site-url';url.type='url';url.required=true;url.placeholder='https://www.wikipedia.org/favicon.ico';
        const nameLabel=el('label','','网站名称');nameLabel.htmlFor=name.id;const urlLabel=el('label','','测试 URL（HTTPS）');urlLabel.htmlFor=url.id;
        const submit=el('button','button primary','添加网站');submit.type='submit';error.setAttribute('role','status');
        form.append(nameLabel,name,urlLabel,url,el('p','fine-print','推荐使用体积较小的 favicon 或静态资源。请求由你的浏览器发起，仅支持公网 HTTPS 地址。'),submit,error);
        form.addEventListener('submit',event=>{event.preventDefault();const value=safeTarget(url.value.trim());if(!value){error.textContent='请输入不含账号、密码或自定义端口的公网 HTTPS URL';return;}if(targets.length>=60){error.textContent='最多添加 60 个网站，请先移除部分网站';return;}if(!name.value.trim()){error.textContent='请输入网站名称';return;}const before=targets.length;targets=sanitizeTargets([...targets,{id:`custom-${Date.now()}`,name:name.value.trim(),url:value}]);save();renderSites();error.textContent=targets.length>before?'已添加，可关闭窗口后开始检测':'该域名已在列表中';});content.append(form);
      }else{
        const count=el('p','',`当前 ${targets.length} / 60 个网站`);content.append(count);
        for(const target of targets){const line=el('div','managed-site');line.append(el('span','',target.name),btn('移除',()=>{targets=targets.filter(t=>t.url!==target.url);save();renderSites();select(2);}));content.append(line);}
        content.append(btn('恢复系统预设',()=>{targets=sanitizeTargets(DEFAULT_LIST_MEMBERS);save();renderSites();select(2);}));
      }
    }
    modes.forEach((mode,i)=>tabs.append(btn(mode,()=>select(i))));box.append(tabs,content);select(0);openDialog('添加 / 导入测试',box);
  }
  $('manage-sites').addEventListener('click',showSiteManager);
  $('check-sites').addEventListener('click',()=>websiteBusy?siteController.abort():checkSites());
  $('site-rounds').value=siteSettings.rounds;$('site-interval').value=siteSettings.interval;$('site-retain').checked=siteSettings.retain;
  function readSiteSettings(){
    if(!$('site-rounds').checkValidity()){$('site-rounds').reportValidity();return false;}
    siteSettings=connectivitySettings({rounds:$('site-rounds').value,interval:$('site-interval').value,retain:$('site-retain').checked});saveHistory();set('sites-progress',`设置已保存 · 下次 ${siteSettings.rounds} 轮 · ${siteSettings.retain?'每站保留最近 100 次':'下次检测替换旧数据'}`);
    return true;
  }
  for(const id of ['site-rounds','site-interval','site-retain'])$(id).addEventListener('change',readSiteSettings);
  $('clear-sites-history').addEventListener('click',()=>{siteResults.clear();saveHistory();renderSites();set('sites-progress','采样历史已清空');});
  renderSites();
  // Automatically run small reachability checks, never bandwidth or leak tests.
  setTimeout(()=>checkSites(),100);

  async function geo(ip){
    const state=getState();if(ip===(state.ipv4||state.ipv6)&&state.geo)return state.geo;
    if(!geoCache.has(ip))geoCache.set(ip,readResponse(`./api/geo?ip=${encodeURIComponent(ip)}`,{timeoutMs:21000}).catch(()=>null));
    return geoCache.get(ip);
  }
  function renderPrivacy(){
    const state=getState(),known=[state.ipv4,state.ipv6,...state.results.map(r=>r.ip)].filter(Boolean);
    for(const [id,servers,results,isRTC] of [['rtc-grid',STUN_SERVERS,rtcResults,true],['dns-grid',DNS_PROVIDERS,dnsResults,false]]){
      const grid=$(id);grid.replaceChildren();
      for(const server of servers){const result=results.find(r=>r.id===server.id),card=el('article','card leak-card');
        const head=el('div','card-heading');head.append(el('h3','',isRTC?'WebRTC 连接':'DNS 出口检测'),el('span','tag',server.name));card.append(head,el('p','leak-host',server.host||server.name));
        card.append(el('div',`leak-ip ${result?.ip?'ok-text':''}`,result?.ip?displayIP(result.ip):result?.status==='pending'?'检测中…':result?.error||({empty:'未取得公网候选地址',unavailable:'WebRTC 不可用'})[result?.status]||'尚未检测'));
        const list=el('dl','leak-details');if(isRTC)list.append(row('NAT',result?.ip?'已取得映射候选 · 类型未确定':'无法确定'));
        list.append(row('网络',result?.geo?.isp||(result?.ip?'地理信息未提供':'—')),row(isRTC?'地区':'出口地区',result?.geo?[result.geo.city,result.geo.country].filter(Boolean).join(' · '):'—'));
        card.append(list);
        if(result?.ip){const matches=known.includes(result.ip);let note=isRTC?(known.length?matches?'与已知公网出口一致':'与已知公网出口不同，请核对代理设置':'尚无公网出口可供比对'):'公共 DNS 可能使用不同于代理的网络';
          if(!isRTC&&result.geo?.countryCode&&state.geo?.countryCode)note=result.geo.countryCode===state.geo.countryCode?'DNS 与 IP 出口国家一致':'DNS 与 IP 出口国家不同，请核对预期线路';
          card.append(el('p','leak-note',note));
        }
        if(isRTC&&result?.logs){const details=el('details','sdp-details');details.append(el('summary','',`SDP / ICE 日志（${result.logs.length}）`),el('pre','',state.hidden?'地址隐藏期间不展示原始日志':result.logs.join('\n')));card.append(details);}
        grid.append(card);
      }
    }
  }
  $('run-webrtc').addEventListener('click',async()=>{
    if(rtcBusy)return;rtcBusy=true;$('run-webrtc').disabled=true;rtcResults=STUN_SERVERS.map(s=>({...s,status:'pending'}));renderPrivacy();
    try {await Promise.all(STUN_SERVERS.map(async server=>{const result=await probeSTUN(server);rtcResults=rtcResults.map(r=>r.id===server.id?result:r);renderPrivacy();if(result.ip)result.geo=await geo(result.ip);renderPrivacy();}));}
    finally{rtcBusy=false;$('run-webrtc').disabled=false;$('run-webrtc').textContent='重新检测 WebRTC';}
  });
  $('run-dns').addEventListener('click',async()=>{
    if(dnsBusy)return;dnsBusy=true;$('run-dns').disabled=true;dnsResults=DNS_PROVIDERS.map(s=>({id:s.id,name:s.name,status:'pending'}));renderPrivacy();
    try {await Promise.all(DNS_PROVIDERS.map(async server=>{const result=await probeDNS(server);dnsResults=dnsResults.map(r=>r.id===server.id?result:r);renderPrivacy();if(result.ip)result.geo=await geo(result.ip);renderPrivacy();}));}
    finally{dnsBusy=false;$('run-dns').disabled=false;$('run-dns').textContent='重新检测 DNS';}
  });renderPrivacy();

  function renderSpeed(value){speed=value;for(const key of ['download','upload','latency','jitter'])set(`speed-${key}`,typeof value[key]==='number'?value[key].toFixed(1):'—');
    $('speed-progress').value=value.progress;
    const stage={latency:'延迟采样',download:'下载测速',upload:'上传测速'}[value.phase];
    const node=value.target==='server'?'本站服务器':'Cloudflare';
    set('speed-status',`${value.status==='complete'?'测速完成':value.error||stage} · ${node}${value.fallbackFrom?'（Cloudflare 不可用，已自动切换）':''} · 已完成 ${(value.bytes/1e6).toFixed(2)} MB`);
  }
  $('start-speed').addEventListener('click',async()=>{if(speedController)return;speedController=new AbortController();$('start-speed').disabled=true;$('stop-speed').disabled=false;$('speed-target').disabled=true;
    try{await runSpeedWithFallback({signal:speedController.signal,onUpdate:renderSpeed,target:$('speed-target').value});}
    finally{speedController=null;$('start-speed').disabled=false;$('start-speed').textContent='重新测速';$('stop-speed').disabled=true;$('speed-target').disabled=false;}
  });
  $('stop-speed').addEventListener('click',()=>speedController?.abort());

  function drawGlobe(){
    const lon=currentGeo?.longitude,lat=currentGeo?.latitude;
    const valid=typeof lon==='number'&&typeof lat==='number';const center=valid&&Math.abs(lon)>80?Math.round(lon/90)*90:0;
    const makePath=(points,cls)=>{let path='',drawing=false;for(const [x,y] of points){const p=globePoint(x,y,center);if(!p?.visible){drawing=false;continue;}path+=`${drawing?'L':'M'}${p.x.toFixed(2)},${p.y.toFixed(2)} `;drawing=true;}if(!path)return null;const n=document.createElementNS('http://www.w3.org/2000/svg','path');n.setAttribute('d',path);n.setAttribute('class',cls);return n;};
    $('globe-grid').replaceChildren();$('globe-land').replaceChildren();
    for(let lng=-180;lng<180;lng+=30){const n=makePath(Array.from({length:91},(_,i)=>[lng,-90+i*2]),'globe-grid-line');if(n)$('globe-grid').append(n);}
    for(let latitude=-60;latitude<=60;latitude+=30){const n=makePath(Array.from({length:181},(_,i)=>[-180+i*2,latitude]),'globe-grid-line');if(n)$('globe-grid').append(n);}
    if(land)for(const feature of land.features){const polygons=feature.geometry.type==='Polygon'?[feature.geometry.coordinates]:feature.geometry.coordinates;for(const polygon of polygons)for(const ring of polygon){const n=makePath(ring,'globe-land-line');if(n)$('globe-land').append(n);}}
    const marker=$('globe-marker');marker.toggleAttribute('hidden',!valid);marker.style.display=valid?'':'none';
    if(valid){const p=globePoint(lon,lat,center);marker.setAttribute('transform',`translate(${p.x.toFixed(2)} ${p.y.toFixed(2)})`);set('map-label',`${Math.abs(lat).toFixed(2)}°${lat>=0?'N':'S'} · ${Math.abs(lon).toFixed(2)}°${lon>=0?'E':'W'}`);$('geo-globe').setAttribute('aria-label',`IP 近似位置：纬度 ${lat}，经度 ${lon}`);}
    else {set('map-label','无坐标数据 · 不显示标点');$('geo-globe').setAttribute('aria-label','未提供 IP 坐标');}
  }
  function renderGeo(data){
    currentGeo=data;drawGlobe();const quality=data?.quality;
    set('quality-provider',quality?.provider||data?.provider||'等待数据');set('quality-type',quality?.type||'未提供');
    set('quality-native',quality?.flags?.isNative===true?'原生':quality?.flags?.isNative===false?'非原生':'未提供');
    const anonymous=['isProxy','isVPN','isTor','isRelay','isResidentialProxy'];
    const found=anonymous.filter(k=>quality?.flags?.[k]===true).map(k=>FLAG_LABELS[k]);
    set('quality-anonymity',found.length?found.join('、'):anonymous.every(k=>quality?.flags?.[k]===false)?'未检测到':'数据不完整');
    set('quality-abuse',quality?.abuse||(quality?.flags?.isAbuser===true?'有滥用记录':quality?.flags?.isAbuser===false?'未检测到':'未提供'));
    const hasScore=typeof quality?.score==='number';set('quality-score',hasScore?quality.score:'—');$('quality-progress').value=hasScore?quality.score:0;
    set('quality-score-label',hasScore?(quality.provider==='IPCheck.ing'?'IPCheck.ing 综合评分':'IPRay 参考分 · 查看规则'):'数据源未提供');
    set('quality-explanation',quality?.method||'当前数据源未提供 IP 风险画像。不会将缺失字段视为安全，也不会根据 ASN 注册国家推断原生性。');
    $('quality-flags').replaceChildren(...Object.entries(FLAG_LABELS).map(([key,label])=>row(label,quality?.flags?.[key]===true?'是':quality?.flags?.[key]===false?'否':'未提供')));
    renderPrivacy();
  }
  function exportData(){const hidden=getState().hidden;return {connectivitySettings:siteSettings,connectivity:targets.map(t=>({name:t.name,url:t.url,samples:siteResults.get(t.url)||[]})),speed,
    webrtc:rtcResults.map(r=>({...r,ip:displayIP(r.ip),addresses:r.addresses?.map(a=>({...a,address:displayIP(a.address)})),logs:hidden?['日志已隐藏']:r.logs})),dns:dnsResults.map(r=>({...r,ip:displayIP(r.ip)}))};}
  return {renderGeo,renderPrivacy,exportData};
}
