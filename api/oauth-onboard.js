import { createClient } from '@supabase/supabase-js';
import { consumeRequestRateLimit, extractBearerToken, getClientAddress, getSupabaseSecretKey, parseWorkspaceRole, requestBodyIsWithinLimit } from '../backend/api/security-policy.js';

function json(res, status, payload) {
  return res.status(status).json(payload);
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return json(res, 405, { error: 'Method not allowed.' });
  }
  if (!requestBodyIsWithinLimit(req.headers['content-length'], req.body, 256)) {
    return json(res, 413, { error: 'Request is too large or invalid.' });
  }
  if (!String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) {
    return json(res, 415, { error: 'Send the selected workspace as JSON.' });
  }
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)
    || Object.keys(req.body).length !== 1 || !parseWorkspaceRole(req.body.role)) {
    return json(res, 400, { error: 'Choose a client or freelancer workspace.' });
  }

  const address = getClientAddress(req.headers);
  if (!consumeRequestRateLimit(`oauth-onboard-ip:${address}`, 30)) {
    res.setHeader('Retry-After', '60');
    return json(res, 429, { error: 'Too many workspace requests. Wait a minute and try again.' });
  }

  const url = process.env.SUPABASE_URL;
  const publicKey = process.env.SUPABASE_ANON_KEY;
  const serviceKey = getSupabaseSecretKey();
  const token = extractBearerToken(req.headers.authorization);
  if (!url || !publicKey || !serviceKey) return json(res, 503, { error: 'Google sign-in setup is incomplete on the server.' });
  if (!token) return json(res, 401, { error: 'Sign in required.' });

  try {
    const auth = createClient(url, publicKey, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });
    const { data: userData, error: authError } = await auth.auth.getUser(token);
    const user = userData?.user;
    if (authError || !user) return json(res, 401, { error: 'Your Google sign-in expired. Try again.' });
    if (!user.email_confirmed_at) return json(res, 403, { error: 'Confirm your email before opening a workspace.' });
    if (!consumeRequestRateLimit(`oauth-onboard:${user.id}`, 5, 60 * 60 * 1000)) {
      res.setHeader('Retry-After', '3600');
      return json(res, 429, { error: 'Too many workspace requests. Try again later.' });
    }

    const admin = createClient(url, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });
    let { data: profile, error: profileError } = await admin
      .from('profiles')
      .select('id, role')
      .eq('id', user.id)
      .maybeSingle();
    if (profileError) throw profileError;

    // The auth.users trigger normally creates this row at signup. Recover safely
    // when a production project is missing that trigger: only the confirmed
    // account's immutable signup role (or the selected role for Google) is used.
    if (!profile) {
      const isGoogle = user.app_metadata?.provider === 'google';
      const signupRole = parseWorkspaceRole(user.user_metadata?.role);
      const createRole = isGoogle ? req.body.role : signupRole;
      if (!createRole || (!isGoogle && createRole !== req.body.role)) {
        return json(res, 409, { error: 'Your account role could not be verified. Contact Vibora support.' });
      }
      const name = String(user.user_metadata?.display_name || user.user_metadata?.full_name || user.email?.split('@')[0] || '')
        .replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 72);
      const workspace = String(user.user_metadata?.workspace_name || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 80);
      const { error: insertError } = await admin.from('profiles').insert({
        id: user.id,
        role: createRole,
        display_name: name,
        workspace_name: workspace,
      });
      if (insertError && insertError.code !== '23505') throw insertError;
      const refreshedProfile = await admin.from('profiles').select('id, role').eq('id', user.id).maybeSingle();
      if (refreshedProfile.error) throw refreshedProfile.error;
      profile = refreshedProfile.data;
      if (!profile) return json(res, 409, { error: 'Your account workspace is still being created. Please open the confirmation link again.' });
    }

    const selectedRole = parseWorkspaceRole(user.app_metadata?.vibora_workspace_role);
    if (selectedRole) {
      if (selectedRole !== profile.role) return json(res, 409, { error: 'Your account workspace needs support. Contact Vibora support.' });
      return json(res, 200, { role: selectedRole });
    }

    if (profile.role === req.body.role) {
      if (user.app_metadata?.provider !== 'google') return json(res, 200, { role: profile.role });
    } else if (user.app_metadata?.provider !== 'google') {
      return json(res, 409, { error: 'This account already belongs to a different workspace. Sign in using its account type.' });
    }

    if (user.app_metadata?.provider !== 'google') {
      return json(res, 200, { role: profile.role });
    }

    const requestedRole = req.body.role;
    const { error: profileUpdateError } = await admin
      .from('profiles')
      .update({ role: requestedRole })
      .eq('id', user.id);
    if (profileUpdateError) throw profileUpdateError;
    const { error: metadataError } = await admin.auth.admin.updateUserById(user.id, {
      app_metadata: { ...user.app_metadata, vibora_workspace_role: requestedRole },
    });
    if (metadataError) throw metadataError;
    return json(res, 200, { role: requestedRole });
  } catch {
    console.error('OAuth workspace setup is unavailable.');
    return json(res, 503, { error: 'Your workspace could not be prepared. Sign in again, or use email sign-in.' });
  }
}
