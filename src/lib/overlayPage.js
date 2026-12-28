import { isProxyableOverlayUrl, overlayFrameSrc } from '../../shared/studio/overlay.js';

export const OVERLAY_CHANNEL = 'derekwong-studio-overlay';
export const BUILTIN_OVERLAY_PATH = '/studio/overlay';
export { overlayFrameSrc };

export function resolveOverlayUrl(input, baseHref = typeof location === 'undefined' ? 'https://derekwong.co/' : location.href) {
  const raw = String(input || '').trim();
  if (!raw) return null;
  try {
    return new URL(raw, baseHref);
  } catch {
    return null;
  }
}

export function classifyOverlayUrl(input, baseHref = typeof location === 'undefined' ? 'https://derekwong.co/' : location.href) {
  const url = resolveOverlayUrl(input, baseHref);
  if (!url) {
    return { ok: false, reason: 'Enter a valid overlay page URL.' };
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return { ok: false, reason: 'Overlay pages must be http or https.' };
  }
  const base = new URL(baseHref);
  const sameOrigin = url.origin === base.origin;
  const proxy = !sameOrigin && isProxyableOverlayUrl(url.href);
  return {
    ok: true,
    href: url.href,
    origin: url.origin,
    sameOrigin,
    proxy,
    readable: sameOrigin || proxy,
    builtin: sameOrigin && url.pathname === BUILTIN_OVERLAY_PATH,
  };
}

export function canReadIframeDocument(iframe) {
  try {
    return Boolean(iframe?.contentDocument?.documentElement);
  } catch {
    return false;
  }
}

export function overlayCaptureSupport() {
  const elementCapture = typeof RestrictionTarget !== 'undefined' && typeof RestrictionTarget.fromElement === 'function';
  const regionCapture = typeof CropTarget !== 'undefined' && typeof CropTarget.fromElement === 'function';
  const displayMedia = typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getDisplayMedia);
  return {
    displayMedia,
    elementCapture,
    regionCapture,
    pixelCapture: displayMedia && (elementCapture || regionCapture),
  };
}

export function overlayDocumentReady(doc) {
  if (!doc?.documentElement || !doc.body) return false;
  const text = String(doc.body.innerText || '');
  if (/\bLoading\.\.\./.test(text) && !/FOUL|TIMEOUT|SCORELAB|九龍|港島/i.test(text)) return false;
  for (const sheet of [...(doc.styleSheets || [])]) {
    try {
      void sheet.cssRules;
    } catch {
      return false;
    }
  }
  return true;
}

export function inspectOverlayRaster(pixels, width, height, step = 8) {
  let samples = 0;
  let opaque = 0;
  let white = 0;
  let darkUpperLeft = 0;
  let lightBottom = 0;
  let bottomSamples = 0;
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const i = (y * width + x) * 4;
      const r = pixels[i];
      const g = pixels[i + 1];
      const b = pixels[i + 2];
      const a = pixels[i + 3];
      samples += 1;
      if (a > 24) opaque += 1;
      if (a > 200 && r > 240 && g > 240 && b > 240) white += 1;
      if (y < height * 0.72 && x < width * 0.45 && a > 180 && r < 40 && g < 40 && b < 40) darkUpperLeft += 1;
      if (y > height * 0.78) {
        bottomSamples += 1;
        if (a > 180 && r > 180 && g > 180 && b > 180) lightBottom += 1;
      }
    }
  }
  const whiteRatio = samples ? white / samples : 0;
  const unstyled = darkUpperLeft > 12 && lightBottom < Math.max(8, bottomSamples * 0.08);
  return {
    samples,
    opaque,
    whiteRatio,
    darkUpperLeft,
    lightBottom,
    loadingScreen: whiteRatio > 0.55,
    unstyled,
    usable: whiteRatio <= 0.55 && !unstyled && opaque > 0,
  };
}

export function overlayRasterLooksUsable(canvas) {
  if (!canvas?.width || !canvas?.height) return false;
  const ctx = canvas.getContext?.('2d');
  if (!ctx) return false;
  const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return inspectOverlayRaster(data, width, height).usable;
}

export async function rasterizeSameOriginIframe(iframe, html2canvasImpl) {
  if (!canReadIframeDocument(iframe)) {
    throw new Error('This overlay page is not same-origin, so the browser will not let the studio read its pixels.');
  }
  const html2canvas = html2canvasImpl || (await import('html2canvas')).default;
  const doc = iframe.contentDocument;
  if (doc.fonts?.ready) {
    try {
      await doc.fonts.ready;
    } catch {
      // FontFaceSet can reject if the iframe navigates while fonts settle.
    }
  }
  const width = Math.max(doc.documentElement.scrollWidth, iframe.clientWidth, 1920);
  const height = Math.max(doc.documentElement.scrollHeight, iframe.clientHeight, 1080);
  return html2canvas(doc.documentElement, {
    backgroundColor: null,
    width,
    height,
    windowWidth: width,
    windowHeight: height,
    scale: 1,
    logging: false,
    useCORS: true,
    imageTimeout: 1500,
    ignoreElements: (element) => element.tagName === 'NOSCRIPT' || Boolean(element.closest?.('noscript')),
    onclone: (clonedDoc) => {
      clonedDoc.querySelectorAll('noscript').forEach((node) => node.remove());
    },
  });
}

export async function startOverlayPixelCapture(element) {
  if (!element) throw new Error('Overlay stage is missing.');
  const support = overlayCaptureSupport();
  if (!support.displayMedia) {
    throw new Error('This browser cannot capture tab pixels. Use desktop Chrome or Edge.');
  }

  const stream = await navigator.mediaDevices.getDisplayMedia({
    preferCurrentTab: true,
    video: { frameRate: 30 },
    audio: false,
  });
  const track = stream.getVideoTracks()[0];
  if (!track) {
    stream.getTracks().forEach((item) => item.stop());
    throw new Error('Tab capture did not return a video track.');
  }

  try {
    if (support.elementCapture && typeof track.restrictTo === 'function') {
      const target = await RestrictionTarget.fromElement(element);
      await track.restrictTo(target);
    } else if (support.regionCapture && typeof track.cropTo === 'function') {
      const target = await CropTarget.fromElement(element);
      await track.cropTo(target);
    } else {
      throw new Error('This browser can share the tab, but it cannot crop to the overlay stage.');
    }
  } catch (error) {
    stream.getTracks().forEach((item) => item.stop());
    throw error;
  }

  return stream;
}

export function stopMediaStream(stream) {
  stream?.getTracks?.().forEach((track) => track.stop());
}
