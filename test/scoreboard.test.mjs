import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  correctAfterResume,
  formatGameClock,
  formatShotClock,
  gameClockSlots,
  inputMono,
  remainingAt,
  restoreAfterReload,
  stamp,
  startAt,
  stopAt,
} from '../shared/scoreboard/clock.js';
import { foulSlots, periodLabel, scoreSlots, segmentOn } from '../shared/scoreboard/digits.js';
import {
  addPoints,
  adjustGame,
  applySettings,
  bonusLit,
  correctMatch,
  freshMatch,
  fromPersistable,
  keyMode,
  nextPeriod,
  resetShot,
  setPossession,
  shotClockShown,
  tick,
  toPersistable,
  toggleClock,
  undo,
} from '../shared/scoreboard/game.js';

test('running time is remaining minus monotonic elapsed', () => {
  const started = startAt(stamp(12000, false, 0, 0), 1000, 5000);
  assert.equal(started.running, true);
  assert.equal(started.remainingAtAnchor, 12000);
  assert.equal(started.anchorMono, 1000);
  assert.equal(remainingAt(started, 1000), 12000);
  assert.equal(remainingAt(started, 4500), 8500);
  assert.equal(remainingAt(started, 20000), 0);
});

test('running time does not read the wall clock', () => {
  const real = Date.now;
  Date.now = () => {
    throw new Error('wall clock');
  };
  try {
    const clock = startAt(stamp(5000, false, 0, 0), 10, 1000);
    assert.equal(remainingAt(clock, 1500), 3510);
  } finally {
    Date.now = real;
  }
});

test('stop captures the supplied instant', () => {
  const running = startAt(stamp(10000, false, 0, 0), 0, 0);
  const stopped = stopAt(running, 2500, 99999);
  assert.equal(stopped.running, false);
  assert.equal(stopped.remainingAtAnchor, 7500);
  assert.equal(remainingAt(stopped, 99999), 7500);
});

test('rapid toggles at one instant do not corrupt the remaining time', () => {
  let clock = stamp(10000, false, 0, 0);
  clock = startAt(clock, 100, 100);
  clock = stopAt(clock, 100, 100);
  assert.equal(clock.running, false);
  assert.equal(clock.remainingAtAnchor, 10000);
  clock = startAt(clock, 100, 100);
  clock = stopAt(clock, 400, 400);
  assert.equal(clock.remainingAtAnchor, 9700);
});

test('input timestamp is the tap when it shares the monotonic clock', () => {
  assert.equal(inputMono(1000, 1010), 1000);
  assert.equal(inputMono(1000, 1000), 1000);
  assert.equal(inputMono(1005, 1000), 1005);
  assert.equal(inputMono(0, 1000), 1000);
  assert.equal(inputMono(100, 10000), 10000);
  assert.equal(inputMono(Number.NaN, 50), 50);
});

test('game clock display rounds up and switches to tenths at 60s', () => {
  const cases = [
    [0, '0:00.0', true],
    [1, '0:00.1', true],
    [100, '0:00.1', true],
    [101, '0:00.2', true],
    [59900, '0:59.9', true],
    [59901, '1:00.0', true],
    [60000, '1:00.0', true],
    [60001, '1:01', false],
    [61000, '1:01', false],
    [714000, '11:54', false],
    [714001, '11:55', false],
    [719001, '12:00', false],
    [720000, '12:00', false],
  ];
  for (const [ms, text, tenths] of cases) {
    const formatted = formatGameClock(ms);
    assert.equal(formatted.text, text, String(ms));
    assert.equal(formatted.tenths, tenths, String(ms));
  }
  assert.deepEqual(gameClockSlots(720000).chars, ['1', '2', '0', '0', ' ']);
  assert.equal(gameClockSlots(60000).tenths, true);
  assert.deepEqual(gameClockSlots(60000).chars, [' ', '1', '0', '0', '0']);
});

test('shot clock rounds up to the next whole second', () => {
  assert.equal(formatShotClock(0), 0);
  assert.equal(formatShotClock(1), 1);
  assert.equal(formatShotClock(1000), 1);
  assert.equal(formatShotClock(1001), 2);
  assert.equal(formatShotClock(24000), 24);
});

test('reload restores a running clock from the wall anchor', () => {
  const saved = { running: true, remainingAtAnchor: 720000, anchorWall: 10_000 };
  const restored = restoreAfterReload(saved, 50, 15_000);
  assert.equal(restored.needsConfirm, false);
  assert.equal(restored.expired, false);
  assert.equal(restored.clock.running, true);
  assert.equal(restored.clock.remainingAtAnchor, 715000);
  assert.equal(restored.clock.anchorMono, 50);
});

test('reload that reaches zero stops at exactly zero', () => {
  const saved = { running: true, remainingAtAnchor: 4000, anchorWall: 1000 };
  const restored = restoreAfterReload(saved, 10, 6000);
  assert.equal(restored.expired, true);
  assert.equal(restored.clock.running, false);
  assert.equal(restored.clock.remainingAtAnchor, 0);
});

test('a backwards device clock restores the saved time as stopped', () => {
  const saved = { running: true, remainingAtAnchor: 500000, anchorWall: 20_000 };
  const restored = restoreAfterReload(saved, 10, 10_000);
  assert.equal(restored.needsConfirm, true);
  assert.equal(restored.clock.running, false);
  assert.equal(restored.clock.remainingAtAnchor, 500000);
});

test('resume ignores a small gap and corrects a sleep gap', () => {
  const clock = stamp(100000, true, 1000, 5000);
  const steady = correctAfterResume(clock, 2000, 6000);
  assert.equal(steady.corrected, false);
  assert.equal(steady.clock, clock);

  const slept = correctAfterResume(clock, 2000, 15_000);
  assert.equal(slept.corrected, true);
  assert.equal(slept.expired, false);
  assert.equal(slept.clock.running, true);
  assert.equal(slept.clock.remainingAtAnchor, 90000);
  assert.equal(slept.clock.anchorMono, 2000);
});

test('start and stop move the game clock and shot clock by the same instant', () => {
  let match = freshMatch(0, 0);
  match = toggleClock(match, 100, 1000);
  assert.equal(match.game.running, true);
  assert.equal(match.shot.running, true);
  assert.equal(match.game.anchorMono, 100);
  assert.equal(match.shot.anchorMono, 100);
  match = toggleClock(match, 100 + 3200, 4200);
  assert.equal(match.game.running, false);
  assert.equal(match.shot.running, false);
  assert.equal(match.game.remainingAtAnchor, 12 * 60 * 1000 - 3200);
  assert.equal(match.shot.remainingAtAnchor, 24000 - 3200);
});

test('shot reset replaces only the shot clock and keeps the game clock', () => {
  let match = freshMatch(0, 0);
  match = toggleClock(match, 0, 0);
  const gameAnchor = match.game.remainingAtAnchor;
  match = resetShot(match, 2000, 2000, 'full');
  assert.equal(match.shot.remainingAtAnchor, 24000);
  assert.equal(match.shot.running, true);
  assert.equal(match.game.remainingAtAnchor, gameAnchor);
  assert.equal(match.game.anchorMono, 0);
  match = resetShot(match, 2500, 2500, 'short');
  assert.equal(match.shot.remainingAtAnchor, 14000);
  assert.equal(match.shot.running, true);
  match = toggleClock(match, 3000, 3000);
  match = resetShot(match, 3000, 3000, 'full');
  assert.equal(match.shot.running, false);
  assert.equal(match.shot.remainingAtAnchor, 24000);
});

test('period end stops at zero and the next period loads stopped', () => {
  let match = freshMatch(0, 0);
  match = { ...match, game: stamp(500, true, 0, 0), shot: stamp(24000, true, 0, 0) };
  const ended = tick(match, 500, 500);
  assert.equal(ended.gameExpired, true);
  assert.equal(ended.shotExpired, false);
  assert.equal(ended.state.game.running, false);
  assert.equal(ended.state.game.remainingAtAnchor, 0);
  assert.equal(ended.state.phase, 'ended');
  assert.equal(keyMode(ended.state), 'next');
  const next = nextPeriod(ended.state, 800, 800);
  assert.equal(next.periodIndex, 1);
  assert.equal(next.phase, 'ready');
  assert.equal(next.game.running, false);
  assert.equal(next.game.remainingAtAnchor, 12 * 60 * 1000);
  assert.equal(next.shot.remainingAtAnchor, 24000);
  assert.equal(periodLabel(next.periodIndex, next.settings.periodCount), '2');
});

test('shot clock expiry does not change the game clock and horns only once', () => {
  let match = freshMatch(0, 0);
  match = { ...match, game: stamp(60000, true, 0, 0), shot: stamp(200, true, 0, 0) };
  const horn = tick(match, 200, 200);
  assert.equal(horn.shotExpired, true);
  assert.equal(horn.gameExpired, false);
  assert.equal(horn.state.game.running, true);
  assert.equal(horn.state.game.remainingAtAnchor, 60000);
  assert.equal(horn.state.shot.running, false);
  assert.equal(horn.state.shot.remainingAtAnchor, 0);
  const again = tick(horn.state, 400, 400);
  assert.equal(again.shotExpired, false);
  assert.equal(again.state, horn.state);
});

test('undo restores the previous clock value and running flag from now', () => {
  let match = freshMatch(0, 0);
  match = toggleClock(match, 0, 0);
  match = toggleClock(match, 5000, 5000);
  assert.equal(match.game.running, false);
  const undone = undo(match, 9000, 9000);
  assert.equal(undone.game.running, true);
  assert.equal(undone.game.remainingAtAnchor, 12 * 60 * 1000 - 5000);
  assert.equal(undone.shot.remainingAtAnchor, 24000 - 5000);
  assert.equal(undone.game.anchorMono, 9000);
  const undoneStart = undo(undone, 9100, 9100);
  assert.equal(undoneStart.game.running, false);
  assert.equal(undoneStart.game.remainingAtAnchor, 12 * 60 * 1000);
});

test('undo of a shot reset leaves the game clock where it is', () => {
  let match = freshMatch(0, 0);
  match = toggleClock(match, 0, 0);
  match = resetShot(match, 4000, 4000, 'full');
  const gameBeforeUndo = match.game;
  const undone = undo(match, 7000, 7000);
  assert.equal(undone.game, gameBeforeUndo);
  assert.equal(undone.shot.remainingAtAnchor, 24000 - 4000);
  assert.equal(undone.shot.running, true);
  assert.equal(undone.shot.anchorMono, 7000);
});

test('adjust only works while stopped', () => {
  let match = freshMatch(0, 0);
  const running = toggleClock(match, 0, 0);
  assert.equal(adjustGame(running, -1000, 50, 50), running);
  const adjusted = adjustGame(match, -1000, 50, 50);
  assert.equal(adjusted.game.remainingAtAnchor, 12 * 60 * 1000 - 1000);
  assert.equal(adjusted.game.running, false);
});

test('possession and scores stay off the clock', () => {
  let match = freshMatch(0, 0);
  const game = match.game;
  match = setPossession(match, 'guest', 10, 10);
  assert.equal(match.possession, 'guest');
  assert.equal(match.game, game);
  match = addPoints(match, 'guest', 2);
  assert.equal(match.guest.score, 20);
  assert.equal(match.game, game);
  assert.equal(addPoints(match, 'guest', 2).guest.score, 22);
});

test('shot clock hides when the period will end first', () => {
  const match = freshMatch(0, 0);
  assert.equal(shotClockShown(match, 30000, 24000), true);
  assert.equal(shotClockShown(match, 24000, 24000), false);
  assert.equal(shotClockShown(match, 10000, 14000), false);
  assert.equal(shotClockShown(match, 30000, 0), true);
  const hidden = { ...match, settings: { ...match.settings, showShotClock: false } };
  assert.equal(shotClockShown(hidden, 60000, 1000), false);
});

test('bonus follows the other team fouls', () => {
  assert.equal(bonusLit(5, 5), true);
  assert.equal(bonusLit(4, 5), false);
});

test('saved state round-trips and keeps running across a reload', () => {
  let match = freshMatch(0, 1000);
  match = toggleClock(match, 0, 1000);
  match = addPoints(match, 'home', 3);
  const saved = toPersistable(match);
  const loaded = fromPersistable(saved, 80, 1000 + 8000);
  assert.equal(loaded.needsConfirm, false);
  assert.equal(loaded.match.game.running, true);
  assert.equal(loaded.match.game.remainingAtAnchor, 12 * 60 * 1000 - 8000);
  assert.equal(loaded.match.shot.running, true);
  assert.equal(loaded.match.shot.remainingAtAnchor, 24000 - 8000);
  assert.equal(loaded.match.home.score, 33);
  assert.equal(loaded.match.guest.score, 18);
});

test('overtime label and period length setting', () => {
  let match = freshMatch(0, 0);
  match = { ...match, periodIndex: 3, phase: 'ended', game: stamp(0, false, 0, 0) };
  const ot = nextPeriod(match, 0, 0);
  assert.equal(periodLabel(ot.periodIndex, ot.settings.periodCount), 'OT');
  assert.equal(ot.game.remainingAtAnchor, 5 * 60 * 1000);
  const longer = applySettings(freshMatch(0, 0), { periodMs: 10 * 60 * 1000 }, 5, 5);
  assert.equal(longer.game.remainingAtAnchor, 10 * 60 * 1000);
  const running = toggleClock(freshMatch(0, 0), 0, 0);
  assert.equal(applySettings(running, { periodMs: 8 * 60 * 1000 }, 10, 10), running);
});

test('sleep correction keeps a reset shot clock on its own anchor', () => {
  let match = freshMatch(0, 0);
  match = toggleClock(match, 0, 1000);
  match = resetShot(match, 5000, 6000, 'full');
  const fixed = correctMatch(match, 5500, 16_000);
  assert.equal(fixed.changed, true);
  assert.equal(fixed.state.game.running, true);
  assert.equal(fixed.state.game.remainingAtAnchor, 12 * 60 * 1000 - 15_000);
  assert.equal(fixed.state.shot.remainingAtAnchor, 24000 - 10_000);
});

test('segment masks and score slots', () => {
  assert.deepEqual(segmentOn('1'), [false, true, true, false, false, false, false]);
  assert.deepEqual(segmentOn('8'), [true, true, true, true, true, true, true]);
  assert.deepEqual(segmentOn(' '), [false, false, false, false, false, false, false]);
  assert.deepEqual(segmentOn('0')[6], false);
  assert.deepEqual(scoreSlots(8), [' ', '8']);
  assert.deepEqual(scoreSlots(30), ['3', '0']);
  assert.deepEqual(scoreSlots(105), ['1', '0', '5']);
  assert.deepEqual(foulSlots(2), ['0', '2']);
});

test('the scoreboard route is public and does not use the existing gates', () => {
  const app = fs.readFileSync('src/App.jsx', 'utf8');
  const vercel = fs.readFileSync('vercel.json', 'utf8');
  const html = fs.readFileSync('index.html', 'utf8');
  const page = fs.readFileSync('src/pages/Scoreboard.jsx', 'utf8');
  const hub = fs.readFileSync('src/data/hub.js', 'utf8');
  assert.match(app, /path="\/scoreboard"/);
  assert.match(app, /path="\/scoreboard\/demo"/);
  assert.match(vercel, /\/scoreboard/);
  assert.match(html, /\/scoreboard/);
  assert.match(page, /performance\.now/);
  assert.match(page, /requestAnimationFrame/);
  assert.match(page, /localStorage/);
  assert.match(page, /inputMono/);
  assert.doesNotMatch(page, /setInterval\(/);
  assert.doesNotMatch(page, /api\/spending|useRecipeGate|useYearBoard|type="password"/);
  assert.doesNotMatch(hub, /\/scoreboard/);
  const spending = fs.readFileSync('src/pages/Spending.jsx', 'utf8');
  const recipes = fs.readFileSync('src/pages/Recipes.jsx', 'utf8');
  const year = fs.readFileSync('src/pages/Year.jsx', 'utf8');
  assert.match(spending, /api\/spending\/session/);
  assert.match(recipes, /useRecipeGate|RecipeFrame/);
  assert.match(year, /api\/spending\/session/);
});
