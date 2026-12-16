import {
  correctAfterResume,
  remainingAt,
  restoreAfterReload,
  stamp,
  startAt,
  stopAt,
} from './clock.js';

export const STORAGE_KEY = 'dw-scoreboard-demo-v1';
const HISTORY_LIMIT = 30;

export const DEFAULT_SETTINGS = {
  layout: 'full',
  showFouls: true,
  bonusAt: 5,
  showTimeouts: true,
  showPossession: true,
  showShotClock: true,
  shotClockMs: 24000,
  shortResetMs: 14000,
  periodCount: 4,
  periodMs: 12 * 60 * 1000,
  overtimeMs: 5 * 60 * 1000,
  periodBuzzer: true,
  shotHorn: true,
};

const DEFAULT_HOME = { name: 'HOME', score: 30, fouls: 2, timeouts: 4 };
const DEFAULT_GUEST = { name: 'GUEST', score: 18, fouls: 5, timeouts: 2 };

function clampInt(value, min, max, fallback) {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function sanitizeSettings(input = {}) {
  const layout = input.layout === 'simple' ? 'simple' : 'full';
  const shotClockMs = [24000, 30000, 35000].includes(Number(input.shotClockMs))
    ? Number(input.shotClockMs)
    : DEFAULT_SETTINGS.shotClockMs;
  let shortResetMs = clampInt(input.shortResetMs, 1000, shotClockMs, DEFAULT_SETTINGS.shortResetMs);
  if (shortResetMs > shotClockMs) shortResetMs = shotClockMs;
  return {
    layout,
    showFouls: input.showFouls !== false,
    bonusAt: clampInt(input.bonusAt, 1, 10, DEFAULT_SETTINGS.bonusAt),
    showTimeouts: input.showTimeouts !== false,
    showPossession: input.showPossession !== false,
    showShotClock: input.showShotClock !== false,
    shotClockMs,
    shortResetMs,
    periodCount: Number(input.periodCount) === 2 ? 2 : 4,
    periodMs: clampInt(input.periodMs, 60 * 1000, 20 * 60 * 1000, DEFAULT_SETTINGS.periodMs),
    overtimeMs: clampInt(input.overtimeMs, 60 * 1000, 10 * 60 * 1000, DEFAULT_SETTINGS.overtimeMs),
    periodBuzzer: input.periodBuzzer !== false,
    shotHorn: input.shotHorn !== false,
  };
}

function side(value, fallback) {
  return {
    name: String(value?.name ?? fallback.name).slice(0, 16) || fallback.name,
    score: clampInt(value?.score, 0, 199, fallback.score),
    fouls: clampInt(value?.fouls, 0, 20, fallback.fouls),
    timeouts: clampInt(value?.timeouts, 0, 9, fallback.timeouts),
  };
}

export function freshMatch(mono, wall, settings = DEFAULT_SETTINGS) {
  const clean = sanitizeSettings(settings);
  return {
    game: stamp(clean.periodMs, false, mono, wall),
    shot: stamp(clean.shotClockMs, false, mono, wall),
    periodIndex: 0,
    possession: 'home',
    phase: 'ready',
    history: [],
    settings: clean,
    home: { ...DEFAULT_HOME },
    guest: { ...DEFAULT_GUEST },
    confirmClock: false,
  };
}

function resolveClock(clock, mono, wall) {
  return stamp(remainingAt(clock, mono), clock.running, mono, wall);
}

function pushHistory(state, mono, wall, scope) {
  const entry = {
    scope,
    game: resolveClock(state.game, mono, wall),
    shot: resolveClock(state.shot, mono, wall),
    periodIndex: state.periodIndex,
    possession: state.possession,
    phase: state.phase,
  };
  const history = state.history.length >= HISTORY_LIMIT ? state.history.slice(1 - HISTORY_LIMIT) : state.history.slice();
  history.push(entry);
  return history;
}

function withHistory(state, mono, wall, scope) {
  return { ...state, history: pushHistory(state, mono, wall, scope), confirmClock: false };
}

export function keyMode(state) {
  if (state.game.running) return 'running';
  if (state.phase === 'ended' || state.game.remainingAtAnchor <= 0) return 'next';
  return 'stopped';
}

export function toggleClock(state, mono, wall) {
  if (keyMode(state) === 'next') return nextPeriod(state, mono, wall);
  const base = withHistory(state, mono, wall, 'clock');
  if (state.game.running) {
    return {
      ...base,
      game: stopAt(state.game, mono, wall),
      shot: stopAt(state.shot, mono, wall),
    };
  }
  return {
    ...base,
    game: startAt(state.game, mono, wall),
    shot: state.settings.showShotClock ? startAt(state.shot, mono, wall) : stopAt(state.shot, mono, wall),
    phase: 'ready',
  };
}

export function adjustGame(state, deltaMs, mono, wall) {
  if (state.game.running) return state;
  const remaining = Math.max(0, Math.min(99 * 60 * 1000, state.game.remainingAtAnchor + deltaMs));
  if (remaining === state.game.remainingAtAnchor) return state;
  return {
    ...withHistory(state, mono, wall, 'clock'),
    game: stamp(remaining, false, mono, wall),
    phase: remaining <= 0 ? 'ended' : 'ready',
  };
}

export function nextPeriod(state, mono, wall) {
  if (state.periodIndex >= state.settings.periodCount + 8) return state;
  const periodIndex = state.periodIndex + 1;
  const length = periodIndex < state.settings.periodCount ? state.settings.periodMs : state.settings.overtimeMs;
  return {
    ...withHistory(state, mono, wall, 'period'),
    periodIndex,
    game: stamp(length, false, mono, wall),
    shot: stamp(state.settings.shotClockMs, false, mono, wall),
    phase: 'ready',
  };
}

export function resetShot(state, mono, wall, kind) {
  const ms = kind === 'short' ? state.settings.shortResetMs : state.settings.shotClockMs;
  const running = state.game.running && ms > 0 && state.settings.showShotClock;
  return {
    ...withHistory(state, mono, wall, 'shot'),
    shot: stamp(ms, running, mono, wall),
  };
}

export function setPossession(state, possession, mono, wall) {
  if (possession !== 'home' && possession !== 'guest') return state;
  if (state.possession === possession) return state;
  return { ...withHistory(state, mono, wall, 'possession'), possession };
}

export function undo(state, mono, wall) {
  if (!state.history.length) return state;
  const prev = state.history[state.history.length - 1];
  const history = state.history.slice(0, -1);
  if (prev.scope === 'shot') {
    const running = state.game.running && prev.shot.running;
    return {
      ...state,
      history,
      shot: stamp(prev.shot.remainingAtAnchor, running, mono, wall),
      confirmClock: false,
    };
  }
  if (prev.scope === 'possession') {
    return { ...state, history, possession: prev.possession, confirmClock: false };
  }
  return {
    ...state,
    history,
    game: stamp(prev.game.remainingAtAnchor, prev.game.running, mono, wall),
    shot: stamp(prev.shot.remainingAtAnchor, prev.shot.running, mono, wall),
    periodIndex: prev.periodIndex,
    possession: prev.possession,
    phase: prev.phase,
    confirmClock: false,
  };
}

export function tick(state, mono, wall) {
  const gameRem = remainingAt(state.game, mono);
  const shotRem = remainingAt(state.shot, mono);
  if (state.game.running && gameRem <= 0) {
    return {
      state: {
        ...state,
        game: stamp(0, false, mono, wall),
        shot: stamp(Math.max(0, shotRem), false, mono, wall),
        phase: 'ended',
      },
      gameExpired: true,
      shotExpired: false,
      gameRem: 0,
      shotRem: Math.max(0, shotRem),
    };
  }
  if (state.game.running && state.shot.running && shotRem <= 0) {
    return {
      state: { ...state, shot: stamp(0, false, mono, wall) },
      gameExpired: false,
      shotExpired: true,
      gameRem,
      shotRem: 0,
    };
  }
  return { state, gameExpired: false, shotExpired: false, gameRem, shotRem: Math.max(0, shotRem) };
}

export function shotClockShown(state, gameRem, shotRem) {
  if (!state.settings.showShotClock) return false;
  return gameRem > shotRem;
}

export function bonusLit(opponentFouls, bonusAt) {
  return opponentFouls >= bonusAt;
}

export function addPoints(state, which, delta) {
  if (which !== 'home' && which !== 'guest') return state;
  const current = state[which];
  const score = Math.max(0, Math.min(199, current.score + delta));
  if (score === current.score) return state;
  return { ...state, [which]: { ...current, score } };
}

export function patchSide(state, which, patch) {
  if (which !== 'home' && which !== 'guest') return state;
  return { ...state, [which]: side({ ...state[which], ...patch }, state[which]) };
}

export function applySettings(state, patch, mono, wall) {
  if (state.game.running) return state;
  const prev = state.settings;
  const settings = sanitizeSettings({ ...prev, ...patch });
  let game = state.game;
  let shot = state.shot;
  const untouchedRegulation = state.phase !== 'ended'
    && state.periodIndex < prev.periodCount
    && Math.abs(state.game.remainingAtAnchor - prev.periodMs) < 50;
  const untouchedOvertime = state.phase !== 'ended'
    && state.periodIndex >= prev.periodCount
    && Math.abs(state.game.remainingAtAnchor - prev.overtimeMs) < 50;
  if (untouchedRegulation) game = stamp(settings.periodMs, false, mono, wall);
  if (untouchedOvertime) game = stamp(settings.overtimeMs, false, mono, wall);
  if (Math.abs(state.shot.remainingAtAnchor - prev.shotClockMs) < 50) {
    shot = stamp(settings.shotClockMs, false, mono, wall);
  }
  if (!settings.showShotClock) shot = stopAt(shot, mono, wall);
  return { ...state, settings, game, shot };
}

export function dismissConfirm(state) {
  if (!state.confirmClock) return state;
  return { ...state, confirmClock: false };
}

export function correctMatch(state, mono, wall, options) {
  const gameFixed = correctAfterResume(state.game, mono, wall, options);
  const shotFixed = correctAfterResume(state.shot, mono, wall, options);
  if (!gameFixed.corrected && !shotFixed.corrected) {
    return { state, gameExpired: false, shotExpired: false, needsConfirm: false, changed: false };
  }
  if (gameFixed.needsConfirm || shotFixed.needsConfirm) {
    const gameShown = remainingAt(state.game, mono);
    const shotShown = remainingAt(state.shot, mono);
    return {
      state: {
        ...state,
        game: stamp(gameShown, false, mono, wall),
        shot: stamp(shotShown, false, mono, wall),
        confirmClock: true,
        phase: gameShown <= 0 ? 'ended' : 'ready',
      },
      gameExpired: false,
      shotExpired: false,
      needsConfirm: true,
      changed: true,
    };
  }
  let game = gameFixed.corrected ? gameFixed.clock : state.game;
  let shot = shotFixed.corrected ? shotFixed.clock : state.shot;
  const gameExpired = Boolean(gameFixed.expired);
  if (!game.running) shot = stamp(shot.remainingAtAnchor, false, mono, wall);
  if (gameExpired) game = stamp(0, false, mono, wall);
  const shotExpired = !gameExpired && Boolean(shotFixed.expired) && state.settings.showShotClock;
  return {
    state: {
      ...state,
      game,
      shot,
      phase: gameExpired ? 'ended' : state.phase,
      confirmClock: false,
    },
    gameExpired,
    shotExpired,
    needsConfirm: false,
    changed: true,
  };
}

function persistClock(clock) {
  return {
    running: Boolean(clock.running),
    remainingAtAnchor: clock.remainingAtAnchor,
    anchorWall: clock.anchorWall,
  };
}

export function toPersistable(state) {
  return {
    v: 1,
    game: persistClock(state.game),
    shot: persistClock(state.shot),
    periodIndex: state.periodIndex,
    possession: state.possession,
    phase: state.phase,
    history: state.history.slice(-HISTORY_LIMIT).map((entry) => ({
      scope: entry.scope || 'clock',
      game: { running: entry.game.running, remainingAtAnchor: entry.game.remainingAtAnchor },
      shot: { running: entry.shot.running, remainingAtAnchor: entry.shot.remainingAtAnchor },
      periodIndex: entry.periodIndex,
      possession: entry.possession,
      phase: entry.phase,
    })),
    settings: state.settings,
    home: state.home,
    guest: state.guest,
    confirmClock: Boolean(state.confirmClock),
  };
}

function readHistory(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(-HISTORY_LIMIT).map((entry) => {
    const gameRemaining = clampMsSafe(entry?.game?.remainingAtAnchor);
    const shotRemaining = clampMsSafe(entry?.shot?.remainingAtAnchor);
    if (gameRemaining == null || shotRemaining == null) return null;
    return {
      scope: entry.scope === 'shot' || entry.scope === 'possession' || entry.scope === 'period' ? entry.scope : 'clock',
      game: { running: Boolean(entry.game.running) && gameRemaining > 0, remainingAtAnchor: gameRemaining, anchorMono: 0, anchorWall: 0 },
      shot: { running: Boolean(entry.shot.running) && shotRemaining > 0, remainingAtAnchor: shotRemaining, anchorMono: 0, anchorWall: 0 },
      periodIndex: clampInt(entry.periodIndex, 0, 20, 0),
      possession: entry.possession === 'guest' ? 'guest' : 'home',
      phase: entry.phase === 'ended' ? 'ended' : 'ready',
    };
  }).filter(Boolean);
}

function clampMsSafe(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

export function fromPersistable(raw, mono, wall) {
  if (!raw || raw.v !== 1 || !raw.game || !raw.shot) return null;
  const settings = sanitizeSettings(raw.settings || {});
  const gameRestore = restoreAfterReload(raw.game, mono, wall);
  let shotRestore = restoreAfterReload(
    { ...raw.shot, running: Boolean(raw.game.running) && Boolean(raw.shot.running) },
    mono,
    wall,
  );
  const needsConfirm = gameRestore.needsConfirm || shotRestore.needsConfirm;
  let game = gameRestore.clock;
  let shot = shotRestore.clock;
  if (needsConfirm) {
    game = stamp(clampMsSafe(raw.game.remainingAtAnchor) ?? 0, false, mono, wall);
    shot = stamp(clampMsSafe(raw.shot.remainingAtAnchor) ?? 0, false, mono, wall);
  } else if (!game.running) {
    shot = stamp(shot.remainingAtAnchor, false, mono, wall);
  }
  const expired = !needsConfirm && (gameRestore.expired || game.remainingAtAnchor <= 0);
  if (expired) game = stamp(0, false, mono, wall);
  const phase = expired ? 'ended' : 'ready';
  return {
    match: {
      game,
      shot,
      periodIndex: clampInt(raw.periodIndex, 0, 20, 0),
      possession: raw.possession === 'guest' ? 'guest' : 'home',
      phase,
      history: readHistory(raw.history),
      settings,
      home: side(raw.home, DEFAULT_HOME),
      guest: side(raw.guest, DEFAULT_GUEST),
      confirmClock: needsConfirm || Boolean(raw.confirmClock),
    },
    gameExpired: expired,
    shotExpired: !expired && !needsConfirm && shotRestore.expired,
    needsConfirm,
  };
}
