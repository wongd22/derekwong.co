import { daysInRange, defaultGoals, defaultHabits, defaultTrips } from '../../shared/year/defaults.js';
import { emptyBoard } from '../../shared/year/model.js';

export function starterBoard() {
  const board = emptyBoard();
  board.goals = board.goals.map((goal, index) => ({
    ...goal,
    title: defaultGoals[index]?.title || '',
    note: defaultGoals[index]?.note || '',
  }));
  board.habits = board.habits.map((habit, index) => ({
    ...habit,
    title: defaultHabits[index]?.title || '',
  }));
  board.trips = defaultTrips.map((trip) => ({ ...trip }));
  for (const trip of board.trips) {
    for (const key of daysInRange(trip.start, trip.end)) {
      board.marks[key] = trip.mark;
    }
  }
  return board;
}
