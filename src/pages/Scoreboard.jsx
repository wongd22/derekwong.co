import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  gameClockSlots,
  inputMono,
  remainingAt,
  shotClockSlots,
} from '../../shared/scoreboard/clock.js';
import { foulSlots, periodLabel, scoreSlots } from '../../shared/scoreboard/digits.js';
import {
  addPoints,
  adjustGame,
  applySettings,
  bonusLit,
  correctMatch,
  dismissConfirm,
  freshMatch,
  fromPersistable,
  keyMode,
  nextPeriod,
  patchSide,
  resetShot,
  setPossession,
  shotClockShown,
  STORAGE_KEY,
  tick,
  toPersistable,
  toggleClock,
  undo,
} from '../../shared/scoreboard/game.js';
import { periodBuzz, shotHorn, unlockAudio } from '../components/scoreboard/audio.js';
import { ClockReadout, LedNumber } from '../components/scoreboard/Led.jsx';
import '../styles/scoreboard.css';

const HOLD_MS = 450;
const TIMEOUT_DOTS = 5;

function loadMatch() {
  const mono = typeof performance !== 'undefined' ? performance.now() : 0;
  const wall = Date.now();
  let match = freshMatch(mono, wall);
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const loaded = fromPersistable(JSON.parse(raw), mono, wall);
      if (loaded?.match) match = loaded.match;
    }
    // The reload rebuilds the anchor. Persist it immediately so a second
    // refresh does not subtract the same gap again.
    localStorage.setItem(STORAGE_KEY, JSON.stringify(toPersistable(match)));
  } catch {
    // Storage can be blocked. The board still runs for this visit.
  }
  return match;
}

function clockName(state) {
  const mode = keyMode(state);
  if (mode === 'next') return 'Period ended. Load the next period';
  if (mode === 'running') return 'Stop the game clock';
  return 'Start the game clock';
}

function Dots({ count }) {
  return (
    <span className="dots dots-col">
      {Array.from({ length: TIMEOUT_DOTS }, (_, index) => (
        <i key={index} className={index < Math.min(count, TIMEOUT_DOTS) ? 'is-on' : ''} />
      ))}
    </span>
  );
}

function PeriodPips({ index, count, label }) {
  const inOvertime = index >= count;
  return (
    <div className="sb-period" aria-label={`Period ${label}`}>
      <span className="tag">Period</span>
      <div className="sb-pips">
        {Array.from({ length: count }, (_, pip) => (
          <span key={pip} className={pip === index ? 'pip is-on' : 'pip'}>{pip + 1}</span>
        ))}
        {inOvertime ? <span className="pip is-on">{label}</span> : null}
      </div>
    </div>
  );
}

function BonusMark({ on, side }) {
  const place = side === 'Home' ? 'sb-bonus-home' : 'sb-bonus-guest';
  return (
    <div className={`${on ? 'sb-bonus is-on' : 'sb-bonus'} ${place}`} aria-label={on ? `${side} bonus` : `${side} bonus off`}>
      <span className="tag">Bonus</span>
      <span className="bonus-bars" aria-hidden="true"><i /><i /><i /><i /></span>
    </div>
  );
}

function useStayAwake(active) {
  const [status, setStatus] = useState(() => (
    typeof navigator !== 'undefined' && navigator.wakeLock ? 'pending' : 'unsupported'
  ));

  useEffect(() => {
    if (!active) {
      setStatus((current) => (current === 'unsupported' ? current : 'off'));
      return undefined;
    }
    if (!navigator.wakeLock) {
      setStatus('unsupported');
      return undefined;
    }
    let lock = null;
    let cancel = false;

    async function request() {
      try {
        lock = await navigator.wakeLock.request('screen');
        if (!cancel) setStatus('on');
        lock.addEventListener?.('release', () => {
          if (!cancel) setStatus('released');
        });
      } catch {
        if (!cancel) setStatus('denied');
      }
    }

    request();

    function onVisible() {
      if (cancel || document.visibilityState !== 'visible') return;
      if (!lock || lock.released) request();
    }

    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancel = true;
      document.removeEventListener('visibilitychange', onVisible);
      lock?.release?.().catch(() => {});
    };
  }, [active]);

  return status;
}

export default function Scoreboard() {
  const [match, setMatch] = useState(loadMatch);
  const [chrome, setChrome] = useState(true);
  const [poke, setPoke] = useState(0);
  const [demoOpen, setDemoOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  const [fullHint, setFullHint] = useState(false);
  const [closed, setClosed] = useState(false);
  const [flash, setFlash] = useState(null);
  const [live, setLive] = useState('');

  const matchRef = useRef(match);
  const rootRef = useRef(null);
  const gameReadoutRef = useRef(null);
  const shotReadoutRef = useRef(null);
  const shotButtonRef = useRef(null);
  const clockFrameRef = useRef(null);
  const amberRef = useRef(null);
  const kickRef = useRef(() => {});
  const closedRef = useRef(closed);
  const announced = useRef(false);
  const holdRef = useRef(null);
  const flashTimer = useRef(0);
  const saveTimer = useRef(0);
  const api = useRef({});

  matchRef.current = match;
  closedRef.current = closed;
  const wake = useStayAwake(!closed);

  function saveNow() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(toPersistable(matchRef.current)));
    } catch {
      // Ignore quota and private-mode failures.
    }
  }

  function scheduleSave() {
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(saveNow, 0);
  }

  function paint(state, mono) {
    const gameRem = remainingAt(state.game, mono);
    const shotRem = remainingAt(state.shot, mono);
    const gameSlots = gameClockSlots(gameRem);
    const shotSlots = shotClockSlots(shotRem);
    gameReadoutRef.current?.setChars(gameSlots.chars, gameSlots.tenths);
    shotReadoutRef.current?.setChars(shotSlots.chars);
    if (shotButtonRef.current) shotButtonRef.current.hidden = !shotClockShown(state, gameRem, shotRem);
    const mode = keyMode(state);
    if (rootRef.current) {
      rootRef.current.dataset.running = state.game.running ? '1' : '0';
      rootRef.current.dataset.phase = state.phase;
    }
    if (amberRef.current && amberRef.current.dataset.key !== mode) amberRef.current.dataset.key = mode;
    if (clockFrameRef.current) clockFrameRef.current.dataset.running = state.game.running ? '1' : '0';
  }

  function commit(next, flags = {}) {
    if (next === matchRef.current && !flags.gameExpired && !flags.shotExpired) return;
    matchRef.current = next;
    paint(next, flags.mono ?? performance.now());
    setMatch(next);
    scheduleSave();
    if (flags.gameExpired) {
      setChrome(true);
      setPoke((value) => value + 1);
      if (next.settings.periodBuzzer) periodBuzz();
    }
    if (flags.shotExpired && next.settings.shotHorn) shotHorn();
  }

  function apply(producer, mono) {
    const next = producer(matchRef.current, mono, Date.now());
    if (next === matchRef.current) return;
    commit(next, { mono });
  }

  function reveal() {
    setChrome(true);
    setPoke((value) => value + 1);
  }

  api.current = { commit, paint, apply };

  useLayoutEffect(() => {
    paint(matchRef.current, performance.now());
  });

  useEffect(() => {
    const html = document.documentElement;
    const { body } = document;
    html.classList.add('sb-lock');
    body.classList.add('sb-lock');
    const viewport = document.querySelector('meta[name="viewport"]');
    const prevViewport = viewport?.getAttribute('content');
    if (viewport) {
      viewport.setAttribute('content', 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover');
    }
    const status = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
    const prevStatus = status?.getAttribute('content');
    if (status) status.setAttribute('content', 'black-translucent');
    const prevTitle = document.title;
    document.title = 'Scoreboard';

    function blockGesture(event) { event.preventDefault(); }
    document.addEventListener('gesturestart', blockGesture, { passive: false });
    const root = rootRef.current;
    function blockMove(event) {
      if (event.target.closest('.sb-sheet, .sb-demo, input, textarea')) return;
      event.preventDefault();
    }
    root?.addEventListener('touchmove', blockMove, { passive: false });

    return () => {
      html.classList.remove('sb-lock');
      body.classList.remove('sb-lock');
      if (viewport && prevViewport != null) viewport.setAttribute('content', prevViewport);
      if (status && prevStatus != null) status.setAttribute('content', prevStatus);
      document.title = prevTitle;
      document.removeEventListener('gesturestart', blockGesture);
      root?.removeEventListener('touchmove', blockMove);
    };
  }, []);

  useEffect(() => {
    let raf = 0;
    let alive = true;

    function frame(now) {
      if (!alive) return;
      const current = matchRef.current;
      if (!current.game.running || closedRef.current) return;
      const gameRem = remainingAt(current.game, now);
      const shotRem = remainingAt(current.shot, now);
      if (gameRem <= 0 || (current.shot.running && shotRem <= 0)) {
        const result = tick(current, now, Date.now());
        api.current.commit(result.state, {
          gameExpired: result.gameExpired,
          shotExpired: result.shotExpired,
          mono: now,
        });
        if (result.state.game.running && !closedRef.current) raf = requestAnimationFrame(frame);
        return;
      }
      api.current.paint(current, now);
      raf = requestAnimationFrame(frame);
    }

    function kick() {
      cancelAnimationFrame(raf);
      if (alive && matchRef.current.game.running && !closedRef.current) raf = requestAnimationFrame(frame);
    }

    kickRef.current = kick;
    kick();
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
  }, [match.game.running, closed]);

  useEffect(() => {
    function resume() {
      if (document.visibilityState && document.visibilityState !== 'visible') return;
      const result = correctMatch(matchRef.current, performance.now(), Date.now());
      if (result.changed) {
        api.current.commit(result.state, {
          gameExpired: result.gameExpired,
          shotExpired: result.shotExpired,
        });
      } else {
        api.current.paint(matchRef.current, performance.now());
      }
      kickRef.current();
    }

    function onVisibility() {
      if (document.visibilityState === 'hidden') saveNow();
      else resume();
    }

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pageshow', resume);
    window.addEventListener('pagehide', saveNow);
    document.addEventListener('freeze', saveNow);
    document.addEventListener('resume', resume);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pageshow', resume);
      window.removeEventListener('pagehide', saveNow);
      document.removeEventListener('freeze', saveNow);
      document.removeEventListener('resume', resume);
      clearTimeout(saveTimer.current);
      saveNow();
    };
  }, []);

  useEffect(() => {
    if (closed || demoOpen || settingsOpen || confirmExit || fullHint || match.confirmClock || match.phase === 'ended') {
      return undefined;
    }
    if (!chrome) return undefined;
    const id = setTimeout(() => setChrome(false), 5000);
    return () => clearTimeout(id);
  }, [chrome, poke, demoOpen, settingsOpen, confirmExit, fullHint, match.confirmClock, match.phase, closed]);

  useEffect(() => {
    if (!announced.current) {
      announced.current = true;
      return undefined;
    }
    setLive(`${match.home.name} ${match.home.score}, ${match.guest.name} ${match.guest.score}`);
    return undefined;
  }, [match.home.score, match.guest.score, match.home.name, match.guest.name]);

  useEffect(() => () => {
    clearTimeout(holdRef.current?.timer);
    clearTimeout(flashTimer.current);
  }, []);

  function onClock(event) {
    if (event.type === 'keydown') {
      if (event.repeat || (event.code !== 'Space' && event.code !== 'Enter')) return;
    } else if (event.button > 0) {
      return;
    }
    event.preventDefault();
    const mono = inputMono(event.timeStamp, performance.now());
    apply((state, at, wall) => toggleClock(state, at, wall), mono);
    reveal();
    setTimeout(unlockAudio, 0);
  }

  function onShotDown(event) {
    if (event.button > 0) return;
    event.preventDefault();
    reveal();
    setTimeout(unlockAudio, 0);
    const record = { fired: false, pointerId: event.pointerId, timer: 0 };
    record.timer = setTimeout(() => {
      record.fired = true;
      api.current.apply((state, at, wall) => resetShot(state, at, wall, 'short'), performance.now());
    }, HOLD_MS);
    holdRef.current = record;
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* pointer capture is optional */ }
  }

  function finishShot(event, reset) {
    const record = holdRef.current;
    if (!record || record.pointerId !== event.pointerId) return;
    clearTimeout(record.timer);
    holdRef.current = null;
    if (record.fired || !reset) return;
    const mono = inputMono(event.timeStamp, performance.now());
    apply((state, at, wall) => resetShot(state, at, wall, 'full'), mono);
  }

  function onPossession(side, event) {
    if (event.button > 0) return;
    event.preventDefault();
    const mono = inputMono(event.timeStamp, performance.now());
    apply((state, at, wall) => setPossession(state, side, at, wall), mono);
    reveal();
  }

  function onAdjust(delta, event) {
    if (event.button > 0) return;
    event.preventDefault();
    const mono = inputMono(event.timeStamp, performance.now());
    apply((state, at, wall) => adjustGame(state, delta, at, wall), mono);
    reveal();
  }

  function onUndo(event) {
    if (event.button > 0) return;
    event.preventDefault();
    const mono = inputMono(event.timeStamp, performance.now());
    apply((state, at, wall) => undo(state, at, wall), mono);
    reveal();
  }

  function leave(mono) {
    const current = matchRef.current;
    if (current.game.running) {
      const stopped = toggleClock(current, mono, Date.now());
      matchRef.current = stopped;
      setMatch(stopped);
      scheduleSave();
    }
    setConfirmExit(false);
    setDemoOpen(false);
    setSettingsOpen(false);
    setClosed(true);
    const exit = document.exitFullscreen || document.webkitExitFullscreen;
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      exit?.call(document)?.catch?.(() => {});
    }
  }

  function onExit(event) {
    if (event.button > 0) return;
    event.preventDefault();
    if (matchRef.current.game.running) {
      setConfirmExit(true);
      reveal();
      return;
    }
    leave(inputMono(event.timeStamp, performance.now()));
  }

  function onFull(event) {
    if (event.button > 0) return;
    event.preventDefault();
    const node = rootRef.current;
    const request = node?.requestFullscreen || node?.webkitRequestFullscreen;
    if (!request) {
      setFullHint(true);
      return;
    }
    request.call(node).then(() => {
      screen.orientation?.lock?.('landscape')?.catch(() => {});
    }).catch(() => setFullHint(true));
  }

  function changeScore(side, delta, event) {
    if (event.button > 0) return;
    event.preventDefault();
    const next = addPoints(matchRef.current, side, delta);
    if (next === matchRef.current) return;
    commit(next);
    setFlash(side);
    clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFlash(null), 520);
  }

  function changeSide(side, patch) {
    const next = patchSide(matchRef.current, side, patch);
    if (next === matchRef.current) return;
    commit(next);
  }

  function changeSetting(patch) {
    const next = applySettings(matchRef.current, patch, performance.now(), Date.now());
    if (next === matchRef.current) return;
    commit(next);
  }

  const mode = keyMode(match);
  const label = periodLabel(match.periodIndex, match.settings.periodCount);
  const homeBonus = match.settings.showFouls && bonusLit(match.guest.fouls, match.settings.bonusAt);
  const guestBonus = match.settings.showFouls && bonusLit(match.home.fouls, match.settings.bonusAt);
  const shotSeconds = match.settings.shotClockMs / 1000;
  const shortSeconds = match.settings.shortResetMs / 1000;
  const wakeText = {
    on: 'Screen stay-awake is on.',
    pending: 'Asking the screen to stay on.',
    released: 'The screen may sleep again. It is requested while this page is visible.',
    denied: 'This browser refused the wake lock. Set Auto-Lock to Never.',
    unsupported: 'This browser has no screen wake lock. Set Auto-Lock to Never.',
    off: 'Screen stay-awake is off.',
  }[wake];

  return (
    <div
      className="sb"
      ref={rootRef}
      data-layout={match.settings.layout}
      data-running={match.game.running ? '1' : '0'}
      data-phase={match.phase}
      data-chrome={chrome ? 'on' : 'off'}
      onPointerDown={reveal}
    >
      <h1 className="sb-sr">Scoreboard</h1>
      <p className="sb-sr" aria-live="polite">{live}</p>

      <div className="sb-board">
        <div className="sb-ops sb-chrome sb-keys">
          <button type="button" className="key key-gray" onPointerDown={onExit}>Exit</button>
          <button
            type="button"
            className="key key-amber"
            ref={amberRef}
            data-key={mode}
            onPointerDown={onClock}
            aria-label={mode === 'next' ? 'Next period' : mode === 'running' ? 'Stop clock' : 'Start clock'}
          >
            <svg className="icon-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>
            <svg className="icon-pause" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5h4v14H6zM14 5h4v14h-4z" /></svg>
            <span className="icon-next">Next</span>
          </button>
        </div>
        <div className="sb-tools sb-chrome">
          <button type="button" className="key key-gray" onPointerDown={onUndo} disabled={!match.history.length}>Undo</button>
          <div className="sb-nudge">
            <button type="button" className="nudge" onPointerDown={(event) => onAdjust(-1000, event)} disabled={match.game.running}>−1s</button>
            <button type="button" className="nudge" onPointerDown={(event) => onAdjust(1000, event)} disabled={match.game.running}>+1s</button>
          </div>
          <button type="button" className="key-icon" onPointerDown={onFull} aria-label="Full screen">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3H3v5M16 3h5v5M3 16v5h5M21 16v5h-5" /></svg>
          </button>
          <button
            type="button"
            className="key-icon key-settings"
            aria-label="Settings"
            disabled={match.game.running}
            onPointerDown={(event) => {
              if (event.button > 0 || matchRef.current.game.running) return;
              event.preventDefault();
              setSettingsOpen(true);
              setDemoOpen(false);
            }}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /><circle cx="8" cy="6" r="1.6" /><circle cx="15" cy="12" r="1.6" /><circle cx="10" cy="18" r="1.6" /></svg>
          </button>
        </div>

        {match.settings.showFouls ? <BonusMark on={homeBonus} side="Home" /> : <div className="sb-bonus sb-bonus-home" />}
        <div className="sb-clock">
          <button
            type="button"
            className="sb-clock-hit"
            onPointerDown={onClock}
            onKeyDown={onClock}
            aria-label={clockName(match)}
          >
            <span className="sb-clock-frame" ref={clockFrameRef} data-running={match.game.running ? '1' : '0'}>
              <ClockReadout ref={gameReadoutRef} tone="red" mode="clock" />
            </span>
          </button>
        </div>
        {match.settings.showFouls ? <BonusMark on={guestBonus} side="Guest" /> : <div className="sb-bonus sb-bonus-guest" />}

        {match.settings.showTimeouts ? (
          <div className="sb-timeouts sb-timeouts-home" aria-label={`${match.home.name || 'Home'} timeouts left ${match.home.timeouts}`}>
            <span className="tag">T/O</span>
            <Dots count={match.home.timeouts} />
          </div>
        ) : <div className="sb-timeouts sb-timeouts-home" />}
        {match.settings.showFouls ? (
          <div className="sb-fouls sb-fouls-home" aria-label={`${match.home.name || 'Home'} fouls ${match.home.fouls}`}>
            <span className="tag">Fouls</span>
            <LedNumber chars={foulSlots(match.home.fouls)} tone="amber" className="sb-foul-digits" />
          </div>
        ) : <div className="sb-fouls sb-fouls-home" />}

        <section className="sb-team sb-home" aria-label="Home">
          <h2 className="sb-name">{match.home.name || 'HOME'}</h2>
          <div className={`sb-score-frame${flash === 'home' ? ' is-flash' : ''}`} role="img" aria-label={`Home score ${match.home.score}`}>
            <LedNumber chars={scoreSlots(match.home.score)} tone="orange" />
          </div>
        </section>

        <div className="sb-mid">
          <PeriodPips index={match.periodIndex} count={match.settings.periodCount} label={label} />
          {match.settings.showPossession ? (
            <div className="sb-arrows">
              <button
                type="button"
                className={match.possession === 'home' ? 'arrow is-on' : 'arrow'}
                aria-pressed={match.possession === 'home'}
                aria-label="Possession arrow to home"
                onPointerDown={(event) => onPossession('home', event)}
              >
                <svg viewBox="0 0 40 28" aria-hidden="true"><polygon points="36,3 8,14 36,25" /></svg>
              </button>
              <button
                type="button"
                className={match.possession === 'guest' ? 'arrow is-on' : 'arrow'}
                aria-pressed={match.possession === 'guest'}
                aria-label="Possession arrow to guest"
                onPointerDown={(event) => onPossession('guest', event)}
              >
                <svg viewBox="0 0 40 28" aria-hidden="true"><polygon points="4,3 32,14 4,25" /></svg>
              </button>
            </div>
          ) : null}
          {match.settings.showShotClock ? (
            <button
              type="button"
              className="sb-shot"
              ref={shotButtonRef}
              aria-label={`Shot clock. Tap resets to ${shotSeconds} seconds. Hold resets to ${shortSeconds} seconds.`}
              onPointerDown={onShotDown}
              onPointerUp={(event) => finishShot(event, true)}
              onPointerCancel={(event) => finishShot(event, false)}
              onContextMenu={(event) => event.preventDefault()}
            >
              <span className="tag">Shot clock</span>
              <ClockReadout ref={shotReadoutRef} tone="green" mode="shot" />
            </button>
          ) : null}
        </div>

        <section className="sb-team sb-guest" aria-label="Guest">
          <h2 className="sb-name">{match.guest.name || 'GUEST'}</h2>
          <div className={`sb-score-frame${flash === 'guest' ? ' is-flash' : ''}`} role="img" aria-label={`Guest score ${match.guest.score}`}>
            <LedNumber chars={scoreSlots(match.guest.score)} tone="orange" />
          </div>
        </section>

        {match.settings.showFouls ? (
          <div className="sb-fouls sb-fouls-guest" aria-label={`${match.guest.name || 'Guest'} fouls ${match.guest.fouls}`}>
            <span className="tag">Fouls</span>
            <LedNumber chars={foulSlots(match.guest.fouls)} tone="amber" className="sb-foul-digits" />
          </div>
        ) : <div className="sb-fouls sb-fouls-guest" />}
        {match.settings.showTimeouts ? (
          <div className="sb-timeouts sb-timeouts-guest" aria-label={`${match.guest.name || 'Guest'} timeouts left ${match.guest.timeouts}`}>
            <span className="tag">T/O</span>
            <Dots count={match.guest.timeouts} />
          </div>
        ) : <div className="sb-timeouts sb-timeouts-guest" />}
      </div>

      <button
        type="button"
        className="sb-demo-launcher sb-chrome"
        onPointerDown={(event) => {
          if (event.button > 0) return;
          event.preventDefault();
          setDemoOpen((open) => !open);
          setSettingsOpen(false);
        }}
      >
        Demo scores
      </button>

      {demoOpen ? (
        <div className="sb-demo" data-no-clock>
          <div className="sb-demo-head">
            <p className="sb-kicker">Demo scores</p>
            <button type="button" className="sb-text-btn" onPointerDown={(event) => { event.preventDefault(); setDemoOpen(false); }}>Hide</button>
          </div>
          <p>Stands in for ScoreLab. The board shows these numbers and does not take the score.</p>
          <div className="sb-demo-grid">
            {['home', 'guest'].map((side) => {
              const team = match[side];
              return (
                <div className="sb-demo-team" key={side}>
                  <input
                    aria-label={`${side} name`}
                    value={team.name}
                    maxLength={16}
                    onChange={(event) => changeSide(side, { name: event.target.value })}
                  />
                  <div className="sb-score-read">{team.score}</div>
                  <div className="sb-points">
                    {[1, 2, 3].map((points) => (
                      <button key={points} type="button" onPointerDown={(event) => changeScore(side, points, event)}>+{points}</button>
                    ))}
                    <button type="button" onPointerDown={(event) => changeScore(side, -1, event)}>−1</button>
                  </div>
                  <div className="sb-mini">
                    <span>Fouls {team.fouls}</span>
                    <button type="button" aria-label={`Fewer ${side} fouls`} onPointerDown={(event) => { event.preventDefault(); changeSide(side, { fouls: team.fouls - 1 }); }}>−</button>
                    <button type="button" aria-label={`More ${side} fouls`} onPointerDown={(event) => { event.preventDefault(); changeSide(side, { fouls: team.fouls + 1 }); }}>+</button>
                    <span>Timeouts {team.timeouts}</span>
                    <button type="button" aria-label={`Fewer ${side} timeouts`} onPointerDown={(event) => { event.preventDefault(); changeSide(side, { timeouts: team.timeouts - 1 }); }}>−</button>
                    <button type="button" aria-label={`More ${side} timeouts`} onPointerDown={(event) => { event.preventDefault(); changeSide(side, { timeouts: team.timeouts + 1 }); }}>+</button>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="sb-demo-head" style={{ marginTop: 8 }}>
            <button
              type="button"
              className="sb-text-btn"
              disabled={match.game.running}
              onPointerDown={(event) => {
                event.preventDefault();
                if (matchRef.current.game.running) return;
                commit(freshMatch(performance.now(), Date.now(), matchRef.current.settings));
              }}
            >
              Reset demo
            </button>
            <span className="sb-sr">Reset is available while the clock is stopped.</span>
          </div>
        </div>
      ) : null}

      {settingsOpen && !match.game.running ? (
        <div className="sb-sheet" role="dialog" aria-label="Settings">
          <div className="sb-sheet-head">
            <p className="sb-kicker">Settings</p>
            <button type="button" className="sb-text-btn" onPointerDown={(event) => { event.preventDefault(); setSettingsOpen(false); }}>Done</button>
          </div>
          <div className="sb-row">
            <span>Board</span>
            <div className="sb-choice">
              {['full', 'simple'].map((layout) => (
                <button key={layout} type="button" className={match.settings.layout === layout ? 'is-on' : ''} onClick={() => changeSetting({ layout })}>
                  {layout === 'full' ? 'Full' : 'Simple'}
                </button>
              ))}
            </div>
          </div>
          <div className="sb-row">
            <span>Fouls and bonus</span>
            <button type="button" className={match.settings.showFouls ? 'switch is-on' : 'switch'} role="switch" aria-checked={match.settings.showFouls} onClick={() => changeSetting({ showFouls: !match.settings.showFouls })}><i /></button>
          </div>
          <div className="sb-row">
            <span>Fouls for bonus</span>
            <div className="sb-step">
              <button type="button" aria-label="Fewer fouls for bonus" onClick={() => changeSetting({ bonusAt: match.settings.bonusAt - 1 })}>−</button>
              <strong>{match.settings.bonusAt}</strong>
              <button type="button" aria-label="More fouls for bonus" onClick={() => changeSetting({ bonusAt: match.settings.bonusAt + 1 })}>+</button>
            </div>
          </div>
          <div className="sb-row">
            <span>Timeouts</span>
            <button type="button" className={match.settings.showTimeouts ? 'switch is-on' : 'switch'} role="switch" aria-checked={match.settings.showTimeouts} onClick={() => changeSetting({ showTimeouts: !match.settings.showTimeouts })}><i /></button>
          </div>
          <div className="sb-row">
            <span>Possession arrow</span>
            <button type="button" className={match.settings.showPossession ? 'switch is-on' : 'switch'} role="switch" aria-checked={match.settings.showPossession} onClick={() => changeSetting({ showPossession: !match.settings.showPossession })}><i /></button>
          </div>
          <div className="sb-row">
            <span>Shot clock</span>
            <button type="button" className={match.settings.showShotClock ? 'switch is-on' : 'switch'} role="switch" aria-checked={match.settings.showShotClock} onClick={() => changeSetting({ showShotClock: !match.settings.showShotClock })}><i /></button>
          </div>
          <div className="sb-row">
            <span>Shot clock length</span>
            <div className="sb-choice">
              {[24, 30, 35].map((seconds) => (
                <button key={seconds} type="button" className={shotSeconds === seconds ? 'is-on' : ''} onClick={() => changeSetting({ shotClockMs: seconds * 1000 })}>{seconds}</button>
              ))}
            </div>
          </div>
          <div className="sb-row">
            <span>Short reset</span>
            <div className="sb-step">
              <button type="button" aria-label="Shorter reset" onClick={() => changeSetting({ shortResetMs: match.settings.shortResetMs - 1000 })}>−</button>
              <strong>{shortSeconds}</strong>
              <button type="button" aria-label="Longer reset" onClick={() => changeSetting({ shortResetMs: match.settings.shortResetMs + 1000 })}>+</button>
            </div>
          </div>
          <div className="sb-row">
            <span>Periods</span>
            <div className="sb-choice">
              <button type="button" className={match.settings.periodCount === 4 ? 'is-on' : ''} onClick={() => changeSetting({ periodCount: 4 })}>Quarters</button>
              <button type="button" className={match.settings.periodCount === 2 ? 'is-on' : ''} onClick={() => changeSetting({ periodCount: 2 })}>Halves</button>
            </div>
          </div>
          <div className="sb-row">
            <span>Minutes</span>
            <div className="sb-step">
              <button type="button" aria-label="Shorter period" onClick={() => changeSetting({ periodMs: match.settings.periodMs - 60000 })}>−</button>
              <strong>{match.settings.periodMs / 60000}</strong>
              <button type="button" aria-label="Longer period" onClick={() => changeSetting({ periodMs: match.settings.periodMs + 60000 })}>+</button>
            </div>
          </div>
          <div className="sb-row">
            <span>Overtime</span>
            <div className="sb-step">
              <button type="button" aria-label="Shorter overtime" onClick={() => changeSetting({ overtimeMs: match.settings.overtimeMs - 60000 })}>−</button>
              <strong>{match.settings.overtimeMs / 60000}</strong>
              <button type="button" aria-label="Longer overtime" onClick={() => changeSetting({ overtimeMs: match.settings.overtimeMs + 60000 })}>+</button>
            </div>
          </div>
          <div className="sb-row">
            <span>Period buzzer</span>
            <button type="button" className={match.settings.periodBuzzer ? 'switch is-on' : 'switch'} role="switch" aria-checked={match.settings.periodBuzzer} onClick={() => changeSetting({ periodBuzzer: !match.settings.periodBuzzer })}><i /></button>
          </div>
          <div className="sb-row">
            <span>Shot clock horn</span>
            <button type="button" className={match.settings.shotHorn ? 'switch is-on' : 'switch'} role="switch" aria-checked={match.settings.shotHorn} onClick={() => changeSetting({ shotHorn: !match.settings.shotHorn })}><i /></button>
          </div>
          <p>{wakeText} On iPhone, Safari cannot hide the browser bars. Use Share, then Add to Home Screen, and open Scoreboard from the icon. AirPlay adds its own delay. A wired HDMI adapter is faster. The clock on this device stays exact either way.</p>
        </div>
      ) : null}

      {match.confirmClock ? (
        <div className="sb-banner" role="status">
          <p>The device clock changed while this board was away. The game clock is stopped so you can check it.</p>
          <div className="sb-hint-actions">
            <button type="button" className="sb-text-btn" onPointerDown={(event) => { event.preventDefault(); commit(dismissConfirm(matchRef.current)); }}>OK</button>
          </div>
        </div>
      ) : null}

      {confirmExit ? (
        <div className="sb-confirm" role="dialog" aria-label="Leave the board">
          <p>The clock is running. Leave the board? It stops at the moment you confirm.</p>
          <div className="sb-confirm-actions">
            <button type="button" className="sb-text-btn" onPointerDown={(event) => { event.preventDefault(); setConfirmExit(false); }}>Keep running</button>
            <button type="button" className="key key-amber" onPointerDown={(event) => { event.preventDefault(); leave(inputMono(event.timeStamp, performance.now())); }}>Leave</button>
          </div>
        </div>
      ) : null}

      {fullHint ? (
        <div className="sb-hint" role="dialog" aria-label="Full screen">
          <p>This browser cannot put the page into full screen. On iPhone, use Share, then Add to Home Screen, and open Scoreboard from the icon so the mirror has no address bar. If the screen sleeps, set Auto-Lock to Never.</p>
          <div className="sb-hint-actions">
            <button type="button" className="sb-text-btn" onPointerDown={(event) => { event.preventDefault(); setFullHint(false); }}>OK</button>
          </div>
        </div>
      ) : null}

      {closed ? null : (
        <div className="sb-rotate">
          <h2>Rotate to landscape</h2>
          <p>Turn the phone or tablet sideways, then mirror that screen to the TV.</p>
        </div>
      )}

      {closed ? (
        <div className="sb-closed">
          <h2>Board closed</h2>
          <p>The clock is stopped at the time you left. This link is still the board.</p>
          <button type="button" className="key key-amber" onPointerDown={(event) => { event.preventDefault(); setClosed(false); reveal(); }}>Reopen board</button>
        </div>
      ) : null}
    </div>
  );
}
