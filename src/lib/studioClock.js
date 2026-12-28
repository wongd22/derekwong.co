export const DEFAULT_CLOCK_MS = 10 * 60 * 1000;

export function createClock(remainingMs = DEFAULT_CLOCK_MS) {
  return {
    remainingMs,
    running: false,
    startedAt: 0,
    remainingAtStart: remainingMs,
  };
}

export function displayedRemaining(clock, now = 0) {
  if (!clock) return 0;
  if (!clock.running) return Math.max(0, clock.remainingMs);
  return Math.max(0, clock.remainingAtStart - (now - clock.startedAt));
}

export function startClock(clock, now) {
  if (clock.running) return clock;
  return {
    ...clock,
    running: true,
    startedAt: now,
    remainingAtStart: clock.remainingMs,
  };
}

export function stopClock(clock, now) {
  if (!clock.running) return clock;
  const remainingMs = displayedRemaining(clock, now);
  return {
    ...clock,
    running: false,
    remainingMs,
    remainingAtStart: remainingMs,
    startedAt: 0,
  };
}

export function resetClock(clock, remainingMs = DEFAULT_CLOCK_MS) {
  return createClock(remainingMs);
}

export function setClockRemaining(clock, remainingMs) {
  const next = Math.max(0, remainingMs);
  return {
    ...clock,
    remainingMs: next,
    remainingAtStart: next,
    startedAt: clock.running ? clock.startedAt : 0,
  };
}

export function formatClock(ms) {
  const clamped = Math.max(0, ms);
  const totalSeconds = clamped / 1000;
  if (clamped < 60_000) {
    const seconds = Math.floor(totalSeconds);
    const tenths = Math.floor((clamped % 1000) / 100);
    return `${seconds}.${tenths}`;
  }
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = Math.floor(totalSeconds % 60);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function parseClockInput(value) {
  const text = String(value || '').trim();
  if (!text) return null;
  if (/^\d+(\.\d+)?$/.test(text) && !text.includes(':')) {
    return Math.round(Number(text) * 1000);
  }
  const match = text.match(/^(\d+):([0-5]?\d)(?:\.(\d))?$/);
  if (!match) return null;
  const minutes = Number(match[1]);
  const seconds = Number(match[2]);
  const tenths = match[3] ? Number(match[3]) : 0;
  return ((minutes * 60) + seconds) * 1000 + tenths * 100;
}
