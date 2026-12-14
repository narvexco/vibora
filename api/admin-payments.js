import { createClient } from '@supabase/supabase-js';
import { consumeRequestRateLimit, extractBearerToken, getClientAddress, getSupabaseSecretKey, isConfiguredMasterAdmin } from '../backend/api/security-policy.js';

const json = (res, status, body) => res.status(status).json(body);
const authOptions = { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } };

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return json(res, 405, { error: 'Method not allowed.' }); }
  if (!consumeRequestRateLimit(`admin-payments:${getClientAddress(req.headers)}`, 30)) return json(res, 429, { error: 'Too many requests.' });
  const url = process.env.SUPABASE_URL;
  const publicKey = process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY;
  const secret = getSupabaseSecretKey();
  const ownerEmail = process.env.MASTER_ADMIN_EMAIL?.trim().toLowerCase();
  const token = extractBearerToken(req.headers.authorization);
  if (!url || !publicKey || !secret || !ownerEmail) return json(res, 503, { error: 'Payment ledger service is not configured.' });
  if (!token) return json(res, 401, { error: 'Sign in required.' });
  try {
    const auth = createClient(url, publicKey, authOptions);
    const { data, error } = await auth.auth.getUser(token);
    if (error || !data?.user) return json(res, 401, { error: 'Your sign-in has expired. Sign in again.' });
    if (!isConfiguredMasterAdmin(data.user, ownerEmail)) return json(res, 403, { error: 'Master admin access required.' });
    const admin = createClient(url, secret, authOptions);
    const { data: rows, error: queryError } = await admin.from('payment_transactions')
      .select('id, client_id, freelancer_id, project_id, proposal_id, provider_order_id, provider_payment_id, amount_paise, currency, status, mode, created_at, captured_at')
      .order('created_at', { ascending: false }).limit(250);
    const activeMode = process.env.RAZORPAY_MODE === 'live' ? 'live' : 'test';
    if (queryError) {
      if (['42P01', '42703', 'PGRST202', 'PGRST204', 'PGRST205'].includes(queryError.code)) {
        return json(res, 200, { mode: activeMode, schemaReady: false, transactions: [] });
      }
      throw queryError;
    }
    const transactions = rows || [];
    const userIds = [...new Set(transactions.flatMap((item) => [item.client_id, item.freelancer_id]))];
    const projectIds = [...new Set(transactions.map((item) => item.project_id))];
    const [{ data: profiles, error: profileError }, { data: projects, error: projectsError }] = await Promise.all([
      userIds.length ? admin.from('profiles').select('id, display_name').in('id', userIds) : Promise.resolve({ data: [], error: null }),
      projectIds.length ? admin.from('projects').select('id, title').in('id', projectIds) : Promise.resolve({ data: [], error: null }),
    ]);
    if (profileError || projectsError) throw profileError || projectsError;
    const people = new Map((profiles || []).map((item) => [item.id, item.display_name || 'Vibora member']));
    const titles = new Map((projects || []).map((item) => [item.id, item.title]));
    return json(res, 200, { mode: activeMode, transactions: transactions.map((item) => ({
      ...item,
      amount_paise: Number(item.amount_paise),
      client_name: people.get(item.client_id) || 'Client',
      freelancer_name: people.get(item.freelancer_id) || 'Freelancer',
      project_title: titles.get(item.project_id) || 'Project',
    })) });
  } catch (error) {
    console.error(JSON.stringify({ event: 'admin.payment_ledger_failed', code: /^[A-Z0-9_-]{1,32}$/i.test(String(error?.code || '')) ? error.code : 'unknown' }));
    return json(res, 503, { error: 'Apply supabase/payments.sql and configure the sandbox keys to load the payment ledger.' });
  }
}
