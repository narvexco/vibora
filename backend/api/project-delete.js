import { createClient } from '@supabase/supabase-js';
import {
  consumeRequestRateLimit,
  extractBearerToken,
  getClientAddress,
  getSupabaseSecretKey,
  requestBodyIsWithinLimit,
} from './security-policy.js';

const authOptions = { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } };
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const json = (res, status, body) => res.status(status).json(body);

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (!['POST', 'DELETE'].includes(req.method)) {
    res.setHeader('Allow', 'POST, DELETE');
    return json(res, 405, { error: 'Method not allowed.' });
  }
  if (!consumeRequestRateLimit(`project-delete:${getClientAddress(req.headers)}`, 20)) {
    res.setHeader('Retry-After', '60');
    return json(res, 429, { error: 'Too many delete requests. Wait a minute and try again.' });
  }
  if (!String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')
    || !requestBodyIsWithinLimit(req.headers['content-length'], req.body, 512)) {
    return json(res, 400, { error: 'Invalid project deletion request.' });
  }

  const projectId = typeof req.body?.projectId === 'string' ? req.body.projectId.trim() : '';
  if (!uuidPattern.test(projectId)) {
    return json(res, 400, { error: 'Choose a valid project to delete.' });
  }

  const url = String(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim().replace(/\/$/, '');
  const publicKey = String(
    process.env.SUPABASE_ANON_KEY
      || process.env.SUPABASE_PUBLISHABLE_KEY
      || process.env.VITE_SUPABASE_ANON_KEY
      || process.env.VITE_SUPABASE_PUBLISHABLE_KEY
      || '',
  ).trim();
  const secretKey = getSupabaseSecretKey();
  if (!url || !secretKey) {
    return json(res, 503, { error: 'Project deletion service is not configured.' });
  }

  const token = extractBearerToken(req.headers.authorization);
  if (!token) return json(res, 401, { error: 'Sign in required.' });

  try {
    const admin = createClient(url, secretKey, authOptions);
    let userData;
    let authError;
    if (publicKey) {
      const publicClient = createClient(url, publicKey, authOptions);
      ({ data: userData, error: authError } = await publicClient.auth.getUser(token));
    }
    const isInvalidApiKey = Number(authError?.status) === 401
      && String(authError?.message || '').toLowerCase().includes('invalid api key');
    if (!publicKey || isInvalidApiKey) {
      ({ data: userData, error: authError } = await admin.auth.getUser(token));
    }

    const user = userData?.user;
    if (authError || !user) {
      return json(res, 401, { error: 'Your sign-in has expired. Sign in again.' });
    }

    const { data: profile, error: profileError } = await admin
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .maybeSingle();
    if (profileError) throw profileError;
    if (profile?.role !== 'client') {
      return json(res, 403, { error: 'Only the client who posted this project can delete it.' });
    }

    const { data: project, error: projectError } = await admin
      .from('projects')
      .select('id, client_id, status')
      .eq('id', projectId)
      .maybeSingle();
    if (projectError) throw projectError;
    if (!project) {
      return json(res, 404, { error: 'Project not found or already deleted.' });
    }
    if (project.client_id !== user.id) {
      return json(res, 403, { error: 'You can only delete your own projects.' });
    }
    if (!['open', 'cancelled', 'awaiting_freelancer'].includes(project.status)) {
      return json(res, 409, { error: 'Active or completed projects cannot be deleted.' });
    }

    // Clean up child rows safely in case cascade constraints are missing on any table.
    await admin.from('project_messages').delete().eq('project_id', projectId);
    await admin.from('proposals').delete().eq('project_id', projectId);

    const { error: deleteError } = await admin
      .from('projects')
      .delete()
      .eq('id', projectId)
      .eq('client_id', user.id);
    if (deleteError) throw deleteError;

    console.info(JSON.stringify({ event: 'project.deleted', projectId, at: new Date().toISOString() }));
    return json(res, 200, { deleted: true, projectId });
  } catch (error) {
    console.error(JSON.stringify({ event: 'project.delete_failed', code: error?.code || 'unknown' }));
    return json(res, 503, { error: 'Project could not be deleted right now. Please try again.' });
  }
}
