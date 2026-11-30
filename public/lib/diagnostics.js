// AGPL-3.0-only. Connectivity and leak protocols adapted from MyIP.
import { isValidIP, isUsablePublicIP } from './valid-ip.js';
import { readResponse } from './network.js';
import {requestId,requestScope} from './compat.js';

export function safeTarget(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port && url.port !== '443') return null;
    const host = url.hostname.replace(/^\[|\]$/g, '');
    if (isValidIP(host) ? !isUsablePublicIP(host) : !host.includes('.') || /\.(local|localhost|internal|test|invalid)$/i.test(host)) return null;
    url.hash = ''; return url.href;
  } catch { return null; }
}

export function sanitizeTargets(input) {
  if (!Array.isArray(input)) return [];
  const seen = new Set();
  return input.flatMap(item => {
    const url = safeTarget(item?.url);
    if (!url || typeof item?.name !== 'string') return [];
    const host = new URL(url).hostname;
    if (seen.has(host)) return []; seen.add(host);
    return [{ id: typeof item.id === 'string' && /^[a-z0-9_-]{1,60}$/.test(item.id) ? item.id : `custom-${seen.size}`, name: item.name.slice(0, 50), url }];
  }).slice(0, 60);
}

export async function probeWebsite(url, { signal, timeout = 5000, fetcher = fetch, clock = () => performance.now() } = {}) {
  if (!safeTarget(url)) throw new Error('仅支持公网 HTTPS 地址');
  const deadline = requestScope(signal,timeout);
  const start = clock();
  try {
    // An opaque response proves HTTP reachability, not a successful HTTP status or account access.
    await fetcher(url, { method: 'GET', mode: 'no-cors', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', signal:deadline.signal });
    return { status: 'ok', ms: Math.max(1, Math.round(clock() - start)) };
  } catch {
    return { status: signal?.aborted ? 'cancelled' : deadline.timedOut ? 'timeout' : 'error', ms: null };
  } finally {deadline.close();}
}

export const STUN_SERVERS = [
  { id: 'google', name: 'Google', host: 'stun.l.google.com:19302' },
  { id: 'blackberry', name: 'BlackBerry', host: 'stun.voip.blackberry.com:3478' },
  { id: 'twilio', name: 'Twilio', host: 'global.stun.twilio.com:3478' },
  { id: 'cloudflare', name: 'Cloudflare', host: 'stun.cloudflare.com:3478' },
];

export function parseCandidate(candidate) {
  const parts = candidate.candidate.trim().split(/\s+/);
  const address = candidate.address || parts[4];
  const type = candidate.type || parts[parts.indexOf('typ') + 1];
  return address && (isValidIP(address) || address.endsWith('.local')) ? { address, type, port: candidate.port || Number(parts[5]) } : null;
}

export async function probeSTUN(server, { timeout = 7000, Peer = globalThis.RTCPeerConnection } = {}) {
  const result = { ...server, status: 'pending', addresses: [], logs: [], ip: null };
  const started = performance.now();
  const log = text => result.logs.push(`[+${Math.round(performance.now() - started)} ms] ${text}`);
  let pc;
  try {
    if (typeof Peer !== 'function') throw new Error('浏览器未提供 WebRTC');
    pc = new Peer({ iceServers: [{ urls: `stun:${server.host}` }] });
    await new Promise(resolve => {
      let ended = false;
      const finish = () => { if (ended) return; ended = true; clearTimeout(timer); resolve(); };
      const timer = setTimeout(finish, timeout);
      pc.onicecandidateerror = event => log(`STUN 错误 ${event.errorCode || ''} ${event.errorText || ''}`);
      pc.onicegatheringstatechange = () => { log(`ICE ${pc.iceGatheringState}`); if (pc.iceGatheringState === 'complete') finish(); };
      pc.onicecandidate = event => {
        if (!event.candidate) return finish();
        log(event.candidate.candidate);
        const item = parseCandidate(event.candidate);
        if (item && !result.addresses.some(x => x.address === item.address && x.type === item.type)) result.addresses.push(item);
      };
      try {
        pc.createDataChannel('ipray');
        pc.createOffer().then(offer => { if (ended) return; log(`SDP offer\n${offer.sdp}`); return pc.setLocalDescription(offer); }).catch(error => { log(error.message); finish(); });
      } catch (error) { log(error.message); finish(); }
    });
    result.ip = result.addresses.find(x => ['srflx', 'prflx'].includes(x.type) && isUsablePublicIP(x.address))?.address || null;
    result.status = result.ip ? 'ok' : 'empty';
  } catch (error) { result.status = 'unavailable'; log(error.message); }
  finally { if (pc) { pc.onicecandidate = null; pc.onicecandidateerror = null; pc.onicegatheringstatechange = null; try { pc.close(); } catch {} } }
  return result;
}

export function parseRemoteAddress(text) {
  const value = String(text).trim(); const first = value.indexOf(':'); const last = value.lastIndexOf(':');
  const ip = value.slice(first + 1, last).replace(/^\[|\]$/g, '');
  return first >= 0 && last > first && isUsablePublicIP(ip) ? ip : null;
}
export const DNS_PROVIDERS = [
  { id: 'ipapi', name: 'ip-api.com', url: label => `https://${label}.edns.ip-api.com/json`, parse: data => data?.dns?.ip },
  { id: 'every1dns', name: 'every1dns.net', url: label => `https://${label}.map.help.every1dns.net/`, parse: data => data?.ip },
  { id: 'myipstack', name: 'dns.myipstack.com', url: label => `https://${label}.dns.myipstack.com/getRemoteAddress?name=${label}`, format: 'text', parse: parseRemoteAddress },
  { id: 'fastly', name: 'fastly.com', url: label => `https://${label}.u.fastly-analytics.com/debug_resolver`, parse: data => data?.dns_resolver_info?.ip },
];
export async function probeDNS(provider, {reader=readResponse,id=requestId}={}) {
  try {
    const data = await reader(provider.url(id()), { format: provider.format || 'json', timeoutMs: 8000 });
    const ip = provider.parse(data);
    if (!isUsablePublicIP(ip)) throw new Error('服务未返回有效的 DNS 出口 IP');
    return { id: provider.id, name: provider.name, status: 'ok', ip };
  } catch (error) { return { id: provider.id, name: provider.name, status: 'error', error: error.message }; }
}

export const speedMbps = (bytes, milliseconds) => bytes > 0 && milliseconds > 0 ? bytes * 8 / milliseconds / 1000 : null;
export function latencyStats(values) {
  if (!values.length) return { latency: null, jitter: null };
  return { latency: values.reduce((a,b) => a+b,0) / values.length, jitter: values.length > 1 ? values.slice(1).reduce((a,b,i) => a + Math.abs(b-values[i]),0) / (values.length-1) : null };
}
export async function runSpeedTest({ signal, onUpdate, target = 'cloudflare', fetcher = fetch, clock = () => performance.now() }) {
  const down=target==='server'?'./api/speed/download':'https://speed.cloudflare.com/__down';
  const up=target==='server'?'./api/speed/upload':'https://speed.cloudflare.com/__up';
  const state = { target, status: 'running', phase: 'latency', download: null, upload: null, latency: null, jitter: null, bytes: 0, progress: 0, samples: [] };
  const update = () => onUpdate({ ...state, samples: [...state.samples] });
  const request = async (url, init = {}) => {
    const scope=requestScope(signal,15000);
    try {
    const start = clock();
    const response = await fetcher(url, { ...init, signal:scope.signal, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' });
    if (!response.ok) throw new Error(`测速节点返回 HTTP ${response.status}`);
    const body = await response.arrayBuffer();
    return { bytes: body.byteLength, ms: clock() - start };
    } catch(error) {if(scope.timedOut)throw new Error('请求超时');throw error;}finally{scope.close();}
  };
  update();
  try {
    const delays = [];
    for (let i = 0; i < 5; i++) {
      const result = await request(`${down}?bytes=0&nonce=${requestId()}`);
      delays.push(result.ms); Object.assign(state, latencyStats(delays)); state.progress = (i + 1) / 11 * 100; update();
    }
    for (const phase of ['download', 'upload']) {
      state.phase = phase; let totalBytes = 0, totalMs = 0;
      for (const size of phase === 'download' ? [1e6, 4e6, 8e6] : [250000, 1e6, 2e6]) {
        const result = phase === 'download'
          ? await request(`${down}?bytes=${size}&nonce=${requestId()}`)
          : await request(up, { method: 'POST', body: new Uint8Array(size) });
        if (phase === 'download' && result.bytes !== size) throw new Error('测速响应长度异常');
        const transferred = phase === 'download' ? result.bytes : size;
        totalBytes += transferred; totalMs += result.ms; state.bytes += transferred;
        state[phase] = speedMbps(totalBytes, totalMs); state.samples.push({ phase, mbps: speedMbps(transferred, result.ms) }); state.progress += 100 / 11; update();
        // Once a transfer spans a useful measurement window, larger payloads
        // only waste data and can time out on slow links (including this host).
        if (result.ms >= 1200) break;
      }
      state.progress = phase === 'download' ? 800 / 11 : 100; update();
    }
    state.status = 'complete'; state.progress = 100;
  } catch (error) {
    state.status = signal.aborted ? 'cancelled' : 'error';
    state.error = signal.aborted ? '测速已停止，保留已完成的样本' : `测速未完成：${error instanceof TypeError?'节点不可达或跨域请求被拦截':error.name==='TimeoutError'?'请求超时':error.message}${target==='cloudflare'?'；可切换至本站服务器重试':''}`;
  }
  update(); return state;
}

export async function runSpeedWithFallback({target='auto',onUpdate,...options}) {
  if(target!=='auto')return runSpeedTest({...options,target,onUpdate});
  const primary=await runSpeedTest({...options,target:'cloudflare',onUpdate});
  if(primary.status!=='error'||options.signal.aborted)return primary;
  const fallbackReason=primary.error;
  // Start a fresh measurement; never mix speeds/latency from two nodes.
  return runSpeedTest({...options,target:'server',onUpdate:value=>onUpdate({...value,fallbackFrom:'cloudflare',fallbackReason})})
    .then(value=>({...value,fallbackFrom:'cloudflare',fallbackReason}));
}
