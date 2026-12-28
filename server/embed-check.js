const TIMEOUT_MS = 6000;

function sourceMatches(source, display, target) {
  if (source === '*') return true;
  if (source === "'self'") return display.origin === target.origin;
  if (/^[a-z][a-z\d+.-]*:$/i.test(source)) return display.protocol === source.toLowerCase();
  const match = source.match(/^(?:([a-z][a-z\d+.-]*):\/\/)?(\*\.)?([^:/]+)(?::(\d+|\*))?/i);
  if (!match) return false;
  const [, scheme, wildcard, host, port] = match;
  if (scheme && `${scheme.toLowerCase()}:` !== display.protocol) return false;
  const name = display.hostname.toLowerCase();
  const wanted = host.toLowerCase();
  if (wildcard ? !name.endsWith(`.${wanted}`) : name !== wanted) return false;
  if (port === '*') return true;
  const defaultPort = display.protocol === 'https:' ? '443' : '80';
  return (port || defaultPort) === (display.port || defaultPort);
}

/** Applies the same rules a browser does to decide if `targetUrl` may be shown in a frame. */
export function framingAllowed(headers, targetUrl, displayOrigin) {
  const display = new URL(displayOrigin);
  const target = new URL(targetUrl);
  if (display.protocol === 'https:' && target.protocol === 'http:') return false;

  const ancestors = (headers.get('content-security-policy') || '')
    .split(',')
    .map((policy) => policy.split(';').map((part) => part.trim()).find((part) => /^frame-ancestors(\s|$)/i.test(part)))
    .filter(Boolean);
  if (ancestors.length) {
    return ancestors.every((directive) => directive.split(/\s+/).slice(1).some((source) => sourceMatches(source, display, target)));
  }

  const values = (headers.get('x-frame-options') || '').toLowerCase().split(',').map((value) => value.trim());
  if (values.includes('deny')) return false;
  if (values.includes('sameorigin')) return display.origin === target.origin;
  return true;
}

/** Visits the project once and reports whether it answers and whether it can be embedded. */
export async function checkEmbedding(url, displayOrigin) {
  try {
    const response = await fetch(url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; HoloboxStage/1.0)', accept: 'text/html,*/*' },
    });
    response.body?.cancel().catch(() => {});
    return { reachable: true, embeddable: framingAllowed(response.headers, response.url || url, displayOrigin) };
  } catch (error) {
    return { reachable: false, embeddable: false, reason: error.name === 'TimeoutError' ? 'timeout' : error.cause?.code || error.message };
  }
}
