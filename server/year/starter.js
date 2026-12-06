import { emptyBoard } from '../../shared/year/model.js';

// Seeds only. They are editable labels, not decisions Derek has already made.
export const STARTER_TITLES = [
  'Presence at home with Karen and family',
  'Do the pharma job at a high standard and leave it',
  'One concrete ScoreLab 2027 milestone',
  'Exercise consistency, without a physique verdict',
];

export function starterBoard() {
  const board = emptyBoard();
  board.goals = board.goals.map((goal, index) => ({
    ...goal,
    title: STARTER_TITLES[index] || '',
  }));
  return board;
}
