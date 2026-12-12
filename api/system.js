import analyticsHandler from '../backend/api/analytics.js';
import publicConfigHandler from '../backend/api/public-config.js';

const handlers = { analytics: analyticsHandler, config: publicConfigHandler };

export default async function handler(req, res) {
  const action = typeof req.query?.action === 'string' ? req.query.action : '';
  const selected = handlers[action];
  if (!selected) return res.status(404).json({ error: 'System action not found.' });
  return selected(req, res);
}
