import { handleScorelabProxy } from '../../../server/studio/overlayProxy.js';

export default function handler(req, res) {
  return handleScorelabProxy(req, res);
}
