import { createClient } from '@supabase/supabase-js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  const url = process.env.SUPABASE_URL;
  const publicKey = process.env.SUPABASE_ANON_KEY;
  const adminKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const allowedEmail = process.env.MASTER_ADMIN_EMAIL?.trim().toLowerCase();
  const token = req.headers.authorization?.match(/^Bearer\s+(.+)$/i)?.[1];

  if (!url || !publicKey || !adminKey || !allowedEmail) {
    const missing = [
      ['SUPABASE_URL', url],
      ['SUPABASE_ANON_KEY', publicKey],
      ['SUPABASE_SERVICE_ROLE_KEY', adminKey],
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
      return res.status(403).json({ error: 'This email is not the configured master administrator.' });
    }

    if (user.app_metadata?.role === 'master_admin') {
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

    return res.status(200).json({ authorized: true, roleAssigned: true });
  } catch {
    console.error('Master admin bootstrap is unavailable.');
    return res.status(503).json({ error: 'Master admin setup is temporarily unavailable.' });
  }
}
