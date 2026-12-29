import { Readable } from 'node:stream';

function injectedShim(appId) {
  const prefix = `/app-proxy/${appId}`;
  return `<base href="${prefix}/">
<script>
(() => {
  const PREFIX = ${JSON.stringify(prefix)};
  const NativeFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    if (typeof input === 'string' && input.startsWith('/') && !input.startsWith(PREFIX + '/')) {
      input = PREFIX + input;
    } else if (input instanceof Request && new URL(input.url).origin === location.origin && !new URL(input.url).pathname.startsWith(PREFIX + '/')) {
      const u = new URL(input.url);
      input = new Request(PREFIX + u.pathname + u.search, input);
    }
    return NativeFetch(input, init);
  };
  const micListeners = [];
  window.addEventListener('message', (ev) => {
    if (!ev.data || ev.data.__holoboxMic !== true) return;
    const msg = new MessageEvent('message', { data: String(ev.data.text || 'mic-toggle') });
    for (const entry of micListeners) {
      try { entry.fn.call(entry.es, msg); } catch {}
    }
  });
  const NativeES = window.EventSource;
  if (!NativeES) return;
  window.EventSource = function(url, opts) {
    const es = new NativeES(url, opts);
    if (!String(url).includes('ntfy.sh')) return es;
    const unwrap = (ev) => {
      let data = ev.data;
      try {
        const parsed = JSON.parse(data);
        if (parsed && parsed.event === 'open') return null;
        if (parsed && typeof parsed.message === 'string') data = parsed.message;
      } catch {}
      return new MessageEvent(ev.type, { data, origin: ev.origin, lastEventId: ev.lastEventId });
    };
    const origAdd = es.addEventListener.bind(es);
    es.addEventListener = (type, fn, options) => {
      if (type !== 'message' || typeof fn !== 'function') return origAdd(type, fn, options);
      micListeners.push({ es, fn });
      return origAdd(type, (ev) => { const next = unwrap(ev); if (next) fn.call(es, next); }, options);
    };
    Object.defineProperty(es, 'onmessage', {
      set(fn) {
        if (typeof fn === 'function') micListeners.push({ es, fn });
        origAdd('message', (ev) => { const next = unwrap(ev); if (next && typeof fn === 'function') fn.call(es, next); });
      },
      configurable: true,
    });
    return es;
  };
  window.EventSource.prototype = NativeES.prototype;
})();
</script>`;
}

/** Proxies an external avatar app same-origin so ntfy.sh JSON payloads and /api/* calls work seamlessly. */
export async function handleAppProxy(request, response, catalog) {
  const appItem = catalog.app(request.params.id);
  if (!appItem || !/^https?:\/\//i.test(appItem.url)) return response.status(404).send('Not found');

  const base = new URL(appItem.url);
  const rel = request.url || '/';
  const [rawPath, rawQuery] = rel.split('?');
  const subPath = rawPath.replace(/^\/+/, '');
  const search = rawQuery !== undefined ? `?${rawQuery}` : base.search;
  const baseDir = base.pathname.endsWith('/') ? base.pathname : base.pathname.replace(/[^/]*$/, '');
  const target = new URL((subPath ? `/${subPath}` : baseDir) + search, base.origin);

  const headers = {};
  if (request.headers['content-type']) headers['content-type'] = request.headers['content-type'];
  if (request.headers.range) headers.range = request.headers.range;

  const hasBody = !['GET', 'HEAD'].includes(request.method);
  const body = hasBody ? await new Promise((resolve) => {
    const chunks = [];
    request.on('data', (c) => chunks.push(c));
    request.on('end', () => resolve(Buffer.concat(chunks)));
  }) : undefined;

  const upstream = await fetch(target, {
    method: request.method,
    headers,
    body,
    redirect: 'follow',
    signal: AbortSignal.timeout(30_000),
  });

  response.status(upstream.status);
  for (const key of ['content-type', 'content-range', 'accept-ranges', 'cache-control']) {
    const val = upstream.headers.get(key);
    if (val) response.setHeader(key, val);
  }

  const ct = upstream.headers.get('content-type') || '';
  if (ct.includes('text/html')) {
    let html = await upstream.text();
    const shim = injectedShim(appItem.id);
    html = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => `${m}\n${shim}`) : shim + html;
    return response.send(html);
  }

  if (!upstream.body) return response.end();
  Readable.fromWeb(upstream.body).pipe(response);
}
