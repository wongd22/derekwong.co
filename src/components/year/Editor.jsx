import { useEffect, useRef } from 'react';
import { copy } from '../../../shared/year/copy.js';
import { parseDateKey } from '../../../shared/year/calendar.js';

function Field({ id, label, value, onChange, multiline }) {
  const shared = {
    id,
    value,
    onChange: (event) => onChange(event.target.value),
    placeholder: multiline ? copy.notePlaceholder : copy.stillOpen,
  };
  return (
    <label className="year-field" htmlFor={id}>
      <span className="title-4">{label}</span>
      {multiline ? <textarea {...shared} /> : <input {...shared} type="text" enterKeyHint="done" />}
    </label>
  );
}

export default function Editor({ board, target, onChange, onClose, onRemove }) {
  const ref = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const root = ref.current;
    if (!root) return undefined;
    const previous = document.activeElement;
    const focusable = () => [...root.querySelectorAll('button, input, textarea')].filter((node) => !node.disabled);
    const frame = window.requestAnimationFrame(() => focusable()[0]?.focus());
    function onKey(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusable();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener('keydown', onKey);
    const viewport = window.visualViewport;
    function place() {
      if (!viewport || !ref.current) return;
      const bottom = Math.max(16, window.innerHeight - viewport.height - viewport.offsetTop);
      ref.current.parentElement.style.paddingBottom = `${bottom}px`;
    }
    viewport?.addEventListener('resize', place);
    viewport?.addEventListener('scroll', place);
    place();
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener('keydown', onKey);
      viewport?.removeEventListener('resize', place);
      viewport?.removeEventListener('scroll', place);
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, [target]);

  const goal = target.type === 'goal' ? board.goals.find((item) => item.id === target.id) : null;
  const adventure = target.type === 'adventure' ? board.adventures.find((item) => item.id === target.id) : null;
  const habit = target.type === 'habit' ? board.habits.find((item) => item.id === target.id) : null;
  const day = target.type === 'day' ? parseDateKey(target.id) : null;

  function patchText(current, patch) {
    const next = { ...current, ...patch };
    if (patch.title != null && patch.title !== current.title) next.starter = false;
    return next;
  }

  let heading = copy.goalEditor;
  let body = null;
  if (goal) {
    heading = copy.goalEditor;
    body = (
      <>
        {goal.starter ? <p className="caption-2">{copy.starter}</p> : null}
        <Field id="year-title" label={copy.titleLabel} value={goal.title} onChange={(title) => {
          onChange({
            ...board,
            goals: board.goals.map((item) => (item.id === goal.id ? patchText(item, { title }) : item)),
          });
        }}
        />
        <Field id="year-note" label={copy.noteLabel} multiline value={goal.note} onChange={(note) => {
          onChange({
            ...board,
            goals: board.goals.map((item) => (item.id === goal.id ? { ...item, note } : item)),
          });
        }}
        />
        {!/^g[1-4]$/.test(goal.id) ? (
          <button type="button" className="year-text button-sm" onClick={onRemove}>{copy.removeGoal}</button>
        ) : null}
      </>
    );
  } else if (target.type === 'misogi') {
    heading = copy.misogiEditor;
    body = (
      <>
        <Field id="year-title" label={copy.titleLabel} value={board.misogi.title} onChange={(title) => {
          onChange({ ...board, misogi: { ...board.misogi, title } });
        }}
        />
        <Field id="year-note" label={copy.noteLabel} multiline value={board.misogi.note} onChange={(note) => {
          onChange({ ...board, misogi: { ...board.misogi, note } });
        }}
        />
      </>
    );
  } else if (adventure) {
    heading = copy.adventureEditor;
    body = (
      <>
        <p className="caption-2">{adventure.label}</p>
        <Field id="year-title" label={copy.titleLabel} value={adventure.title} onChange={(title) => {
          onChange({
            ...board,
            adventures: board.adventures.map((item) => (item.id === adventure.id ? { ...item, title } : item)),
          });
        }}
        />
        <Field id="year-note" label={copy.noteLabel} multiline value={adventure.note} onChange={(note) => {
          onChange({
            ...board,
            adventures: board.adventures.map((item) => (item.id === adventure.id ? { ...item, note } : item)),
          });
        }}
        />
      </>
    );
  } else if (habit) {
    heading = copy.habitEditor;
    body = (
      <>
        <p className="caption-2">{habit.label}</p>
        <Field id="year-title" label={copy.titleLabel} value={habit.title} onChange={(title) => {
          onChange({
            ...board,
            habits: board.habits.map((item) => (item.id === habit.id ? { ...item, title } : item)),
          });
        }}
        />
        <Field id="year-note" label={copy.noteLabel} multiline value={habit.note} onChange={(note) => {
          onChange({
            ...board,
            habits: board.habits.map((item) => (item.id === habit.id ? { ...item, note } : item)),
          });
        }}
        />
      </>
    );
  } else if (day) {
    heading = `${day.day} ${copy.months[day.month - 1]}`;
    const current = board.marks[day.key] || '';
    body = (
      <div className="year-marks" role="radiogroup" aria-label={copy.dayEditor}>
        <button
          type="button"
          role="radio"
          aria-checked={!current}
          className={`year-mark button-sm${current ? '' : ' is-on is-none'}`}
          onClick={() => {
            const marks = { ...board.marks };
            delete marks[day.key];
            onChange({ ...board, marks });
          }}
        >
          {copy.noMark}
        </button>
        {Object.entries(copy.marks).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={current === id}
            className={`year-mark button-sm${current === id ? ` is-on is-${id}` : ''}`}
            onClick={() => onChange({ ...board, marks: { ...board.marks, [day.key]: id } })}
          >
            <span className={`year-swatch is-${id}`} aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
    );
  }

  return (
    <div className="year-scrim" onMouseDown={onClose}>
      <div
        ref={ref}
        className="year-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="year-editor-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <form
          className="year-stack"
          onSubmit={(event) => {
            event.preventDefault();
            onClose();
          }}
        >
          <h2 id="year-editor-title" className="heading-6">{heading}</h2>
          {body}
          <button type="submit" className="year-primary button-md">{copy.close}</button>
        </form>
      </div>
    </div>
  );
}
