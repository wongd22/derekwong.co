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

export function overlayPlacementRect(placement, dstW = OUTPUT_WIDTH, dstH = OUTPUT_HEIGHT) {
  if (placement === 'bottom') {
    const height = Math.round(dstH * 0.22);
    return { x: 0, y: dstH - height, width: dstW, height };
  }
  if (placement === 'top') {
    const height = Math.round(dstH * 0.22);
    return { x: 0, y: 0, width: dstW, height };
  }
  if (placement === 'corner') {
    const width = Math.round(dstW * 0.38);
    const height = Math.round(dstH * 0.28);
    return { x: dstW - width - 36, y: dstH - height - 36, width, height };
  }
  return { x: 0, y: 0, width: dstW, height: dstH };
}
