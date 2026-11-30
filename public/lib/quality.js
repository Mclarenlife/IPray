// AGPL-3.0-only. IPCheck.ing field mapping follows MyIP transform-ip-data.js.
const flagKeys = ['isDatacenter','isResidential','isMobile','isSatellite','isProxy','isVPN','isResidentialProxy','isRelay','isTor','isAbuser','isCrawler','isNative'];
const bool = value => typeof value === 'boolean' ? value : null;
export const FLAG_LABELS = { isDatacenter:'数据中心',isResidential:'住宅线路',isMobile:'移动网络',isSatellite:'卫星网络',isProxy:'代理',isVPN:'VPN',isResidentialProxy:'住宅代理',isRelay:'iCloud 专用代理',isTor:'Tor',isAbuser:'滥用记录',isCrawler:'爬虫',isNative:'原生性' };
export function normalizeQuality(data = {}, provider = 'IPAPI.is') {
  const flags = Object.fromEntries(flagKeys.map(key => [key, null]));
  let score = null, type = null, method = null;
  if (provider === 'IPCheck.ing') {
    const advanced = data.advancedData;
    if (!advanced || typeof advanced !== 'object') return null;
    for (const key of flagKeys) flags[key] = bool(advanced.tags?.[key]);
    if (typeof advanced.score === 'number' && Number.isFinite(advanced.score) && advanced.score >= 0 && advanced.score <= 100) score = advanced.score;
    type = ({ Business:'商业线路',Residential:'住宅线路',Wireless:'移动网络',Hosting:'托管 / 数据中心' })[advanced.operatorType] || null;
    method = 'IPCheck.ing 综合评分；分数越高，服务评估的风险越低。原生性与属性按该服务的数据展示。';
    const level = advanced.dimensions?.reputation?.level;
    return { provider, flags, score, type, method, abuse: ({none:'未检测到',low:'低',medium:'中',high:'高'})[level] || null };
  }
  if (provider !== 'IPAPI.is') return { provider, flags, score, type, method: '此数据源仅提供地理信息，未提供风险标记、原生性或质量分。' };
  for (const [target,source] of Object.entries({isDatacenter:'is_datacenter',isMobile:'is_mobile',isSatellite:'is_satellite',isProxy:'is_proxy',isVPN:'is_vpn',isTor:'is_tor',isAbuser:'is_abuser',isCrawler:'is_crawler'})) flags[target] = bool(data[source]);
  if(typeof data.is_crawler==='string'&&data.is_crawler.trim())flags.isCrawler=true;
  if(data.is_vpn!==null&&data.is_vpn!==undefined&&data.is_vpn!==false)flags.isVPN=Boolean(data.is_vpn);
  if(data.egress_service?.type==='private_relay'&&/icloud|apple/i.test(data.egress_service.provider||''))flags.isRelay=true;
  const category = data.company?.type || data.asn?.type;
  type = flags.isMobile === true ? '移动网络' : flags.isDatacenter === true ? '托管 / 数据中心' : ({isp:'ISP 网络',business:'商业线路',hosting:'托管 / 数据中心',education:'教育网络',government:'政府网络'})[category] || null;
  // Missing flags never count as safe. This documented heuristic is NOT MyIP's private score.
  const weights = {isDatacenter:15,isProxy:20,isVPN:15,isTor:35,isAbuser:40};
  if (Object.keys(weights).every(key => flags[key] !== null)) {
    score = Math.max(0,100-Object.entries(weights).reduce((sum,[key,weight])=>sum+(flags[key]?weight:0),0));
    method = 'IPRay 参考分 v1：起始 100；数据中心 −15、代理 −20、VPN −15、Tor −35、滥用记录 −40，最低 0。仅在这 5 个标记均有数据时计算，不等同于 IPCheck.ing 综合评分，也不保证特定网站可用。IPAPI.is 不提供原生性。';
  } else method = '当前响应未提供完整风险标记，无法计算质量分。IPAPI.is 的匿名接口通常只提供地理信息；完整标记需要服务 API Key。原生性和 IPCheck.ing 综合分需单独的数据服务。';
  return { provider, flags, score, type, method };
}

export function globePoint(longitude, latitude, center = 0) {
  if (![longitude,latitude,center].every(v=>typeof v==='number'&&Number.isFinite(v)) || Math.abs(latitude)>90 || Math.abs(longitude)>180) return null;
  const radians = Math.PI / 180, lon = (longitude-center)*radians, lat = latitude*radians;
  return { x:170+96*Math.cos(lat)*Math.sin(lon), y:111-96*Math.sin(lat), visible:Math.cos(lat)*Math.cos(lon)>=0 };
}
