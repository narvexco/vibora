import { createClient } from '@supabase/supabase-js';
import { consumeRequestRateLimit, extractBearerToken, getClientAddress, getSupabaseSecretKey, hasMasterAdminAssurance, isConfiguredMasterAdmin, requestIsWithinLimit } from './security-policy.js';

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

  const url = process.env.SUPABASE_URL;
  const publicKey = process.env.SUPABASE_ANON_KEY;
  const adminKey = getSupabaseSecretKey();
  const allowedEmail = process.env.MASTER_ADMIN_EMAIL?.trim().toLowerCase();
  const token = extractBearerToken(req.headers.authorization);

  if (!url || !publicKey || !adminKey || !allowedEmail) {
    const missing = [
      ['SUPABASE_URL', url],
      ['SUPABASE_ANON_KEY', publicKey],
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
    const publicClient = createClient(url, publicKey, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });
    const { data, error } = await publicClient.auth.getUser(token);
    const user = data?.user;
    if (error || !user) return res.status(401).json({ error: 'Your sign-in has expired. Sign in again.' });
    if (user.email?.trim().toLowerCase() !== allowedEmail) {
      console.warn(JSON.stringify({ event: 'security.admin_permission_denied', route: 'bootstrap', at: new Date().toISOString() }));
      return res.status(403).json({ error: 'This email is not the configured master administrator.' });
    }
    const { data: claimsData, error: claimsError } = await publicClient.auth.getClaims(token);
    if (claimsError || !hasMasterAdminAssurance(claimsData?.claims)) {
      console.warn(JSON.stringify({ event: 'security.admin_mfa_required', route: 'bootstrap', at: new Date().toISOString() }));
      return res.status(403).json({ error: 'Complete master admin multi-factor verification.' });
    }
    if (!consumeRequestRateLimit(`admin-bootstrap:${user.id}`, 10, 60 * 60 * 1000)) {
      res.setHeader('Retry-After', '3600');
      return res.status(429).json({ error: 'Too many master setup requests. Try again later.' });
    }

    if (isConfiguredMasterAdmin(user, allowedEmail)) {
      return res.status(200).json({ authorized: true });
    }

    const adminClient = createClient(url, adminKey, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });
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
