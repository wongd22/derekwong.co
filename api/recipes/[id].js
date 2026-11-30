import { handleDetail, handleTried } from '../../server/recipes/handler.js';

export default function handler(req, res) {
  const id = req.query?.id;
  if (req.method === 'POST') return handleTried(req, res, id);
  return handleDetail(req, res, id);
}
