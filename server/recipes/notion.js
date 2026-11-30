// Server-only Notion client. The token stays in the function environment.

import { parseRecipe } from '../../shared/recipes/parse.js';

export const DEFAULT_DATABASE_ID = '5cb9e5b9a7db450bbe34b8d226e76816';
export const DEFAULT_DATA_SOURCE_ID = '7a65a0ea8b3041afbbdeb60c84187fef';

const CACHE_MS = 60 * 1000;
const cache = new Map();

export function notionToken() {
  const token = process.env.NOTION_TOKEN || process.env.NOTION_API_KEY;
  if (!token || !String(token).trim()) return null;
  return String(token).trim();
}

export function normalizePageId(raw) {
  const hex = String(raw || '').replace(/-/g, '').toLowerCase();
  if (!/^[0-9a-f]{32}$/.test(hex)) return null;
  return hex;
}

export function recipeDatabaseId() {
  return normalizePageId(process.env.NOTION_RECIPE_DATABASE_ID) || DEFAULT_DATABASE_ID;
}

export function recipeDataSourceId() {
  return normalizePageId(process.env.NOTION_RECIPE_DATA_SOURCE_ID) || DEFAULT_DATA_SOURCE_ID;
}

export function clearRecipeCache() {
  cache.clear();
}

function cacheGet(key) {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.exp) {
    cache.delete(key);
    return null;
  }
  return hit.value;
}

function cacheSet(key, value) {
  cache.set(key, { value, exp: Date.now() + CACHE_MS });
  return value;
}

function richText(items) {
  return (items || []).map((item) => item?.plain_text || '').join('');
}

function fileUrl(fileObject) {
  if (!fileObject) return null;
  if (fileObject.type === 'external') return fileObject.external?.url || null;
  if (fileObject.type === 'file') return fileObject.file?.url || null;
  return fileObject.external?.url || fileObject.file?.url || null;
}

export function youtubeId(url) {
  const match = String(url || '').match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{11})/);
  return match ? match[1] : null;
}

export function youtubeThumb(url) {
  const id = youtubeId(url);
  return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null;
}

function propertyFiles(page) {
  const files = page?.properties?.image?.files || [];
  return files.map(fileUrl).filter(Boolean);
}

function propertyUrl(page) {
  const value = page?.properties?.URL?.url || page?.properties?.url?.url || '';
  return /^https?:\/\//.test(value) ? value : null;
}

function propertyTitle(page) {
  const title = page?.properties?.Name?.title || page?.properties?.title?.title || [];
  return richText(title).trim();
}

function propertyTried(page) {
  return Boolean(page?.properties?.['Tried?']?.checkbox);
}

export function blocksToLines(blocks) {
  const lines = [];
  const images = [];
  for (const block of blocks || []) {
    const type = block?.type;
    if (type === 'image') {
      const url = fileUrl(block.image);
      if (url) {
        images.push(url);
        lines.push({ type: 'image', url });
      }
      continue;
    }
    if (type === 'heading_1' || type === 'heading_2' || type === 'heading_3') {
      lines.push({ type: 'heading', text: richText(block[type]?.rich_text) });
      continue;
    }
    if (type === 'numbered_list_item') {
      lines.push({ type: 'numbered', text: richText(block.numbered_list_item?.rich_text) });
      continue;
    }
    if (type === 'bulleted_list_item' || type === 'to_do') {
      const payload = block[type];
      lines.push({ type: 'bullet', text: richText(payload?.rich_text) });
      continue;
    }
    if (type === 'video' || type === 'bookmark' || type === 'embed' || type === 'link_preview') {
      const url = fileUrl(block[type]) || block[type]?.url || null;
      if (url) lines.push({ type: 'paragraph', text: url });
      continue;
    }
    if (type === 'paragraph' || type === 'quote' || type === 'callout') {
      const text = richText(block[type]?.rich_text);
      if (text) lines.push({ type: 'paragraph', text });
    }
  }
  return { lines, images };
}

export function pageToDocument(page, blocks) {
  const { lines, images } = blocksToLines(blocks);
  const propertyImages = propertyFiles(page);
  const id = normalizePageId(page?.id);
  return {
    id,
    name: propertyTitle(page) || '未命名',
    tried: propertyTried(page),
    created: page?.created_time || null,
    sourceUrl: propertyUrl(page),
    images: [...images, ...propertyImages],
    lines,
  };
}

export function heroImage(doc) {
  if (doc.images?.length) return doc.images[0];
  const fromSource = youtubeThumb(doc.sourceUrl);
  if (fromSource) return fromSource;
  for (const line of doc.lines || []) {
    const thumb = youtubeThumb(line.text || line.url);
    if (thumb) return thumb;
  }
  return null;
}

export function toCard(doc) {
  return {
    id: doc.id,
    name: doc.name || '未命名',
    tried: Boolean(doc.tried),
    image: heroImage(doc),
    created: doc.created || null,
  };
}

export function toCookRecipe(doc) {
  const image = heroImage(doc);
  return parseRecipe({ ...doc, image, images: doc.images?.length ? doc.images : (image ? [image] : []) });
}

function parentIds(page) {
  const parent = page?.parent || {};
  return [parent.database_id, parent.data_source_id].map(normalizePageId).filter(Boolean);
}

export function pageBelongsToRecipes(page) {
  const ids = new Set(parentIds(page));
  return ids.has(recipeDatabaseId()) || ids.has(recipeDataSourceId());
}

async function notionRequest(pathname, { version, method = 'GET', body } = {}) {
  const token = notionToken();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(`https://api.notion.com/v1${pathname}`, {
      method,
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${token}`,
        'Notion-Version': version,
        'Content-Type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await response.text();
    let payload = null;
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch {
        payload = { message: text.slice(0, 180) };
      }
    }
    if (!response.ok) {
      const error = new Error('notion');
      error.status = response.status;
      error.code = payload?.code || '';
      throw error;
    }
    return payload;
  } finally {
    clearTimeout(timer);
  }
}

async function queryCollection(mode) {
  const body = {
    page_size: 100,
    sorts: [{ timestamp: 'created_time', direction: 'descending' }],
  };
  const pages = [];
  let cursor;
  do {
    const path = mode === 'data_source'
      ? `/data_sources/${recipeDataSourceId()}/query`
      : `/databases/${recipeDatabaseId()}/query`;
    const version = mode === 'data_source' ? '2025-09-03' : '2022-06-28';
    const payload = await notionRequest(path, {
      version,
      method: 'POST',
      body: cursor ? { ...body, start_cursor: cursor } : body,
    });
    pages.push(...(payload.results || []));
    cursor = payload.has_more ? payload.next_cursor : null;
  } while (cursor);
  return pages;
}

async function queryPages() {
  try {
    return await queryCollection('data_source');
  } catch (error) {
    if (error.status === 400 || error.status === 404) return queryCollection('database');
    throw error;
  }
}

async function blockChildren(id) {
  const blocks = [];
  let cursor;
  do {
    const query = cursor ? `?start_cursor=${encodeURIComponent(cursor)}&page_size=100` : '?page_size=100';
    const payload = await notionRequest(`/blocks/${id}/children${query}`, { version: '2022-06-28' });
    blocks.push(...(payload.results || []));
    cursor = payload.has_more ? payload.next_cursor : null;
    if (blocks.length >= 200) break;
  } while (cursor);
  return blocks;
}

async function firstImageBlocks(id) {
  const payload = await notionRequest(`/blocks/${id}/children?page_size=12`, { version: '2022-06-28' });
  return payload.results || [];
}

async function mapPool(items, limit, fn) {
  const out = new Array(items.length);
  let cursor = 0;
  async function worker() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      out[index] = await fn(items[index], index);
    }
  }
  const workers = Math.min(limit, items.length);
  await Promise.all(Array.from({ length: workers }, () => worker()));
  return out;
}

export async function loadRecipeCards({ fresh = false } = {}) {
  if (!fresh) {
    const hit = cacheGet('list');
    if (hit) return hit;
  }
  const pages = await queryPages();
  const cards = await mapPool(pages, 4, async (page) => {
    const partial = pageToDocument(page, []);
    if (heroImage(partial)) return toCard(partial);
    try {
      const blocks = await firstImageBlocks(page.id);
      return toCard(pageToDocument(page, blocks));
    } catch (error) {
      console.error('recipe list image skipped', error.status || 'unknown');
      return toCard(partial);
    }
  });
  return cacheSet('list', { recipes: cards.filter((card) => card.id) });
}

export async function loadRecipe(id, { fresh = false } = {}) {
  const key = `page:${id}`;
  if (!fresh) {
    const hit = cacheGet(key);
    if (hit) return hit;
  }
  const page = await notionRequest(`/pages/${id}`, { version: '2022-06-28' });
  if (!pageBelongsToRecipes(page)) {
    const error = new Error('outside');
    error.status = 404;
    throw error;
  }
  const blocks = await blockChildren(id);
  const recipe = toCookRecipe(pageToDocument(page, blocks));
  return cacheSet(key, recipe);
}

export async function setTried(id, tried) {
  const page = await notionRequest(`/pages/${id}`, { version: '2022-06-28' });
  if (!pageBelongsToRecipes(page)) {
    const error = new Error('outside');
    error.status = 404;
    throw error;
  }
  await notionRequest(`/pages/${id}`, {
    version: '2022-06-28',
    method: 'PATCH',
    body: { properties: { 'Tried?': { checkbox: tried } } },
  });
  const cached = cacheGet(`page:${id}`);
  if (cached) cacheSet(`page:${id}`, { ...cached, tried });
  const list = cacheGet('list');
  if (list) {
    cacheSet('list', {
      ...list,
      recipes: list.recipes.map((item) => (item.id === id ? { ...item, tried } : item)),
    });
  }
  return tried;
}
