// Civil dates for the 2027 board. "Today" is Hong Kong wall time.
// Week rows start on Sunday, which is the Hong Kong calendar convention.

export const YEAR = 2027;

export function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function weekday(year, month, day) {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

function pad(value) {
  return String(value).padStart(2, '0');
}

export function dateKey(year, month, day) {
  return `${year}-${pad(month)}-${pad(day)}`;
}

export function parseDateKey(key, year = YEAR) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ''));
  if (!match) return null;
  const parsedYear = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (parsedYear !== year || month < 1 || month > 12) return null;
  if (day < 1 || day > daysInMonth(parsedYear, month)) return null;
  return { year: parsedYear, month, day, key: dateKey(parsedYear, month, day) };
}

export function buildMonth(year, month) {
  const count = daysInMonth(year, month);
  const lead = weekday(year, month, 1);
  const cells = [];
  for (let index = 0; index < lead; index += 1) {
    cells.push({ blank: true, key: `lead-${month}-${index}` });
  }
  for (let day = 1; day <= count; day += 1) {
    cells.push({
      blank: false,
      year,
      month,
      day,
      key: dateKey(year, month, day),
    });
  }
  while (cells.length % 7 !== 0) {
    cells.push({ blank: true, key: `tail-${month}-${cells.length}` });
  }
  return cells;
}

export function buildYear(year = YEAR) {
  const months = [];
  for (let month = 1; month <= 12; month += 1) {
    months.push({ month, cells: buildMonth(year, month) });
  }
  return months;
}

export function eachDay(year = YEAR) {
  const days = [];
  for (const month of buildYear(year)) {
    for (const cell of month.cells) {
      if (!cell.blank) days.push(cell);
    }
  }
  return days;
}

export function hongKongToday(now = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Hong_Kong',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const bag = {};
  for (const part of fmt.formatToParts(now)) bag[part.type] = part.value;
  const year = Number(bag.year);
  const month = Number(bag.month);
  const day = Number(bag.day);
  return { year, month, day, key: dateKey(year, month, day) };
}

export function neighborInYear(months, key, direction) {
  const flat = [];
  for (const month of months) {
    for (const cell of month.cells) {
      if (!cell.blank) flat.push(cell);
    }
  }
  const position = flat.findIndex((cell) => cell.key === key);
  if (position < 0) return null;
  if (direction === 'left') return flat[position - 1]?.key || null;
  if (direction === 'right') return flat[position + 1]?.key || null;
  const month = months.find((item) => item.cells.some((cell) => cell.key === key));
  if (!month) return null;
  const index = month.cells.findIndex((cell) => cell.key === key);
  const step = direction === 'up' ? -7 : direction === 'down' ? 7 : 0;
  if (!step) return null;
  const cell = month.cells[index + step];
  if (!cell || cell.blank) return null;
  return cell.key;
}
