// IPRay dashboard — AGPL-3.0-only. All displayed network data is measured.
import { SOURCES, IPV6_SOURCE, probe, readResponse, compareSources, summarizeSamples, maskIP, collectWebRTC } from './lib/network.js';
import { isValidIP, isValidIPv4, isUsablePublicIP } from './lib/valid-ip.js';
import { hydrateIcons } from './lib/icons.js';
const $ = id => document.getElementById(id);
const state = { busy: false, hidden: false, results: [], ipv4: null, ipv6: null, geo: null, geoError: null, updated: null, samples: [], history: [], rtc: null };
try { const history = JSON.parse(sessionStorage.getItem('ipray.history') || '[]'); state.history = Array.isArray(history) ? history.filter(x => x && typeof x.at === 'string' && (x.ip === null || isValidIP(x.ip))).slice(0, 20) : []; state.hidden = sessionStorage.getItem('ipray.hidden') === 'true'; } catch { /* Storage can be disabled in private browsers. */ }
hydrateIcons();
const set = (id, value) => { $(id).textContent = value ?? '—'; };
const time = value => new Date(value).toLocaleTimeString('zh-CN', { hour12: false });
const displayIP = ip => maskIP(ip, state.hidden);
function element(tag, className, text) { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; return node; }
let toastTimer;
function toast(message) { set('toast', message); $('toast').classList.add('visible'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('visible'), 3600); }
function setBusy(button, busy, text) { button.disabled = busy; button.classList.toggle('busy', busy); if (text) button.textContent = text; }
function openDialog(title, content) { set('dialog-title', title); $('dialog-body').replaceChildren(content); if (!$('info-dialog').open) $('info-dialog').showModal(); }
function showAbout() {
  const content = element('div');
  // Static, developer-owned HTML only. API/user values always use textContent.
  content.innerHTML = '<p><strong>清晰的数据，也需要透明的来源。</strong></p><p>公网 IP 由浏览器直接请求 ipify、Cloudflare 与 IP.sb；它们能看到发起请求的网络出口 IP。地理查询会将待查 IP 交给本站服务端，再请求 IPAPI.is，失败时尝试 IP.sb。第三方服务按各自政策处理请求。</p><p>WebRTC 检查仅在你点击后连接 Google STUN 服务，不申请摄像头或麦克风。地图是示意插画，IP 地理信息不是设备的精确定位。HTTP 响应时间不是 ICMP Ping，也不是带宽测速。</p><p>本站无广告或第三方追踪脚本，不写入 IP 访问日志；地理结果只在服务器内存短暂缓存。最近 20 条检测保存在当前标签页的 sessionStorage，可能随浏览器的会话恢复而保留，可在历史记录中手动清除。隐藏地址后，界面和导出的报告都会遮蔽 IP。</p><p>技术来源：<a href="https://github.com/jason5ng32/MyIP" target="_blank" rel="noopener noreferrer">jason5ng32 / MyIP</a>。IP 校验与 Cloudflare trace 解析沿用上游代码。IPRay 修改与新增内容：2026-11-30。</p><p>本程序依据 <a href="./LICENSE">AGPL-3.0</a> 分发，不提供担保。你可按许可证复制、修改与分发；<a href="./source/ipray-source.tar.gz" download>下载本版本完整源码</a>。</p>';
  openDialog('数据与隐私', content);
}
function geoDetails(geo, ip, error) {
  const box = element('div'); box.append(element('p', '', `查询地址：${displayIP(ip)}`));
  if (error) box.append(element('p', '', error));
  if (geo) {
    const list = element('dl', 'details');
    for (const [label, value] of [['国家 / 地区', geo.country], ['城市', geo.city], ['区域', geo.region], ['运营商', geo.isp], ['自治系统', geo.asn], ['时区', geo.timezone], ['数据来源', geo.provider]]) {
      const row = element('div'); row.append(element('dt', '', label), element('dd', '', value || '未提供')); list.append(row);
    }
    box.append(list);
  }
  box.append(element('p', 'fine-print', '地理数据库可能存在偏差；城市、运营商与出口地址会随代理和路由变化。'));
  return box;
}
function renderSources() {
  const table = $('source-table'); table.replaceChildren();
  for (const source of SOURCES) {
    const result = state.results.find(r => r.id === source.id);
    const row = element('div', 'source-row');
    const label = element('div', 'source-brand'); label.append(element('span', 'source-logo', source.mark), element('span', '', source.name));
    const resultText = result ? result.status === 'success' ? `${result.ms} ms` : result.error : state.busy ? '检测中…' : '尚未检测';
    row.append(label, element('span', 'source-ip', displayIP(result?.ip)), element('span', `source-result ${result?.status || ''}`, resultText)); table.append(row);
  }
  const success = state.results.filter(r => r.status === 'success').length;
  set('source-count', `${success} / ${SOURCES.length} 已响应`);
  set('source-note', compareSources(state.results));
}
function renderIP() {
  set('ipv4', displayIP(state.ipv4));
  $('copy-ip').disabled = !state.ipv4 || state.hidden;
  const source = SOURCES.map(s => state.results.find(r => r.id === s.id && r.ip === state.ipv4 && r.status === 'success')).find(Boolean);
  set('ipv4-caption', state.ipv4 ? '当前浏览器的公网出口' : state.busy ? '正在识别网络出口' : '未获取到 IPv4，请重试');
  set('ipv4-source', source?.name || (state.busy ? '等待响应' : '未获取'));
  if (state.ipv6) { set('ipv6-status', '已连接'); set('ipv6', displayIP(state.ipv6)); set('ipv6-badge', '可用'); set('ipv6-foot', 'IPv6 端点响应成功'); $('v6-protocol').classList.add('active'); }
  else { set('ipv6-status', state.busy ? '检测中' : '未检出'); set('ipv6', state.busy ? '正在查询 IPv6 网络出口' : '未取得 IPv6 地址，可能不可达或受限'); set('ipv6-badge', state.busy ? '检测中' : '未确认'); set('ipv6-foot', '独立 IPv6 端点'); $('v6-protocol').classList.remove('active'); }
}
function renderGeo() {
  const geo = state.geo;
  set('location-title', geo ? geo.city || geo.country || '位置未知' : state.busy ? '正在定位…' : '位置待确认');
  set('location-region', geo ? geo.provider === 'Cloudflare trace' ? '仅国家级信息 · 详细位置服务暂不可用' : [geo.region, geo.country].filter(Boolean).join(' · ') || '服务未提供位置' : state.geoError || '获取出口 IP 后查询');
  set('geo-isp', geo?.isp || '—'); set('geo-asn', geo?.asn || '—'); set('geo-timezone', geo?.timezone || '—'); set('geo-provider', geo?.provider || 'IP GEOLOCATION');
}
function renderCharts() {
  const values = state.samples.map(s => s.ms); const stats = summarizeSamples(values);
  set('latency-value', values.at(-1) ?? '—'); set('latency-count', `${stats.count} 个样本`); set('chart-average', stats.average ?? '—');
  set('latency-caption', state.samples.length ? `最近响应来自 ${state.samples.at(-1).source}` : '浏览器到检测端点的响应时间');
  $('chart-empty').hidden = Boolean(stats.count);
  const mini = $('mini-chart'); mini.replaceChildren(); const max = Math.max(1, ...values);
  values.slice(-30).forEach(ms => { const bar = element('i'); bar.style.height = `${Math.max(8, ms / max * 100)}%`; mini.append(bar); });
  const svg = $('latency-chart'); svg.replaceChildren(); svg.setAttribute('aria-label', stats.count ? `${stats.count} 个 HTTP 响应样本，平均 ${stats.average} 毫秒，最小 ${stats.min}，最大 ${stats.max}` : 'HTTP 响应时间趋势，暂无样本');
  if (!stats.count) return;
  const points = values.map((ms, i) => [values.length === 1 ? 300 : 8 + i / (values.length - 1) * 584, 108 - ms / max * 94]);
  const make = (tag, attributes) => { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); Object.entries(attributes).forEach(([k,v])=>n.setAttribute(k, v)); svg.append(n); return n; };
  points.forEach(([x, y], index) => make('line', { x1:x, x2:x, y1:116, y2:y, stroke:index === points.length - 1 ? '#68d782' : '#d6dfd6', 'stroke-width':2, 'vector-effect':'non-scaling-stroke' }));
  if (points.length > 1) make('polyline', { points:points.map(p=>p.join(',')).join(' '), fill:'none', stroke:'currentColor', 'stroke-width':1.5, 'vector-effect':'non-scaling-stroke' });
  const last = points.at(-1); make('circle', { cx:last[0], cy:last[1], r:3.5, fill:'#80ff9e', stroke:'#2c6338', 'stroke-width':1 });
}
function addSample(result) { if (result.status !== 'success') return; state.samples.push({ ms:result.ms, source:result.name, at:result.at }); state.samples = state.samples.slice(-60); renderCharts(); }
function persistHistory() { try { sessionStorage.setItem('ipray.history', JSON.stringify(state.history)); } catch { toast('浏览器存储不可用，记录仅保留在内存中'); } }
function renderHistory() {
  const container = $('history-list'); container.replaceChildren(); $('clear-history').disabled = !state.history.length;
  if (!state.history.length) { container.append(element('p', 'empty-state', '还没有检测记录。完成一次检测后，结果会出现在这里。')); return; }
  for (const record of state.history) {
    const row = element('div', 'history-row'); row.append(element('span', '', new Date(record.at).toLocaleString('zh-CN', { hour12:false })), element('span', '', displayIP(record.ip)), element('span', '', record.location || '位置未知'), element('span', '', `${record.success || 0} / 3 来源响应`)); container.append(row);
  }
}
async function detect() {
  if (state.busy) return;
  state.busy = true; state.results = []; state.ipv4 = null; state.ipv6 = null; state.geo = null; state.geoError = null; state.updated = null;
  setBusy($('refresh'), true); $('export').disabled = true; set('connection-status', '正在检测'); $('connection-dot').className = 'status-dot busy';
  renderIP(); renderSources(); renderGeo();
  const probes = SOURCES.map(async source => {
    const result = await probe(source); state.results.push(result);
    const preferred = SOURCES.map(s => state.results.find(r=>r.id===s.id && isValidIPv4(r.ip))).find(Boolean);
    state.ipv4 = preferred?.ip || null; renderSources(); renderIP(); addSample(result);
  });
  const v6 = probe(IPV6_SOURCE).then(result => { state.ipv6 = result.ip; state.v6Result = result; renderIP(); });
  await Promise.allSettled([...probes, v6]);
  const lookupIP = state.ipv4 || state.ipv6 || state.results.find(r => r.status === 'success')?.ip;
  if (lookupIP) {
    try { state.geo = await readResponse(`./api/geo?ip=${encodeURIComponent(lookupIP)}`, { timeoutMs:14500 }); }
    catch(error) {
      state.geoError = error.message;
      const trace = state.results.find(r => r.id === 'cloudflare' && r.ip === lookupIP && r.countryCode);
      if (trace) {
        let country = trace.countryCode;
        try { country = new Intl.DisplayNames(['zh-CN'], { type:'region' }).of(trace.countryCode); } catch {}
        state.geo = { provider:'Cloudflare trace',country,city:null,region:null,isp:null,asn:null,timezone:null };
      }
    }
  }
  state.busy = false; state.updated = new Date().toISOString();
  renderIP(); renderGeo(); renderSources(); setBusy($('refresh'), false); $('export').disabled = false;
  const successes = state.results.filter(r => r.status === 'success').length;
  set('connection-status', successes ? '检测已完成' : '检测未完成'); set('last-update', `更新于 ${time(state.updated)}`); $('connection-dot').className = `status-dot${successes ? ' online' : ''}`;
  state.history.unshift({ at:state.updated, ip:state.ipv4 || state.ipv6 || null, location:[state.geo?.city,state.geo?.country].filter(Boolean).join(' · '), success:successes }); state.history=state.history.slice(0,20); persistHistory(); renderHistory();
  toast(successes ? `${successes} 个来源响应成功` : '未获取到 IP，请检查网络后重新检测');
}

const views = { overview:['网络，一目了然','从一个 IP 开始，了解你的每一次连接。'], network:['让连接，有迹可循','从浏览器出发，检查每一条网络线路。'], privacy:['隐私，心中有数','了解网络暴露的信息，掌握自己的数字边界。'], history:['连接，留下足迹','回看本次会话中的网络变化。'] };
function navigate() {
  const key = Object.hasOwn(views, location.hash.slice(1)) ? location.hash.slice(1) : 'overview';
  document.querySelectorAll('.view').forEach(view=>view.hidden=view.id!==`${key}-panel`);
  document.querySelectorAll('.topbar nav a').forEach(a=>{ const selected=a.hash===`#${key}`; a.classList.toggle('active',selected); if(selected)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current'); });
  const title = $("page-title"); title.replaceChildren(document.createTextNode(views[key][0]),element('span','','.')); set('page-subtitle',views[key][1]); document.title=`IPRay — ${views[key][0]}`;
}
window.addEventListener('hashchange',navigate); document.querySelectorAll('[data-go]').forEach(button=>button.addEventListener('click',()=>location.hash=button.dataset.go));
$('refresh').addEventListener('click',detect);
$('copy-ip').addEventListener('click',async()=>{ if(!state.ipv4||state.hidden)return;try{await navigator.clipboard.writeText(state.ipv4);toast('IP 地址已复制');}catch{toast('无法访问剪贴板，请手动选择 IP 复制');} });
function renderMask() { $('mask').setAttribute('aria-pressed', String(state.hidden)); $('mask').setAttribute('aria-label',state.hidden?'显示 IP 地址':'隐藏 IP 地址'); $('mask').title=state.hidden?'显示 IP 地址':'隐藏 IP 地址'; renderIP();renderSources();renderHistory();renderRTC(); }
$('mask').addEventListener('click',()=>{state.hidden=!state.hidden;if(state.hidden)$('search-ip').value='';try{sessionStorage.setItem('ipray.hidden',String(state.hidden));}catch{}renderMask();$('info-dialog').close();toast(state.hidden?'IP 地址已隐藏，导出报告也将遮蔽地址':'IP 地址已显示');});
$('theme').addEventListener('click',()=>{const dark=document.documentElement.dataset.theme!=='dark';document.documentElement.dataset.theme=dark?'dark':'light';$('theme').setAttribute('aria-pressed',String(dark));$('theme').setAttribute('aria-label',dark?'切换浅色模式':'切换深色模式');try{localStorage.setItem('ipray.theme',dark?'dark':'light');}catch{}});
try{if(localStorage.getItem('ipray.theme')==='dark'){$('theme').click();}}catch{}
$('clear-history').addEventListener('click',()=>{state.history=[];persistHistory();renderHistory();toast('会话记录已清空');});
for(const id of ['about-open','privacy-about','footer-about'])$(id).addEventListener('click',showAbout);
$('dialog-close').addEventListener('click',()=>$('info-dialog').close());
$('info-dialog').addEventListener('click',event=>{if(event.target===$('info-dialog')){const r=$('info-dialog').getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)$('info-dialog').close();}});
$('geo-detail').addEventListener('click',()=>openDialog('当前 IP 详情',geoDetails(state.geo,state.ipv4||state.ipv6,state.geoError||(!state.geo?'尚无地理信息，请完成检测后重试。':null))));
let searchBusy=false;
$('search-form').addEventListener('submit',async event=>{
  event.preventDefault();if(searchBusy)return;const ip=$('search-ip').value.trim();
  if(!isValidIP(ip)){toast('请输入有效的 IPv4 或 IPv6 地址');$('search-ip').focus();return;}
  if(!isUsablePublicIP(ip)){toast('请使用公网 IP；私有、保留与文档地址不支持定位');return;}
  searchBusy=true;$('search-ip').disabled=true;openDialog('IP 查询',element('p','','正在查询，请稍候…'));
  try{const geo=await readResponse(`./api/geo?ip=${encodeURIComponent(ip)}`,{timeoutMs:14500});if($('info-dialog').open)openDialog('IP 查询结果',geoDetails(geo,ip));}
  catch(error){if($('info-dialog').open)openDialog('IP 查询未完成',geoDetails(null,ip,error.message));}
  finally{searchBusy=false;$('search-ip').disabled=false;}
});
$('export').addEventListener('click',()=>{
  if(!state.updated){toast('请先完成一次检测');return;}
  const report={ product:'IPRay',version:'1.0.0',generatedAt:new Date().toISOString(),measuredAt:state.updated,addressesMasked:state.hidden,ipv4:displayIP(state.ipv4),ipv6:displayIP(state.ipv6),geolocation:state.geo,geolocationError:state.geoError,sources:state.results.map(r=>({...r,ip:displayIP(r.ip)})),ipv6Result:state.v6Result?{...state.v6Result,ip:displayIP(state.v6Result.ip)}:null,httpSamples:state.samples,webrtc:state.rtc?.map(r=>({...r,address:state.hidden?'[hidden]':r.address}))||null,notes:['HTTP timings are not ICMP RTT.','Geolocation is approximate.','WebRTC results cannot establish the absence of leaks.']};
  const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));const link=element('a');link.href=url;link.download=`ipray-report-${Date.now()}.json`;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('报告已导出');
});
let sampling=false;
$('run-latency').addEventListener('click',async()=>{
  if(sampling)return;sampling=true;setBusy($('run-latency'),true,'采样中 0 / 10');let failed=0;
  for(let i=0;i<10;i++){
    const result=await probe(SOURCES[0]);if(result.status==='success')addSample(result);else failed++;
    set('run-latency',`采样中 ${i+1} / 10`);set('chart-note',`本轮 ${i+1} / 10 · ${failed} 次失败`);
    if(i<9)await new Promise(resolve=>setTimeout(resolve,350));
  }
  sampling=false;setBusy($('run-latency'),false,'重新采样');toast(`采样完成：${10-failed} 次成功，${failed} 次失败`);
});
function initialNetwork(){const container=$('network-results');container.replaceChildren();for(const source of [...SOURCES,IPV6_SOURCE]){const row=element('div','network-row');row.append(element('strong','',source.name),element('span','',new URL(source.url).hostname),element('strong','', '等待检测'));row.lastChild.id=`network-${source.id}`;container.append(row);}}
$('test-network').addEventListener('click',async()=>{
  setBusy($('test-network'),true,'检测中…');for(const source of [...SOURCES,IPV6_SOURCE])set(`network-${source.id}`,'请求中…');
  await Promise.allSettled([...SOURCES,IPV6_SOURCE].map(async source=>{const result=await probe(source);set(`network-${source.id}`,result.status==='success'?`可达 · ${result.ms} ms`:result.error);addSample(result);}));
  setBusy($('test-network'),false,'重新检测');toast('连通性检测已完成');
});
function renderRTC(){if(state.rtc===null)return;const result=$('webrtc-result');result.replaceChildren();if(!state.rtc.length){result.append(element('p','','本次未取得可见地址。浏览器可能使用 mDNS 隐藏地址，或 STUN 请求被网络阻止；不能据此判断没有泄漏。'));return;}
  for(const item of state.rtc){const label=item.type==='srflx'?'STUN 映射地址':item.type==='host'?'本机候选地址':item.type;const address=state.hidden?'[地址已隐藏]':item.address;result.append(element('p','',`${label}：${address}`));}
  const publicAddresses=state.rtc.filter(r=>isUsablePublicIP(r.address));const known=[state.ipv4,state.ipv6,...state.results.map(r=>r.ip)].filter(Boolean);const unmatched=publicAddresses.some(r=>!known.includes(r.address));
  result.append(element('p','fine-print',publicAddresses.length?(unmatched?'发现与已知出口不同的候选地址，请结合代理设置进一步确认。':'可见公网候选地址与本次检测的已知出口一致；这不代表完整的隐私安全评估。'):'只观察到本地或 mDNS 候选，无法确认公网 WebRTC 出口。'));
}
$('run-webrtc').addEventListener('click',async()=>{setBusy($('run-webrtc'),true,'正在收集 ICE 候选…');set('webrtc-result','检测中，最长等待约 7 秒…');try{state.rtc=await collectWebRTC();renderRTC();}catch(error){state.rtc=null;set('webrtc-result',`检测未完成：${error.message}`);}finally{setBusy($('run-webrtc'),false,'重新检测');}});
window.addEventListener('offline',()=>{set('connection-status','浏览器已离线');$('connection-dot').className='status-dot';toast('浏览器已离线，联网后可重新检测');});
document.querySelector('.skip-link').addEventListener('click',event=>{event.preventDefault();$('main').focus();$('main').scrollIntoView({block:'start'});});
navigate();initialNetwork();renderHistory();renderCharts();renderMask();detect();
