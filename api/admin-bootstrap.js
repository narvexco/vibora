import { createClient } from '@supabase/supabase-js';
import { consumeRequestRateLimit, extractBearerToken, getClientAddress, getSupabaseSecretKey, isConfiguredMasterAdmin, requestIsWithinLimit } from '../backend/api/security-policy.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed.' });
  }
  if (!requestIsWithinLimit(req.headers['content-length'], 0) || req.body !== undefined) {
    return res.status(400).json({ error: 'This verification request does not accept a body.' });
  }
  if (!consumeRequestRateLimit(`admin-ip:${getClientAddress(req.headers)}:bootstrap`, 20)) {
    res.setHeader('Retry-After', '60');
    return res.status(429).json({ error: 'Too many requests. Wait a minute and try again.' });
  }

  const url = String(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim().replace(/\/$/, '');
  const publicKey = String(
    process.env.SUPABASE_ANON_KEY
      || process.env.SUPABASE_PUBLISHABLE_KEY
      || process.env.VITE_SUPABASE_ANON_KEY
      || process.env.VITE_SUPABASE_PUBLISHABLE_KEY
      || '',
  ).trim();
  const adminKey = getSupabaseSecretKey();
  const allowedEmail = String(process.env.MASTER_ADMIN_EMAIL || '').trim().toLowerCase();
  const token = extractBearerToken(req.headers.authorization);

  if (!url || !adminKey || !allowedEmail) {
    const missing = [
      ['SUPABASE_URL', url],
      ['SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY', adminKey],
      ['MASTER_ADMIN_EMAIL', allowedEmail],
    ].filter(([, value]) => !value).map(([name]) => name);
    return res.status(503).json({
      error: `Master admin setup is missing ${missing.join(', ')}. Add the missing variable(s) in Vercel → Settings → Environment Variables for Production, then redeploy.`,
      missing,
    });
  }
  if (!token) return res.status(401).json({ error: 'Sign in required.' });

  try {
    const authOptions = {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    };
    const adminClient = createClient(url, adminKey, authOptions);

    let data;
    let error;
    if (publicKey) {
      const publicClient = createClient(url, publicKey, authOptions);
      ({ data, error } = await publicClient.auth.getUser(token));
    }

    const isInvalidApiKey = (authError) => Number(authError?.status) === 401
      && String(authError?.message || '').toLowerCase().includes('invalid api key');

    if (!publicKey || isInvalidApiKey(error)) {
      ({ data, error } = await adminClient.auth.getUser(token));
      if (isInvalidApiKey(error)) {
        return res.status(503).json({
          error: 'Could not verify master admin sign-in with Supabase. Check SUPABASE_ANON_KEY and SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY in Vercel Production, then redeploy.',
        });
      }
    }

    const user = data?.user;
    if (error || !user) return res.status(401).json({ error: 'Your sign-in has expired. Sign in again.' });
    if (user.email?.trim().toLowerCase() !== allowedEmail) {
      console.warn(JSON.stringify({ event: 'security.admin_permission_denied', route: 'bootstrap', at: new Date().toISOString() }));
      return res.status(403).json({ error: 'This email is not the configured master administrator.' });
    }
    if (!consumeRequestRateLimit(`admin-bootstrap:${user.id}`, 10, 60 * 60 * 1000)) {
      res.setHeader('Retry-After', '3600');
      return res.status(429).json({ error: 'Too many master setup requests. Try again later.' });
    }

    if (isConfiguredMasterAdmin(user, allowedEmail)) {
      return res.status(200).json({ authorized: true });
    }

    const { error: updateError } = await adminClient.auth.admin.updateUserById(user.id, {
      app_metadata: { ...user.app_metadata, role: 'master_admin' },
    });
    if (updateError) {
      console.error('Master admin role assignment failed.');
      return res.status(503).json({ error: 'Could not enable master admin access. Check the server-side Supabase key.' });
    }

    console.info(JSON.stringify({ event: 'master_admin.role_assigned', outcome: 'success', at: new Date().toISOString() }));
    return res.status(200).json({ authorized: true, roleAssigned: true });
  } catch {
    console.error('Master admin bootstrap is unavailable.');
    return res.status(503).json({ error: 'Master admin setup is temporarily unavailable.' });
  }
}
