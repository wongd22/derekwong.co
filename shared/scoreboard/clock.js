// The game clock and shot clock are never counted down by a timer tick.
// Each one stores the remaining time at an anchor, and the display subtracts
// the monotonic time that has passed since that anchor.
//
//   stopped: remaining = remainingAtAnchor
//   running: remaining = remainingAtAnchor - (monoNow - anchorMono)
//
// performance.now() is the running clock. The wall clock is only used to
// rebuild an anchor after a reload or after the device has slept, because
// the monotonic clock restarts or freezes in those cases.

export function clampMs(ms) {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return 0;
  return ms;
}

export function stamp(remainingMs, running, monoNow, wallNow) {
  const remainingAtAnchor = clampMs(remainingMs);
  return {
    running: Boolean(running) && remainingAtAnchor > 0,
    remainingAtAnchor,
    anchorMono: monoNow,
    anchorWall: wallNow,
  };
}

export function remainingAt(clock, monoNow) {
  if (!clock || !clock.running) return clampMs(clock?.remainingAtAnchor);
  return clampMs(clock.remainingAtAnchor - (monoNow - clock.anchorMono));
}

export function startAt(clock, monoNow, wallNow) {
  return stamp(remainingAt(clock, monoNow), true, monoNow, wallNow);
}

export function stopAt(clock, monoNow, wallNow) {
  return stamp(remainingAt(clock, monoNow), false, monoNow, wallNow);
}

// Use the input event's own timestamp when it shares the performance.now()
// timeline, so a stop records the tap even if the handler runs a little later.
export function inputMono(timeStamp, monoNow) {
  if (typeof timeStamp !== 'number' || !Number.isFinite(timeStamp) || timeStamp <= 0) return monoNow;
  const delta = monoNow - timeStamp;
  if (delta >= -20 && delta <= 2000) return timeStamp;
  return monoNow;
}

export function restoreAfterReload(saved, monoNow, wallNow, options = {}) {
  const backwardsToleranceMs = options.backwardsToleranceMs ?? 2000;
  const remainingAtAnchor = clampMs(saved?.remainingAtAnchor);
  const wasRunning = Boolean(saved?.running) && remainingAtAnchor > 0;
  if (!wasRunning) {
    return {
      clock: stamp(remainingAtAnchor, false, monoNow, wallNow),
      needsConfirm: false,
      expired: remainingAtAnchor <= 0,
    };
  }
  const wallElapsed = wallNow - Number(saved.anchorWall);
  if (!Number.isFinite(wallElapsed) || wallElapsed < -backwardsToleranceMs) {
    return {
      clock: stamp(remainingAtAnchor, false, monoNow, wallNow),
      needsConfirm: true,
      expired: false,
    };
  }
  const remaining = remainingAtAnchor - Math.max(0, wallElapsed);
  if (remaining <= 0) {
    return { clock: stamp(0, false, monoNow, wallNow), needsConfirm: false, expired: true };
  }
  return {
    clock: stamp(remaining, true, monoNow, wallNow),
    needsConfirm: false,
    expired: false,
  };
}

// Called only when the page becomes visible again. A gap between wall time
// and monotonic time means the device slept and performance.now() was frozen.
export function correctAfterResume(clock, monoNow, wallNow, options = {}) {
  const suspendGapMs = options.suspendGapMs ?? 250;
  const backwardsToleranceMs = options.backwardsToleranceMs ?? 2000;
  if (!clock?.running) {
    return { clock, needsConfirm: false, expired: false, corrected: false };
  }
  const wallElapsed = wallNow - clock.anchorWall;
  const monoElapsed = monoNow - clock.anchorMono;
  if (!Number.isFinite(wallElapsed) || wallElapsed < -backwardsToleranceMs) {
    return {
      clock: stamp(remainingAt(clock, monoNow), false, monoNow, wallNow),
      needsConfirm: true,
      expired: false,
      corrected: true,
    };
  }
  if (wallElapsed - monoElapsed <= suspendGapMs) {
    return { clock, needsConfirm: false, expired: false, corrected: false };
  }
  const remaining = clock.remainingAtAnchor - wallElapsed;
  if (remaining <= 0) {
    return { clock: stamp(0, false, monoNow, wallNow), needsConfirm: false, expired: true, corrected: true };
  }
  return {
    clock: stamp(remaining, true, monoNow, wallNow),
    needsConfirm: false,
    expired: false,
    corrected: true,
  };
}

// Above one minute the digit shows the second still in progress (round up).
// At and below 60.0s it shows tenths, also rounded up. Zero is exactly 0:00.0.
export function formatGameClock(ms) {
  const safe = clampMs(ms);
  if (safe <= 0) return { text: '0:00.0', tenths: true };
  if (safe <= 60000) {
    const shown = Math.min(600, Math.ceil(safe / 100));
    const minutes = Math.floor(shown / 600);
    const rest = shown % 600;
    const seconds = Math.floor(rest / 10);
    const tenth = rest % 10;
    return { text: `${minutes}:${String(seconds).padStart(2, '0')}.${tenth}`, tenths: true };
  }
  const totalSeconds = Math.ceil(safe / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return { text: `${minutes}:${String(seconds).padStart(2, '0')}`, tenths: false };
}

export function formatShotClock(ms) {
  const safe = clampMs(ms);
  if (safe <= 0) return 0;
  return Math.ceil(safe / 1000);
}

export function gameClockSlots(ms) {
  const fmt = formatGameClock(ms);
  if (!fmt.tenths) {
    const [minutes, seconds] = fmt.text.split(':');
    const min = minutes.padStart(2, ' ');
    return { chars: [min[0], min[1], seconds[0], seconds[1], ' '], tenths: false, text: fmt.text };
  }
  const [minutes, rest] = fmt.text.split(':');
  const [seconds, tenth] = rest.split('.');
  const min = minutes.padStart(2, ' ');
  return {
    chars: [min[0], min[1], seconds[0], seconds[1], tenth],
    tenths: true,
    text: fmt.text,
  };
}

export function shotClockSlots(ms) {
  const text = String(formatShotClock(ms)).padStart(2, ' ');
  return { chars: [text[0], text[1]], text: text.trim() };
}
