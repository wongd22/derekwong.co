// Segment order is a, b, c, d, e, f, g.
const MASKS = {
  '0': 0b1111110,
  '1': 0b0110000,
  '2': 0b1101101,
  '3': 0b1111001,
  '4': 0b0110011,
  '5': 0b1011011,
  '6': 0b1011111,
  '7': 0b1110000,
  '8': 0b1111111,
  '9': 0b1111011,
  ' ': 0b0000000,
};

export function segmentOn(char) {
  const mask = MASKS[char] ?? 0;
  return [0, 1, 2, 3, 4, 5, 6].map((index) => (mask & (1 << (6 - index))) !== 0);
}

export function scoreSlots(value) {
  const n = Math.max(0, Math.min(199, Math.floor(Number(value) || 0)));
  if (n >= 100) return String(n).split('');
  const text = String(n).padStart(2, ' ');
  return [text[0], text[1]];
}

export function foulSlots(value) {
  const n = Math.max(0, Math.min(99, Math.floor(Number(value) || 0)));
  return String(n).padStart(2, '0').split('');
}

export function periodLabel(index, periodCount) {
  const safeIndex = Math.max(0, Math.floor(index) || 0);
  const count = Math.max(1, Math.floor(periodCount) || 1);
  if (safeIndex < count) return String(safeIndex + 1);
  const overtime = safeIndex - count + 1;
  return overtime <= 1 ? 'OT' : `OT${overtime}`;
}
