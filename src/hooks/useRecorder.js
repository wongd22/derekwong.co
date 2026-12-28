import { useCallback, useRef, useState } from 'react';
import { RECORD_TIMESLICE_MS, pickRecorderMimeType, recordingFilename } from '../lib/recorderFormat.js';

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export default function useRecorder() {
  const recorderRef = useRef(null);
  const chunksRef = useRef([]);
  const startedAtRef = useRef(0);
  const mimeRef = useRef('');
  const [recording, setRecording] = useState(false);
  const [mimeType, setMimeType] = useState(() => pickRecorderMimeType());
  const [lastFile, setLastFile] = useState(null);
  const [error, setError] = useState('');

  const start = useCallback((stream) => {
    if (!stream) {
      setError('Nothing to record yet.');
      return null;
    }
    if (typeof MediaRecorder === 'undefined') {
      setError('This browser cannot record video.');
      return null;
    }
    const mimeTypeNext = pickRecorderMimeType();
    mimeRef.current = mimeTypeNext;
    setMimeType(mimeTypeNext);
    chunksRef.current = [];
    setError('');

    const recorder = mimeTypeNext
      ? new MediaRecorder(stream, { mimeType: mimeTypeNext })
      : new MediaRecorder(stream);

    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) chunksRef.current.push(event.data);
    };
    recorder.onerror = () => {
      setError('Recording failed.');
      setRecording(false);
    };

    startedAtRef.current = Date.now();
    recorder.start(RECORD_TIMESLICE_MS);
    recorderRef.current = recorder;
    setRecording(true);
    return startedAtRef.current;
  }, []);

  const stop = useCallback(() => {
    const recorder = recorderRef.current;
    if (!recorder) return Promise.resolve(null);

    return new Promise((resolve) => {
      recorder.onstop = () => {
        const mimeTypeDone = recorder.mimeType || mimeRef.current || 'video/webm';
        const blob = new Blob(chunksRef.current, { type: mimeTypeDone });
        const filename = recordingFilename(startedAtRef.current, mimeTypeDone);
        downloadBlob(blob, filename);
        const result = {
          blob,
          filename,
          mimeType: mimeTypeDone,
          streamStartTimestamp: startedAtRef.current,
        };
        setLastFile(result);
        setRecording(false);
        recorderRef.current = null;
        resolve(result);
      };
      if (recorder.state !== 'inactive') recorder.stop();
      else recorder.onstop();
    });
  }, []);

  return {
    recording,
    mimeType,
    lastFile,
    error,
    start,
    stop,
    streamStartTimestamp: startedAtRef,
  };
}
