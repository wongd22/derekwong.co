const SCORELAB_HOSTS = new Set(['www.scorelab.tech', 'scorelab.tech']);

export const SCORELAB_PROXY_PREFIX = '/api/studio/sl';

export function isScorelabHost(hostname) {
  return SCORELAB_HOSTS.has(String(hostname || '').toLowerCase());
}

export function isProxyableOverlayUrl(input) {
  try {
    const url = new URL(input);
    return url.protocol === 'https:' && isScorelabHost(url.hostname);
  } catch {
    return false;
  }
}

export function overlayFrameSrc(info) {
  if (!info?.ok) return '';
  if (info.sameOrigin) return info.href;
  if (info.proxy) return `/api/studio/overlay-frame?url=${encodeURIComponent(info.href)}`;
  return info.href;
}
