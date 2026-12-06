import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  CornersOut,
  MagnifyingGlassMinus,
  MagnifyingGlassPlus,
  SignOut,
} from '@phosphor-icons/react';
import '@fontsource/manrope/latin-400.css';
import '@fontsource/manrope/latin-500.css';
import '@fontsource/manrope/latin-600.css';
import { hongKongToday, YEAR } from '../../shared/year/calendar.js';
import { copy } from '../../shared/year/copy.js';
import { GOAL_MAX, newGoalId } from '../../shared/year/model.js';
import Board from '../components/year/Board.jsx';
import Canvas from '../components/year/Canvas.jsx';
import Editor from '../components/year/Editor.jsx';
import useYearBoard from '../components/year/useYearBoard.js';
import '../styles/year.css';

function useYearMeta() {
  useEffect(() => {
    const previousTitle = document.title;
    document.title = copy.title;
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    meta.dataset.year = 'true';
    document.head.appendChild(meta);
    const theme = document.querySelector('meta[name="theme-color"]');
    const previousTheme = theme?.getAttribute('content');
    if (theme) theme.setAttribute('content', '#f3efe6');
    return () => {
      document.title = previousTitle;
      meta.remove();
      if (theme && previousTheme != null) theme.setAttribute('content', previousTheme);
    };
  }, []);
}

async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

function Gate({ onReady }) {
  const [phase, setPhase] = useState('checking');
  const [message, setMessage] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancel = false;
    (async () => {
      try {
        const response = await fetch('/api/spending/session');
        const body = await readJson(response);
        if (cancel) return;
        if (!body.gateConfigured) {
          setMessage(copy.gateMissing);
          setPhase('setup');
          return;
        }
        if (body.authenticated) {
          onReady();
          return;
        }
        setPhase('password');
      } catch {
        if (!cancel) {
          setMessage(copy.gateCheckFailed);
          setPhase('error');
        }
      }
    })();
    return () => {
      cancel = true;
    };
  }, [onReady]);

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
        setMessage(body.code === 'setup' ? copy.gateMissing : copy.passwordMismatch);
        setPhase(body.code === 'setup' ? 'setup' : 'password');
        return;
      }
      setPassword('');
      onReady();
    } catch {
      setMessage(copy.gateCheckFailed);
      setPhase('error');
    } finally {
      setBusy(false);
    }
  }

  if (phase === 'checking') {
    return (
      <div className="year-skeleton" aria-busy="true">
        <div className="year-bone is-short" />
        <div className="year-bone" />
        <p className="caption-2">{copy.checking}</p>
      </div>
    );
  }

  return (
    <section className="year-panel">
      <h2 className="heading-6">{copy.title}</h2>
      <p className="body-3">{copy.private}</p>
      {phase === 'password' ? (
        <form onSubmit={unlock}>
          <div className="year-stack">
            <p className="caption-2">{copy.samePassword}</p>
            <label className="year-field" htmlFor="year-password">
              <span className="title-4">{copy.password}</span>
              <input
                id="year-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </label>
            {message ? <p className="year-error body-6" role="alert">{message}</p> : null}
            <button type="submit" className="year-primary button-md" disabled={busy || !password}>
              {busy ? copy.checking : copy.unlock}
            </button>
          </div>
        </form>
      ) : (
        <div className="year-stack">
          <p className="year-error body-6" role="alert">{message}</p>
          {phase === 'error' ? (
            <button type="button" className="year-primary button-md" onClick={() => window.location.reload()}>
              {copy.tryAgain}
            </button>
          ) : null}
        </div>
      )}
    </section>
  );
}

function Chrome({ onFit, onZoom, view, onSignOut, status }) {
  const min = view?.min || 0;
  const scale = view?.scale || 1;
  return (
    <header>
      <div className="year-bar">
        <Link to="/" className="year-icon" aria-label={copy.backHome}>
          <ArrowLeft size={20} aria-hidden="true" />
        </Link>
        <h1 className="heading-6 year-title">{copy.title}</h1>
        <button type="button" className="year-icon" aria-label={copy.signOut} onClick={onSignOut}>
          <SignOut size={20} aria-hidden="true" />
        </button>
      </div>
      <div className="year-tools">
        <button type="button" className="year-icon" aria-label={copy.zoomOut} onClick={() => onZoom(1 / 1.35)} disabled={scale <= min + 0.001}>
          <MagnifyingGlassMinus size={20} aria-hidden="true" />
        </button>
        <button type="button" className="year-icon" aria-label={copy.zoomIn} onClick={() => onZoom(1.35)} disabled={scale >= 2.999}>
          <MagnifyingGlassPlus size={20} aria-hidden="true" />
        </button>
        <button type="button" className="year-primary button-sm" onClick={onFit}>
          <CornersOut size={20} aria-hidden="true" />
          {copy.fitYear}
        </button>
      </div>
      <div className="year-hint">
        <p className="caption-2">{copy.pinchHint}</p>
        <div className="year-status" aria-live="polite">
          {status}
        </div>
      </div>
    </header>
  );
}

function BoardScreen({ onSignOut }) {
  const boardState = useYearBoard();
  const canvasRef = useRef(null);
  const [view, setView] = useState(null);
  const [editor, setEditor] = useState(null);
  const today = hongKongToday();
  const todayKey = today.year === YEAR ? today.key : '';

  useEffect(() => {
    if (boardState.phase === 'gate') onSignOut();
  }, [boardState.phase, onSignOut]);

  useEffect(() => {
    const node = canvasRef.current;
    if (!node || boardState.phase !== 'ready') return undefined;
    const frame = window.requestAnimationFrame(() => node.fit(false));
    return () => window.cancelAnimationFrame(frame);
  }, [boardState.phase]);

  async function signOut() {
    await boardState.flush();
    await fetch('/api/spending/logout', { method: 'POST' });
    onSignOut();
  }

  function addGoal() {
    const { board, update } = boardState;
    if (!board || board.goals.length >= GOAL_MAX) return;
    const id = newGoalId(board.goals);
    update({
      ...board,
      goals: [...board.goals, { id, title: '', note: '', starter: false }],
    });
    setEditor({ type: 'goal', id });
  }

  function removeGoal() {
    const { board, update } = boardState;
    if (!board || !editor || editor.type !== 'goal') return;
    update({ ...board, goals: board.goals.filter((goal) => goal.id !== editor.id) });
    setEditor(null);
  }

  let status = null;
  if (boardState.saveState === 'saving') status = <p className="caption-2">{copy.saving}</p>;
  if (boardState.saveState === 'saved') {
    status = (
      <p className="caption-2">
        {boardState.storage === 'file' ? copy.localOnly : copy.saved}
      </p>
    );
  }
  if (boardState.saveState === 'error' || boardState.saveState === 'conflict') {
    status = (
      <>
        <p className="year-error caption-2" role="alert">{boardState.notice}</p>
        {boardState.saveState === 'conflict' ? (
          <>
            <button type="button" className="year-text button-sm" onClick={boardState.loadSaved}>{copy.loadSaved}</button>
            <button type="button" className="year-text button-sm" onClick={boardState.keepMine}>{copy.keepMine}</button>
          </>
        ) : (
          <button type="button" className="year-text button-sm" onClick={() => boardState.flush()}>{copy.tryAgain}</button>
        )}
      </>
    );
  }

  return (
    <>
      <Chrome
        view={view}
        onFit={() => canvasRef.current?.fit(true)}
        onZoom={(factor) => canvasRef.current?.zoomBy(factor)}
        onSignOut={signOut}
        status={status}
      />
      {boardState.phase === 'loading' ? (
        <div className="year-skeleton" aria-busy="true">
          <div className="year-bone is-short" />
          <div className="year-bone" />
          <div className="year-bone" />
          <p className="caption-2">{copy.loading}</p>
        </div>
      ) : null}
      {boardState.phase === 'setup' || boardState.phase === 'error' ? (
        <section className="year-panel">
          <p className="year-error body-6" role="alert">{boardState.notice || copy.loadError}</p>
          {boardState.phase === 'error' ? (
            <button type="button" className="year-primary button-md" onClick={() => boardState.load({ fresh: true })}>
              {copy.tryAgain}
            </button>
          ) : null}
        </section>
      ) : null}
      {boardState.phase === 'ready' && boardState.board ? (
        <Canvas
          id="year-board"
          ref={canvasRef}
          layoutKey={boardState.board.goals.length}
          locked={Boolean(editor)}
          label={copy.boardLabel}
          onView={setView}
        >
          <Board
            board={boardState.board}
            todayKey={todayKey}
            selectedKey={editor?.type === 'day' ? editor.id : ''}
            onOpen={setEditor}
            onAddGoal={addGoal}
          />
        </Canvas>
      ) : null}
      {editor && boardState.board ? (
        <Editor
          board={boardState.board}
          target={editor}
          onChange={boardState.update}
          onClose={() => {
            boardState.flush();
            setEditor(null);
          }}
          onRemove={removeGoal}
        />
      ) : null}
    </>
  );
}

export default function Year() {
  const [open, setOpen] = useState(false);
  useYearMeta();

  return (
    <div className="year-shell">
      <a className="year-skip button-sm" href="#year-board">{copy.skip}</a>
      {open ? (
        <div className="year-app">
          <BoardScreen onSignOut={() => setOpen(false)} />
        </div>
      ) : (
        <div className="year-scroll">
          <div className="year-bar">
            <Link to="/" className="year-icon" aria-label={copy.backHome}>
              <ArrowLeft size={20} aria-hidden="true" />
            </Link>
            <h1 className="heading-6 year-title">{copy.title}</h1>
          </div>
          <Gate onReady={() => setOpen(true)} />
        </div>
      )}
    </div>
  );
}
