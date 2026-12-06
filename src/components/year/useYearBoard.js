import { useCallback, useEffect, useRef, useState } from 'react';
import { copy } from '../../../shared/year/copy.js';

async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

export default function useYearBoard() {
  const [phase, setPhase] = useState('loading');
  const [board, setBoard] = useState(null);
  const [storage, setStorage] = useState('');
  const [notice, setNotice] = useState('');
  const [saveState, setSaveState] = useState('idle');
  const boardRef = useRef(null);
  const baseRef = useRef(null);
  const dirtyRef = useRef(false);
  const writingRef = useRef(false);
  const queuedRef = useRef(false);
  const conflictRef = useRef(false);
  const serverRef = useRef(null);
  const timerRef = useRef(0);

  const applyServer = useCallback((body) => {
    boardRef.current = body.board;
    baseRef.current = body.board?.updatedAt || null;
    setBoard(body.board);
    setStorage(body.storage || '');
  }, []);

  const flush = useCallback(async () => {
    if (writingRef.current) {
      queuedRef.current = true;
      return;
    }
    if (!dirtyRef.current || conflictRef.current || !boardRef.current) return;
    const sent = boardRef.current;
    const base = baseRef.current;
    writingRef.current = true;
    dirtyRef.current = false;
    setSaveState('saving');
    try {
      const response = await fetch('/api/year', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ board: sent, baseUpdatedAt: base }),
        keepalive: true,
      });
      const body = await readJson(response);
      if (response.status === 401) {
        setPhase('gate');
        return;
      }
      if (response.status === 409 && body.board) {
        conflictRef.current = true;
        serverRef.current = body.board;
        dirtyRef.current = true;
        setSaveState('conflict');
        setNotice(body.message || copy.conflict);
        return;
      }
      if (!response.ok || body.ok === false || !body.board) {
        dirtyRef.current = true;
        setSaveState('error');
        setNotice(body.message || copy.saveError);
        return;
      }
      baseRef.current = body.board.updatedAt || null;
      setStorage(body.storage || '');
      if (boardRef.current === sent) {
        boardRef.current = body.board;
        setBoard(body.board);
      } else {
        dirtyRef.current = true;
      }
      if (!dirtyRef.current) {
        setSaveState('saved');
        setNotice('');
      }
    } catch {
      dirtyRef.current = true;
      setSaveState('error');
      setNotice(copy.saveError);
    } finally {
      writingRef.current = false;
      if (!conflictRef.current && (queuedRef.current || dirtyRef.current)) {
        queuedRef.current = false;
        flush();
      }
    }
  }, []);

  const load = useCallback(async ({ fresh = true, quiet = false } = {}) => {
    if (!quiet) {
      setPhase('loading');
      setNotice('');
    }
    try {
      const response = await fetch(`/api/year${fresh ? '?fresh=1' : ''}`);
      const body = await readJson(response);
      if (response.status === 401) {
        setPhase('gate');
        return;
      }
      if (body.code === 'setup' || body.ok === false) {
        setNotice(body.message || copy.notionMissing);
        if (!quiet) setPhase('setup');
        return;
      }
      if (!response.ok || !body.board) {
        setNotice(body.message || copy.loadError);
        if (!quiet) setPhase('error');
        return;
      }
      if (quiet && (dirtyRef.current || conflictRef.current)) return;
      applyServer(body);
      dirtyRef.current = false;
      conflictRef.current = false;
      setSaveState(body.persisted ? 'saved' : 'idle');
      setPhase('ready');
    } catch {
      setNotice(copy.loadError);
      if (!quiet) setPhase('error');
    }
  }, [applyServer]);

  const update = useCallback((next) => {
    boardRef.current = next;
    setBoard(next);
    if (conflictRef.current) return;
    dirtyRef.current = true;
    setSaveState('saving');
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => flush(), 500);
  }, [flush]);

  const loadSaved = useCallback(() => {
    const next = serverRef.current;
    if (!next) return;
    boardRef.current = next;
    baseRef.current = next.updatedAt || null;
    setBoard(next);
    dirtyRef.current = false;
    conflictRef.current = false;
    serverRef.current = null;
    setSaveState('saved');
    setNotice('');
  }, []);

  const keepMine = useCallback(() => {
    const server = serverRef.current;
    if (!server) return;
    baseRef.current = server.updatedAt || null;
    conflictRef.current = false;
    serverRef.current = null;
    dirtyRef.current = true;
    setNotice('');
    flush();
  }, [flush]);

  useEffect(() => {
    load({ fresh: true });
  }, [load]);

  useEffect(() => {
    function onHide() {
      if (!dirtyRef.current || conflictRef.current || !boardRef.current) return;
      flush();
    }
    function onVisible() {
      if (document.visibilityState === 'visible' && !dirtyRef.current && !conflictRef.current) {
        load({ fresh: true, quiet: true });
      }
    }
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onVisible);
      window.clearTimeout(timerRef.current);
    };
  }, [flush, load]);

  return {
    phase,
    board,
    storage,
    notice,
    saveState,
    load,
    update,
    flush,
    loadSaved,
    keepMine,
    setPhase,
  };
}
