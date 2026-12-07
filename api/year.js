import { routeYear } from '../server/year/handler.js';

export default function handler(req, res) {
  return routeYear(req, res);
}
