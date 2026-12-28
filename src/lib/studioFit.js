export const OUTPUT_WIDTH = 1920;
export const OUTPUT_HEIGHT = 1080;

export function fitRect(srcW, srcH, dstW, dstH, mode = 'cover') {
  const sourceW = Math.max(1, srcW || 1);
  const sourceH = Math.max(1, srcH || 1);
  const scale = mode === 'contain'
    ? Math.min(dstW / sourceW, dstH / sourceH)
    : Math.max(dstW / sourceW, dstH / sourceH);
  const width = sourceW * scale;
  const height = sourceH * scale;
  return {
    x: (dstW - width) / 2,
    y: (dstH - height) / 2,
    width,
    height,
  };
}

export const OVERLAY_ZOOM_MIN = 1;
export const OVERLAY_ZOOM_MAX = 2;
export const OVERLAY_ZOOM_STEP = 0.05;
export const OVERLAY_ZOOM_DEFAULT = 1;

export function clampOverlayZoom(zoom) {
  const value = Number(zoom);
  if (!Number.isFinite(value)) return OVERLAY_ZOOM_DEFAULT;
  return Math.min(OVERLAY_ZOOM_MAX, Math.max(OVERLAY_ZOOM_MIN, value));
}

export function overlayZoomRect(zoom, dstW = OUTPUT_WIDTH, dstH = OUTPUT_HEIGHT) {
  const scale = clampOverlayZoom(zoom);
  const width = dstW * scale;
  const height = dstH * scale;
  return {
    x: (dstW - width) / 2,
    y: dstH - height,
    width,
    height,
    scale,
  };
}
