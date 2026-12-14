import orderHandler from '../backend/api/payment-order.js';
import verifyHandler from '../backend/api/payment-verify.js';
import payoutHandler from '../backend/api/payment-payout.js';
import accountHandler from '../backend/api/payment-account.js';

const handlers = { order: orderHandler, verify: verifyHandler, payout: payoutHandler, account: accountHandler };

export default async function handler(req, res) {
  const action = typeof req.query?.action === 'string' ? req.query.action : '';
  const selected = handlers[action];
  if (!selected) return res.status(404).json({ error: 'Payment action not found.' });
  return selected(req, res);
}
