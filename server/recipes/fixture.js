// Sample pages for local layout and tests. Production ignores this.

const tomato = {
  id: 'a11ce000000000000000000000000001',
  name: '番茄炒蛋',
  tried: false,
  created: '2026-11-01T00:00:00.000Z',
  sourceUrl: 'https://example.com/recipes/tomato-egg',
  images: [],
  lines: [
    { type: 'paragraph', text: '2 人份' },
    { type: 'paragraph', text: '來源：示範食譜 https://example.com/recipes/tomato-egg' },
    { type: 'heading', text: '材料' },
    { type: 'paragraph', text: '蛋 3 隻' },
    { type: 'paragraph', text: '番茄 2 個' },
    { type: 'paragraph', text: '糖 1/2 茶匙' },
    { type: 'paragraph', text: '鹽 適量' },
    { type: 'heading', text: '醬汁' },
    { type: 'paragraph', text: '生抽 1 湯匙' },
    { type: 'heading', text: '做法' },
    { type: 'numbered', text: '番茄切件。' },
    { type: 'numbered', text: '蛋打散，落少許鹽。' },
    { type: 'heading', text: '小貼士' },
    { type: 'bullet', text: '先炒蛋再炒番茄。' },
  ],
};

const unknown = {
  id: 'a11ce000000000000000000000000002',
  name: '回血湯',
  tried: false,
  created: '2026-10-02T00:00:00.000Z',
  sourceUrl: 'https://example.com/recipes/broth',
  images: ['https://example.com/recipes/broth.jpg'],
  lines: [
    { type: 'paragraph', text: '人份不詳（來源沒有寫明）' },
    { type: 'paragraph', text: '來源：示範 https://example.com/recipes/broth' },
    { type: 'heading', text: '材料' },
    { type: 'paragraph', text: '烏雞 1 隻' },
    { type: 'paragraph', text: '杞子 來源沒有寫明分量（畫面可見約 4 粒）' },
    { type: 'paragraph', text: '鹽 適量' },
    { type: 'heading', text: '做法' },
    { type: 'numbered', text: '加水蓋過食材。' },
    { type: 'heading', text: '小貼士' },
    { type: 'bullet', text: '沒有寫明的分量不要自行補上。' },
  ],
};

const oats = {
  id: 'a11ce000000000000000000000000003',
  name: '隔夜燕麥',
  tried: true,
  created: '2026-05-28T00:00:00.000Z',
  sourceUrl: null,
  images: [],
  lines: [
    { type: 'paragraph', text: '40g oat + 110ml soy milk' },
  ],
};

const BASE = [tomato, unknown, oats];
const tried = new Map();

export function fixtureDocs() {
  return BASE.map((doc) => {
    if (!tried.has(doc.id)) return doc;
    return { ...doc, tried: tried.get(doc.id) };
  });
}

export function setFixtureTried(id, value) {
  if (!BASE.some((doc) => doc.id === id)) return false;
  tried.set(id, value);
  return true;
}

export function resetFixtureTried() {
  tried.clear();
}
