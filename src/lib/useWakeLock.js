import { useEffect } from 'react';

export default function useWakeLock(active) {
  useEffect(() => {
    if (!active || typeof navigator === 'undefined' || !navigator.wakeLock) return undefined;
    let lock = null;
    let cancel = false;

    async function request() {
      try {
        lock = await navigator.wakeLock.request('screen');
      } catch {
        lock = null;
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
}
