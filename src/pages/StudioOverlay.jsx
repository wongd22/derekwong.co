import { useEffect, useState } from 'react';
import { displayedRemaining, formatClock } from '../lib/studioClock.js';
import { OVERLAY_CHANNEL } from '../lib/overlayPage.js';
import '../styles/studio.css';

const INITIAL = {
  homeName: 'HOME',
  awayName: 'AWAY',
  homeScore: 0,
  awayScore: 0,
  period: 'Q1',
  clock: { remainingMs: 10 * 60 * 1000, running: false, startedAt: 0, remainingAtStart: 10 * 60 * 1000 },
};

function readQueryState() {
  const params = new URLSearchParams(window.location.search);
  return {
    ...INITIAL,
    homeName: params.get('home') || INITIAL.homeName,
    awayName: params.get('away') || INITIAL.awayName,
    homeScore: Number(params.get('hs') || 0),
    awayScore: Number(params.get('as') || 0),
    period: params.get('period') || INITIAL.period,
  };
}

export default function StudioOverlay() {
  const [board, setBoard] = useState(readQueryState);
  const [clockLabel, setClockLabel] = useState(() => formatClock(displayedRemaining(INITIAL.clock, 0)));

  useEffect(() => {
    document.title = 'Studio overlay';
    const previous = document.body.style.background;
    document.body.style.background = 'transparent';
    document.documentElement.style.background = 'transparent';
    return () => {
      document.body.style.background = previous;
    };
  }, []);

  useEffect(() => {
    const channel = new BroadcastChannel(OVERLAY_CHANNEL);
    channel.onmessage = (event) => {
      if (event.data && typeof event.data === 'object') {
        setBoard((current) => ({ ...current, ...event.data }));
      }
    };
    function onMessage(event) {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type === 'studio-overlay') {
        setBoard((current) => ({ ...current, ...event.data.board }));
      }
    }
    window.addEventListener('message', onMessage);
    return () => {
      channel.close();
      window.removeEventListener('message', onMessage);
    };
  }, []);

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const next = formatClock(displayedRemaining(board.clock, performance.now()));
      setClockLabel((current) => (current === next ? current : next));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [board.clock]);

  return (
    <div className="studio-overlay-page">
      <div className="studio-overlay-bug">
        <div className="studio-overlay-team">
          <span>{board.homeName}</span>
          <strong>{board.homeScore}</strong>
        </div>
        <div className="studio-overlay-clock">
          <strong>{clockLabel}</strong>
          <span>{board.period}</span>
        </div>
        <div className="studio-overlay-team is-away">
          <span>{board.awayName}</span>
          <strong>{board.awayScore}</strong>
        </div>
      </div>
    </div>
  );
}
