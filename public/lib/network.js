// IPRay, 2026-11-30. AGPL-3.0-only.
// Multi-provider probing follows MyIP's getips adapters; validation and trace
// parsing are reused verbatim from MyIP. See THIRD_PARTY_NOTICES.md.
import { isValidIP, isValidIPv4, isValidIPv6 } from './valid-ip.js';
import { parseTrace } from './parse-trace.js';

export const SOURCES = [
  { id: 'ipify', name: 'ipify', mark: 'ip', endpoint: 'api.ipify.org', url: 'https://api.ipify.org?format=json', format: 'json', field: 'ip', version: 4 },
  { id: 'cloudflare', name: 'Cloudflare', mark: '☁', endpoint: 'www.cloudflare.com', url: 'https://www.cloudflare.com/cdn-cgi/trace', format: 'trace' },
  { id: 'ipsb', name: 'IP.sb', mark: 'sb', endpoint: 'api.ip.sb', url: 'https://api.ip.sb/geoip', format: 'json', field: 'ip' },
];
export const IPV6_SOURCE = { id: 'ipify6', name: 'ipify IPv6', url: 'https://api6.ipify.org?format=json', format: 'json', field: 'ip', version: 6 };

// Timeout includes response body consumption, not only response headers.
export async function readResponse(url, { timeoutMs = 6500, format = 'json', signal, ...init } = {}) {
  const controller = new AbortController();
  let timedOut = false;
  const onAbort = () => controller.abort();
  if (signal?.aborted) controller.abort();
  else signal?.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!response.ok) {
      if (/^\.?\/api\//.test(String(url))) {
        const body = await response.json().catch(() => null);
        if (typeof body?.error === 'string') throw new Error(body.error.slice(0, 180));
      }
      throw new Error(response.status === 429 ? '服务限流，请稍后重试' : `服务返回 HTTP ${response.status}`);
    }
    return format === 'json' ? await response.json() : await response.text();
  } catch (error) {
    if (timedOut) throw new Error('请求超时');
    if (error.name === 'AbortError') throw new Error('检测已取消');
    if (error instanceof TypeError) throw new Error('网络或跨域限制');
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

export async function probe(source) {
  const started = performance.now();
  try {
    const data = await readResponse(source.url, { format: source.format });
    const trace = source.format === 'trace' ? parseTrace(data) : null;
    const ip = trace ? trace.ip : data[source.field];
    const valid = source.version === 4 ? isValidIPv4(ip) : source.version === 6 ? isValidIPv6(ip) : isValidIP(ip);
    if (!valid) throw new Error('服务未返回有效 IP');
    const countryCode = trace && /^[A-Z]{2}$/.test(trace.loc || '') ? trace.loc : null;
    return { id: source.id, name: source.name, ip, countryCode, ms: Math.round(performance.now() - started), status: 'success', at: new Date().toISOString() };
  } catch (error) {
    return { id: source.id, name: source.name, ip: null, ms: null, status: 'error', error: error.message, at: new Date().toISOString() };
  }
}

export function compareSources(results) {
  const valid = results.filter(r => r.status === 'success' && isValidIPv4(r.ip));
  if (valid.length < 2) return '至少需要两个 IPv4 来源，才能比对出口是否一致。';
  return new Set(valid.map(r => r.ip)).size === 1
    ? `${valid.length} 个 IPv4 来源的出口地址一致。`
    : '检测到不同 IPv4 出口，可能存在代理分流或多条网络线路。';
}

export function summarizeSamples(samples) {
  const values = samples.filter(n => Number.isFinite(n) && n >= 0);
  if (!values.length) return { count: 0, average: null, min: null, max: null };
  return { count: values.length, average: Math.round(values.reduce((a, b) => a + b, 0) / values.length), min: Math.min(...values), max: Math.max(...values) };
}

export function maskIP(ip, hidden) { return ip ? (hidden ? (ip.includes(':') ? '••••:••••:••••' : '•••.•••.•••.•••') : ip) : '—'; }

export async function collectWebRTC({ timeoutMs = 7000 } = {}) {
  if (!globalThis.RTCPeerConnection) throw new Error('当前浏览器不支持 WebRTC');
  const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
  const entries = new Map();
  try {
    return await new Promise((resolve, reject) => {
      let ended = false;
      const finish = () => { if (ended) return; ended = true; clearTimeout(timer); resolve([...entries.values()]); };
      const timer = setTimeout(finish, timeoutMs);
      pc.onicecandidate = event => {
        if (!event.candidate) return finish();
        const candidate = event.candidate;
        const parts = candidate.candidate.split(' ');
        const address = candidate.address || parts[4];
        const type = candidate.type || parts[7] || 'unknown';
        if (address && (isValidIP(address) || address.endsWith('.local'))) entries.set(`${address}:${type}`, { address, type });
      };
      pc.createDataChannel('ipray-probe');
      pc.createOffer().then(offer => pc.setLocalDescription(offer)).catch(error => { clearTimeout(timer); ended = true; reject(error); });
    });
  } finally { pc.onicecandidate = null; pc.close(); }
}
