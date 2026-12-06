import { readSession } from '../spending/auth.js';
import { notionToken } from '../recipes/notion.js';
import { copy } from '../../shared/year/copy.js';
import { sanitizeBoard } from '../../shared/year/model.js';
import { createFileStore } from './file.js';
import { createMemoryStore, resetMemoryStore } from './memory.js';
import { createNotionStore } from './notion.js';
import { presentBoard } from './present.js';
import { starterBoard } from './starter.js';

const memory = createMemoryStore();
let notion = null;

function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

async function readBody(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === 'string') return req.body ? JSON.parse(req.body) : {};
  const chunks = [];
  for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  if (chunks.length === 0) return {};
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return {};
  if (raw.length > 80000) {
    const error = new Error('too_large');
    throw error;
  }
  return JSON.parse(raw);
}

function requestUrl(req) {
  return new URL(req.url || '/', 'http://localhost');
}

export function storageMode(url) {
  const fixture = url.searchParams.get('fixture') === '1' || process.env.YEAR_BOARD_FIXTURE === '1';
  if (process.env.VERCEL_ENV === 'production') {
    if (fixture || !notionToken()) return 'setup';
    return 'notion';
  }
  if (fixture) return 'memory';
  if (notionToken()) return 'notion';
  if (process.env.VERCEL_ENV === 'preview') return 'setup';
  return 'file';
}

function storeFor(mode) {
  if (mode === 'memory') return memory;
  if (mode === 'file') return createFileStore();
  if (!notion) notion = createNotionStore();
  return notion;
}

function setup(res) {
  return sendJson(res, 200, {
    ok: false,
    code: 'setup',
    message: copy.notionMissing,
  });
}

function baseUpdatedAt(body) {
  if (body?.baseUpdatedAt === null) return null;
  if (typeof body?.baseUpdatedAt === 'string' && body.baseUpdatedAt.length <= 40) return body.baseUpdatedAt;
  return null;
}

async function handleGet(res, store, url) {
  const stored = await store.load({ fresh: url.searchParams.get('fresh') === '1' });
  if (!stored) {
    return sendJson(res, 200, {
      ok: true,
      persisted: false,
      storage: store.kind,
      board: presentBoard(starterBoard()),
    });
  }
  return sendJson(res, 200, {
    ok: true,
    persisted: true,
    storage: store.kind,
    board: presentBoard(sanitizeBoard(stored)),
  });
}

async function handlePut(req, res, store) {
  let body;
  try {
    body = await readBody(req);
  } catch {
    return sendJson(res, 400, { error: copy.badRequest });
  }
  if (!body?.board || typeof body.board !== 'object') {
    return sendJson(res, 400, { error: copy.badRequest });
  }
  const clean = sanitizeBoard(body.board);
  clean.updatedAt = new Date().toISOString();
  const result = await store.save(clean, baseUpdatedAt(body));
  if (result.conflict) {
    return sendJson(res, 409, {
      ok: false,
      code: 'conflict',
      message: copy.conflict,
      board: presentBoard(sanitizeBoard(result.board)),
    });
  }
  return sendJson(res, 200, {
    ok: true,
    persisted: true,
    storage: store.kind,
    board: presentBoard(sanitizeBoard(result.board)),
  });
}

export async function routeYear(req, res) {
  const url = requestUrl(req);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  if (path !== '/api/year') return false;
  if (!readSession(req)) {
    sendJson(res, 401, { error: copy.unlockFirst });
    return true;
  }
  const mode = storageMode(url);
  if (mode === 'setup') {
    setup(res);
    return true;
  }
  const store = storeFor(mode);
  try {
    if (req.method === 'GET') await handleGet(res, store, url);
    else if (req.method === 'PUT') await handlePut(req, res, store);
    else sendJson(res, 405, { error: 'Use GET or PUT.' });
  } catch (error) {
    console.error('year board failed', error.status || error.code || 'unknown');
    sendJson(res, 502, { ok: false, code: 'unavailable', message: copy.unavailable });
  }
  return true;
}

export function resetYearState() {
  resetMemoryStore();
  notion = null;
}
