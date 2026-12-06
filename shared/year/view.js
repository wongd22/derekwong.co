// Viewport geometry for the year board.
// Coordinates are CSS pixels. The board origin is its top left, before scale.
// The viewport origin is the clip window's top left.

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function fitTransform({ viewW, viewH, boardW, boardH, pad }) {
  const scale = Math.min((viewW - pad * 2) / boardW, (viewH - pad * 2) / boardH);
  return {
    scale,
    x: (viewW - boardW * scale) / 2,
    y: (viewH - boardH * scale) / 2,
  };
}

export function zoomAt({ viewX, viewY, scale, pointX, pointY, nextScale, minScale, maxScale }) {
  const clamped = clamp(nextScale, minScale, maxScale);
  const boardX = (pointX - viewX) / scale;
  const boardY = (pointY - viewY) / scale;
  return {
    scale: clamped,
    x: pointX - boardX * clamped,
    y: pointY - boardY * clamped,
  };
}

export function pinchTransform({
  startScale,
  startX,
  startY,
  startMid,
  nextMid,
  startDist,
  nextDist,
  minScale,
  maxScale,
}) {
  const scale = clamp(startScale * (nextDist / Math.max(startDist, 1)), minScale, maxScale);
  const boardX = (startMid.x - startX) / startScale;
  const boardY = (startMid.y - startY) / startScale;
  return {
    scale,
    x: nextMid.x - boardX * scale,
    y: nextMid.y - boardY * scale,
  };
}

export function frameTransform({
  viewW,
  viewH,
  left,
  top,
  width,
  height,
  pad,
  minScale,
  maxScale,
}) {
  const scale = clamp(
    Math.min((viewW - pad * 2) / width, (viewH - pad * 2) / height),
    minScale,
    maxScale,
  );
  return {
    scale,
    x: (viewW - width * scale) / 2 - left * scale,
    y: (viewH - height * scale) / 2 - top * scale,
  };
}

export function clampPan({ x, y, scale, viewW, viewH, boardW, boardH, margin }) {
  const width = boardW * scale;
  const height = boardH * scale;
  let nextX = x;
  let nextY = y;
  if (width <= viewW) nextX = (viewW - width) / 2;
  else nextX = Math.min(margin, Math.max(viewW - width - margin, x));
  if (height <= viewH) nextY = (viewH - height) / 2;
  else nextY = Math.min(margin, Math.max(viewH - height - margin, y));
  return { x: nextX, y: nextY, scale };
}

export const MAX_SCALE = 3;
export const OVERVIEW_SCALE = 0.7;
