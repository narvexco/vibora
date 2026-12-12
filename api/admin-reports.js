import { createClient } from '@supabase/supabase-js';
import { consumeRequestRateLimit, extractBearerToken, getClientAddress, getSupabaseSecretKey, isConfiguredMasterAdmin, parseReportStatusMutation, requestBodyIsWithinLimit } from '../backend/api/security-policy.js';

const authOptions = { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } };
const json = (res, status, body) => res.status(status).json(body);

async function getAdmin(req) {
  const url = process.env.SUPABASE_URL;
  const publicKey = process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY;
  const secret = getSupabaseSecretKey();
  const ownerEmail = process.env.MASTER_ADMIN_EMAIL?.trim().toLowerCase();
  if (!url || !publicKey || !secret || !ownerEmail) return { error: { status: 503, message: 'Admin report service is not configured.' } };
  const token = extractBearerToken(req.headers.authorization);
  if (!token) return { error: { status: 401, message: 'Sign in required.' } };
  const authClient = createClient(url, publicKey, authOptions);
  const { data, error } = await authClient.auth.getUser(token);
  if (error || !data?.user) return { error: { status: 401, message: 'Your sign-in has expired. Sign in again.' } };
  if (!isConfiguredMasterAdmin(data.user, ownerEmail)) {
    console.warn(JSON.stringify({ event: 'security.admin_permission_denied', route: 'reports', at: new Date().toISOString() }));
    return { error: { status: 403, message: 'Master admin access required.' } };
  }
  return { admin: createClient(url, secret, authOptions) };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (!['GET', 'PATCH'].includes(req.method)) { res.setHeader('Allow', 'GET, PATCH'); return json(res, 405, { error: 'Method not allowed.' }); }
  if (!consumeRequestRateLimit(`admin-reports:${getClientAddress(req.headers)}`, 60)) return json(res, 429, { error: 'Too many requests.' });
  if (req.method === 'PATCH') {
    if (!String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json') || !requestBodyIsWithinLimit(req.headers['content-length'], req.body, 2048)) return json(res, 400, { error: 'Invalid or oversized request.' });
  }
  const parsed = req.method === 'PATCH' ? parseReportStatusMutation(req.body) : null;
  if (parsed?.error) return json(res, 400, { error: parsed.error });
  const authorized = await getAdmin(req);
  if (authorized.error) return json(res, authorized.error.status, { error: authorized.error.message });
  try {
    if (req.method === 'GET') {
      const { data, error } = await authorized.admin.from('project_reports')
        .select('id, project_id, reporter_id, target_user_id, category, details, status, created_at, updated_at')
        .order('created_at', { ascending: false }).limit(250);
      if (error) throw error;
      return json(res, 200, { reports: data || [] });
    }
    const { data, error } = await authorized.admin.from('project_reports')
      .update({ status: parsed.value.status, updated_at: new Date().toISOString() })
      .eq('id', parsed.value.id)
      .select('id, status, updated_at').maybeSingle();
    if (error) throw error;
    if (!data) return json(res, 404, { error: 'Report not found.' });
    console.info(JSON.stringify({ event: 'admin.report_status_changed', reportId: data.id, status: data.status, at: new Date().toISOString() }));
    return json(res, 200, { report: data });
  } catch (error) {
    const event = { event: 'admin.report_request_failed' };
    if (/^[A-Z0-9_-]{1,32}$/i.test(String(error?.code || ''))) event.code = error.code;
    console.error(JSON.stringify(event));
    return json(res, 503, { error: 'Reports could not be loaded or updated. Apply the project operations SQL migration and retry.' });
  }
}
