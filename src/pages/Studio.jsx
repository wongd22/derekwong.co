import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import '@fontsource/manrope/latin-400.css';
import '@fontsource/manrope/latin-500.css';
import '@fontsource/manrope/latin-600.css';
import '@fontsource/manrope/latin-700.css';
import useWakeLock from '../lib/useWakeLock.js';
import useMediaDevices, { RESOLUTION_PRESETS } from '../hooks/useMediaDevices.js';
import useRecorder from '../hooks/useRecorder.js';
import { createAudioMixer } from '../lib/audioMixer.js';
import { createCompositor } from '../lib/canvasCompositor.js';
import {
  OVERLAY_ZOOM_DEFAULT,
  OVERLAY_ZOOM_MAX,
  OVERLAY_ZOOM_MIN,
  OVERLAY_ZOOM_STEP,
  clampOverlayZoom,
} from '../lib/studioFit.js';
import {
  canReadIframeDocument,
  classifyOverlayUrl,
  overlayFrameSrc,
  rasterizeSameOriginIframe,
  stopMediaStream,
} from '../lib/overlayPage.js';
import { createWhipClient } from '../lib/whipClient.js';
import '../styles/studio.css';

const SCORELAB_OVERLAY_URL = 'https://www.scorelab.tech/embed/components/live-match?matchId=6af97e5ec5ddfe0dfc2cad0a&style=simple';

export default function Studio() {
  const media = useMediaDevices();
  const recorder = useRecorder();
  const canvasRef = useRef(null);
  const videoRef = useRef(null);
  const iframeRef = useRef(null);
  const meterRef = useRef(null);
  const overlayRef = useRef({ fitMode: 'cover' });
  const pageOverlayRef = useRef({ source: null, enabled: true, zoom: OVERLAY_ZOOM_DEFAULT });
  const compositorRef = useRef(null);
  const mixerRef = useRef(null);
  const whipRef = useRef(null);
  const rasterCanvasRef = useRef(null);
  const programStreamRef = useRef(null);

  const [fitMode, setFitMode] = useState('cover');
  const [muted, setMuted] = useState(false);
  const [pageEnabled, setPageEnabled] = useState(true);
  const [pageZoom, setPageZoom] = useState(OVERLAY_ZOOM_DEFAULT);
  const [pageUrl, setPageUrl] = useState(SCORELAB_OVERLAY_URL);
  const [pageInfo, setPageInfo] = useState(() => classifyOverlayUrl(SCORELAB_OVERLAY_URL));
  const [pageMode, setPageMode] = useState('idle');
  const [pageError, setPageError] = useState('');
  const [whipOpen, setWhipOpen] = useState(false);
  const [whipEndpoint, setWhipEndpoint] = useState('');
  const [whipToken, setWhipToken] = useState('');
  const [whip, setWhip] = useState({ state: 'idle', label: 'Idle', error: '' });
  const [studioError, setStudioError] = useState('');

  const live = whip.state === 'live' || whip.state === 'connecting';
  useWakeLock(recorder.recording || live);

  useEffect(() => {
    overlayRef.current = { fitMode };
  }, [fitMode]);

  useEffect(() => {
    document.title = 'Live studio';
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);

  useEffect(() => {
    whipRef.current = createWhipClient();
    const unsubscribe = whipRef.current.subscribe(setWhip);
    return () => {
      unsubscribe();
      whipRef.current?.disconnect();
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const compositor = createCompositor({
      canvas,
      getVideo: () => videoRef.current,
      getOverlay: () => overlayRef.current,
      getPageOverlay: () => (pageOverlayRef.current.enabled ? pageOverlayRef.current : null),
    });
    compositorRef.current = compositor;
    compositor.start();
    return () => compositor.destroy();
  }, []);

  useEffect(() => {
    pageOverlayRef.current = {
      ...pageOverlayRef.current,
      enabled: pageEnabled,
      zoom: pageZoom,
    };
  }, [pageEnabled, pageZoom]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.srcObject = media.stream;
    if (media.stream) video.play().catch(() => {});
  }, [media.stream]);

  useEffect(() => {
    let cancelled = false;
    async function attachAudio() {
      if (!media.stream) return;
      if (!mixerRef.current) mixerRef.current = createAudioMixer();
      await mixerRef.current.resume();
      if (cancelled) return;
      mixerRef.current.connectMic(media.stream);
      mixerRef.current.setMuted(muted);
    }
    attachAudio();
    return () => {
      cancelled = true;
    };
  }, [media.stream, muted]);

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const mixer = mixerRef.current;
      if (mixer && meterRef.current) {
        meterRef.current.style.width = `${Math.round(mixer.getLevel() * 100)}%`;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    function onLeave(event) {
      if (!recorder.recording && whip.state !== 'live' && whip.state !== 'connecting') return;
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('beforeunload', onLeave);
    return () => window.removeEventListener('beforeunload', onLeave);
  }, [recorder.recording, whip.state]);

  useEffect(() => () => {
    mixerRef.current?.close();
    stopMediaStream(programStreamRef.current);
  }, []);

  useEffect(() => {
    if (!pageEnabled || !pageInfo.ok) {
      pageOverlayRef.current.source = null;
      return undefined;
    }

    let cancelled = false;
    let timer = 0;

    async function rasterLoop() {
      const iframe = iframeRef.current;
      if (!iframe || cancelled) return;
      if (!canReadIframeDocument(iframe)) {
        setPageMode('blocked');
        setPageError('This page cannot be painted onto the program canvas. Use a ScoreLab embed URL or a page on this site.');
        pageOverlayRef.current.source = null;
        return;
      }
      try {
        const canvas = await rasterizeSameOriginIframe(iframe);
        if (cancelled) return;
        rasterCanvasRef.current = canvas;
        pageOverlayRef.current.source = canvas;
        setPageMode('raster');
        setPageError('');
      } catch (error) {
        if (!cancelled) {
          setPageError(error.message || 'Could not rasterize the overlay page.');
        }
      }
      if (!cancelled) timer = window.setTimeout(rasterLoop, 280);
    }

    timer = window.setTimeout(rasterLoop, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [pageEnabled, pageInfo, pageMode, pageUrl]);

  async function startCapture() {
    setStudioError('');
    const stream = await media.start();
    if (!stream) return;
    if (!mixerRef.current) mixerRef.current = createAudioMixer();
    await mixerRef.current.resume();
    mixerRef.current.connectMic(stream);
  }

  async function switchCamera(id) {
    media.setCameraId(id);
    if (media.stream) await media.start({ cameraId: id });
  }

  async function switchMic(id) {
    media.setMicId(id);
    if (media.stream) await media.start({ micId: id });
  }

  async function changeResolution(value) {
    media.setResolution(value);
    if (media.stream) await media.start({ resolution: value });
  }

  async function changeFps(value) {
    const next = Number(value);
    media.setFps(next);
    if (media.stream) await media.start({ fps: next });
  }

  function programStream() {
    const compositor = compositorRef.current;
    if (!compositor) return null;
    stopMediaStream(programStreamRef.current);
    const canvasStream = compositor.captureStream(media.fps || 30);
    const mixed = mixerRef.current?.getOutputStream();
    mixed?.getAudioTracks?.().forEach((track) => canvasStream.addTrack(track));
    programStreamRef.current = canvasStream;
    return canvasStream;
  }

  async function toggleRecord() {
    setStudioError('');
    if (recorder.recording) {
      await recorder.stop();
      return;
    }
    if (!media.stream) {
      setStudioError('Start the camera before recording.');
      return;
    }
    recorder.start(programStream());
  }

  async function toggleLive() {
    setStudioError('');
    if (whip.state === 'live' || whip.state === 'connecting') {
      await whipRef.current.disconnect();
      return;
    }
    if (!media.stream) {
      setStudioError('Start the camera before going live.');
      return;
    }
    try {
      await whipRef.current.connect({
        endpoint: whipEndpoint.trim(),
        token: whipToken.trim(),
        stream: programStream(),
      });
    } catch (error) {
      setStudioError(error.message || 'WHIP connection failed. Local recording still works.');
    }
  }

  function loadOverlayPage(event) {
    event.preventDefault();
    const next = classifyOverlayUrl(pageUrl);
    setPageInfo(next);
    setPageError(next.ok ? '' : next.reason);
    setPageMode(next.ok ? 'loading' : 'idle');
    if (next.ok && !next.readable) {
      setPageMode('blocked');
      setPageError('This page cannot be painted onto the program canvas. Use a ScoreLab embed URL or a page on this site.');
    }
  }

  async function onSecondaryFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!mixerRef.current) mixerRef.current = createAudioMixer();
    await mixerRef.current.resume();
    await mixerRef.current.connectSecondaryFile(file);
  }

  const iframeSrc = overlayFrameSrc(pageInfo);
  const zoomPercent = Math.round(pageZoom * 100);

  function changeZoom(next) {
    setPageZoom(clampOverlayZoom(next));
  }

  return (
    <div className="studio-shell">
      <header className="studio-top">
        <Link to="/">Back</Link>
        <h1>Live studio</h1>
        <div className="studio-status">
          <span className={`studio-pill ${recorder.recording ? 'is-rec' : ''}`}>
            {recorder.recording ? 'Recording' : 'Standby'}
          </span>
          <span className={`studio-pill ${whip.state === 'live' ? 'is-live' : ''}`}>{whip.label}</span>
        </div>
      </header>

      <section className="studio-overlay-bar studio-panel">
        <h2>Web page overlay</h2>
        <form onSubmit={loadOverlayPage}>
          <label className="studio-field">
            Overlay page URL
            <input
              value={pageUrl}
              onChange={(event) => setPageUrl(event.target.value)}
              placeholder="https://www.scorelab.tech/embed/…"
            />
          </label>
          <div className="studio-actions">
            <button type="submit">Load page</button>
            <button type="button" onClick={() => setPageEnabled((value) => !value)}>
              {pageEnabled ? 'Hide page overlay' : 'Show page overlay'}
            </button>
          </div>
        </form>
        <div className="studio-zoom">
          <label className="studio-zoom-label" htmlFor="studio-overlay-zoom">Overlay zoom</label>
          <div className="studio-zoom-row">
            <button
              type="button"
              onClick={() => changeZoom(pageZoom - OVERLAY_ZOOM_STEP)}
              disabled={pageZoom <= OVERLAY_ZOOM_MIN}
              aria-label="Zoom overlay out"
            >
              −
            </button>
            <input
              id="studio-overlay-zoom"
              type="range"
              min={OVERLAY_ZOOM_MIN}
              max={OVERLAY_ZOOM_MAX}
              step={OVERLAY_ZOOM_STEP}
              value={pageZoom}
              onChange={(event) => changeZoom(event.target.value)}
            />
            <button
              type="button"
              onClick={() => changeZoom(pageZoom + OVERLAY_ZOOM_STEP)}
              disabled={pageZoom >= OVERLAY_ZOOM_MAX}
              aria-label="Zoom overlay in"
            >
              +
            </button>
            <span className="studio-zoom-value">{zoomPercent}%</span>
          </div>
        </div>
        {pageError ? <p className="studio-error">{pageError}</p> : null}
        {iframeSrc ? (
          <iframe
            key={iframeSrc}
            ref={iframeRef}
            className="studio-overlay-source"
            title="Overlay page"
            src={iframeSrc}
            tabIndex={-1}
            aria-hidden="true"
            onLoad={() => {
              if (canReadIframeDocument(iframeRef.current)) {
                setPageMode('raster');
                setPageError('');
              } else {
                setPageMode('blocked');
                setPageError('This page cannot be painted onto the program canvas. Use a ScoreLab embed URL or a page on this site.');
              }
            }}
          />
        ) : null}
      </section>

      <div className="studio-layout">
        <section>
          <div className="studio-preview-wrap">
            <canvas ref={canvasRef} className="studio-preview" width="1920" height="1080" />
            <video ref={videoRef} className="studio-hidden-video" playsInline muted autoPlay />
            <div className="studio-meta">
              <span>{media.settings.width ? `${media.settings.width}×${media.settings.height}` : 'No camera yet'}</span>
              <span>{media.settings.frameRate ? `${media.settings.frameRate} fps` : 'fps pending'}</span>
              <span>{recorder.mimeType || 'recorder format pending'}</span>
              <span>Program 1920×1080</span>
            </div>
            <div className="studio-actions">
              <button type="button" className="primary" onClick={startCapture} disabled={media.starting}>
                {media.stream ? 'Restart camera' : 'Start camera'}
              </button>
              <button type="button" className={recorder.recording ? 'danger' : ''} onClick={toggleRecord}>
                {recorder.recording ? 'Stop recording' : 'Record'}
              </button>
              <button type="button" onClick={() => setWhipOpen((open) => !open)}>
                {whipOpen ? 'Hide live panel' : 'YouTube Live'}
              </button>
            </div>
            {media.error ? <p className="studio-error">{media.error}</p> : null}
            {recorder.error ? <p className="studio-error">{recorder.error}</p> : null}
            {studioError ? <p className="studio-error">{studioError}</p> : null}
            {recorder.lastFile ? (
              <p className="studio-note">Saved {recorder.lastFile.filename}</p>
            ) : null}
          </div>
        </section>

        <aside className="studio-side">
          <section className="studio-panel">
            <h2>Camera and mic</h2>
            <label className="studio-field">
              Camera
              <select value={media.cameraId} onChange={(event) => switchCamera(event.target.value)}>
                <option value="">Default camera</option>
                {media.devices.cameras.map((device) => (
                  <option key={device.deviceId} value={device.deviceId}>{device.label || 'Camera'}</option>
                ))}
              </select>
            </label>
            <label className="studio-field">
              Microphone
              <select value={media.micId} onChange={(event) => switchMic(event.target.value)}>
                <option value="">Default microphone</option>
                {media.devices.mics.map((device) => (
                  <option key={device.deviceId} value={device.deviceId}>{device.label || 'Microphone'}</option>
                ))}
              </select>
            </label>
            <div className="studio-grid">
              <label className="studio-field">
                Size
                <select value={media.resolution} onChange={(event) => changeResolution(event.target.value)}>
                  {Object.entries(RESOLUTION_PRESETS).map(([key, preset]) => (
                    <option key={key} value={key}>{preset.label}</option>
                  ))}
                </select>
              </label>
              <label className="studio-field">
                Frame rate
                <select value={media.fps} onChange={(event) => changeFps(event.target.value)}>
                  <option value="30">30 fps</option>
                  <option value="60">60 fps</option>
                </select>
              </label>
            </div>
            <label className="studio-field">
              Fit
              <select value={fitMode} onChange={(event) => setFitMode(event.target.value)}>
                <option value="cover">Cover</option>
                <option value="contain">Contain</option>
              </select>
            </label>
          </section>

          <section className="studio-panel">
            <h2>Audio</h2>
            <div className="studio-meter" aria-hidden="true"><span ref={meterRef} /></div>
            <div className="studio-actions">
              <button type="button" onClick={() => setMuted((value) => !value)}>
                {muted ? 'Unmute mic' : 'Mute mic'}
              </button>
            </div>
            <label className="studio-field">
              Secondary audio file
              <input type="file" accept="audio/*" onChange={onSecondaryFile} />
            </label>
          </section>

          {whipOpen ? (
            <section className="studio-panel">
              <h2>WHIP live output</h2>
              <label className="studio-field">
                WHIP endpoint
                <input
                  value={whipEndpoint}
                  onChange={(event) => setWhipEndpoint(event.target.value)}
                  placeholder="https://relay.example/live/whip"
                />
              </label>
              <label className="studio-field">
                Bearer token (optional)
                <input
                  type="password"
                  value={whipToken}
                  onChange={(event) => setWhipToken(event.target.value)}
                  autoComplete="off"
                />
              </label>
              <div className="studio-actions">
                <button type="button" className={whip.state === 'live' ? 'danger' : 'primary'} onClick={toggleLive}>
                  {whip.state === 'live' || whip.state === 'connecting' ? 'Disconnect' : 'Go live'}
                </button>
                <button
                  type="button"
                  onClick={() => whipRef.current?.reconnect({
                    endpoint: whipEndpoint.trim(),
                    token: whipToken.trim(),
                    stream: programStream(),
                  })}
                >
                  Reconnect
                </button>
              </div>
              <p className="studio-note">State: {whip.label}. Local recording keeps running if this drops.</p>
              {whip.error ? <p className="studio-error">{whip.error}</p> : null}
            </section>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
