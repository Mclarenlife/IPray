// IPRay local/production Node server. AGPL-3.0-only.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isIP, setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';
import { isUsablePublicIP } from './public/lib/valid-ip.js';
import { normalizeQuality } from './public/lib/quality.js';
import { handleSpeed } from './speed-server.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const webRoot = existsSync(path.join(root, 'dist/index.html')) ? path.join(root, 'dist') : path.join(root, 'public');
const cache = new Map();
const limits = new Map();
const inFlight = new Map();
const MIME = { '.png':'image/png', '.webp':'image/webp', '.geojson':'application/json; charset=utf-8', '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.svg':'image/svg+xml', '.json':'application/json; charset=utf-8', '.woff2':'font/woff2', '.gz':'application/gzip', '.md':'text/plain; charset=utf-8' };
export const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self' https:; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'",
  'X-Content-Type-Options':'nosniff', 'X-Frame-Options':'DENY', 'Referrer-Policy':'no-referrer',
  'Permissions-Policy':'camera=(), microphone=(), geolocation=()', 'Cache-Control':'no-store',
};
const clean = value => typeof value === 'string' ? value.slice(0, 200) : null;
export function clientAddress(req, trust = process.env.TRUST_PROXY) {
  const socket = req.socket.remoteAddress || 'unknown';
  const forwarded = req.headers['x-real-ip'];
  return trust === 'loopback' && ['127.0.0.1','::1','::ffff:127.0.0.1'].includes(socket) && typeof forwarded === 'string' && isIP(forwarded) ? forwarded : socket;
}

export function normalizeGeo(data, provider) {
  if (!data || typeof data !== 'object' || data.error) throw new Error('Invalid geolocation response');
  if (provider === 'IPAPI.is') {
    return {
      provider, country:clean(data.location?.country || data.country), city:clean(data.location?.city || data.city), region:clean(data.location?.state || data.region),
      isp:clean(typeof data.company === 'string' ? data.company : data.company?.name || data.asn?.org),
      asn:clean(typeof data.asn === 'string' ? data.asn : data.asn?.asn ? `AS${data.asn.asn}${data.asn.org ? ` · ${data.asn.org}` : ''}` : null),
      timezone:clean(data.location?.timezone || data.timezone),
      latitude:coordinate(data.location?.latitude ?? data.lat,90), longitude:coordinate(data.location?.longitude ?? data.lon,180),
      countryCode:clean(data.location?.country_code || data.country_code), quality:normalizeQuality(data,provider),
    };
  }
  return { provider, country:clean(data.country), countryCode:clean(data.country_code), city:clean(data.city), region:clean(data.region), isp:clean(data.isp || data.organization), asn:typeof data.asn === 'number' ? `AS${data.asn}` : clean(data.asn), timezone:clean(data.timezone), latitude:coordinate(data.latitude,90),longitude:coordinate(data.longitude,180),quality:normalizeQuality(data,provider) };
}
const coordinate = (value,max) => typeof value === 'number' && Number.isFinite(value) && Math.abs(value)<=max ? value : null;

async function queryAdvanced(ip,fetcher) {
  if (!process.env.IPCHECKING_API_KEY || !process.env.IPCHECKING_API_ENDPOINT) return null;
  try {
    const endpoint=new URL(process.env.IPCHECKING_API_ENDPOINT);
    if(endpoint.protocol!=='https:' || endpoint.username || endpoint.password)return null;
    endpoint.pathname=endpoint.pathname.replace(/\/$/,'')+'/ipinfo';
    endpoint.search=''; endpoint.searchParams.set('ip',ip);endpoint.searchParams.set('key',process.env.IPCHECKING_API_KEY);endpoint.searchParams.set('lang','zh');
    const response=await fetcher(endpoint,{signal:AbortSignal.timeout(6000),redirect:'error',headers:{Accept:'application/json'}});
    return response.ok ? normalizeQuality(await response.json(),'IPCheck.ing') : null;
  } catch { return null; }
}

export function createIPAPIClient(fetcher, key=process.env.IPAPI_KEY, clock=Date.now) {
  let cooldownUntil=0;
  return async ip=>{
    if(clock()<cooldownUntil)return null;
    const request=url=>fetcher(url,{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({q:ip,...(key?{key}:{})}),signal:AbortSignal.timeout(6000),redirect:'error'});
    let response;
    try {response=await request('https://api.ipapi.is/');}
    catch(error){
      // Official regional host; transport failures only. Never retry quota/auth refusals.
      if(!key)throw error;
      response=await request('https://sg.ipapi.is/');
    }
    if(response.status===429||response.status===403){
      const seconds=Number(response.headers.get('retry-after'));
      const midnight=Math.ceil((new Date(clock()).setUTCHours(24,0,0,0)-clock())/1000);
      cooldownUntil=clock()+Math.max(60,Math.min(86400,seconds>0?seconds:key?300:midnight))*1000;
    }
    return response;
  };
}

async function queryGeo(ip, fetcher, ipapi) {
  const cached = cache.get(ip); if (cached && cached.expires > Date.now()) return cached.data;
  if (inFlight.has(ip)) return inFlight.get(ip);
  const query = (async () => {
    const providers = [['IPAPI.is', null], ['IP.sb', `https://api.ip.sb/geoip/${encodeURIComponent(ip)}`]];
    for (const [provider, url] of providers) {
      try {
        const response = provider==='IPAPI.is'?await ipapi(ip):await fetcher(url, { signal:AbortSignal.timeout(6000), headers:{ Accept:'application/json', 'User-Agent':'IPRay/1.0 (+https://github.com/jason5ng32/MyIP)' }, redirect:'error' });
        if (!response?.ok) continue;
        const body = await response.json();
        if (body.ip && body.ip !== ip && !ip.includes(':')) continue;
        const data = normalizeGeo(body, provider);
        if (!data.country && !data.isp && !data.city) continue;
        const advanced=await queryAdvanced(ip,fetcher);if(advanced)data.quality=advanced;
        if (cache.size >= 200) cache.delete(cache.keys().next().value);
        cache.set(ip, { data, expires:Date.now() + 300000 }); return data;
      } catch { /* Fixed allowlisted fallback; no upstream errors/keys in responses. */ }
    }
    throw new Error('地理服务暂不可用或额度已用尽，请稍后重试');
  })();
  inFlight.set(ip, query); try { return await query; } finally { inFlight.delete(ip); }
}

export function createServer({ fetcher = fetch } = {}) {
  const ipapi=createIPAPIClient(fetcher);
  return http.createServer(async (req, res) => {
    for (const [key, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(key,value);
    const send = (status, body) => { res.writeHead(status, { 'Content-Type':'application/json; charset=utf-8' }); res.end(JSON.stringify(body)); };
    let url;try { url = new URL(req.url,'http://localhost'); } catch { return send(400,{error:'无效请求'}); }
    if(url.pathname.startsWith('/api/speed/'))return handleSpeed(req,res,url,clientAddress(req));
    if (!['GET','HEAD'].includes(req.method)) { res.setHeader('Allow','GET, HEAD'); return send(405,{error:'不支持的请求方法'}); }
    if (url.pathname === '/api/geo') {
      if (req.method !== 'GET') return send(405,{error:'查询接口只接受 GET'});
      const ip = url.searchParams.get('ip');
      if (!isUsablePublicIP(ip)) return send(400,{error:'请提供有效的公网 IPv4 或 IPv6'});
      const key = clientAddress(req); const now=Date.now();
      for (const [id, entry] of limits) if (entry.expires < now) limits.delete(id);
      const limit = limits.get(key) || { count:0, expires:now+60000 }; limit.count++;
      if (limits.size >= 1000 && !limits.has(key)) return send(503,{error:'服务繁忙，请稍后重试'});
      limits.set(key,limit);
      if (limit.count > 30) { res.setHeader('Retry-After',String(Math.ceil((limit.expires-now)/1000))); return send(429,{error:'请求过于频繁，请稍后重试'}); }
      try { return send(200,await queryGeo(ip,fetcher,ipapi)); } catch(error) { return send(502,{error:error.message}); }
    }
    if (url.pathname.startsWith('/api/')) return send(404,{error:'接口不存在'});
    let pathname;try { pathname=decodeURIComponent(url.pathname); } catch { return send(400,{error:'无效路径'}); }
    if (pathname.includes('\\') || pathname.includes('\0') || pathname.split('/').some(part=>part.startsWith('.'))) return send(403,{error:'无法访问此路径'});
    const target = pathname==='/' ? path.join(webRoot,'index.html') : pathname==='/LICENSE' ? path.join(root,'LICENSE') : path.resolve(webRoot,`.${pathname}`);
    if (target !== path.join(root,'LICENSE') && !target.startsWith(webRoot+path.sep)) return send(403,{error:'无法访问此路径'});
    try {
      const info = await stat(target); if (!info.isFile()) return send(404,{error:'文件不存在'});
      const contents=await readFile(target); res.setHeader('Content-Type',pathname==='/LICENSE'?'text/plain; charset=utf-8':MIME[path.extname(target)]||'application/octet-stream');
      res.setHeader('Content-Length',contents.length);if(target.endsWith('.tar.gz'))res.setHeader('Content-Disposition','attachment; filename="ipray-source.tar.gz"');
      res.writeHead(200);res.end(req.method==='HEAD'?undefined:contents);
    } catch { send(404,{error:'文件不存在'}); }
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  // Some upstream IPv4 routes need more than Node's default 250 ms before IPv6 fallback.
  setDefaultAutoSelectFamilyAttemptTimeout(1500);
  const port=Number(process.env.PORT||4317);const host=process.env.HOST||'127.0.0.1';
  const server=createServer();server.listen(port,host,()=>console.log(`IPRay is ready: http://${host}:${port}`));
  server.on('error',error=>{console.error(`Unable to start IPRay: ${error.code}`);process.exitCode=1;});
}
