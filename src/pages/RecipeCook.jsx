import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ExternalLink, LogOut, Minus, Plus, RefreshCw } from 'lucide-react';
import { scaleRecipe } from '../../shared/recipes/parse.js';
import useWakeLock from '../lib/useWakeLock';
import RecipeFrame, { BackLink } from '../components/recipes/RecipeFrame';
import Photo from '../components/recipes/Photo';

async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

function IngredientList({ items, checked, onToggle, label }) {
  if (!items.length) return null;
  return (
    <section className="rv-block" aria-label={label}>
      <h2>{label}</h2>
      <ul className="rv-ingredients">
        {items.map((item) => {
          const done = Boolean(checked[item.id]);
          return (
            <li key={item.id} className={done ? 'is-done' : ''}>
              <label>
                <input
                  type="checkbox"
                  checked={done}
                  onChange={() => onToggle(item.id)}
                />
                <span className="rv-copy">
                  {item.name ? (
                    <>
                      <span className="rv-name">{item.name}</span>
                      {item.amount ? <span className="rv-amount">{item.amount}</span> : null}
                    </>
                  ) : (
                    <span className="rv-name">{item.text}</span>
                  )}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Cook({ signOut, lock }) {
  const { recipeId } = useParams();
  const [phase, setPhase] = useState('loading');
  const [message, setMessage] = useState('');
  const [recipe, setRecipe] = useState(null);
  const [fixture, setFixture] = useState(false);
  const [target, setTarget] = useState(null);
  const [checked, setChecked] = useState({});
  const [tried, setTried] = useState(false);
  const [savingTried, setSavingTried] = useState(false);
  const [triedMessage, setTriedMessage] = useState('');

  useWakeLock(phase === 'ready');

  async function load({ fresh = true } = {}) {
    setPhase('loading');
    setMessage('');
    try {
      const response = await fetch(`/api/recipes/${recipeId}${fresh ? '?fresh=1' : ''}`);
      const body = await readJson(response);
      if (response.status === 401) {
        lock();
        return;
      }
      if (response.status === 404) {
        setRecipe(null);
        setMessage('找不到這道菜。');
        setPhase('missing');
        return;
      }
      if (body.code === 'setup' || body.ok === false) {
        setRecipe(null);
        setMessage(body.message || '未有食譜。');
        setPhase('setup');
        return;
      }
      if (!response.ok || !body.recipe) {
        setMessage(body.message || '讀不到這道菜。');
        setPhase('error');
        return;
      }
      setRecipe(body.recipe);
      setTried(Boolean(body.recipe.tried));
      setTarget(body.recipe.servings?.count || null);
      setChecked({});
      setFixture(Boolean(body.fixture));
      setTriedMessage('');
      setPhase('ready');
      document.title = `${body.recipe.name} · 食譜`;
    } catch {
      setMessage('讀不到這道菜。');
      setPhase('error');
    }
  }

  useEffect(() => {
    load();
    return () => {
      document.title = '食譜';
    };
    // A new id is a different dish. Checks stay in memory for this visit only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recipeId]);

  const view = useMemo(() => {
    if (!recipe) return null;
    if (!recipe.servings?.scalable) return recipe;
    return scaleRecipe(recipe, target || recipe.servings.count);
  }, [recipe, target]);

  function toggle(id) {
    setChecked((current) => ({ ...current, [id]: !current[id] }));
  }

  async function updateTried() {
    if (!recipe || savingTried) return;
    const next = !tried;
    setSavingTried(true);
    setTriedMessage('');
    try {
      const response = await fetch(`/api/recipes/${recipe.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tried: next }),
      });
      const body = await readJson(response);
      if (response.status === 401) {
        lock();
        return;
      }
      if (!response.ok || body.ok === false) {
        setTriedMessage(body.message || '未能更新 Notion。');
        return;
      }
      setTried(Boolean(body.tried));
    } catch {
      setTriedMessage('未能更新 Notion。');
    } finally {
      setSavingTried(false);
    }
  }

  const scalable = Boolean(recipe?.servings?.scalable);
  const base = recipe?.servings?.count;
  const someFixed = Boolean(recipe && (
    recipe.ingredients.some((item) => !item.scalable)
    || recipe.sauce.some((item) => !item.scalable)
  ));
  const emptyBody = view && view.ingredients.length === 0 && view.sauce.length === 0 && view.steps.length === 0;

  return (
    <div className="rv-page">
      <div className="rv-bar">
        <BackLink to="/recipes">食譜</BackLink>
        <span className="rv-spacer" />
        <button type="button" className="rv-icon" aria-label="重新整理" onClick={() => load({ fresh: true })} disabled={phase === 'loading'}>
          <RefreshCw size={18} aria-hidden="true" />
        </button>
        <button type="button" className="rv-icon" aria-label="登出" onClick={signOut}>
          <LogOut size={18} aria-hidden="true" />
        </button>
      </div>

      {fixture ? <p className="rv-sample">示範資料，不是 Notion 裡的菜。</p> : null}
      {phase === 'loading' ? <p className="rv-quiet">載入中</p> : null}

      {phase === 'missing' || phase === 'error' ? (
        <section className="rv-panel">
          <p className="rv-error" role="alert">{message}</p>
          <Link to="/recipes" className="rv-primary">返回食譜</Link>
        </section>
      ) : null}

      {phase === 'setup' ? (
        <section className="rv-panel">
          <h1>未連接 Notion</h1>
          <p>{message}</p>
          <Link to="/recipes" className="rv-primary">返回食譜</Link>
        </section>
      ) : null}

      {phase === 'ready' && view ? (
        <article>
          <Photo name={view.name} src={view.image} className="rv-hero" />
          <h1 className="rv-title">{view.name}</h1>

          {scalable ? (
            <div className="rv-servings">
              <div className="rv-stepper">
                <button
                  type="button"
                  aria-label="減少人份"
                  onClick={() => setTarget((value) => Math.max(1, (value || base) - 1))}
                  disabled={(target || base) <= 1}
                >
                  <Minus size={20} aria-hidden="true" />
                </button>
                <p>
                  <span>人份</span>
                  <strong>{target || base}</strong>
                </p>
                <button
                  type="button"
                  aria-label="增加人份"
                  onClick={() => setTarget((value) => Math.min(48, (value || base) + 1))}
                  disabled={(target || base) >= 48}
                >
                  <Plus size={20} aria-hidden="true" />
                </button>
              </div>
              <p className="rv-quiet" aria-live="polite">
                {(target || base) === base
                  ? `原本 ${recipe.servings.label}`
                  : `原本 ${recipe.servings.label}，現在按 ${target} 人份`}
              </p>
              {(target || base) !== base ? (
                <button type="button" className="rv-text" onClick={() => setTarget(base)}>還原</button>
              ) : null}
              {someFixed ? <p className="rv-quiet">適量，以及沒有寫明分量的材料，會保持原樣。</p> : null}
            </div>
          ) : recipe.servings?.label ? (
            <p className="rv-servings-label">{recipe.servings.label}</p>
          ) : null}

          {view.notes.map((note, index) => (
            <p key={`${note}-${index}`} className="rv-note">{note}</p>
          ))}

          {emptyBody ? <p className="rv-quiet">這頁未有寫材料同做法。</p> : null}

          <IngredientList items={view.ingredients} checked={checked} onToggle={toggle} label="材料" />
          <IngredientList items={view.sauce} checked={checked} onToggle={toggle} label="醬汁" />

          {view.steps.length > 0 ? (
            <section className="rv-block" aria-label="做法">
              <h2>做法</h2>
              <ol className="rv-steps">
                {view.steps.map((step, index) => (
                  <li key={`${step.n}-${index}`}>
                    <span className="rv-step-n">{step.n}</span>
                    <p>{step.text}</p>
                  </li>
                ))}
              </ol>
            </section>
          ) : null}

          {view.tips.length > 0 ? (
            <section className="rv-block" aria-label="小貼士">
              <h2>小貼士</h2>
              <ul className="rv-tips">
                {view.tips.map((tip, index) => (
                  <li key={`${tip}-${index}`}>{tip}</li>
                ))}
              </ul>
            </section>
          ) : null}

          {view.sourceUrl ? (
            <section className="rv-block" aria-label="來源">
              <h2>來源</h2>
              <a className="rv-source" href={view.sourceUrl} target="_blank" rel="noreferrer">
                <span>{view.sourceLabel || '開啟來源'}</span>
                <ExternalLink size={18} aria-hidden="true" />
              </a>
            </section>
          ) : null}

          <section className="rv-tried-row">
            <button
              type="button"
              className={tried ? 'rv-tried is-on' : 'rv-tried'}
              aria-pressed={tried}
              aria-label={tried ? '已試過，改回未試' : '標記為試過'}
              onClick={updateTried}
              disabled={savingTried}
            >
              {savingTried ? '儲存中' : tried ? '已試過' : '標記為試過'}
            </button>
            <p className="rv-quiet">只會更新 Notion 的 Tried。材料的剔選只供這次煮菜用，不會儲存。</p>
            {triedMessage ? <p className="rv-error" role="alert">{triedMessage}</p> : null}
          </section>
        </article>
      ) : null}
    </div>
  );
}

export default function RecipeCook() {
  return (
    <RecipeFrame>
      {(gate) => <Cook signOut={gate.signOut} lock={gate.lock} />}
    </RecipeFrame>
  );
}
