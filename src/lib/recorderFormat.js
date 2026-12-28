export const RECORDER_MIME_CANDIDATES = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
];

export const RECORD_TIMESLICE_MS = 4000;

export function pickRecorderMimeType(isTypeSupported = defaultIsTypeSupported) {
  for (const type of RECORDER_MIME_CANDIDATES) {
    try {
      if (isTypeSupported(type)) return type;
    } catch {
      // Some browsers throw on unknown MIME strings.
    }
  }
  return '';
}

export function extensionForMime(mimeType) {
  return String(mimeType || '').includes('mp4') ? 'mp4' : 'webm';
}

export function recordingFilename(startUnixMs, mimeType) {
  return `match_${startUnixMs}.${extensionForMime(mimeType)}`;
}

function defaultIsTypeSupported(type) {
  return typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(type);
}
