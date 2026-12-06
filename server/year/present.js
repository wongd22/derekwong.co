import { copy } from '../../shared/year/copy.js';
import { STARTER_TITLES } from './starter.js';

export function presentBoard(board) {
  return {
    ...board,
    goals: board.goals.map((goal) => ({
      ...goal,
      starter: STARTER_TITLES.includes(goal.title),
    })),
    adventures: board.adventures.map((item) => ({
      ...item,
      label: copy.adventureLabels[item.id],
    })),
    habits: board.habits.map((item) => ({
      ...item,
      label: copy.habitLabels[item.id],
    })),
  };
}
