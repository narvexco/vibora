import { createClient } from '@supabase/supabase-js';
import { consumeRequestRateLimit, extractBearerToken, getClientAddress, getSupabaseSecretKey, requestBodyIsWithinLimit } from './security-policy.js';
import { isRazorpayLiveKey, isRazorpayTestKey } from './payment-security.js';

const authOptions = { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } };
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const paymentJson = (res, status, body) => res.status(status).json(body);
export const isUuid = (value) => typeof value === 'string' && uuidPattern.test(value);

export function paymentClients() {
  const url = process.env.SUPABASE_URL;
  const publicKey = process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY;
  const secret = getSupabaseSecretKey();
  if (!url || !publicKey || !secret) return null;
  return {
    auth: createClient(url, publicKey, authOptions),
    admin: createClient(url, secret, authOptions),
  };
}

export async function authorizePaymentClient(req) {
  const clients = paymentClients();
  if (!clients) return { error: { status: 503, message: 'Payment service is not configured.' } };
  const token = extractBearerToken(req.headers.authorization);
  if (!token) return { error: { status: 401, message: 'Sign in to continue.' } };
  const { data, error } = await clients.auth.auth.getUser(token);
  const user = data?.user;
  if (error || !user || !user.email_confirmed_at) return { error: { status: 401, message: 'Your verified sign-in is required.' } };
  const { data: profile, error: profileError } = await clients.admin.from('profiles').select('role').eq('id', user.id).maybeSingle();
  if (profileError) return { error: { status: 503, message: 'Account permissions could not be checked.' } };
  if (profile?.role !== 'client') return { error: { status: 403, message: 'Only the project owner can start checkout.' } };
  if (!consumeRequestRateLimit(`payment-client:${user.id}`, 8, 60_000)) {
    return { error: { status: 429, message: 'Too many checkout attempts. Wait a minute and try again.' } };
  }
  return { clients, user };
}

export function getRazorpayTestConfig(env = process.env) {
  const keyId = env.RAZORPAY_KEY_ID || '';
  const keySecret = env.RAZORPAY_KEY_SECRET || '';
  if (env.RAZORPAY_MODE !== 'test' || !isRazorpayTestKey(keyId) || !keySecret) return null;
  return { keyId, keySecret };
}

export function getRazorpayConfig(env = process.env) {
  const mode = String(env.RAZORPAY_MODE || 'test').trim().toLowerCase();
  const keyId = String(env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = String(env.RAZORPAY_KEY_SECRET || '').trim();
  if (!keySecret) return null;
  if (mode === 'live' && isRazorpayLiveKey(keyId)) return { keyId, keySecret, mode: 'live' };
  if (mode === 'test' && isRazorpayTestKey(keyId)) return { keyId, keySecret, mode: 'test' };
  return null;
}

export function paymentRateLimit(req, route, max = 30) {
  return consumeRequestRateLimit(`payment-ip:${route}:${getClientAddress(req.headers)}`, max, 60_000);
}

export function validJsonBody(req, res, maxBytes = 2048) {
  if (!String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')
    || !requestBodyIsWithinLimit(req.headers['content-length'], req.body, maxBytes)
    || !req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    paymentJson(res, 400, { error: 'Invalid or oversized payment request.' });
    return false;
  }
  return true;
}
