// Non-secret request identifiers and abort scopes work on HTTP and older browsers.
let sequence = 0;
export function requestId(cryptoAPI = globalThis.crypto) {
  sequence = (sequence + 1) % 0xffffff;
  const prefix = Date.now().toString(36) + sequence.toString(36);
  try {
    if (typeof cryptoAPI?.getRandomValues === 'function') {
      const bytes = cryptoAPI.getRandomValues(new Uint8Array(8));
      return prefix + Array.from(bytes, byte => byte.toString(16).padStart(2,'0')).join('');
    }
  } catch { /* A unique DNS/cache label does not require an authentication token. */ }
  return prefix + Math.random().toString(36).slice(2,14);
}

export function requestScope(parent, timeout) {
  const controller = new AbortController();
  let timedOut = false;
  const cancel = () => controller.abort();
  if (parent?.aborted) cancel(); else parent?.addEventListener('abort',cancel,{once:true});
  const timer = setTimeout(() => {timedOut=true;cancel();},timeout);
  return {signal:controller.signal, get timedOut(){return timedOut;}, close(){clearTimeout(timer);parent?.removeEventListener('abort',cancel);} };
}

export function pause(ms, signal) {
  return new Promise(resolve => {
    if(signal?.aborted)return resolve();
    const done=()=>{clearTimeout(timer);signal?.removeEventListener('abort',done);resolve();};
    const timer=setTimeout(done,ms);signal?.addEventListener('abort',done,{once:true});
  });
}
