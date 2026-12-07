import { Plus } from '@phosphor-icons/react';
import { buildYear, neighborInYear, parseDateKey } from '../../../shared/year/calendar.js';
import { copy } from '../../../shared/year/copy.js';
import { GOAL_MAX } from '../../../shared/year/model.js';
import { useYearCanvas } from './Canvas.jsx';

const MONTHS = buildYear();

function tripsInMonth(trips, month) {
  return (trips || []).filter((trip) => {
    const start = parseDateKey(trip.start);
    const end = parseDateKey(trip.end);
    if (!start || !end) return false;
    return start.month <= month && end.month >= month;
  });
}

function tripCaption(trip) {
  return trip.tentative ? `${trip.name}, tentative` : trip.name;
}

function Card({ id, kicker, title, note, starter, onOpen }) {
  const canvas = useYearCanvas();
  const empty = !title;
  return (
    <button
      type="button"
      className="year-card"
      id={id}
      onClick={(event) => {
        if (canvas?.wasDrag()) {
          event.preventDefault();
          return;
        }
        if (canvas && canvas.scale() < 0.85) {
          canvas.frame(event.currentTarget);
          return;
        }
        onOpen();
      }}
    >
      {kicker ? <span className="caption-4">{kicker}</span> : null}
      <span className={`title-3 year-clamp${empty ? ' year-muted' : ''}`}>{empty ? copy.stillOpen : title}</span>
      {starter ? <span className="caption-5">{copy.starter}</span> : null}
      {note ? <span className="caption-2 year-clamp">{note}</span> : null}
    </button>
  );
}

function DayButton({ cell, mark, today, selected, onOpen, tripName }) {
  const canvas = useYearCanvas();
  const detail = tripName || (mark ? copy.marks[mark] : copy.dayEmpty);
  const label = `${cell.day} ${copy.months[cell.month - 1]}, ${detail}`;
  const classes = [
    'year-day',
    mark ? `is-${mark}` : '',
    today ? 'is-today' : '',
    selected ? 'is-selected' : '',
  ].filter(Boolean).join(' ');
  return (
    <button
      type="button"
      id={`day-${cell.key}`}
      className={classes}
      aria-label={label}
      aria-pressed={selected}
      onKeyDown={(event) => {
        const direction = {
          ArrowLeft: 'left',
          ArrowRight: 'right',
          ArrowUp: 'up',
          ArrowDown: 'down',
        }[event.key];
        if (!direction) return;
        const next = neighborInYear(MONTHS, cell.key, direction);
        if (!next) return;
        event.preventDefault();
        event.stopPropagation();
        document.getElementById(`day-${next}`)?.focus();
      }}
      onClick={(event) => {
        if (canvas?.wasDrag()) return;
        const month = event.currentTarget.closest('[data-month-frame]');
        if (canvas && canvas.scale() < 0.9 && month) {
          canvas.frame(month);
          return;
        }
        onOpen();
      }}
    >
      <span className="year-day-num caption-5">{cell.day}</span>
    </button>
  );
}

export default function Board({ board, todayKey, selectedKey, onOpen, onAddGoal }) {
  const canvas = useYearCanvas();
  return (
    <>
      <div className="year-section">
        <p className="heading-4">{copy.title}</p>
        <p className="caption-2">{copy.hongKong}</p>
      </div>

      <section className="year-section" aria-labelledby="year-goals">
        <h2 id="year-goals" className="heading-6">{copy.goals}</h2>
        <p className="caption-2">{copy.goalsHint}</p>
        <div className="year-goals">
          {board.goals.map((goal) => (
            <Card
              key={goal.id}
              id={`goal-${goal.id}`}
              title={goal.title}
              note={goal.note}
              starter={goal.starter}
              onOpen={() => onOpen({ type: 'goal', id: goal.id })}
            />
          ))}
          {board.goals.length < GOAL_MAX ? (
            <button type="button" className="year-card is-add" onClick={() => {
              if (canvas?.wasDrag()) return;
              onAddGoal();
            }}
            >
              <Plus size={20} aria-hidden="true" />
              <span className="button-sm">{copy.addGoal}</span>
            </button>
          ) : null}
        </div>
      </section>

      <section className="year-section" aria-labelledby="year-misogi">
        <h2 id="year-misogi" className="heading-6">{copy.misogi}</h2>
        <p className="caption-2">{copy.misogiHint}</p>
        <Card
          id="misogi-card"
          title={board.misogi.title}
          note={board.misogi.note}
          onOpen={() => onOpen({ type: 'misogi' })}
        />
      </section>

      <section className="year-section" aria-labelledby="year-calendar">
        <h2 id="year-calendar" className="heading-6">{copy.theYear}</h2>
        <p className="caption-2">{copy.yearHint}</p>
        <div className="year-months">
          {MONTHS.map((month) => {
            const labels = tripsInMonth(board.trips, month.month).map(tripCaption);
            return (
            <article key={month.month} className="year-month" data-month-frame={month.month}>
              <button
                type="button"
                className="year-month-name heading-6"
                onClick={(event) => {
                  if (canvas?.wasDrag()) return;
                  canvas?.frame(event.currentTarget.closest('[data-month-frame]'));
                }}
              >
                <span className="sr-only">{copy.showMonth} </span>
                {copy.months[month.month - 1]}
              </button>
              {labels.length ? <p className="caption-5 year-trip-name">{labels.join('. ')}</p> : null}
              <div className="year-weekdays" aria-hidden="true">
                {copy.weekdays.map((name) => (
                  <span key={name} className="caption-5">{name}</span>
                ))}
              </div>
              <div className="year-days">
                {month.cells.map((cell) => (
                  cell.blank ? (
                    <span key={cell.key} className="year-day is-blank" />
                  ) : (
                    <DayButton
                      key={cell.key}
                      cell={cell}
                      mark={board.marks[cell.key]}
                      tripName={(() => {
                        const trip = (board.trips || []).find((item) => item.start <= cell.key && cell.key <= item.end);
                        return trip ? tripCaption(trip) : '';
                      })()}
                      today={cell.key === todayKey}
                      selected={cell.key === selectedKey}
                      onOpen={() => onOpen({ type: 'day', id: cell.key })}
                    />
                  )
                ))}
              </div>
            </article>
            );
          })}
        </div>
        <ul className="year-legend">
          {Object.entries(copy.marks).map(([id, label]) => (
            <li key={id}>
              <span className="caption-4">
                <span className={`year-swatch is-${id}`} aria-hidden="true" />
                {label}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="year-section" aria-labelledby="year-habits">
        <h2 id="year-habits" className="heading-6">{copy.habits}</h2>
        <p className="caption-2">{copy.habitsHint}</p>
        <div className="year-habits">
          {board.habits.map((habit) => (
            <Card
              key={habit.id}
              id={`habit-${habit.id}`}
              kicker={habit.label}
              title={habit.title}
              note={habit.note}
              onOpen={() => onOpen({ type: 'habit', id: habit.id })}
            />
          ))}
        </div>
      </section>

      <section className="year-section" aria-labelledby="year-adventures">
        <h2 id="year-adventures" className="heading-6">{copy.adventures}</h2>
        <p className="caption-2">{copy.adventuresHint}</p>
        <div className="year-adventures">
          {board.adventures.map((adventure) => (
            <Card
              key={adventure.id}
              id={`adventure-${adventure.id}`}
              kicker={adventure.label}
              title={adventure.title}
              note={adventure.note}
              onOpen={() => onOpen({ type: 'adventure', id: adventure.id })}
            />
          ))}
        </div>
      </section>
    </>
  );
}
