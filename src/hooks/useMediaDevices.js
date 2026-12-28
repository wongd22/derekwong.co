import { useCallback, useEffect, useRef, useState } from 'react';

export const RESOLUTION_PRESETS = {
  '720p': { width: 1280, height: 720, label: '720p' },
  '1080p': { width: 1920, height: 1080, label: '1080p' },
  '4k': { width: 3840, height: 2160, label: '4K' },
};

function stopStream(stream) {
  stream?.getTracks?.().forEach((track) => track.stop());
}

function readTrackSettings(stream) {
  const video = stream?.getVideoTracks?.()[0];
  const audio = stream?.getAudioTracks?.()[0];
  const videoSettings = video?.getSettings?.() || {};
  const audioSettings = audio?.getSettings?.() || {};
  return {
    width: videoSettings.width || 0,
    height: videoSettings.height || 0,
    frameRate: videoSettings.frameRate ? Math.round(videoSettings.frameRate) : 0,
    cameraLabel: video?.label || '',
    micLabel: audio?.label || '',
    facingMode: videoSettings.facingMode || '',
    sampleRate: audioSettings.sampleRate || 0,
  };
}

export default function useMediaDevices() {
  const streamRef = useRef(null);
  const [devices, setDevices] = useState({ cameras: [], mics: [] });
  const [cameraId, setCameraId] = useState('');
  const [micId, setMicId] = useState('');
  const [resolution, setResolution] = useState('1080p');
  const [fps, setFps] = useState(30);
  const [stream, setStream] = useState(null);
  const [settings, setSettings] = useState(readTrackSettings(null));
  const [error, setError] = useState('');
  const [starting, setStarting] = useState(false);
  const generation = useRef(0);

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    const list = await navigator.mediaDevices.enumerateDevices();
    setDevices({
      cameras: list.filter((device) => device.kind === 'videoinput'),
      mics: list.filter((device) => device.kind === 'audioinput'),
    });
  }, []);

  const start = useCallback(async (overrides = {}) => {
    if (!window.isSecureContext) {
      setError('Camera and microphone need HTTPS or localhost.');
      return null;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('This browser cannot open camera or microphone.');
      return null;
    }

    const nextCamera = overrides.cameraId ?? cameraId;
    const nextMic = overrides.micId ?? micId;
    const nextResolution = overrides.resolution ?? resolution;
    const nextFps = overrides.fps ?? fps;
    const preset = RESOLUTION_PRESETS[nextResolution] || RESOLUTION_PRESETS['1080p'];
    const token = generation.current + 1;
    generation.current = token;
    setStarting(true);
    setError('');

    const constraints = {
      video: {
        width: { ideal: preset.width },
        height: { ideal: preset.height },
        frameRate: { ideal: nextFps },
        ...(nextCamera ? { deviceId: { exact: nextCamera } } : { facingMode: 'environment' }),
      },
      audio: nextMic ? { deviceId: { exact: nextMic } } : true,
    };

    try {
      const nextStream = await navigator.mediaDevices.getUserMedia(constraints);
      if (generation.current !== token) {
        stopStream(nextStream);
        return null;
      }
      stopStream(streamRef.current);
      streamRef.current = nextStream;
      setStream(nextStream);
      setSettings(readTrackSettings(nextStream));
      const videoTrack = nextStream.getVideoTracks()[0];
      const audioTrack = nextStream.getAudioTracks()[0];
      if (videoTrack?.getSettings?.().deviceId) setCameraId(videoTrack.getSettings().deviceId);
      if (audioTrack?.getSettings?.().deviceId) setMicId(audioTrack.getSettings().deviceId);
      await refreshDevices();
      return nextStream;
    } catch (cause) {
      if (generation.current !== token) return null;
      const fallback = {
        video: {
          width: { ideal: preset.width },
          height: { ideal: preset.height },
          frameRate: { ideal: nextFps },
        },
        audio: true,
      };
      try {
        const nextStream = await navigator.mediaDevices.getUserMedia(fallback);
        if (generation.current !== token) {
          stopStream(nextStream);
          return null;
        }
        stopStream(streamRef.current);
        streamRef.current = nextStream;
        setStream(nextStream);
        setSettings(readTrackSettings(nextStream));
        await refreshDevices();
        setError('Opened a fallback camera because the requested device or size was refused.');
        return nextStream;
      } catch (fallbackCause) {
        setError(fallbackCause.message || cause.message || 'Camera permission was refused.');
        return null;
      }
    } finally {
      if (generation.current === token) setStarting(false);
    }
  }, [cameraId, micId, resolution, fps, refreshDevices]);

  const stop = useCallback(() => {
    generation.current += 1;
    stopStream(streamRef.current);
    streamRef.current = null;
    setStream(null);
    setSettings(readTrackSettings(null));
  }, []);

  useEffect(() => {
    refreshDevices();
    navigator.mediaDevices?.addEventListener?.('devicechange', refreshDevices);
    return () => {
      navigator.mediaDevices?.removeEventListener?.('devicechange', refreshDevices);
      stopStream(streamRef.current);
    };
  }, [refreshDevices]);

  return {
    devices,
    cameraId,
    micId,
    resolution,
    fps,
    stream,
    settings,
    error,
    starting,
    setCameraId,
    setMicId,
    setResolution,
    setFps,
    start,
    stop,
    refreshDevices,
  };
}
