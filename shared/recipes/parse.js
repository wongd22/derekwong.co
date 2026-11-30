// Turns a Notion recipe page into a cook view, and scales amounts only when
// both the serving count and the quantity are explicit. 適量, 少許, and
// 人份不詳 stay as written.

const UNICODE_FRACTIONS = {
  '¼': [1, 4],
  '½': [1, 2],
  '¾': [3, 4],
  '⅓': [1, 3],
  '⅔': [2, 3],
  '⅛': [1, 8],
  '⅜': [3, 8],
  '⅝': [5, 8],
  '⅞': [7, 8],
};

const UNICODE_OUT = {
  '1/4': '¼',
  '1/2': '½',
  '3/4': '¾',
  '1/3': '⅓',
  '2/3': '⅔',
  '1/8': '⅛',
  '3/8': '⅜',
  '5/8': '⅝',
  '7/8': '⅞',
};

const QUANTITY_SOURCE = String.raw`(一半|\d+\s+\d+\/\d+|\d+\/\d+|[¼½¾⅓⅔⅛⅜⅝⅞]|\d+(?:\.\d+)?|半)(\s*(?:公斤|千克|毫升|公升|湯匙|茶匙|小撮|大匙|小匙|安士|cloves|tbsp|tsp|cups|cup|pcs|kg|ml|oz|lb|個|隻|條|片|粒|瓣|克|杯|碗|塊|根|棵|包|罐|瓶|磅|g|l)(?![A-Za-z\u4e00-\u9fff]))?`;

const VAGUE = /適量|少許|隨意|酌量|少量|沒有寫明|不詳|to taste|as needed/i;
const SERVING_HINT = /人份|份量|serves|servings/i;
const RANGE = /\d\s*[-–—~～至到]\s*\d/;
const TIME_AFTER = /^\s*(?:°|℃|℉|度|分鐘|小時|秒|mins?\b|minutes?\b|hours?\b|hrs?\b)/i;

function gcd(a, b) {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y) {
    const next = x % y;
    x = y;
    y = next;
  }
  return x || 1;
}

function quantityPattern() {
  return new RegExp(QUANTITY_SOURCE, 'gi');
}

function isTimeUnit(unit, after) {
  return TIME_AFTER.test(`${unit || ''}${after || ''}`);
}

function parseToken(token) {
  if (token === '半' || token === '一半') return { n: 1, d: 2, style: token === '半' ? 'half' : 'unicode' };
  if (UNICODE_FRACTIONS[token]) {
    const [n, d] = UNICODE_FRACTIONS[token];
    return { n, d, style: 'unicode' };
  }
  const mixed = /^(\d+)\s+(\d+)\/(\d+)$/.exec(token);
  if (mixed) {
    const whole = Number(mixed[1]);
    const n = Number(mixed[2]);
    const d = Number(mixed[3]);
    if (!d) return null;
    return { n: whole * d + n, d, style: 'fraction' };
  }
  const slash = /^(\d+)\/(\d+)$/.exec(token);
  if (slash) {
    const d = Number(slash[2]);
    if (!d) return null;
    return { n: Number(slash[1]), d, style: 'fraction' };
  }
  if (token.includes('.')) {
    const [whole, frac] = token.split('.');
    const d = 10 ** frac.length;
    return { n: Number(whole) * d + Number(frac), d, style: 'decimal' };
  }
  return { n: Number(token), d: 1, style: 'int' };
}

function formatDecimal(value) {
  const rounded = Math.round((value + Number.EPSILON) * 100) / 100;
  if (Math.abs(rounded - Math.round(rounded)) < 1e-8) return String(Math.round(rounded));
  return String(rounded);
}

function formatQuantity(rational, style) {
  const sign = rational.n < 0 ? '-' : '';
  const n = Math.abs(rational.n);
  const d = rational.d;
  if (d === 1) return sign + String(n);
  if (style === 'int' || style === 'decimal') return sign + formatDecimal(n / d);
  const whole = Math.floor(n / d);
  const rem = n % d;
  if (rem === 0) return sign + String(whole);
  if (d > 16) return sign + formatDecimal(n / d);
  const frac = `${rem}/${d}`;
  const glyph = UNICODE_OUT[frac];
  if ((style === 'unicode' || style === 'half') && glyph) {
    return sign + (whole ? `${whole}${glyph}` : glyph);
  }
  if (whole === 0) return sign + frac;
  return `${sign}${whole} ${frac}`;
}

export function findQuantities(text) {
  const found = [];
  const re = quantityPattern();
  let match = re.exec(text);
  while (match) {
    const after = text.slice(match.index + match[0].length, match.index + match[0].length + 8);
    const time = isTimeUnit(match[2], after);
    const parsed = parseToken(match[1]);
    if (parsed && parsed.d) {
      found.push({
        index: match.index,
        raw: match[0],
        scalable: !time,
        value: parsed.n / parsed.d,
      });
    }
    match = re.exec(text);
  }
  return found;
}

export function scaleQuantities(text, factorNum, factorDen) {
  const re = quantityPattern();
  return text.replace(re, (full, token, unit, offset) => {
    const after = text.slice(offset + full.length, offset + full.length + 8);
    if (isTimeUnit(unit, after)) return full;
    const parsed = parseToken(token);
    if (!parsed || !parsed.d) return full;
    const n = parsed.n * factorNum;
    const d = parsed.d * factorDen;
    const divisor = gcd(n, d);
    const formatted = formatQuantity({ n: n / divisor, d: d / divisor }, parsed.style);
    return formatted + (unit || '');
  });
}

function lineIsScalable(text) {
  if (VAGUE.test(text)) return false;
  return findQuantities(text).some((item) => item.scalable);
}

function splitNameAmount(text) {
  const quantities = findQuantities(text);
  const first = quantities[0];
  if (first && first.index > 0) {
    return {
      name: text.slice(0, first.index).trim(),
      amount: text.slice(first.index).trim(),
    };
  }
  if (first) return { name: '', amount: text.trim() };
  const vagueAt = text.search(VAGUE);
  if (vagueAt > 0) {
    return {
      name: text.slice(0, vagueAt).trim(),
      amount: text.slice(vagueAt).trim(),
    };
  }
  return { name: text.trim(), amount: '' };
}

function explodeLines(lines) {
  const out = [];
  for (const line of lines || []) {
    if (!line || (line.type !== 'paragraph' && line.type !== 'heading' && line.type !== 'bullet')) {
      if (line) out.push(line);
      continue;
    }
    const parts = String(line.text || '').split(/<br\s*\/?>|\n/gi).map((part) => part.trim()).filter(Boolean);
    if (parts.length <= 1) {
      if (parts[0] || line.text) out.push({ ...line, text: (parts[0] || line.text || '').trim() });
      continue;
    }
    for (const text of parts) out.push({ ...line, text });
  }
  return out.filter((line) => line.type === 'image' || line.text);
}

function headingKind(text) {
  const cleaned = String(text || '')
    .replace(/^#{1,6}\s*/, '')
    .replace(/[:：]\s*$/, '')
    .trim();
  if (/^(材料|食材|用料|主料|ingredients?)$/i.test(cleaned)) return 'ingredients';
  if (/^(醬汁|醬料|調味料|調味|醃料|sauce)$/i.test(cleaned)) return 'sauce';
  if (/^(做法|步驟|煮法|方法|method|steps|directions)$/i.test(cleaned)) return 'steps';
  if (/^(小貼士|貼士|提示|注意事項|注意|tips?)$/i.test(cleaned)) return 'tips';
  return null;
}

export function parseServingLine(text) {
  const label = String(text || '').trim();
  if (!SERVING_HINT.test(label)) return null;
  if (/不詳|未寫明|沒有寫明|未知|不確定/.test(label)) {
    return { label, count: null, scalable: false };
  }
  if (RANGE.test(label)) return { label, count: null, scalable: false };
  const before = label.match(/(\d+)\s*(?:人份量|人份|份量|servings|serves)/i);
  const after = label.match(/(?:人份量|人份|份量|serves|servings)\s*[:：]?\s*(\d+)/i);
  const raw = before?.[1] || after?.[1];
  const count = raw ? Number(raw) : NaN;
  if (!Number.isInteger(count) || count < 1 || count > 100) {
    return { label, count: null, scalable: false };
  }
  return { label, count, scalable: true };
}

function firstUrl(text) {
  const match = String(text || '').match(/https?:\/\/[^\s)）<>\]]+/);
  if (!match) return null;
  return match[0].replace(/[.,，。、]+$/, '');
}

export function plainLabel(text) {
  return String(text || '')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '$1')
    .replace(/https?:\/\/[^\s)）<>\]]+/g, '')
    .replace(/^來源\s*[:：]\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseSourceLine(text) {
  if (!/^來源\s*[:：]/.test(text.trim())) return null;
  return { url: firstUrl(text), label: plainLabel(text) };
}

function parseStep(text, fallback) {
  const match = String(text || '').trim().match(/^(\d+)\s*[.．、)]\s*(.*)$/);
  if (!match) return { n: fallback, text: String(text || '').trim() };
  return { n: Number(match[1]), text: match[2].trim() };
}

function makeItem(text, index, prefix) {
  const trimmed = text.trim();
  const parts = splitNameAmount(trimmed);
  return {
    id: `${prefix}-${index}`,
    name: parts.name,
    amount: parts.amount,
    text: trimmed,
    scalable: lineIsScalable(trimmed),
  };
}

function looksLikeIngredient(text) {
  if (VAGUE.test(text)) return true;
  return findQuantities(text).some((item) => item.scalable);
}

function isStepLine(line) {
  if (line.type === 'numbered') return true;
  return /^\d+\s*[.．、)]\s*\S/.test(line.text || '');
}

function onlyUrl(text) {
  const url = firstUrl(text);
  if (!url) return false;
  const rest = text.replace(url, '').replace(/[()[\]（）<>\s]/g, '');
  return rest.length === 0;
}

export function parseRecipe(doc) {
  const lines = explodeLines(doc.lines);
  const ingredients = [];
  const sauce = [];
  const steps = [];
  const tips = [];
  const notes = [];
  let servings = null;
  let sourceUrl = doc.sourceUrl || null;
  let sourceLabel = '';
  let section = 'preamble';
  let seenHeading = false;
  const pending = [];

  function flushPending(asNotes) {
    for (const text of pending) {
      if (asNotes || !looksLikeIngredient(text)) notes.push(text);
      else ingredients.push(makeItem(text, ingredients.length, 'ing'));
    }
    pending.length = 0;
  }

  function addIngredient(text) {
    if (section === 'sauce') sauce.push(makeItem(text, sauce.length, 'sauce'));
    else ingredients.push(makeItem(text, ingredients.length, 'ing'));
  }

  for (const line of lines) {
    if (line.type === 'image') continue;
    const text = String(line.text || '').trim();
    if (!text) continue;
    const kind = headingKind(text);
    if (kind) {
      if (!seenHeading) flushPending(true);
      seenHeading = true;
      section = kind;
      continue;
    }
    if (line.type === 'heading') {
      notes.push(text.replace(/^#{1,6}\s*/, '').trim());
      continue;
    }

    if (section === 'preamble') {
      const serving = parseServingLine(text);
      if (serving && !servings) {
        servings = serving;
        continue;
      }
      const source = parseSourceLine(text);
      if (source) {
        if (source.url) sourceUrl = source.url;
        if (source.label) sourceLabel = source.label;
        continue;
      }
      if (onlyUrl(text)) {
        if (!sourceUrl) sourceUrl = firstUrl(text);
        continue;
      }
      if (isStepLine(line)) {
        flushPending(false);
        section = 'steps';
        steps.push(parseStep(line.type === 'numbered' ? text : text, steps.length + 1));
        continue;
      }
      pending.push(text);
      continue;
    }

    if (section === 'ingredients' || section === 'sauce') {
      addIngredient(text);
      continue;
    }
    if (section === 'steps') {
      if (line.type === 'bullet' && !isStepLine(line)) {
        section = 'tips';
        tips.push(text);
        continue;
      }
      steps.push(parseStep(line.type === 'numbered' ? text : text, steps.length + 1));
      continue;
    }
    if (section === 'tips') {
      tips.push(text.replace(/^[-–—•]\s*/, ''));
    }
  }
  if (!seenHeading) flushPending(false);

  const itemScalable = ingredients.some((item) => item.scalable) || sauce.some((item) => item.scalable);
  if (!servings) servings = { label: '', count: null, scalable: false };
  servings = {
    label: servings.label,
    count: servings.count,
    scalable: Boolean(servings.count) && itemScalable,
  };

  return {
    id: doc.id,
    name: doc.name || '未命名',
    tried: Boolean(doc.tried),
    created: doc.created || null,
    images: doc.images || [],
    image: doc.image || doc.images?.[0] || null,
    sourceUrl: sourceUrl || null,
    sourceLabel: sourceLabel || '',
    servings,
    ingredients,
    sauce,
    steps,
    tips,
    notes,
  };
}

function scaleItem(item, factorNum, factorDen) {
  if (!item.scalable) return item;
  const source = item.amount || item.text;
  const scaled = scaleQuantities(source, factorNum, factorDen);
  if (scaled === source) return item;
  if (!item.amount) return { ...item, text: scaled };
  return {
    ...item,
    amount: scaled,
    text: `${item.name} ${scaled}`.trim(),
  };
}

export function scaleRecipe(recipe, target) {
  if (!recipe?.servings?.scalable || !recipe.servings.count) return recipe;
  const next = Number(target);
  if (!Number.isInteger(next) || next < 1 || next > 48) return recipe;
  if (next === recipe.servings.count) return recipe;
  const divisor = gcd(next, recipe.servings.count);
  const factorNum = next / divisor;
  const factorDen = recipe.servings.count / divisor;
  return {
    ...recipe,
    ingredients: recipe.ingredients.map((item) => scaleItem(item, factorNum, factorDen)),
    sauce: recipe.sauce.map((item) => scaleItem(item, factorNum, factorDen)),
  };
}
