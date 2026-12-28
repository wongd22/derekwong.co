import {
  SCORELAB_PROXY_PREFIX,
  isProxyableOverlayUrl,
  isScorelabHost,
  overlayFrameSrc,
} from '../../shared/studio/overlay.js';

const PROXY_PREFIX = SCORELAB_PROXY_PREFIX;
const MAX_BYTES = 8_000_000;
const TIMEOUT_MS = 12_000;

export { isProxyableOverlayUrl, isScorelabHost, overlayFrameSrc };

const HOP_BY_HOP = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailers',
  'transfer-encoding',
  'upgrade',
  'host',
  'content-length',
  'content-encoding',
]);

function send(res, status, body, type = 'text/plain; charset=utf-8') {
  res.statusCode = status;
  res.setHeader('Content-Type', type);
  res.setHeader('Cache-Control', 'no-store');
  res.end(body);
}

function requestUrl(req) {
  return new URL(req.url || '/', 'http://studio.local');
}

async function readBody(req) {
  if (req.method === 'GET' || req.method === 'HEAD') return undefined;
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BYTES) throw new Error('Overlay proxy body is too large.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function copyResponseHeaders(upstream, res) {
  upstream.headers.forEach((value, key) => {
    const name = key.toLowerCase();
    if (HOP_BY_HOP.has(name)) return;
    if (name === 'content-security-policy' || name === 'x-frame-options') return;
    if (name === 'set-cookie') return;
    res.setHeader(key, value);
  });
}

export function rewriteScorelabHtml(html) {
  const boot = `<script data-studio-overlay-proxy>
(function () {
  var P = ${JSON.stringify(PROXY_PREFIX)};
  function rw(u) {
    try {
      var x = new URL(u, location.href);
      if (x.origin !== location.origin) return u;
      if (x.pathname.indexOf(P) === 0) return u;
      if (/^\\/(api|_next|workers|embed)\\b/.test(x.pathname) || /^\\/f29e3d9c01e3876f\\b/.test(x.pathname) || x.pathname === '/icon.ico') {
        return '/api/studio/overlay-asset?path=' + encodeURIComponent(x.pathname + x.search) + x.hash;
      }
    } catch (e) {}
    return u;
  }
  var ofetch = window.fetch;
  window.fetch = function (input, init) {
    if (typeof input === 'string') input = rw(input);
    else if (input && typeof Request !== 'undefined' && input instanceof Request) input = new Request(rw(input.url), input);
    return ofetch.call(this, input, init);
  };
  var open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url) {
    arguments[1] = rw(String(url));
    return open.apply(this, arguments);
  };
  var OW = window.Worker;
  if (OW) {
    window.Worker = function (url, opts) { return new OW(rw(String(url)), opts); };
    window.Worker.prototype = OW.prototype;
  }
})();
</script>`;

  let next = String(html).replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, '');
  next = next.replace(/<head([^>]*)>/i, `<head$1>${boot}`);
  next = next.replace(/\s(src|href)="(\/[^"]*)"/g, (_, attr, path) => {
    if (path.startsWith('//')) return ` ${attr}="${path}"`;
    return ` ${attr}="/api/studio/overlay-asset?path=${encodeURIComponent(path)}"`;
  });
  next = next.replace(/\s(src|href)='(\/[^']*)'/g, (_, attr, path) => {
    if (path.startsWith('//')) return ` ${attr}='${path}'`;
    return ` ${attr}='/api/studio/overlay-asset?path=${encodeURIComponent(path)}'`;
  });
  return next;
}

async function fetchUpstream(target, req) {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers || {})) {
    if (!value || HOP_BY_HOP.has(key.toLowerCase())) continue;
    if (key.toLowerCase() === 'origin' || key.toLowerCase() === 'referer') continue;
    headers.set(key, Array.isArray(value) ? value.join(',') : value);
  }
  headers.set('Referer', 'https://www.scorelab.tech/');
  headers.set('Origin', 'https://www.scorelab.tech');
  const body = await readBody(req);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(target, {
      method: req.method || 'GET',
      headers,
      body,
      redirect: 'follow',
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function writeUpstream(upstream, res, { rewriteHtml = false } = {}) {
  const type = upstream.headers.get('content-type') || 'application/octet-stream';
  copyResponseHeaders(upstream, res);
  res.statusCode = upstream.status;
  res.setHeader('Cache-Control', 'no-store');
  if (rewriteHtml && type.includes('text/html')) {
    const html = await upstream.text();
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(rewriteScorelabHtml(html));
    return;
  }
  const buf = Buffer.from(await upstream.arrayBuffer());
  if (buf.length > MAX_BYTES) {
    send(res, 502, 'Overlay asset is too large.');
    return;
  }
  res.end(buf);
}

export async function handleOverlayFrame(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    send(res, 405, 'Method not allowed.');
    return;
  }
  const url = requestUrl(req).searchParams.get('url');
  if (!isProxyableOverlayUrl(url)) {
    send(res, 400, 'Only ScoreLab overlay pages can be framed through this proxy.');
    return;
  }
  try {
    const upstream = await fetchUpstream(url, { ...req, method: 'GET', headers: req.headers });
    await writeUpstream(upstream, res, { rewriteHtml: true });
  } catch (error) {
    send(res, 502, error.message || 'Could not load the overlay page.');
  }
}

export async function handleScorelabProxy(req, res) {
  const local = requestUrl(req);
  let path = local.searchParams.get('path');
  if (path) {
    const extra = new URLSearchParams(local.search);
    extra.delete('path');
    const extraStr = extra.toString();
    if (extraStr) path += (path.includes('?') ? '&' : '?') + extraStr;
  } else {
    path = local.pathname;
    if (path.startsWith(PROXY_PREFIX)) path = path.slice(PROXY_PREFIX.length) || '/';
    path = `${path}${local.search}`;
  }
  if (!path.startsWith('/')) path = `/${path}`;
  if (path.includes('://') || path.includes('..')) {
    send(res, 400, 'Invalid overlay proxy path.');
    return;
  }
  const target = `https://www.scorelab.tech${path}`;
  try {
    const upstream = await fetchUpstream(target, req);
    const rewriteHtml = (upstream.headers.get('content-type') || '').includes('text/html');
    await writeUpstream(upstream, res, { rewriteHtml });
  } catch (error) {
    send(res, 502, error.message || 'Could not proxy the overlay asset.');
  }
}

export function isStudioOverlayProxyPath(pathname) {
  return pathname === '/api/studio/overlay-frame'
    || pathname === '/api/studio/overlay-asset'
    || pathname.startsWith('/api/studio/sl/')
    || pathname === '/api/studio/sl'
    || pathname.startsWith('/_next/')
    || pathname.startsWith('/workers/')
    || pathname.startsWith('/f29e3d9c01e3876f/');
}

export async function routeStudioOverlayProxy(req, res) {
  const pathname = requestUrl(req).pathname;
  if (pathname === '/api/studio/overlay-frame') {
    await handleOverlayFrame(req, res);
    return true;
  }
  if (pathname === '/api/studio/overlay-asset') {
    await handleScorelabProxy(req, res);
    return true;
  }
  if (isStudioOverlayProxyPath(pathname)) {
    await handleScorelabProxy(req, res);
    return true;
  }
  return false;
}
