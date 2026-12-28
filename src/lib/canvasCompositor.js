import { createChromaKeyer } from './chromaKey.js';
import { displayedRemaining, formatClock } from './studioClock.js';
import { OUTPUT_HEIGHT, OUTPUT_WIDTH, fitRect, overlayPlacementRect } from './studioFit.js';

export { OUTPUT_HEIGHT, OUTPUT_WIDTH };

function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function drawNativeOverlay(ctx, overlay, now = performance.now()) {
  if (!overlay?.visible) return;
  const width = 980;
  const height = 118;
  const x = (OUTPUT_WIDTH - width) / 2;
  const y = 36;

  ctx.save();
  roundRect(ctx, x, y, width, height, 16);
  ctx.fillStyle = 'rgba(12, 14, 18, 0.88)';
  ctx.fill();

  ctx.fillStyle = overlay.homeColor || '#d7a441';
  ctx.fillRect(x, y, 10, height);
  ctx.fillStyle = overlay.awayColor || '#4f8fbf';
  ctx.fillRect(x + width - 10, y, 10, height);

  if (overlay.logoImage && overlay.logoImage.complete && overlay.logoImage.naturalWidth) {
    const logoSize = 72;
    ctx.drawImage(overlay.logoImage, x + 24, y + 23, logoSize, logoSize);
  }

  const left = overlay.logoImage ? x + 112 : x + 36;
  ctx.fillStyle = '#f4efe6';
  ctx.font = '600 28px Manrope, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(String(overlay.homeName || 'HOME').slice(0, 14), left, y + 38);

  ctx.font = '700 52px Manrope, sans-serif';
  ctx.fillText(String(overlay.homeScore ?? 0), left, y + 84);

  ctx.textAlign = 'right';
  ctx.font = '600 28px Manrope, sans-serif';
  ctx.fillText(String(overlay.awayName || 'AWAY').slice(0, 14), x + width - 36, y + 38);
  ctx.font = '700 52px Manrope, sans-serif';
  ctx.fillText(String(overlay.awayScore ?? 0), x + width - 36, y + 84);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 48px Manrope, sans-serif';
  ctx.fillText(formatClock(displayedRemaining(overlay.clock, now)), OUTPUT_WIDTH / 2, y + 52);
  ctx.fillStyle = '#c8c0b4';
  ctx.font = '600 22px Manrope, sans-serif';
  ctx.fillText(String(overlay.period || 'Q1'), OUTPUT_WIDTH / 2, y + 92);
  ctx.restore();
}

export function createCompositor({ canvas, getVideo, getOverlay, getPageOverlay }) {
  const ctx = canvas.getContext('2d', { alpha: false });
  canvas.width = OUTPUT_WIDTH;
  canvas.height = OUTPUT_HEIGHT;
  const keyer = createChromaKeyer();
  let raf = 0;
  let running = false;

  function drawPageOverlay(page) {
    if (!page?.source) return;
    const source = page.source;
    const ready = source instanceof HTMLVideoElement
      ? source.readyState >= 2
      : (source.width || source.videoWidth);
    if (!ready) return;
    const rect = overlayPlacementRect(page.placement || 'full');
    if (page.key?.enabled) {
      keyer.draw(ctx, source, rect.x, rect.y, rect.width, rect.height, page.key);
    } else {
      ctx.drawImage(source, rect.x, rect.y, rect.width, rect.height);
    }
  }

  function frame() {
    if (!running) return;
    ctx.fillStyle = '#050608';
    ctx.fillRect(0, 0, OUTPUT_WIDTH, OUTPUT_HEIGHT);

    const video = getVideo?.();
    if (video && video.readyState >= 2 && video.videoWidth) {
      const overlay = getOverlay?.() || {};
      const rect = fitRect(video.videoWidth, video.videoHeight, OUTPUT_WIDTH, OUTPUT_HEIGHT, overlay.fitMode || 'cover');
      ctx.drawImage(video, rect.x, rect.y, rect.width, rect.height);
    }

    drawPageOverlay(getPageOverlay?.());
    drawNativeOverlay(ctx, getOverlay?.(), performance.now());
    raf = requestAnimationFrame(frame);
  }

  return {
    start() {
      if (running) return;
      running = true;
      raf = requestAnimationFrame(frame);
    },
    stop() {
      running = false;
      cancelAnimationFrame(raf);
    },
    captureStream(fps = 30) {
      return canvas.captureStream(fps);
    },
    destroy() {
      this.stop();
      keyer.destroy();
    },
  };
}
