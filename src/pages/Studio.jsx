import { useEffect, useMemo, useRef, useState } from 'react';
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
  BUILTIN_OVERLAY_PATH,
  OVERLAY_CHANNEL,
  canReadIframeDocument,
  classifyOverlayUrl,
  overlayFrameSrc,
  overlayCaptureSupport,
  rasterizeSameOriginIframe,
  startOverlayPixelCapture,
  stopMediaStream,
} from '../lib/overlayPage.js';
import {
  createClock,
  displayedRemaining,
  formatClock,
  parseClockInput,
  resetClock,
  setClockRemaining,
  startClock,
  stopClock,
} from '../lib/studioClock.js';
import { createWhipClient } from '../lib/whipClient.js';
import '../styles/studio.css';

function defaultOverlay() {
  return {
    visible: false,
    homeName: 'HOME',
    awayName: 'AWAY',
    homeScore: 0,
    awayScore: 0,
    period: 'Q1',
    fitMode: 'cover',
    homeColor: '#d7a441',
    awayColor: '#4f8fbf',
    logoImage: null,
    clock: createClock(),
  };
}

export default function Studio() {
  const media = useMediaDevices();
  const recorder = useRecorder();
  const canvasRef = useRef(null);
  const videoRef = useRef(null);
  const iframeRef = useRef(null);
  const stageRef = useRef(null);
  const meterRef = useRef(null);
  const overlayRef = useRef(defaultOverlay());
  const pageOverlayRef = useRef({ source: null, placement: 'full', key: { enabled: false }, enabled: true });
  const compositorRef = useRef(null);
  const mixerRef = useRef(null);
  const whipRef = useRef(null);
  const captureVideoRef = useRef(null);
  const rasterCanvasRef = useRef(null);
  const programStreamRef = useRef(null);

  const [overlay, setOverlay] = useState(() => overlayRef.current);
  const [clockLabel, setClockLabel] = useState('10:00');
  const [muted, setMuted] = useState(false);
  const [pageEnabled, setPageEnabled] = useState(true);
  const [pageUrl, setPageUrl] = useState(BUILTIN_OVERLAY_PATH);
  const [pageInfo, setPageInfo] = useState(() => classifyOverlayUrl(BUILTIN_OVERLAY_PATH));
  const [pageMode, setPageMode] = useState('idle');
  const [pageError, setPageError] = useState('');
  const [placement, setPlacement] = useState('full');
  const [keyEnabled, setKeyEnabled] = useState(false);
  const [keyColor, setKeyColor] = useState('#ff00ff');
  const [whipOpen, setWhipOpen] = useState(false);
  const [whipEndpoint, setWhipEndpoint] = useState('');
  const [whipToken, setWhipToken] = useState('');
  const [whip, setWhip] = useState({ state: 'idle', label: 'Idle', error: '' });
  const [studioError, setStudioError] = useState('');
  const captureSupport = useMemo(() => overlayCaptureSupport(), []);

  function scaleOverlayStage() {
    const stage = stageRef.current;
    const iframe = iframeRef.current;
    if (!stage || !iframe) return;
    iframe.style.transform = `scale(${stage.clientWidth / 1920})`;
  }

  const live = whip.state === 'live' || whip.state === 'connecting';
  useWakeLock(recorder.recording || live);

  function publishOverlay(next) {
    overlayRef.current = next;
    setOverlay(next);
    const payload = {
      homeName: next.homeName,
      awayName: next.awayName,
      homeScore: next.homeScore,
      awayScore: next.awayScore,
      period: next.period,
      clock: next.clock,
    };
    try {
      const channel = new BroadcastChannel(OVERLAY_CHANNEL);
      channel.postMessage(payload);
      channel.close();
    } catch {
      // BroadcastChannel is optional.
    }
    const frame = iframeRef.current?.contentWindow;
    if (frame && pageInfo.readable) {
      frame.postMessage({ type: 'studio-overlay', board: payload }, window.location.origin);
    }
  }

  function updateOverlay(patch) {
    publishOverlay({ ...overlayRef.current, ...patch });
  }

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => scaleOverlayStage());
    observer.observe(stage);
    scaleOverlayStage();
    return () => observer.disconnect();
  }, [pageInfo.href]);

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
      placement,
      key: { enabled: keyEnabled, color: keyColor, threshold: 0.18 },
    };
  }, [pageEnabled, placement, keyEnabled, keyColor]);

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
      const nextClock = formatClock(displayedRemaining(overlayRef.current.clock, performance.now()));
      setClockLabel((current) => (current === nextClock ? current : nextClock));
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
      pageOverlayRef.current.source = pageMode === 'pixels' ? pageOverlayRef.current.source : null;
      return undefined;
    }
    if (pageMode === 'pixels') return undefined;

    let cancelled = false;
    let timer = 0;

    async function rasterLoop() {
      const iframe = iframeRef.current;
      if (!iframe || cancelled) return;
      if (!canReadIframeDocument(iframe)) {
        setPageMode('needs-capture');
        setPageError('This page is cross-origin. Capture overlay pixels to bake it into the recording.');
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
      setPageMode('needs-capture');
      setKeyEnabled(true);
    }
  }

  async function captureOverlayPixels() {
    setPageError('');
    try {
      const stream = await startOverlayPixelCapture(stageRef.current);
      const video = captureVideoRef.current;
      video.srcObject = stream;
      await video.play();
      pageOverlayRef.current.source = video;
      setPageMode('pixels');
      stream.getVideoTracks()[0].addEventListener('ended', () => {
        if (pageOverlayRef.current.source === video) pageOverlayRef.current.source = null;
        setPageMode(pageInfo.readable ? 'raster' : 'needs-capture');
      });
    } catch (error) {
      setPageError(error.message || 'Overlay pixel capture was refused.');
    }
  }

  function stopOverlayPixels() {
    const video = captureVideoRef.current;
    stopMediaStream(video?.srcObject);
    if (video) video.srcObject = null;
    pageOverlayRef.current.source = rasterCanvasRef.current;
    setPageMode(pageInfo.readable ? 'raster' : 'needs-capture');
  }

  async function onSecondaryFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!mixerRef.current) mixerRef.current = createAudioMixer();
    await mixerRef.current.resume();
    await mixerRef.current.connectSecondaryFile(file);
  }

  function onLogo(event) {
    const file = event.target.files?.[0];
    if (!file) {
      updateOverlay({ logoImage: null });
      return;
    }
    const image = new Image();
    image.onload = () => updateOverlay({ logoImage: image });
    image.src = URL.createObjectURL(file);
  }

  const iframeSrc = overlayFrameSrc(pageInfo);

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

      <div className="studio-layout">
        <section>
          <div className="studio-preview-wrap">
            <canvas ref={canvasRef} className="studio-preview" width="1920" height="1080" />
            <video ref={videoRef} className="studio-hidden-video" playsInline muted autoPlay />
            <video ref={captureVideoRef} className="studio-hidden-video" playsInline muted autoPlay />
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
              <button type="button" onClick={() => updateOverlay({ visible: !overlay.visible })}>
                {overlay.visible ? 'Hide native board' : 'Show native board'}
              </button>
            </div>
            {media.error ? <p className="studio-error">{media.error}</p> : null}
            {recorder.error ? <p className="studio-error">{recorder.error}</p> : null}
            {studioError ? <p className="studio-error">{studioError}</p> : null}
            {recorder.lastFile ? (
              <p className="studio-note">Saved {recorder.lastFile.filename}</p>
            ) : null}
          </div>

          <div className="studio-stage-card studio-panel" style={{ marginTop: 12 }}>
            <h2>Web page overlay</h2>
            <form onSubmit={loadOverlayPage}>
              <label className="studio-field">
                Overlay page URL
                <input
                  value={pageUrl}
                  onChange={(event) => setPageUrl(event.target.value)}
                  placeholder="/studio/overlay or https://…"
                />
              </label>
              <div className="studio-actions">
                <button type="submit">Load page</button>
                <button type="button" onClick={() => { setPageUrl(BUILTIN_OVERLAY_PATH); setPageInfo(classifyOverlayUrl(BUILTIN_OVERLAY_PATH)); setPageMode('loading'); }}>
                  Use built-in overlay
                </button>
                <button type="button" onClick={() => setPageEnabled((value) => !value)}>
                  {pageEnabled ? 'Hide page overlay' : 'Show page overlay'}
                </button>
              </div>
            </form>
            <div className="studio-stage" ref={stageRef}>
              {iframeSrc ? (
                <iframe
                  key={iframeSrc}
                  ref={iframeRef}
                  title="Overlay page"
                  src={iframeSrc}
                  onLoad={() => {
                    scaleOverlayStage();
                    if (canReadIframeDocument(iframeRef.current)) {
                      setPageMode('raster');
                      setPageError('');
                    } else {
                      setPageMode('needs-capture');
                      setPageError('This page is cross-origin and is not a ScoreLab overlay, so it cannot be painted onto the program canvas on this device.');
                    }
                  }}
                />
              ) : null}
            </div>
            <div className="studio-grid" style={{ marginTop: 10 }}>
              <label className="studio-field">
                Placement
                <select value={placement} onChange={(event) => setPlacement(event.target.value)}>
                  <option value="full">Full frame</option>
                  <option value="top">Top bar</option>
                  <option value="bottom">Bottom bar</option>
                  <option value="corner">Corner</option>
                </select>
              </label>
              <label className="studio-field">
                Key color
                <input type="color" value={keyColor} onChange={(event) => setKeyColor(event.target.value)} />
              </label>
            </div>
            <label className="studio-field">
              <span>
                <input type="checkbox" checked={keyEnabled} onChange={(event) => setKeyEnabled(event.target.checked)} />
                {' '}Key out this color after pixel capture
              </span>
            </label>
            <div className="studio-actions">
              <button type="button" onClick={captureOverlayPixels} disabled={!captureSupport.pixelCapture || !iframeSrc}>
                Capture overlay pixels
              </button>
              {pageMode === 'pixels' ? (
                <button type="button" onClick={stopOverlayPixels}>Stop pixel capture</button>
              ) : null}
            </div>
            <p className="studio-note">
              Same-origin pages, and ScoreLab overlay pages, are painted into the canvas automatically.
              Other cross-origin pages still need desktop Chrome or Edge tab capture.
              ScoreLab's embed background is transparent, so the camera stays visible behind the bar.
            </p>
            <p className="studio-note">
              Overlay mode: {pageMode}
              {pageInfo.ok ? ` · ${pageInfo.sameOrigin ? 'same origin' : pageInfo.proxy ? 'ScoreLab proxy' : pageInfo.origin}` : ''}
              {captureSupport.pixelCapture ? '' : ' · pixel capture needs desktop Chrome or Edge'}
            </p>
            {pageError ? <p className="studio-error">{pageError}</p> : null}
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
              <select value={overlay.fitMode} onChange={(event) => updateOverlay({ fitMode: event.target.value })}>
                <option value="cover">Cover</option>
                <option value="contain">Contain</option>
              </select>
            </label>
          </section>

          <section className="studio-panel">
            <h2>Native scoreboard</h2>
            <div className="studio-grid">
              <label className="studio-field">
                Home
                <input value={overlay.homeName} onChange={(event) => updateOverlay({ homeName: event.target.value })} />
              </label>
              <label className="studio-field">
                Away
                <input value={overlay.awayName} onChange={(event) => updateOverlay({ awayName: event.target.value })} />
              </label>
            </div>
            <div className="studio-score-row">
              <div>
                <div className="studio-score-controls">
                  <button type="button" onClick={() => updateOverlay({ homeScore: overlay.homeScore + 1 })}>+1</button>
                  <button type="button" onClick={() => updateOverlay({ homeScore: overlay.homeScore + 2 })}>+2</button>
                  <button type="button" onClick={() => updateOverlay({ homeScore: overlay.homeScore + 3 })}>+3</button>
                  <button type="button" onClick={() => updateOverlay({ homeScore: Math.max(0, overlay.homeScore - 1) })}>-1</button>
                </div>
              </div>
              <strong>{overlay.homeScore} – {overlay.awayScore}</strong>
              <div>
                <div className="studio-score-controls">
                  <button type="button" onClick={() => updateOverlay({ awayScore: overlay.awayScore + 1 })}>+1</button>
                  <button type="button" onClick={() => updateOverlay({ awayScore: overlay.awayScore + 2 })}>+2</button>
                  <button type="button" onClick={() => updateOverlay({ awayScore: overlay.awayScore + 3 })}>+3</button>
                  <button type="button" onClick={() => updateOverlay({ awayScore: Math.max(0, overlay.awayScore - 1) })}>-1</button>
                </div>
              </div>
            </div>
            <div className="studio-grid" style={{ marginTop: 10 }}>
              <label className="studio-field">
                Clock
                <input
                  value={clockLabel}
                  onChange={(event) => {
                    setClockLabel(event.target.value);
                    const parsed = parseClockInput(event.target.value);
                    if (parsed != null) updateOverlay({ clock: setClockRemaining(overlayRef.current.clock, parsed) });
                  }}
                />
              </label>
              <label className="studio-field">
                Period
                <select value={overlay.period} onChange={(event) => updateOverlay({ period: event.target.value })}>
                  <option>Q1</option>
                  <option>Q2</option>
                  <option>Q3</option>
                  <option>Q4</option>
                  <option>OT</option>
                </select>
              </label>
            </div>
            <div className="studio-actions">
              <button
                type="button"
                onClick={() => updateOverlay({
                  clock: overlay.clock.running
                    ? stopClock(overlayRef.current.clock, performance.now())
                    : startClock(overlayRef.current.clock, performance.now()),
                })}
              >
                {overlay.clock.running ? 'Stop clock' : 'Start clock'}
              </button>
              <button type="button" onClick={() => updateOverlay({ clock: resetClock(overlayRef.current.clock) })}>
                Reset clock
              </button>
            </div>
            <label className="studio-field">
              Logo
              <input type="file" accept="image/*" onChange={onLogo} />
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
