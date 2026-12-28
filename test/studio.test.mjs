import test from 'node:test';
import assert from 'node:assert/strict';
import { fitRect, overlayZoomRect } from '../src/lib/studioFit.js';
import {
  createClock,
  displayedRemaining,
  formatClock,
  parseClockInput,
  startClock,
  stopClock,
} from '../src/lib/studioClock.js';
import {
  extensionForMime,
  pickRecorderMimeType,
  recordingFilename,
} from '../src/lib/recorderFormat.js';
import { classifyOverlayUrl, inspectOverlayRaster, overlayFrameSrc } from '../src/lib/overlayPage.js';
import { rewriteScorelabHtml } from '../server/studio/overlayProxy.js';
import { isProxyableOverlayUrl } from '../shared/studio/overlay.js';
import { createWhipClient } from '../src/lib/whipClient.js';

test('cover fills the 1080p canvas without letterboxing a 4:3 camera', () => {
  const rect = fitRect(1440, 1080, 1920, 1080, 'cover');
  assert.equal(rect.width, 1920);
  assert.ok(rect.height > 1080);
  assert.ok(rect.y < 0);
});

test('contain keeps the whole camera frame inside 1080p', () => {
  const rect = fitRect(1440, 1080, 1920, 1080, 'contain');
  assert.equal(rect.height, 1080);
  assert.equal(rect.width, 1440);
  assert.equal(rect.x, 240);
});

test('overlay zoom stays bottom-anchored so the score bar grows upward', () => {
  assert.deepEqual(overlayZoomRect(1), { x: 0, y: 0, width: 1920, height: 1080, scale: 1 });
  const zoomed = overlayZoomRect(1.5);
  assert.equal(zoomed.scale, 1.5);
  assert.equal(zoomed.width, 2880);
  assert.equal(zoomed.height, 1620);
  assert.equal(zoomed.x, -480);
  assert.equal(zoomed.y + zoomed.height, 1080);
  assert.equal(overlayZoomRect(0.2).scale, 1);
  assert.equal(overlayZoomRect(9).scale, 2);
});

test('game clock counts down from a monotonic start and shows tenths in the last minute', () => {
  const started = startClock(createClock(1500), 1000);
  assert.equal(displayedRemaining(started, 1300), 1200);
  const stopped = stopClock(started, 1300);
  assert.equal(stopped.running, false);
  assert.equal(stopped.remainingMs, 1200);
  assert.equal(formatClock(65_000), '01:05');
  assert.equal(formatClock(12_340), '12.3');
  assert.equal(parseClockInput('10:00'), 600_000);
  assert.equal(parseClockInput('9.5'), 9500);
});

test('recorder prefers mp4, then vp9, and names the file with the start timestamp', () => {
  const mime = pickRecorderMimeType((type) => type === 'video/webm;codecs=vp9,opus' || type === 'video/webm');
  assert.equal(mime, 'video/webm;codecs=vp9,opus');
  assert.equal(extensionForMime('video/mp4'), 'mp4');
  assert.equal(recordingFilename(1766926440000, 'video/webm;codecs=vp9,opus'), 'match_1766926440000.webm');
  assert.equal(recordingFilename(1766926440000, 'video/mp4'), 'match_1766926440000.mp4');
});

function paintRaster(width, height, paint) {
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      const [r, g, b, a] = paint(x, y);
      pixels[i] = r;
      pixels[i + 1] = g;
      pixels[i + 2] = b;
      pixels[i + 3] = a;
    }
  }
  return pixels;
}

test('overlay raster rejects the ScoreLab loading screen and an unstyled text paint', () => {
  const width = 192;
  const height = 108;
  const loading = inspectOverlayRaster(paintRaster(width, height, () => [255, 255, 255, 255]), width, height, 4);
  assert.equal(loading.loadingScreen, true);
  assert.equal(loading.usable, false);

  const unstyled = inspectOverlayRaster(paintRaster(width, height, (x, y) => (
    x < 70 && y > 20 && y < 50 ? [0, 0, 0, 255] : [0, 0, 0, 0]
  )), width, height, 4);
  assert.equal(unstyled.unstyled, true);
  assert.equal(unstyled.usable, false);

  const bar = inspectOverlayRaster(paintRaster(width, height, (x, y) => (
    y > 86 && x > 30 && x < 160 ? [245, 245, 245, 255] : [0, 0, 0, 0]
  )), width, height, 4);
  assert.equal(bar.usable, true);
});

test('overlay URLs distinguish same-origin pages from other sites', () => {
  const local = classifyOverlayUrl('/studio/overlay', 'https://derekwong.co/studio');
  assert.equal(local.ok, true);
  assert.equal(local.sameOrigin, true);
  assert.equal(local.builtin, true);

  const other = classifyOverlayUrl('https://example.com/board', 'https://derekwong.co/studio');
  assert.equal(other.ok, true);
  assert.equal(other.sameOrigin, false);
  assert.equal(other.proxy, false);
  assert.equal(other.readable, false);

  const scorelab = classifyOverlayUrl(
    'https://www.scorelab.tech/embed/components/live-match?matchId=6af97e5ec5ddfe0dfc2cad0a&style=simple',
    'https://derekwong.co/studio'
  );
  assert.equal(scorelab.ok, true);
  assert.equal(scorelab.sameOrigin, false);
  assert.equal(scorelab.proxy, true);
  assert.equal(scorelab.readable, true);
  assert.match(overlayFrameSrc(scorelab), /^\/api\/studio\/overlay-frame\?url=/);
  assert.equal(isProxyableOverlayUrl('https://evil.example/embed'), false);

  const rewritten = rewriteScorelabHtml('<html><head><script src="/_next/static/chunk.js"></script></head><body><noscript><iframe src="https://www.googletagmanager.com/ns.html?id=GTM-TEST"></iframe></noscript></body></html>');
  assert.match(rewritten, /data-studio-overlay-proxy/);
  assert.match(rewritten, /src="\/api\/studio\/overlay-asset\?path=%2F_next%2Fstatic%2Fchunk.js"/);
  assert.doesNotMatch(rewritten, /googletagmanager/);
  assert.doesNotMatch(rewritten, /<noscript/i);

  const bad = classifyOverlayUrl('javascript:alert(1)', 'https://derekwong.co/studio');
  assert.equal(bad.ok, false);
});

test('WHIP client posts an SDP offer and can disconnect cleanly', async () => {
  const calls = [];
  class FakePeer {
    constructor() {
      this.iceGatheringState = 'complete';
      this.connectionState = 'new';
      this.localDescription = null;
      this.listeners = {};
    }
    addTransceiver() {}
    addEventListener(name, fn) {
      this.listeners[name] = fn;
    }
    async createOffer() {
      return { type: 'offer', sdp: 'v=0-offer' };
    }
    async setLocalDescription(offer) {
      this.localDescription = offer;
    }
    async setRemoteDescription(answer) {
      this.remote = answer;
      this.connectionState = 'connected';
      this.listeners.connectionstatechange?.();
    }
    getSenders() {
      return [];
    }
    close() {
      this.closed = true;
    }
  }

  const fetchImpl = async (url, options) => {
    calls.push({ url, method: options.method, headers: options.headers, body: options.body });
    if (options.method === 'POST') {
      return {
        status: 201,
        headers: { get: (name) => (name === 'Location' ? '/session/1' : null) },
        text: async () => 'v=0-answer',
      };
    }
    return { status: 200, headers: { get: () => null }, text: async () => '' };
  };

  const client = createWhipClient({ RTCPeerConnectionImpl: FakePeer, fetchImpl });
  const stream = {
    getVideoTracks: () => [{ id: 'v' }],
    getAudioTracks: () => [{ id: 'a' }],
  };

  const live = await client.connect({
    endpoint: 'https://relay.example/live/whip',
    token: 'test-token',
    stream,
  });
  assert.equal(live.state, 'live');
  assert.equal(calls[0].method, 'POST');
  assert.equal(calls[0].headers.Authorization, 'Bearer test-token');
  assert.equal(calls[0].body, 'v=0-offer');

  await client.disconnect();
  assert.equal(client.getState().state, 'idle');
  assert.equal(calls[1].method, 'DELETE');
  assert.equal(calls[1].url, 'https://relay.example/session/1');
});
