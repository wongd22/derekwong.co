// Default 2027 board. Edit this file to change the baked in goals, habits, and trips.
// Dates are inclusive civil days in 2027. Derek's solo Barcelona trip is not here.

import { dateKey, daysInMonth, parseDateKey } from './calendar.js';

export const defaultGoals = [
  {
    title: 'Present at home with Karen.',
    note: 'Phone away after 6pm, plus the NZ and Seoul trips together.',
  },
  {
    title: 'Pharma at a high standard, then leave it.',
    note: "Do the work well, and don't take it home.",
  },
  {
    title: 'One concrete ScoreLab milestone.',
    note: 'Pick the number I can really hit in 2027, like paying clients or monthly revenue. 20 clients and HK$1M stays the stretch.',
  },
  {
    title: 'Train consistently, not perfectly.',
    note: 'Count the weeks I moved, not how big each session was.',
  },
];

export const defaultHabits = [
  { title: 'Phone down after 6pm on weekdays.' },
  { title: "10-minute floor reset on days I don't train." },
  { title: '15-minute Sunday review of the board.' },
  { title: 'Three lines in the journal each night.' },
];

export const defaultTrips = [
  { id: 'nz', name: 'New Zealand', start: '2027-01-02', end: '2027-01-10', mark: 'trip', tentative: false },
  { id: 'seoul', name: 'Seoul', start: '2027-04-22', end: '2027-04-28', mark: 'trip', tentative: false },
  { id: 'vancouver', name: 'Vancouver', start: '2027-10-11', end: '2027-10-17', mark: 'karenAway', tentative: false },
  { id: 'egypt', name: 'Egypt', start: '2027-11-20', end: '2027-11-26', mark: 'karenAwayTentative', tentative: true },
  { id: 'usa', name: 'USA', start: '2027-12-14', end: '2027-12-22', mark: 'karenAway', tentative: false },
];

export function daysInRange(start, end) {
  const from = parseDateKey(start);
  const to = parseDateKey(end);
  if (!from || !to || from.key > to.key) return [];
  const keys = [];
  let month = from.month;
  let day = from.day;
  while (month < to.month || (month === to.month && day <= to.day)) {
    keys.push(dateKey(2027, month, day));
    day += 1;
    if (day > daysInMonth(2027, month)) {
      day = 1;
      month += 1;
      if (month > 12) break;
    }
  }
  return keys;
}
