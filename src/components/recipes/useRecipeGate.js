import { useCallback, useEffect, useState } from 'react';

async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

let unlocked = false;

export default function useRecipeGate() {
  const [phase, setPhase] = useState(unlocked ? 'ready' : 'checking');
  const [message, setMessage] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const check = useCallback(async () => {
    setPhase('checking');
    setMessage('');
    try {
      const response = await fetch('/api/spending/session');
      const body = await readJson(response);
      if (!body.gateConfigured) {
        unlocked = false;
        setMessage('伺服器未設定密碼。');
        setPhase('setup');
        return;
      }
      unlocked = Boolean(body.authenticated);
      setPhase(unlocked ? 'ready' : 'gate');
    } catch {
      unlocked = false;
      setMessage('未能檢查密碼。');
      setPhase('error');
    }
  }, []);

  useEffect(() => {
    if (unlocked) return undefined;
    check();
    return undefined;
  }, [check]);

  async function unlock(event) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch('/api/spending/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const body = await readJson(response);
      if (!response.ok) {
        setMessage(body.code === 'setup' ? '伺服器未設定密碼。' : '密碼不對。');
        setPhase(body.code === 'setup' ? 'setup' : 'gate');
        return;
      }
      setPassword('');
      unlocked = true;
      setPhase('ready');
    } catch {
      setMessage('未能檢查密碼。');
      setPhase('error');
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    unlocked = false;
    await fetch('/api/spending/logout', { method: 'POST' });
    setPassword('');
    setMessage('');
    setPhase('gate');
  }

  function lock() {
    unlocked = false;
    setPassword('');
    setMessage('要先解鎖。');
    setPhase('gate');
  }

  return {
    phase,
    message,
    password,
    setPassword,
    busy,
    unlock,
    signOut,
    lock,
    check,
  };
}
