import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { LogOut, RefreshCw } from 'lucide-react';
import RecipeFrame, { BackLink } from '../components/recipes/RecipeFrame';
import Photo from '../components/recipes/Photo';

async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

function RecipeList({ signOut, lock }) {
  const [phase, setPhase] = useState('loading');
  const [message, setMessage] = useState('');
  const [recipes, setRecipes] = useState([]);
  const [query, setQuery] = useState('');
  const [untriedOnly, setUntriedOnly] = useState(false);
  const [fixture, setFixture] = useState(false);

  async function load({ fresh = true } = {}) {
    setPhase('loading');
    setMessage('');
    try {
      const response = await fetch(`/api/recipes${fresh ? '?fresh=1' : ''}`);
      const body = await readJson(response);
      if (response.status === 401) {
        lock();
        return;
      }
      if (body.code === 'setup' || body.ok === false) {
        setRecipes([]);
        setMessage(body.message || '未有食譜。');
        setPhase('setup');
        return;
      }
      if (!response.ok) {
        setMessage(body.message || '讀不到食譜。');
        setPhase('error');
        return;
      }
      setRecipes(body.recipes || []);
      setFixture(Boolean(body.fixture));
      setPhase('ready');
    } catch {
      setMessage('讀不到食譜。');
      setPhase('error');
    }
  }

  useEffect(() => {
    load();
    // The gate already confirmed the session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return recipes.filter((recipe) => {
      if (untriedOnly && recipe.tried) return false;
      if (!needle) return true;
      return String(recipe.name || '').toLowerCase().includes(needle);
    });
  }, [recipes, query, untriedOnly]);

  return (
    <div className="rv-page">
      <div className="rv-bar">
        <BackLink to="/">首頁</BackLink>
        <h1>食譜</h1>
        <span className="rv-spacer" />
        <button type="button" className="rv-icon" aria-label="重新整理" onClick={() => load({ fresh: true })} disabled={phase === 'loading'}>
          <RefreshCw size={18} aria-hidden="true" />
        </button>
        <button type="button" className="rv-icon" aria-label="登出" onClick={signOut}>
          <LogOut size={18} aria-hidden="true" />
        </button>
      </div>

      {fixture ? <p className="rv-sample">示範資料，不是 Notion 裡的菜。</p> : null}

      <form className="rv-search" role="search" onSubmit={(event) => event.preventDefault()}>
        <label htmlFor="recipe-search">搜尋菜名</label>
        <input
          id="recipe-search"
          type="search"
          enterKeyHint="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="例如：番茄"
        />
      </form>

      <div className="rv-filters">
        <button
          type="button"
          className={untriedOnly ? 'is-on' : ''}
          aria-pressed={untriedOnly}
          onClick={() => setUntriedOnly((value) => !value)}
        >
          只顯示未試過
        </button>
      </div>

      {phase === 'loading' ? <p className="rv-quiet">載入中</p> : null}

      {phase === 'setup' ? (
        <section className="rv-panel">
          <h2>未連接 Notion</h2>
          <p>{message}</p>
          <p className="rv-quiet">請在伺服器設定 Notion 連線，並把食譜資料庫分享給它。這個頁面不會自己編菜。</p>
        </section>
      ) : null}

      {phase === 'error' ? (
        <section className="rv-panel">
          <p className="rv-error" role="alert">{message}</p>
          <button type="button" className="rv-primary" onClick={() => load({ fresh: true })}>再試一次</button>
        </section>
      ) : null}

      {phase === 'ready' && recipes.length === 0 ? (
        <section className="rv-panel">
          <h2>未有食譜</h2>
          <p>新菜仍然在 Notion 新增。</p>
        </section>
      ) : null}

      {phase === 'ready' && recipes.length > 0 && visible.length === 0 ? (
        <section className="rv-panel">
          <h2>沒有符合的菜式</h2>
          <button
            type="button"
            className="rv-primary"
            onClick={() => {
              setQuery('');
              setUntriedOnly(false);
            }}
          >
            清除搜尋
          </button>
        </section>
      ) : null}

      {phase === 'ready' && visible.length > 0 ? (
        <>
          <p className="rv-count">{visible.length} 道菜</p>
          <ul className="rv-grid">
            {visible.map((recipe) => (
              <li key={recipe.id}>
                <Link to={`/recipes/${recipe.id}`} className="rv-card">
                  <Photo name={recipe.name} src={recipe.image} />
                  <span className="rv-card-name">{recipe.name}</span>
                  <span className="rv-card-state">{recipe.tried ? '已試過' : '未試過'}</span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}

export default function Recipes() {
  return (
    <RecipeFrame>
      {(gate) => <RecipeList signOut={gate.signOut} lock={gate.lock} />}
    </RecipeFrame>
  );
}
