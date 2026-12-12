import { createHash } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { consumeRequestRateLimit, getClientAddress, getSupabaseSecretKey } from '../backend/api/security-policy.js';
import { verifyRazorpayWebhookSignature } from '../backend/api/payment-security.js';

export const config = { api: { bodyParser: false } };
const json = (res, status, body) => res.status(status).json(body);

async function rawBody(req, maxBytes = 262_144) {
  if (Buffer.isBuffer(req.body)) return req.body.length <= maxBytes ? req.body : null;
  if (req.body !== undefined) return null;
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    const part = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += part.length;
    if (size > maxBytes) return null;
    chunks.push(part);
  }
  return Buffer.concat(chunks, size);
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return json(res, 405, { error: 'Method not allowed.' }); }
  if (!consumeRequestRateLimit(`payment-webhook:${getClientAddress(req.headers)}`, 180)) return json(res, 429, { error: 'Webhook rate limit exceeded.' });
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET || '';
  const serviceKey = getSupabaseSecretKey();
  const url = process.env.SUPABASE_URL;
  if (process.env.RAZORPAY_MODE !== 'test' || !webhookSecret || !serviceKey || !url) return json(res, 503, { error: 'Payment webhook is not configured.' });

  const body = await rawBody(req);
  if (!body || body.length === 0) return json(res, 400, { error: 'Invalid webhook body.' });
  const signature = req.headers['x-razorpay-signature'];
  const eventId = req.headers['x-razorpay-event-id'];
  if (typeof signature !== 'string' || !/^[a-f0-9]{64}$/i.test(signature)
    || typeof eventId !== 'string' || !/^[A-Za-z0-9_.:-]{1,128}$/.test(eventId)) {
    return json(res, 400, { error: 'Webhook signature or event ID is invalid.' });
  }
  if (!verifyRazorpayWebhookSignature(body, signature, webhookSecret)) {
    console.warn(JSON.stringify({ event: 'payments.webhook_signature_rejected' }));
    return json(res, 401, { error: 'Webhook signature is invalid.' });
  }
  let payload;
  try { payload = JSON.parse(body.toString('utf8')); }
  catch { return json(res, 400, { error: 'Webhook JSON is invalid.' }); }
  const eventType = payload?.event;
  if (!['payment.captured', 'payment.failed'].includes(eventType)) return json(res, 200, { received: true, ignored: true });
  const payment = payload?.payload?.payment?.entity;
  if (!payment || typeof payment.order_id !== 'string' || typeof payment.id !== 'string'
    || !Number.isSafeInteger(Number(payment.amount)) || payment.currency !== 'INR') {
    return json(res, 400, { error: 'Payment event is incomplete.' });
  }

  try {
    const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
    const digest = createHash('sha256').update(body).digest('hex');
    const { data, error } = await admin.rpc('vibora_apply_razorpay_event', {
      p_event_id: eventId,
      p_event_type: eventType,
      p_provider_order_id: payment.order_id,
      p_provider_payment_id: payment.id,
      p_amount_paise: Number(payment.amount),
      p_currency: payment.currency,
      p_body_sha256: digest,
    });
    if (error) throw error;
    if (data === 'amount_mismatch') {
      console.error(JSON.stringify({ event: 'payments.webhook_amount_mismatch', providerEventId: eventId }));
      return json(res, 400, { error: 'Payment amount does not match the test ledger.' });
    }
    if (data === 'unknown_order') return json(res, 200, { received: true, ignored: true });
    return json(res, 200, { received: true, duplicate: data === 'duplicate' });
  } catch (error) {
    console.error(JSON.stringify({ event: 'payments.webhook_processing_failed', code: /^[A-Z0-9_-]{1,32}$/i.test(String(error?.code || '')) ? error.code : 'unknown' }));
    return json(res, 503, { error: 'Payment event could not be recorded. The provider may retry delivery.' });
  }
}
