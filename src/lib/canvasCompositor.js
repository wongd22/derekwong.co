import { OUTPUT_HEIGHT, OUTPUT_WIDTH, fitRect, overlayZoomRect } from './studioFit.js';

export { OUTPUT_HEIGHT, OUTPUT_WIDTH };

export function createCompositor({ canvas, getVideo, getOverlay, getPageOverlay }) {
  const ctx = canvas.getContext('2d', { alpha: false });
  canvas.width = OUTPUT_WIDTH;
  canvas.height = OUTPUT_HEIGHT;
  let raf = 0;
  let running = false;

  function drawPageOverlay(page) {
    if (!page?.source) return;
    const source = page.source;
    const ready = source instanceof HTMLVideoElement
      ? source.readyState >= 2
      : (source.width || source.videoWidth);
    if (!ready) return;
    const rect = overlayZoomRect(page.zoom);
    ctx.drawImage(source, rect.x, rect.y, rect.width, rect.height);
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
    },
  };
}
