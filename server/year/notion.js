import { notionToken, normalizePageId, recipeDatabaseId } from '../recipes/notion.js';

const PAGE_TITLE = '2027 year board';
const NOTION_VERSION = '2022-06-28';

function richText(items) {
  return (items || []).map((item) => item?.plain_text || '').join('');
}

export function pageTitle(page) {
  const properties = page?.properties || {};
  const titleProp = Object.values(properties).find((property) => property?.type === 'title');
  return richText(titleProp?.title).trim();
}

export function chunkText(value, size = 1800) {
  const text = String(value);
  const chunks = [];
  for (let index = 0; index < text.length; index += size) {
    chunks.push({ type: 'text', text: { content: text.slice(index, index + size) } });
  }
  if (chunks.length === 0) chunks.push({ type: 'text', text: { content: '' } });
  return chunks;
}

function codeBlock(rich) {
  return {
    object: 'block',
    type: 'code',
    code: { language: 'json', rich_text: rich },
  };
}

export function createNotionStore({
  fetchImpl = globalThis.fetch,
  token = notionToken(),
  databaseId = recipeDatabaseId(),
  pageId = process.env.YEAR_BOARD_PAGE_ID || '',
  now = () => Date.now(),
} = {}) {
  let cache = null;

  async function request(pathname, { method = 'GET', body } = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetchImpl(`https://api.notion.com/v1${pathname}`, {
        method,
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${token}`,
          'Notion-Version': NOTION_VERSION,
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
          payload = null;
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

  async function blockChildren(id) {
    const blocks = [];
    let cursor = '';
    do {
      const query = cursor ? `?start_cursor=${encodeURIComponent(cursor)}` : '';
      const payload = await request(`/blocks/${id}/children${query}`);
      blocks.push(...(payload.results || []));
      cursor = payload.has_more ? payload.next_cursor : '';
      if (blocks.length > 100) break;
    } while (cursor);
    return blocks;
  }

  function readCode(blocks) {
    for (const block of blocks) {
      if (block?.type !== 'code' || block.archived) continue;
      const text = richText(block.code?.rich_text);
      try {
        const parsed = JSON.parse(text);
        if (parsed?.kind === 'year-board' && parsed.year === 2027) {
          return { blockId: block.id, doc: parsed };
        }
      } catch {
        // A code block with other notes is not the board.
      }
    }
    return null;
  }

  async function searchPages() {
    const pages = [];
    let cursor = '';
    for (let page = 0; page < 4; page += 1) {
      const payload = await request('/search', {
        method: 'POST',
        body: {
          query: PAGE_TITLE,
          filter: { property: 'object', value: 'page' },
          page_size: 20,
          ...(cursor ? { start_cursor: cursor } : {}),
        },
      });
      pages.push(...(payload.results || []));
      if (!payload.has_more) break;
      cursor = payload.next_cursor;
    }
    return pages
      .filter((page) => !page.archived && !page.in_trash && pageTitle(page) === PAGE_TITLE)
      .sort((left, right) => String(right.last_edited_time || '').localeCompare(String(left.last_edited_time || '')));
  }

  async function recipeParentPage() {
    try {
      const payload = await request(`/databases/${databaseId}`);
      return normalizePageId(payload?.parent?.page_id);
    } catch {
      return null;
    }
  }

  async function createPage(rich) {
    const properties = {
      title: { title: [{ type: 'text', text: { content: PAGE_TITLE } }] },
    };
    const children = [codeBlock(rich)];
    try {
      return await request('/pages', {
        method: 'POST',
        body: {
          parent: { type: 'workspace', workspace: true },
          properties,
          children,
        },
      });
    } catch (error) {
      if (error.status !== 400 && error.status !== 403) throw error;
      const parent = await recipeParentPage();
      if (!parent) throw error;
      return request('/pages', {
        method: 'POST',
        body: {
          parent: { type: 'page_id', page_id: parent },
          properties,
          children,
        },
      });
    }
  }

  async function locate(fresh) {
    if (!fresh && cache && cache.exp > now()) return cache;
    const pinned = normalizePageId(pageId);
    const pages = pinned
      ? [await request(`/pages/${pinned}`)]
      : await searchPages();
    for (const page of pages) {
      if (!page?.id || page.archived || page.in_trash) continue;
      const found = readCode(await blockChildren(page.id));
      if (!found) continue;
      cache = { exp: now() + 60 * 1000, pageId: page.id, blockId: found.blockId, doc: found.doc };
      return cache;
    }
    cache = null;
    return null;
  }

  return {
    kind: 'notion',
    reset() {
      cache = null;
    },
    async load({ fresh = false } = {}) {
      const found = await locate(fresh);
      return found ? JSON.parse(JSON.stringify(found.doc)) : null;
    },
    async save(board, baseUpdatedAt) {
      const found = await locate(true);
      if (found?.doc && found.doc.updatedAt !== baseUpdatedAt) {
        return { conflict: true, board: found.doc };
      }
      const rich = chunkText(JSON.stringify(board));
      if (found?.blockId) {
        await request(`/blocks/${found.blockId}`, {
          method: 'PATCH',
          body: { code: { language: 'json', rich_text: rich } },
        });
        cache = { exp: now() + 60 * 1000, pageId: found.pageId, blockId: found.blockId, doc: board };
        return { conflict: false, board };
      }
      const existingPage = found?.pageId
        ? { id: found.pageId }
        : (await searchPages())[0];
      if (existingPage?.id) {
        const payload = await request(`/blocks/${existingPage.id}/children`, {
          method: 'POST',
          body: { children: [codeBlock(rich)] },
        });
        const blockId = payload?.results?.[0]?.id || null;
        cache = { exp: now() + 60 * 1000, pageId: existingPage.id, blockId, doc: board };
        return { conflict: false, board };
      }
      const created = await createPage(rich);
      cache = { exp: now() + 60 * 1000, pageId: created.id, blockId: null, doc: board };
      return { conflict: false, board };
    },
  };
}
