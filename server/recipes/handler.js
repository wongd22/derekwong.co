import { readSession } from '../spending/auth.js';
import { fixtureDocs, resetFixtureTried, setFixtureTried } from './fixture.js';
import {
  clearRecipeCache,
  loadRecipe,
  loadRecipeCards,
  normalizePageId,
  notionToken,
  setTried,
  toCard,
  toCookRecipe,
} from './notion.js';

function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

async function readJson(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === 'string') return req.body ? JSON.parse(req.body) : {};
  const chunks = [];
  for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  if (chunks.length === 0) return {};
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return {};
  if (raw.length > 20000) throw new Error('too_large');
  return JSON.parse(raw);
}

function requestUrl(req) {
  return new URL(req.url || '/', 'http://localhost');
}

function allowFixture(url) {
  if (process.env.VERCEL_ENV === 'production') return false;
  if (url.searchParams.get('fixture') === '1') return true;
  return process.env.RECIPES_FIXTURE === '1';
}

function requireSession(req, res) {
  if (!readSession(req)) {
    sendJson(res, 401, { error: '要先解鎖。' });
    return false;
  }
  return true;
}

function freshFlag(url) {
  return url.searchParams.get('fresh') === '1';
}

export async function handleList(req, res) {
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'Use GET.' });
  if (!requireSession(req, res)) return undefined;
  const url = requestUrl(req);
  if (allowFixture(url)) {
    const recipes = fixtureDocs().map((doc) => toCard(toCookRecipe(doc)));
    return sendJson(res, 200, { ok: true, fixture: true, recipes });
  }
  if (!notionToken()) {
    return sendJson(res, 200, {
      ok: false,
      code: 'setup',
      message: '伺服器未設定 Notion token，所以未有食譜。',
    });
  }
  try {
    const payload = await loadRecipeCards({ fresh: freshFlag(url) });
    return sendJson(res, 200, { ok: true, fixture: false, recipes: payload.recipes });
  } catch (error) {
    console.error('recipe list failed', error.status || 'unknown');
    return sendJson(res, 502, {
      ok: false,
      code: 'read_failed',
      message: '讀不到 Notion 的食譜。',
    });
  }
}

export async function handleDetail(req, res, routeId) {
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'Use GET.' });
  if (!requireSession(req, res)) return undefined;
  const url = requestUrl(req);
  const id = normalizePageId(routeId || url.pathname.split('/').filter(Boolean).pop());
  if (!id) return sendJson(res, 400, { error: '食譜編號不正確。' });
  if (allowFixture(url)) {
    const doc = fixtureDocs().find((item) => item.id === id);
    if (!doc) return sendJson(res, 404, { error: '找不到這道菜。' });
    return sendJson(res, 200, { ok: true, fixture: true, recipe: toCookRecipe(doc) });
  }
  if (!notionToken()) {
    return sendJson(res, 200, {
      ok: false,
      code: 'setup',
      message: '伺服器未設定 Notion token，所以未有食譜。',
    });
  }
  try {
    const recipe = await loadRecipe(id, { fresh: freshFlag(url) });
    return sendJson(res, 200, { ok: true, fixture: false, recipe });
  } catch (error) {
    if (error.status === 404) return sendJson(res, 404, { error: '找不到這道菜。' });
    console.error('recipe detail failed', error.status || 'unknown');
    return sendJson(res, 502, {
      ok: false,
      code: 'read_failed',
      message: '讀不到這道菜。',
    });
  }
}

export async function handleTried(req, res, routeId) {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Use POST.' });
  if (!requireSession(req, res)) return undefined;
  const url = requestUrl(req);
  const id = normalizePageId(routeId);
  if (!id) return sendJson(res, 400, { error: '食譜編號不正確。' });
  let body;
  try {
    body = await readJson(req);
  } catch {
    return sendJson(res, 400, { error: '讀不到這個請求。' });
  }
  if (typeof body?.tried !== 'boolean') {
    return sendJson(res, 400, { error: 'Tried 必須是 true 或 false。' });
  }
  if (allowFixture(url)) {
    if (!setFixtureTried(id, body.tried)) return sendJson(res, 404, { error: '找不到這道菜。' });
    return sendJson(res, 200, { ok: true, fixture: true, id, tried: body.tried });
  }
  if (!notionToken()) {
    return sendJson(res, 200, {
      ok: false,
      code: 'setup',
      message: '伺服器未設定 Notion token，所以改不到 Tried。',
    });
  }
  try {
    const tried = await setTried(id, body.tried);
    return sendJson(res, 200, { ok: true, fixture: false, id, tried });
  } catch (error) {
    if (error.status === 404) return sendJson(res, 404, { error: '找不到這道菜。' });
    console.error('recipe tried failed', error.status || 'unknown');
    return sendJson(res, 502, {
      ok: false,
      code: 'write_failed',
      message: '未能更新 Notion。',
    });
  }
}

export async function routeRecipes(req, res) {
  const url = requestUrl(req);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  if (path === '/api/recipes') {
    await handleList(req, res);
    return true;
  }
  const detail = path.match(/^\/api\/recipes\/([0-9a-f-]{32,36})$/i);
  if (detail) {
    if (req.method === 'POST') await handleTried(req, res, detail[1]);
    else await handleDetail(req, res, detail[1]);
    return true;
  }
  if (path.startsWith('/api/recipes')) {
    sendJson(res, 404, { error: 'Not found.' });
    return true;
  }
  return false;
}

export function resetRecipeState() {
  clearRecipeCache();
  resetFixtureTried();
}
