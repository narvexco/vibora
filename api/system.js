import analyticsHandler from '../backend/api/analytics.js';
import publicConfigHandler from '../backend/api/public-config.js';
import projectDeleteHandler from '../backend/api/project-delete.js';
import ecosystemHandler from '../backend/api/ecosystem.js';

const handlers = {
  analytics: analyticsHandler,
  config: publicConfigHandler,
  'project-delete': projectDeleteHandler,
  ecosystem: ecosystemHandler,
};

export default async function handler(req, res) {
  const action = typeof req.query?.action === 'string' ? req.query.action : '';
  const selected = handlers[action];
  if (!selected) return res.status(404).json({ error: 'System action not found.' });
  return selected(req, res);
}
