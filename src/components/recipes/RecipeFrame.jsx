import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, Home } from 'lucide-react';
import '@fontsource/manrope/latin-400.css';
import '@fontsource/manrope/latin-500.css';
import '@fontsource/manrope/latin-600.css';
import '@fontsource/manrope/latin-700.css';
import '@fontsource/geist-sans/latin-400.css';
import '@fontsource/geist-sans/latin-600.css';
import '@fontsource/geist-sans/latin-700.css';
import useRecipeGate from './useRecipeGate';
import '../../styles/recipes.css';

function useRecipeMeta() {
  useEffect(() => {
    const previousTitle = document.title;
    document.title = '食譜';
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    meta.dataset.recipes = 'true';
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

export function BackLink({ to, children }) {
  return (
    <Link to={to} className="rv-back">
      {to === '/' ? <Home size={18} aria-hidden="true" /> : <ChevronLeft size={20} aria-hidden="true" />}
      <span>{children}</span>
    </Link>
  );
}

function GateView({ gate }) {
  if (gate.phase === 'checking') return <p className="rv-quiet">正在檢查密碼。</p>;

  if (gate.phase === 'setup') {
    return (
      <section className="rv-panel">
        <h1>食譜</h1>
        <p>{gate.message || '伺服器未設定密碼。'}</p>
        <p className="rv-quiet">與 Spending 共用同一組密碼。請在伺服器設定 Spending 的密碼。</p>
      </section>
    );
  }

  if (gate.phase === 'error') {
    return (
      <section className="rv-panel">
        <h1>食譜</h1>
        <p className="rv-error" role="alert">{gate.message || '未能檢查密碼。'}</p>
        <button type="button" className="rv-primary" onClick={gate.check}>再試一次</button>
      </section>
    );
  }

  return (
    <section className="rv-panel">
      <h1>食譜</h1>
      <p>Derek 同 Karen 的菜。輸入密碼先睇到。</p>
      <form onSubmit={gate.unlock}>
        <label htmlFor="recipe-password">密碼</label>
        <input
          id="recipe-password"
          type="password"
          autoComplete="current-password"
          value={gate.password}
          onChange={(event) => gate.setPassword(event.target.value)}
        />
        <p className="rv-quiet">與 Spending 共用密碼。</p>
        {gate.message ? <p className="rv-error" role="alert">{gate.message}</p> : null}
        <button type="submit" className="rv-primary" disabled={gate.busy || !gate.password}>
          {gate.busy ? '檢查中' : '解鎖'}
        </button>
      </form>
    </section>
  );
}

export default function RecipeFrame({ children }) {
  const gate = useRecipeGate();
  useRecipeMeta();

  return (
    <div className="recipes-shell" lang="zh-Hant">
      {gate.phase === 'ready' ? children({ signOut: gate.signOut, lock: gate.lock }) : (
        <div className="rv-page">
          <div className="rv-bar">
            <BackLink to="/">首頁</BackLink>
          </div>
          <GateView gate={gate} />
        </div>
      )}
    </div>
  );
}
