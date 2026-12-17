let ctx;

export function unlockAudio() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;
  if (!ctx) ctx = new AudioCtx();
  if (ctx.state === 'suspended') void ctx.resume();
}

function pulse(frequency, start, duration, type, level) {
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, start);
  amp.gain.setValueAtTime(0.0001, start);
  amp.gain.exponentialRampToValueAtTime(level, start + 0.012);
  amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(amp);
  amp.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration + 0.02);
}

export function periodBuzz() {
  try {
    if (!ctx) return;
    if (ctx.state === 'suspended') void ctx.resume();
    const start = ctx.currentTime;
    pulse(620, start, 0.22, 'square', 0.16);
    pulse(460, start + 0.18, 0.55, 'square', 0.14);
  } catch {
    // Sound must never block the clock.
  }
}

export function shotHorn() {
  try {
    if (!ctx) return;
    if (ctx.state === 'suspended') void ctx.resume();
    const start = ctx.currentTime;
    pulse(330, start, 0.42, 'sawtooth', 0.12);
    pulse(220, start, 0.42, 'square', 0.08);
  } catch {
    // Sound must never block the clock.
  }
}
