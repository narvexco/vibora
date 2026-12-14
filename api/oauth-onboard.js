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

  const url = String(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const publicKey = String(
    process.env.SUPABASE_ANON_KEY
      || process.env.SUPABASE_PUBLISHABLE_KEY
      || process.env.VITE_SUPABASE_ANON_KEY
      || process.env.VITE_SUPABASE_PUBLISHABLE_KEY
      || '',
  ).trim();
  const serviceKey = getSupabaseSecretKey();
  const token = extractBearerToken(req.headers.authorization);
  if (!url || !publicKey || !serviceKey) {
    const missing = [!url && 'SUPABASE_URL', !publicKey && 'SUPABASE_ANON_KEY', !serviceKey && 'SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY'].filter(Boolean);
    return json(res, 503, { error: `Google sign-in setup is incomplete on the server: add ${missing.join(', ')} in Vercel Production, then redeploy.` });
  }
  if (!token) return json(res, 401, { error: 'Sign in required.' });

  try {
    const authOptions = { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false };
    const auth = createClient(url, publicKey, { auth: authOptions });
    const { data: userData, error: authError } = await auth.auth.getUser(token);
    const user = userData?.user;
    if (authError) {
      const authMessage = typeof authError.message === 'string' ? authError.message.toLowerCase() : '';
      if (Number(authError.status) === 401 && authMessage.includes('invalid api key')) {
        return json(res, 503, { error: 'Vibora received your Google sign-in, but Supabase rejected SUPABASE_ANON_KEY. Set it to this project’s Publishable key (or legacy anon key) in Vercel Production, then redeploy.' });
      }
      return json(res, 401, { error: 'Your Google sign-in expired. Try again.' });
    }
    if (!user) return json(res, 401, { error: 'Your Google sign-in expired. Try again.' });
    if (!user.email_confirmed_at) return json(res, 403, { error: 'Confirm your email before opening a workspace.' });
    if (!consumeRequestRateLimit(`oauth-onboard:${user.id}`, 5, 60 * 60 * 1000)) {
      res.setHeader('Retry-After', '3600');
      return json(res, 429, { error: 'Too many workspace requests. Try again later.' });
    }

    const admin = createClient(url, serviceKey, { auth: authOptions });
    let { data: profile, error: profileError } = await admin
      .from('profiles')
      .select('id, role, display_name, workspace_name, created_at')
      .eq('id', user.id)
      .maybeSingle();
    if (profileError?.code === '42501') {
      const userClient = createClient(url, publicKey, {
        auth: authOptions,
        global: { headers: { Authorization: `Bearer ${token}` } },
      });
      const userProfileResult = await userClient
        .from('profiles')
        .select('id, role, display_name, workspace_name, created_at')
        .eq('id', user.id)
        .maybeSingle();
      if (!userProfileResult.error) {
        profile = userProfileResult.data;
        profileError = null;
      }
    }
    if (profileError) throw Object.assign(profileError, { viboraStage: 'profiles_select' });

    const hasGoogleIdentity = user.app_metadata?.provider === 'google'
      || (Array.isArray(user.app_metadata?.providers) && user.app_metadata.providers.includes('google'));

    // The auth.users trigger normally creates this row at signup. Recover safely
    // when a production project is missing that trigger: only the confirmed
    // account's immutable signup role (or the selected role for Google) is used.
    if (!profile) {
      const signupRole = parseWorkspaceRole(user.user_metadata?.role);
      const createRole = hasGoogleIdentity ? req.body.role : signupRole;
      if (!createRole || (!hasGoogleIdentity && createRole !== req.body.role)) {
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
      if (insertError && insertError.code !== '23505') throw Object.assign(insertError, { viboraStage: 'profiles_insert' });
      const refreshedProfile = await admin.from('profiles').select('id, role, display_name, workspace_name, created_at').eq('id', user.id).maybeSingle();
      if (refreshedProfile.error) throw Object.assign(refreshedProfile.error, { viboraStage: 'profiles_refresh' });
      profile = refreshedProfile.data;
      if (!profile) return json(res, 409, { error: 'Your account workspace is still being created. Please open the confirmation link again.' });
    }

    const selectedRole = parseWorkspaceRole(user.app_metadata?.vibora_workspace_role);
    if (selectedRole) {
      if (selectedRole !== profile.role) return json(res, 409, { error: 'Your account workspace needs support. Contact Vibora support.' });
      return json(res, 200, { role: selectedRole, displayName: profile.display_name || '', workspaceName: profile.workspace_name || '' });
    }

    if (!hasGoogleIdentity) {
      if (profile.role !== req.body.role) {
        return json(res, 409, { error: 'This account already belongs to a different workspace. Sign in using its account type.' });
      }
      return json(res, 200, { role: profile.role, displayName: profile.display_name || '', workspaceName: profile.workspace_name || '' });
    }

    // The signup trigger creates Google profiles with the client default. Let
    // only a freshly created Google account choose its workspace once. Returning
    // accounts keep their stored role, even if the login screen selected another.
    if (profile.role !== req.body.role) {
      const userCreatedAt = Date.parse(user.created_at || '');
      const profileCreatedAt = Date.parse(profile.created_at || '');
      const freshGoogleSignup = !selectedRole
        && user.app_metadata?.provider === 'google'
        && Number.isFinite(userCreatedAt)
        && Number.isFinite(profileCreatedAt)
        && Math.abs(userCreatedAt - profileCreatedAt) <= 2 * 60 * 1000
        && Date.now() - userCreatedAt <= 10 * 60 * 1000;
      if (freshGoogleSignup) {
        const { error: profileUpdateError } = await admin
          .from('profiles')
          .update({ role: req.body.role })
          .eq('id', user.id);
        if (profileUpdateError) throw Object.assign(profileUpdateError, { viboraStage: 'profiles_update' });
        profile.role = req.body.role;
      }
    }

    // Remember the workspace so the next Google sign-in always uses this role.
    const requestedRole = profile.role;
    const { error: metadataError } = await admin.auth.admin.updateUserById(user.id, {
      app_metadata: { ...user.app_metadata, vibora_workspace_role: requestedRole },
    });
    if (metadataError) {
      console.warn('OAuth workspace metadata cache skipped.', { status: Number(metadataError.status) || undefined });
    }
    return json(res, 200, { role: requestedRole, displayName: profile.display_name || '', workspaceName: profile.workspace_name || '' });
  } catch (error) {
    const code = typeof error?.code === 'string' ? error.code : '';
    const status = Number.isFinite(Number(error?.status)) ? Number(error.status) : 0;
    const message = typeof error?.message === 'string' ? error.message.toLowerCase() : '';
    const failure = status === 401 || message.includes('invalid api key')
      ? 'invalid_api_key'
      : code === '42501'
        ? 'database_permission_denied'
        : code === '42P01' || code === 'PGRST205'
          ? 'profiles_table_missing'
          : 'workspace_setup_failed';
    // Do not log the bearer token, email, user ID, or raw upstream error.
    console.error('OAuth workspace setup failed.', { failure, stage: error?.viboraStage || undefined, code: code || undefined, status: status || undefined });
    const errorMessage = failure === 'invalid_api_key'
      ? 'Vibora received your Google sign-in, but Supabase rejected a server API key. In Vercel Production, set SUPABASE_SECRET_KEY to the Supabase Secret key for this same project (or use its service_role key), then redeploy.'
      : failure === 'database_permission_denied'
        ? 'Google sign-in reached Vibora, but Supabase denied profile access. Check that the current schema grants server access to public.profiles.'
        : failure === 'profiles_table_missing'
          ? 'Google sign-in reached Vibora, but the profiles table is missing. Apply supabase/schema.sql to this Supabase project.'
          : 'Google sign-in reached Vibora, but account setup failed. Check Vercel Runtime Logs for oauth-onboard and confirm the Supabase server keys match this project.';
    return json(res, 503, { error: errorMessage });
  }
}
