import { MARK_IDS } from './copy.js';
import { parseDateKey, YEAR } from './calendar.js';

export const GOAL_MIN = 4;
export const GOAL_MAX = 8;
export const ADVENTURE_IDS = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6'];
export const HABIT_IDS = ['q1', 'q2', 'q3', 'q4'];

function clip(value, max) {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .trim()
    .slice(0, max);
}

function cleanId(value) {
  const id = String(value ?? '').trim().toLowerCase();
  if (/^[a-z][a-z0-9]{0,19}$/.test(id)) return id;
  return '';
}

export function emptyBoard() {
  return {
    kind: 'year-board',
    year: YEAR,
    updatedAt: null,
    goals: Array.from({ length: GOAL_MIN }, (_, index) => ({
      id: `g${index + 1}`,
      title: '',
      note: '',
    })),
    misogi: { title: '', note: '' },
    adventures: ADVENTURE_IDS.map((id) => ({ id, title: '', note: '' })),
    habits: HABIT_IDS.map((id) => ({ id, title: '', note: '' })),
    marks: {},
    trips: [],
  };
}

function textBlock(value, titleMax) {
  return {
    title: clip(value?.title, titleMax),
    note: clip(value?.note, 600),
  };
}

export function sanitizeBoard(input) {
  const goals = [];
  const seen = new Set();
  const incoming = Array.isArray(input?.goals) ? input.goals : [];
  for (const goal of incoming) {
    if (goals.length >= GOAL_MAX) break;
    let id = cleanId(goal?.id);
    if (!id || seen.has(id)) {
      let sequence = goals.length + 1;
      id = `g${sequence}`;
      while (seen.has(id)) {
        sequence += 1;
        id = `g${sequence}`;
      }
    }
    seen.add(id);
    goals.push({ id, ...textBlock(goal, 140) });
  }
  for (let index = 1; index <= GOAL_MIN; index += 1) {
    const id = `g${index}`;
    if (!seen.has(id)) {
      goals.push({ id, title: '', note: '' });
      seen.add(id);
    }
  }
  goals.sort((left, right) => {
    const rank = (id) => (/^g[1-4]$/.test(id) ? id : `z${id}`);
    const a = rank(left.id);
    const b = rank(right.id);
    if (a < b) return -1;
    if (a > b) return 1;
    return 0;
  });

  const marks = {};
  const source = input?.marks && typeof input.marks === 'object' ? input.marks : {};
  for (const [key, value] of Object.entries(source)) {
    const parsed = parseDateKey(key);
    if (!parsed || !MARK_IDS.includes(value)) continue;
    marks[parsed.key] = value;
  }

  const updatedAt = typeof input?.updatedAt === 'string' && input.updatedAt.length <= 40
    ? input.updatedAt
    : null;

  const trips = [];
  const seenTrips = new Set();
  const incomingTrips = Array.isArray(input?.trips) ? input.trips : [];
  for (const trip of incomingTrips) {
    if (trips.length >= 12) break;
    const id = cleanId(trip?.id);
    const start = parseDateKey(trip?.start);
    const end = parseDateKey(trip?.end);
    if (!id || seenTrips.has(id) || !start || !end || start.key > end.key) continue;
    if (!MARK_IDS.includes(trip?.mark)) continue;
    seenTrips.add(id);
    trips.push({
      id,
      name: clip(trip?.name, 40),
      start: start.key,
      end: end.key,
      mark: trip.mark,
      tentative: Boolean(trip?.tentative),
    });
  }

  return {
    kind: 'year-board',
    year: YEAR,
    updatedAt,
    goals: goals.slice(0, GOAL_MAX),
    misogi: textBlock(input?.misogi, 160),
    adventures: ADVENTURE_IDS.map((id) => {
      const found = (Array.isArray(input?.adventures) ? input.adventures : []).find((item) => item?.id === id);
      return { id, ...textBlock(found, 140) };
    }),
    habits: HABIT_IDS.map((id) => {
      const found = (Array.isArray(input?.habits) ? input.habits : []).find((item) => item?.id === id);
      return { id, ...textBlock(found, 140) };
    }),
    marks,
    trips,
  };
}

export function newGoalId(existing) {
  const taken = new Set(existing.map((goal) => goal.id));
  let id = '';
  do {
    id = `g${Date.now().toString(36)}${Math.floor(Math.random() * 36).toString(36)}`;
  } while (taken.has(id));
  return id;
}
