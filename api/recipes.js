import { handleList } from '../server/recipes/handler.js';

export default function handler(req, res) {
  return handleList(req, res);
}
