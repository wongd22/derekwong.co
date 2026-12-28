import { handleOverlayFrame } from '../../server/studio/overlayProxy.js';

export default function handler(req, res) {
  return handleOverlayFrame(req, res);
}
