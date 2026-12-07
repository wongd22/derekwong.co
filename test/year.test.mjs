import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildYear, eachDay, hongKongToday, neighborInYear, parseDateKey, weekday } from '../shared/year/calendar.js';
import { copy, stringsOf } from '../shared/year/copy.js';
import { emptyBoard, sanitizeBoard } from '../shared/year/model.js';
import { clampPan, fitTransform, frameTransform, pinchTransform, zoomAt } from '../shared/year/view.js';
import { handleLogin } from '../server/spending/handler.js';
import { resetYearState, routeYear } from '../server/year/handler.js';
import { createFileStore } from '../server/year/file.js';
import { chunkText, createNotionStore, pageTitle } from '../server/year/notion.js';
import { daysInRange, defaultTrips } from '../shared/year/defaults.js';
import { presentBoard } from '../server/year/present.js';
import { starterBoard } from '../server/year/starter.js';

function contrast(hexA, hexB) {
  const lin = (hex) => {
    const channels = hex.slice(1).match(/../g).map((part) => {
      const value = parseInt(part, 16) / 255;
      return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  };
  const left = lin(hexA);
  const right = lin(hexB);
  const [hi, lo] = left > right ? [left, right] : [right, left];
  return (hi + 0.05) / (lo + 0.05);
}

test('2027 is a 365 day year that starts and ends on Friday', () => {
  const days = eachDay();
  assert.equal(days.length, 365);
  assert.equal(days[0].key, '2027-01-01');
  assert.equal(days.at(-1).key, '2027-12-31');
  assert.equal(weekday(2027, 1, 1), 5);
  assert.equal(weekday(2027, 12, 31), 5);
  assert.equal(parseDateKey('2027-02-29'), null);
  assert.equal(parseDateKey('2028-01-01'), null);
  const months = buildYear();
  assert.equal(months.length, 12);
  assert.equal(months[0].cells.filter((cell) => cell.blank).length >= 5, true);
  assert.equal(months[0].cells[5].key, '2027-01-01');
  assert.equal(neighborInYear(months, '2027-01-01', 'left'), null);
  assert.equal(neighborInYear(months, '2027-01-01', 'right'), '2027-01-02');
  assert.equal(neighborInYear(months, '2027-01-01', 'down'), '2027-01-08');
});

test('today follows Hong Kong time, not the machine zone', () => {
  assert.equal(hongKongToday(new Date('2026-12-31T16:00:00.000Z')).key, '2027-01-01');
  assert.equal(hongKongToday(new Date('2026-12-31T15:59:00.000Z')).key, '2026-12-31');
  assert.equal(hongKongToday(new Date('2027-06-15T18:00:00.000Z')).key, '2027-06-16');
});

test('fit year keeps the whole board inside the phone', () => {
  const fit = fitTransform({ viewW: 390, viewH: 700, boardW: 1152, boardH: 1400, pad: 16 });
  assert.ok(fit.scale > 0);
  assert.ok(fit.x + 1152 * fit.scale <= 390 + 0.01);
  assert.ok(fit.y + 1400 * fit.scale <= 700 + 0.01);
  assert.ok(fit.x >= 0);
  assert.ok(fit.y >= 0);
});

test('zoom and pinch keep the same board point under the gesture', () => {
  const pointX = 180;
  const pointY = 220;
  const before = { viewX: 20, viewY: 30, scale: 0.4 };
  const boardX = (pointX - before.viewX) / before.scale;
  const next = zoomAt({
    ...before,
    pointX,
    pointY,
    nextScale: 1.2,
    minScale: 0.2,
    maxScale: 3,
  });
  assert.ok(Math.abs((pointX - next.x) / next.scale - boardX) < 1e-9);

  const pin = pinchTransform({
    startScale: 0.5,
    startX: 10,
    startY: 12,
    startMid: { x: 100, y: 80 },
    nextMid: { x: 130, y: 90 },
    startDist: 40,
    nextDist: 80,
    minScale: 0.2,
    maxScale: 3,
  });
  const anchoredX = (100 - 10) / 0.5;
  assert.equal(pin.scale, 1);
  assert.ok(Math.abs((130 - pin.x) / pin.scale - anchoredX) < 1e-9);
});

test('pan cannot throw the board off the glass', () => {
  const next = clampPan({
    x: 4000,
    y: -4000,
    scale: 1,
    viewW: 390,
    viewH: 640,
    boardW: 1152,
    boardH: 1400,
    margin: 24,
  });
  assert.ok(next.x <= 24);
  assert.ok(next.x >= 390 - 1152 - 24);
  assert.ok(next.y <= 24);
  assert.ok(next.y >= 640 - 1800 - 24);
  const framed = frameTransform({
    viewW: 390,
    viewH: 640,
    left: 32,
    top: 400,
    width: 220,
    height: 240,
    pad: 24,
    minScale: 0.3,
    maxScale: 3,
  });
  assert.ok(framed.scale > 0.3);
  assert.ok(framed.scale <= 3);
});

test('sanitize keeps the slot structure and drops anything that is not a 2027 mark', () => {
  const clean = sanitizeBoard({
    goals: [{ id: 'g1', title: '  Hello  ', note: 'note' }],
    misogi: { title: 'x'.repeat(400), note: '' },
    adventures: [{ id: 'a1', title: 'Hike' }],
    habits: [],
    marks: {
      '2027-01-03': 'training',
      '2027-02-29': 'trip',
      '2026-12-31': 'family',
      '2027-05-01': 'money',
      '2027-06-02': 'scorelab',
    },
  });
  assert.equal(clean.year, 2027);
  assert.equal(clean.goals.length >= 4, true);
  assert.equal(clean.goals.length <= 8, true);
  assert.equal(clean.goals[0].title, 'Hello');
  assert.equal(clean.goals.find((goal) => goal.id === 'g2').title, '');
  assert.equal(clean.misogi.title.length, 160);
  assert.deepEqual(clean.adventures.map((item) => item.id), ['a1', 'a2', 'a3', 'a4', 'a5', 'a6']);
  assert.equal(clean.adventures[0].title, 'Hike');
  assert.equal(clean.adventures[1].title, '');
  assert.equal(clean.habits.length, 4);
  assert.deepEqual(clean.marks, {
    '2027-01-03': 'training',
    '2027-06-02': 'scorelab',
  });
  assert.equal(sanitizeBoard(emptyBoard()).goals.every((goal) => goal.title === ''), true);
});

test('the default board is the written 2027 content, with Karen trips and no solo Barcelona', () => {
  const board = presentBoard(starterBoard());
  assert.deepEqual(board.goals.map((goal) => goal.title), [
    'Present at home with Karen.',
    'Pharma at a high standard, then leave it.',
    'One concrete ScoreLab milestone.',
    'Train consistently, not perfectly.',
  ]);
  assert.match(board.goals[0].note, /Phone away after 6pm/);
  assert.match(board.goals[2].note, /HK\$1M/);
  assert.equal(board.goals.every((goal) => goal.starter), false);
  assert.equal(board.misogi.title, '');
  assert.equal(board.misogi.note, '');
  assert.equal(board.adventures.every((item) => item.title === '' && item.note === ''), true);
  assert.deepEqual(board.habits.map((habit) => habit.title), [
    'Phone down after 6pm on weekdays.',
    "10-minute floor reset on days I don't train.",
    '15-minute Sunday review of the board.',
    'Three lines in the journal each night.',
  ]);
  assert.equal(board.habits[0].label, 'January to March');
  assert.deepEqual(defaultTrips.map((trip) => trip.name), ['New Zealand', 'Seoul', 'Vancouver', 'Egypt', 'USA']);
  assert.deepEqual(daysInRange('2027-01-02', '2027-01-10'), [
    '2027-01-02', '2027-01-03', '2027-01-04', '2027-01-05', '2027-01-06',
    '2027-01-07', '2027-01-08', '2027-01-09', '2027-01-10',
  ]);
  for (const key of daysInRange('2027-01-02', '2027-01-10')) assert.equal(board.marks[key], 'trip');
  for (const key of daysInRange('2027-04-22', '2027-04-28')) assert.equal(board.marks[key], 'trip');
  for (const key of daysInRange('2027-10-11', '2027-10-17')) assert.equal(board.marks[key], 'karenAway');
  for (const key of daysInRange('2027-11-20', '2027-11-26')) assert.equal(board.marks[key], 'karenAwayTentative');
  for (const key of daysInRange('2027-12-14', '2027-12-22')) assert.equal(board.marks[key], 'karenAway');
  assert.equal(board.marks['2027-01-01'], undefined);
  assert.equal(board.marks['2027-01-11'], undefined);
  assert.equal(board.marks['2027-01-15'], undefined);
  assert.equal(JSON.stringify(board).includes('Barcelona'), false);
  const saved = sanitizeBoard(board);
  assert.equal(saved.trips.find((trip) => trip.id === 'egypt').tentative, true);
  assert.equal(saved.marks['2027-01-02'], 'trip');
});

test('ui copy has no hyphen and the page does not ship the starter sentences', () => {
  for (const text of stringsOf(copy)) {
    assert.equal(text.includes('-'), false, text);
  }
  const clientFiles = [
    'src/pages/Year.jsx',
    'src/components/year/Board.jsx',
    'src/components/year/Canvas.jsx',
    'src/components/year/Editor.jsx',
    'src/components/year/useYearBoard.js',
    'shared/year/copy.js',
    'shared/year/model.js',
    'shared/year/calendar.js',
    'shared/year/view.js',
  ];
  const client = clientFiles.map((file) => fs.readFileSync(file, 'utf8')).join('\n');
  assert.doesNotMatch(client, /pharma|physique|Presence at home/);
  assert.doesNotMatch(client, /starter\.js/);
  assert.doesNotMatch(client, /window\.alert/);
  assert.doesNotMatch(client, /spending\.css|trading/);
  const css = fs.readFileSync('src/styles/year.css', 'utf8');
  const allowed = new Set([0, 1, 2, 4, 8, 12, 16, 24, 32, 40, 48, 64, 80, 96, 384, 1152]);
  for (const match of css.matchAll(/(-?\d+(?:\.\d+)?)px/g)) {
    assert.ok(allowed.has(Number(match[1])), `spacing ${match[1]}px`);
  }
  const monthsRule = css.match(/\.year-months\s*\{[^}]*\}/);
  assert.ok(monthsRule);
  assert.match(monthsRule[0], /grid-template-columns:\s*1fr 1fr 1fr 1fr 1fr 1fr;/);
  assert.match(css, /width:\s*1152px/);
  assert.match(css, /Manrope/);
  assert.match(css, /prefers-reduced-motion/);
  assert.match(css, /cubic-bezier\(0\.22, 1, 0\.36, 1\)/);
  assert.doesNotMatch(css, /linear-gradient|radial-gradient|font-style:\s*italic|Inter|Roboto|Arial|Helvetica|Open Sans/);
  const ink = css.match(/--ink:\s*(#[0-9a-f]{6})/)[1];
  const paper = css.match(/--paper:\s*(#[0-9a-f]{6})/)[1];
  const muted = css.match(/--muted:\s*(#[0-9a-f]{6})/)[1];
  const onMark = css.match(/--on-mark:\s*(#[0-9a-f]{6})/)[1];
  assert.ok(contrast(ink, paper) >= 4.5);
  assert.ok(contrast(muted, paper) >= 4.5);
  const day = css.match(/--day:\s*(#[0-9a-f]{6})/)[1];
  assert.ok(contrast(ink, day) >= 4.5);
  for (const name of ['family', 'training', 'trip', 'scorelab', 'karen-away']) {
    const color = css.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`))[1];
    assert.ok(contrast(onMark, color) >= 4.5, name);
  }
  const wash = css.match(/--karen-away-wash:\s*(#[0-9a-f]{6})/)[1];
  assert.ok(contrast(ink, wash) >= 4.5);
  assert.match(css, /is-karenAwayTentative[\s\S]*dashed/);
});

test('the year route is gated like the other private tools', () => {
  const app = fs.readFileSync('src/App.jsx', 'utf8');
  const vercel = JSON.parse(fs.readFileSync('vercel.json', 'utf8'));
  const hub = fs.readFileSync('src/data/hub.js', 'utf8');
  assert.match(app, /path="\/year"/);
  assert.equal(vercel.rewrites.some((rule) => rule.source === '/year' && rule.destination === '/index.html'), true);
  assert.match(hub, /link: '\/year'/);
  assert.match(hub, /2027 goals and the full year/);
  assert.doesNotMatch(hub, /pharma|physique|Presence at home/);
  const docs = fs.readFileSync('docs/year-board.md', 'utf8');
  assert.match(docs, /NOTION_TOKEN/);
  assert.match(docs, /SPENDING_GATE_PASSWORD/);
  assert.match(docs, /Asia\/Hong_Kong/);
  assert.doesNotMatch(docs, /NOTION_TOKEN\s*=\s*secret_/);
});

function mockRes() {
  return {
    statusCode: 0,
    headers: {},
    body: '',
    setHeader(key, value) {
      this.headers[key.toLowerCase()] = value;
    },
    end(payload) {
      this.body = payload;
      this.json = JSON.parse(payload);
    },
  };
}

test('the year API reuses the spending session and does not publish the board', async () => {
  const previous = {
    password: process.env.SPENDING_GATE_PASSWORD,
    secret: process.env.SPENDING_SESSION_SECRET,
    fixture: process.env.YEAR_BOARD_FIXTURE,
    vercel: process.env.VERCEL_ENV,
    token: process.env.NOTION_TOKEN,
    alias: process.env.NOTION_API_KEY,
  };
  process.env.SPENDING_GATE_PASSWORD = 'test-gate-secret';
  delete process.env.SPENDING_SESSION_SECRET;
  process.env.YEAR_BOARD_FIXTURE = '1';
  delete process.env.VERCEL_ENV;
  delete process.env.NOTION_TOKEN;
  delete process.env.NOTION_API_KEY;
  resetYearState();

  try {
    const closed = mockRes();
    await routeYear({ method: 'GET', url: '/api/year', headers: {} }, closed);
    assert.equal(closed.statusCode, 401);
    assert.equal(JSON.stringify(closed.json).includes('pharma'), false);
    assert.equal(JSON.stringify(closed.json).includes('Karen'), false);

    const login = mockRes();
    await handleLogin({
      method: 'POST',
      url: '/api/spending/login',
      headers: {},
      body: { password: 'test-gate-secret' },
    }, login);
    const cookie = login.headers['set-cookie'];

    const first = mockRes();
    await routeYear({ method: 'GET', url: '/api/year', headers: { cookie } }, first);
    assert.equal(first.statusCode, 200);
    assert.equal(first.json.persisted, false);
    assert.equal(first.json.storage, 'memory');
    assert.equal(first.json.board.goals[2].title.includes('ScoreLab'), true);
    assert.equal(first.json.board.misogi.title, '');
    assert.equal(JSON.stringify(first.json).includes('test-gate-secret'), false);

    const saved = mockRes();
    await routeYear({
      method: 'PUT',
      url: '/api/year',
      headers: { cookie },
      body: {
        baseUpdatedAt: null,
        board: {
          ...first.json.board,
          misogi: { title: 'Swim the harbour', note: '' },
          marks: { '2027-03-04': 'family', '2027-03-05': 'nope' },
        },
      },
    }, saved);
    assert.equal(saved.statusCode, 200);
    assert.equal(saved.json.board.misogi.title, 'Swim the harbour');
    assert.deepEqual(saved.json.board.marks, { '2027-03-04': 'family' });
    assert.equal(typeof saved.json.board.updatedAt, 'string');

    const again = mockRes();
    await routeYear({ method: 'GET', url: '/api/year?fresh=1', headers: { cookie } }, again);
    assert.equal(again.json.persisted, true);
    assert.equal(again.json.board.misogi.title, 'Swim the harbour');

    const clash = mockRes();
    await routeYear({
      method: 'PUT',
      url: '/api/year',
      headers: { cookie },
      body: { baseUpdatedAt: null, board: again.json.board },
    }, clash);
    assert.equal(clash.statusCode, 409);
    assert.equal(clash.json.board.misogi.title, 'Swim the harbour');

    process.env.VERCEL_ENV = 'production';
    const production = mockRes();
    await routeYear({
      method: 'GET',
      url: '/api/year?fixture=1',
      headers: { cookie },
    }, production);
    assert.equal(production.statusCode, 200);
    assert.equal(production.json.code, 'setup');
    assert.equal(production.json.board, undefined);
    assert.equal(JSON.stringify(production.json).includes('pharma'), false);
  } finally {
    for (const [key, value] of Object.entries({
      SPENDING_GATE_PASSWORD: previous.password,
      SPENDING_SESSION_SECRET: previous.secret,
      YEAR_BOARD_FIXTURE: previous.fixture,
      VERCEL_ENV: previous.vercel,
      NOTION_TOKEN: previous.token,
      NOTION_API_KEY: previous.alias,
    })) {
      if (value == null) delete process.env[key];
      else process.env[key] = value;
    }
    resetYearState();
  }
});

test('a local file store round trips without Notion', async () => {
  const file = path.join(os.tmpdir(), `year-board-${process.pid}.json`);
  const store = createFileStore(file);
  const board = starterBoard();
  board.updatedAt = '2026-12-06T00:00:00.000Z';
  board.marks['2027-08-01'] = 'trip';
  const saved = await store.save(board, null);
  assert.equal(saved.conflict, false);
  const loaded = await store.load();
  assert.equal(loaded.marks['2027-08-01'], 'trip');
  const clash = await store.save({ ...board, updatedAt: '2026-12-07T00:00:00.000Z' }, null);
  assert.equal(clash.conflict, true);
  await fs.promises.rm(file, { force: true });
});

test('Notion storage writes a private page and updates the same code block', async () => {
  const calls = [];
  const doc = {
    kind: 'year-board',
    year: 2027,
    updatedAt: '2026-12-06T00:00:00.000Z',
    goals: [],
    misogi: { title: 'Existing', note: '' },
    marks: {},
  };
  const pages = new Map();
  const fetchImpl = async (url, options = {}) => {
    const target = new URL(url);
    calls.push(`${options.method || 'GET'} ${target.pathname}`);
    const body = options.body ? JSON.parse(options.body) : null;
    if (target.pathname === '/v1/search') {
      return json({ results: [...pages.values()], has_more: false });
    }
    if (target.pathname === '/v1/pages' && options.method === 'POST') {
      if (body.parent?.type === 'workspace') {
        return json({ object: 'error', code: 'validation_error' }, 400);
      }
      const page = {
        id: 'page-1',
        archived: false,
        last_edited_time: '2026-12-06T00:00:00.000Z',
        properties: { title: { type: 'title', title: [{ plain_text: '2027 year board' }] } },
      };
      pages.set(page.id, page);
      return json(page);
    }
    if (target.pathname.startsWith('/v1/databases/')) {
      return json({ parent: { page_id: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' } });
    }
    if (target.pathname.endsWith('/children') && options.method === 'POST') {
      return json({ results: [{ id: 'block-1' }] });
    }
    if (target.pathname.endsWith('/children')) {
      const text = JSON.stringify(doc);
      return json({
        results: [{
          id: 'block-1',
          type: 'code',
          archived: false,
          code: { rich_text: [{ plain_text: text }] },
        }],
      });
    }
    if (options.method === 'PATCH') {
      const parsed = JSON.parse(body.code.rich_text.map((item) => item.text.content).join(''));
      doc.misogi = parsed.misogi;
      doc.updatedAt = parsed.updatedAt;
      return json({ id: 'block-1' });
    }
    return json({ message: 'missing' }, 404);
  };

  const store = createNotionStore({ fetchImpl, token: 'test-token', databaseId: 'abc', pageId: '' });
  const created = await store.save({ ...doc, misogi: { title: 'Swim', note: '' }, updatedAt: '2026-12-06T01:00:00.000Z' }, null);
  assert.equal(created.conflict, false);
  assert.ok(calls.some((call) => call === 'POST /v1/pages'));
  assert.ok(calls.includes('GET /v1/databases/abc'));
  const loaded = await store.load({ fresh: true });
  assert.equal(loaded.misogi.title, 'Existing');
  const updated = await store.save({
    ...loaded,
    misogi: { title: 'Swim', note: '' },
    updatedAt: '2026-12-06T02:00:00.000Z',
  }, loaded.updatedAt);
  assert.equal(updated.conflict, false);
  assert.ok(calls.some((call) => call.startsWith('PATCH /v1/blocks/')));
  assert.equal(pageTitle(pages.get('page-1')), '2027 year board');
  const chunks = chunkText('a'.repeat(4000), 1800);
  assert.equal(chunks.length, 3);
  assert.ok(chunks.every((chunk) => chunk.text.content.length <= 1800));
});

function json(payload, status = 200) {
  return {
    ok: status < 300,
    status,
    async text() {
      return JSON.stringify(payload);
    },
  };
}
