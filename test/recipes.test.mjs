import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parseRecipe, scaleQuantities, scaleRecipe } from '../shared/recipes/parse.js';
import { handleLogin } from '../server/spending/handler.js';
import { handleDetail, handleList, handleTried, resetRecipeState } from '../server/recipes/handler.js';
import { heroImage, pageBelongsToRecipes, pageToDocument, youtubeThumb } from '../server/recipes/notion.js';

function linesOf(texts, type = 'paragraph') {
  return texts.map((text) => ({ type, text }));
}

function cook(partial) {
  return parseRecipe({
    id: 'abc',
    name: partial.name || '測試',
    tried: false,
    sourceUrl: partial.sourceUrl || null,
    images: partial.images || [],
    lines: partial.lines,
  });
}

test('structured page keeps sections, and a serving range does not scale', () => {
  const recipe = cook({
    name: '簡易西班牙海鮮飯',
    sourceUrl: 'https://www.instagram.com/reel/example/',
    lines: [
      { type: 'paragraph', text: '約 2–3 人份 · 烹調時間約 30 分鐘' },
      { type: 'paragraph', text: '來源：[kiuu922](https://www.instagram.com/reel/example/)' },
      { type: 'heading', text: '材料' },
      { type: 'paragraph', text: '西班牙米 200g（不要洗米）<br />乾蔥 4 個（切碎）<br />檸檬 適量<br />自選海鮮：青口／蜆／蝦 適量' },
      { type: 'heading', text: '做法' },
      { type: 'numbered', text: '下橄欖油開鍋。' },
      { type: 'numbered', text: '倒入 100ml 清水。' },
      { type: 'heading', text: '小貼士' },
      { type: 'bullet', text: '全程不加蓋。' },
    ],
  });

  assert.equal(recipe.servings.count, null);
  assert.equal(recipe.servings.scalable, false);
  assert.equal(recipe.ingredients.length, 4);
  assert.equal(recipe.ingredients[0].name, '西班牙米');
  assert.equal(recipe.ingredients[0].amount, '200g（不要洗米）');
  assert.equal(recipe.ingredients[2].scalable, false);
  assert.equal(recipe.ingredients[3].text.includes('適量'), true);
  assert.deepEqual(recipe.steps.map((step) => step.n), [1, 2]);
  assert.equal(recipe.steps[1].text, '倒入 100ml 清水。');
  assert.deepEqual(recipe.tips, ['全程不加蓋。']);
  assert.equal(recipe.sourceLabel, 'kiuu922');
  const scaled = scaleRecipe(recipe, 4);
  assert.equal(scaled.ingredients[0].amount, '200g（不要洗米）');
  assert.equal(scaled.steps[1].text, '倒入 100ml 清水。');
});

test('人份不詳 and 適量 do not gain invented numbers', () => {
  const recipe = cook({
    lines: [
      { type: 'paragraph', text: '人份不詳（來源沒有寫明）' },
      { type: 'heading', text: '材料' },
      { type: 'paragraph', text: '烏雞 1 隻' },
      { type: 'paragraph', text: '水 蓋過食材' },
      { type: 'paragraph', text: '杞子 來源沒有寫明分量（畫面可見約 4 粒）' },
      { type: 'paragraph', text: '鹽 適量' },
      { type: 'paragraph', text: '黑椒 少許' },
      { type: 'heading', text: '做法' },
      { type: 'numbered', text: '加適量鹽調味即可。' },
    ],
  });

  assert.equal(recipe.servings.scalable, false);
  assert.match(recipe.servings.label, /人份不詳/);
  const scaled = scaleRecipe(recipe, 8);
  assert.equal(scaled.ingredients[2].text, '杞子 來源沒有寫明分量（畫面可見約 4 粒）');
  assert.equal(scaled.ingredients[3].text, '鹽 適量');
  assert.equal(scaled.ingredients[4].text, '黑椒 少許');
  assert.equal(scaled.ingredients[1].text, '水 蓋過食材');
  assert.equal(scaled.steps[0].text, '加適量鹽調味即可。');
  assert.equal(/\d/.test(scaled.ingredients[1].text), false);
});

test('clear servings scale numeric amounts and leave vague lines', () => {
  const recipe = cook({
    lines: [
      { type: 'paragraph', text: '4人份' },
      { type: 'paragraph', text: '材料' },
      { type: 'paragraph', text: '米 200g' },
      { type: 'paragraph', text: '水 1/2 杯' },
      { type: 'paragraph', text: '鹽 半茶匙' },
      { type: 'paragraph', text: '油 適量' },
      { type: 'paragraph', text: '糖 1/4tsp' },
      { type: 'paragraph', text: '牛肋條 450-550g' },
      { type: 'paragraph', text: '黑椒 少許' },
      { type: 'paragraph', text: '做法' },
      { type: 'paragraph', text: '1.倒入 100ml 清水，約 40°C。' },
      { type: 'paragraph', text: '2.煮 15 分鐘。' },
      { type: 'paragraph', text: '小貼士' },
      { type: 'bullet', text: '中途可以加少許水。' },
    ],
  });

  assert.equal(recipe.servings.count, 4);
  assert.equal(recipe.servings.scalable, true);
  assert.equal(recipe.steps[0].text, '倒入 100ml 清水，約 40°C。');
  assert.equal(recipe.tips[0], '中途可以加少許水。');

  const half = scaleRecipe(recipe, 2);
  assert.equal(half.ingredients.find((item) => item.name === '米').amount, '100g');
  assert.equal(half.ingredients.find((item) => item.name === '水').amount, '1/4 杯');
  assert.equal(half.ingredients.find((item) => item.name === '鹽').amount, '¼茶匙');
  assert.equal(half.ingredients.find((item) => item.name === '油').amount, '適量');
  assert.equal(half.ingredients.find((item) => item.name === '糖').amount, '1/8tsp');
  assert.equal(half.ingredients.find((item) => item.name === '牛肋條').amount, '225-275g');
  assert.equal(half.ingredients.find((item) => item.name === '黑椒').text, '黑椒 少許');
  assert.equal(half.steps[0].text, '倒入 100ml 清水，約 40°C。');
  assert.equal(half.steps[1].text, '煮 15 分鐘。');

  const same = scaleRecipe(recipe, 4);
  assert.equal(same.ingredients[0].amount, '200g');
  assert.equal(same, recipe);

  const doubled = scaleRecipe(recipe, 8);
  assert.equal(doubled.ingredients.find((item) => item.name === '米').amount, '400g');
  assert.equal(doubled.ingredients.find((item) => item.name === '水').amount, '1 杯');
  assert.equal(doubled.ingredients.find((item) => item.name === '鹽').amount, '1茶匙');
  assert.equal(doubled.ingredients.find((item) => item.name === '糖').amount, '1/2tsp');
  assert.equal(doubled.ingredients.find((item) => item.name === '牛肋條').amount, '900-1100g');
});

test('old bilingual lines and unicode fractions scale from a single count', () => {
  const recipe = cook({
    lines: linesOf([
      '2人份',
      '洋蔥 1/2 Onion',
      '蒜頭 3cloves Garlic',
      '檸檬 ¼ Lemon',
      '番紅花 適量 Saffron',
      '1.洋蔥,蒜頭切粒備用',
      '2.加入油',
    ]),
  });
  assert.equal(recipe.servings.count, 2);
  assert.equal(recipe.ingredients.length, 4);
  assert.equal(recipe.steps.length, 2);
  assert.equal(recipe.steps[0].text, '洋蔥,蒜頭切粒備用');
  const scaled = scaleRecipe(recipe, 4);
  assert.equal(scaled.ingredients[0].amount, '1 Onion');
  assert.equal(scaled.ingredients[1].amount, '6cloves Garlic');
  assert.equal(scaled.ingredients[2].amount, '½ Lemon');
  assert.equal(scaled.ingredients[3].amount, '適量 Saffron');
});

test('a bare amount line stays intact when servings are missing', () => {
  const recipe = cook({
    name: '隔夜燕麥',
    lines: linesOf(['40g oat + 110ml soy milk']),
  });
  assert.equal(recipe.servings.scalable, false);
  assert.equal(recipe.ingredients[0].text, '40g oat + 110ml soy milk');
  assert.equal(recipe.steps.length, 0);
  assert.equal(scaleQuantities('40g oat + 110ml soy milk', 2, 1), '80g oat + 220ml soy milk');
});

test('sauce is separate and original text is kept at the written serving count', () => {
  const recipe = cook({
    lines: [
      { type: 'paragraph', text: '2 人份' },
      { type: 'heading', text: '材料' },
      { type: 'paragraph', text: '蛋 3 隻' },
      { type: 'heading', text: '醬汁' },
      { type: 'paragraph', text: '生抽 1 湯匙' },
      { type: 'heading', text: '做法' },
      { type: 'numbered', text: '炒匀。' },
    ],
  });
  assert.equal(recipe.sauce[0].text, '生抽 1 湯匙');
  assert.equal(scaleRecipe(recipe, 2), recipe);
  assert.equal(scaleRecipe(recipe, 6).sauce[0].amount, '3 湯匙');
});

test('body photo wins over the image property, and a youtube url can stand in', () => {
  const withBody = pageToDocument({
    id: '61cf779f-bbd8-49b9-9658-823d4f9a4cfd',
    created_time: '2022-03-20T15:54:00.000Z',
    properties: {
      Name: { title: [{ plain_text: '西班牙海鮮飯' }] },
      'Tried?': { checkbox: false },
      URL: { url: '' },
      image: { files: [{ type: 'external', external: { url: 'https://img.youtube.com/vi/bnhfXCTaGBM/maxresdefault.jpg' } }] },
    },
  }, [
    { type: 'image', image: { type: 'file', file: { url: 'https://example.com/body.jpg' } } },
    { type: 'paragraph', paragraph: { rich_text: [{ plain_text: '2人份' }] } },
  ]);
  assert.equal(withBody.id, '61cf779fbbd849b99658823d4f9a4cfd');
  assert.equal(heroImage(withBody), 'https://example.com/body.jpg');

  const propertyOnly = pageToDocument({
    id: '82e032cd7e1c407bb7996b6f991f4eb0',
    properties: {
      Name: { title: [{ plain_text: '紅酒燉牛肉' }] },
      'Tried?': { checkbox: true },
      URL: { url: null },
      image: { files: [{ type: 'external', external: { url: 'https://img.youtube.com/vi/AC2mgRHHXG0/maxresdefault.jpg' } }] },
    },
  }, []);
  assert.equal(heroImage(propertyOnly), 'https://img.youtube.com/vi/AC2mgRHHXG0/maxresdefault.jpg');
  assert.equal(propertyOnly.tried, true);

  const videoOnly = pageToDocument({
    id: 'edb152b1fe9142a8880a5f5d60a4dec5',
    properties: {
      Name: { title: [{ plain_text: '蒸水蛋' }] },
      'Tried?': { checkbox: false },
      image: { files: [] },
    },
  }, [
    { type: 'video', video: { type: 'external', external: { url: 'https://www.youtube.com/watch?v=kbXkjaOB3I0' } } },
  ]);
  assert.equal(heroImage(videoOnly), youtubeThumb('https://youtu.be/kbXkjaOB3I0'));
  assert.equal(videoOnly.images.length, 0);
});

test('tried writes stay inside the recipe database', () => {
  assert.equal(pageBelongsToRecipes({
    parent: { type: 'database_id', database_id: '5cb9e5b9-a7db-450b-be34-b8d226e76816' },
  }), true);
  assert.equal(pageBelongsToRecipes({
    parent: { type: 'data_source_id', data_source_id: '7a65a0ea-8b30-41af-bbde-b60c84187fef' },
  }), true);
  assert.equal(pageBelongsToRecipes({
    parent: { type: 'database_id', database_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' },
  }), false);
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

test('recipe routes reuse the spending gate and refuse a live read without a token', async () => {
  const previous = {
    password: process.env.SPENDING_GATE_PASSWORD,
    secret: process.env.SPENDING_SESSION_SECRET,
    fixture: process.env.RECIPES_FIXTURE,
    vercel: process.env.VERCEL_ENV,
    token: process.env.NOTION_TOKEN,
    alias: process.env.NOTION_API_KEY,
  };
  process.env.SPENDING_GATE_PASSWORD = 'test-gate-secret';
  delete process.env.SPENDING_SESSION_SECRET;
  process.env.RECIPES_FIXTURE = '1';
  delete process.env.VERCEL_ENV;
  delete process.env.NOTION_TOKEN;
  delete process.env.NOTION_API_KEY;
  resetRecipeState();

  try {
    const closed = mockRes();
    await handleList({ method: 'GET', url: '/api/recipes', headers: {} }, closed);
    assert.equal(closed.statusCode, 401);
    assert.equal(JSON.stringify(closed.json).includes('番茄炒蛋'), false);

    const bad = mockRes();
    await handleTried({
      method: 'POST',
      url: '/api/recipes/a11ce000000000000000000000000001',
      headers: {},
      body: { tried: true },
    }, bad, 'a11ce000000000000000000000000001');
    assert.equal(bad.statusCode, 401);

    const login = mockRes();
    await handleLogin({
      method: 'POST',
      url: '/api/spending/login',
      headers: {},
      body: { password: 'test-gate-secret' },
    }, login);
    assert.equal(login.statusCode, 200);
    const cookie = login.headers['set-cookie'];
    assert.match(cookie, /spending_session=/);
    assert.equal(cookie.includes('test-gate-secret'), false);

    const list = mockRes();
    await handleList({ method: 'GET', url: '/api/recipes', headers: { cookie } }, list);
    assert.equal(list.statusCode, 200);
    assert.equal(list.json.fixture, true);
    assert.equal(list.json.recipes.map((item) => item.name).join(','), '番茄炒蛋,回血湯,隔夜燕麥');
    assert.equal(JSON.stringify(list.json).includes('生抽'), false);
    assert.equal(JSON.stringify(list.json).includes('test-gate-secret'), false);

    const detail = mockRes();
    await handleDetail({
      method: 'GET',
      url: '/api/recipes/a11ce000000000000000000000000001',
      headers: { cookie },
    }, detail, 'a11ce000000000000000000000000001');
    assert.equal(detail.statusCode, 200);
    assert.equal(detail.json.recipe.servings.count, 2);
    assert.equal(detail.json.recipe.sauce[0].text, '生抽 1 湯匙');

    const missing = mockRes();
    await handleTried({
      method: 'POST',
      url: '/api/recipes/a11ce000000000000000000000000001?fixture=1',
      headers: { cookie },
      body: { tried: 'yes' },
    }, missing, 'a11ce000000000000000000000000001');
    assert.equal(missing.statusCode, 400);

    const marked = mockRes();
    await handleTried({
      method: 'POST',
      url: '/api/recipes/a11ce000000000000000000000000001?fixture=1',
      headers: { cookie },
      body: { tried: true },
    }, marked, 'a11ce000000000000000000000000001');
    assert.equal(marked.statusCode, 200);
    assert.equal(marked.json.tried, true);

    const again = mockRes();
    await handleDetail({
      method: 'GET',
      url: '/api/recipes/a11ce000000000000000000000000001?fixture=1',
      headers: { cookie },
    }, again, 'a11ce000000000000000000000000001');
    assert.equal(again.json.recipe.tried, true);

    process.env.VERCEL_ENV = 'production';
    const production = mockRes();
    await handleList({
      method: 'GET',
      url: '/api/recipes?fixture=1',
      headers: { cookie },
    }, production);
    assert.equal(production.statusCode, 200);
    assert.equal(production.json.code, 'setup');
    assert.equal(production.json.recipes, undefined);
    assert.equal(JSON.stringify(production.json).includes('番茄炒蛋'), false);
  } finally {
    for (const [key, value] of Object.entries({
      SPENDING_GATE_PASSWORD: previous.password,
      SPENDING_SESSION_SECRET: previous.secret,
      RECIPES_FIXTURE: previous.fixture,
      VERCEL_ENV: previous.vercel,
      NOTION_TOKEN: previous.token,
      NOTION_API_KEY: previous.alias,
    })) {
      if (value == null) delete process.env[key];
      else process.env[key] = value;
    }
    resetRecipeState();
  }
});

test('routes and the hub entry point at the cook view', () => {
  const app = readFileSync('src/App.jsx', 'utf8');
  const vercel = JSON.parse(readFileSync('vercel.json', 'utf8'));
  const hub = readFileSync('src/data/hub.js', 'utf8');
  assert.match(app, /path="\/recipes"/);
  assert.match(app, /path="\/recipes\/:recipeId"/);
  assert.equal(vercel.rewrites.some((rule) => rule.source === '/recipes'), true);
  assert.equal(vercel.rewrites.some((rule) => rule.source === '/recipes/:path*'), true);
  assert.match(hub, /link: '\/recipes'/);
  assert.match(readFileSync('api/recipes/[id].js', 'utf8'), /handleTried/);
  const docs = readFileSync('docs/recipes.md', 'utf8');
  assert.match(docs, /NOTION_TOKEN/);
  assert.match(docs, /SPENDING_GATE_PASSWORD/);
  assert.doesNotMatch(docs, /NOTION_TOKEN\s*=\s*secret_/);
  const css = readFileSync('src/styles/recipes.css', 'utf8');
  assert.match(css, /Manrope/);
  assert.doesNotMatch(css, /linear-gradient|radial-gradient|Inter|Roboto|Arial|Helvetica|Open Sans/);
  const pages = [
    'src/pages/Recipes.jsx',
    'src/pages/RecipeCook.jsx',
    'src/components/recipes/RecipeFrame.jsx',
  ].map((file) => readFileSync(file, 'utf8')).join('\n');
  assert.doesNotMatch(pages, /window\.alert/);
  assert.match(pages, /navigator\.wakeLock|useWakeLock/);
});
