import { createClient } from '@supabase/supabase-js';
import {
  consumeRequestRateLimit,
  extractBearerToken,
  getClientAddress,
  getSupabaseSecretKey,
  isConfiguredMasterAdmin,
  requestBodyIsWithinLimit,
} from './security-policy.js';

const authOptions = { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } };
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const json = (res, status, body) => res.status(status).json(body);

async function safeDeleteChild(admin, table, projectId) {
  try {
    const { error } = await admin.from(table).delete().eq('project_id', projectId);
    if (error && !['42P01', 'PGRST205', '42501'].includes(error.code)) {
      return error;
    }
  } catch { /* ignore optional tables */ }
  return null;
}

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
  const permanent = req.body?.permanent === true;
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

    const { data: project, error: projectError } = await admin
      .from('projects')
      .select('id, client_id, status')
      .eq('id', projectId)
      .maybeSingle();
    if (projectError) throw Object.assign(projectError, { viboraStage: 'project_lookup' });
    if (!project) {
      return json(res, 404, { error: 'Project not found or already deleted.' });
    }

    if (permanent) {
      const ownerEmail = String(process.env.MASTER_ADMIN_EMAIL || '').trim().toLowerCase();
      if (!isConfiguredMasterAdmin(user, ownerEmail)) {
        return json(res, 403, { error: 'Master admin access required for permanent project deletion.' });
      }
      for (const table of ['project_messages', 'proposals', 'project_milestones', 'project_reviews', 'project_reports']) {
        await safeDeleteChild(admin, table, projectId);
      }
      const { error: deleteError } = await admin.from('projects').delete().eq('id', projectId);
      if (deleteError) {
        if (deleteError.code === '42501') {
          return json(res, 503, { error: 'Admin project deletion permission is missing in Supabase. Run supabase/marketplace-project-delete.sql in SQL Editor.' });
        }
        if (deleteError.code === '23503') {
          return json(res, 409, { error: 'This project has recorded payment transactions and cannot be hard-deleted from the ledger.' });
        }
        throw Object.assign(deleteError, { viboraStage: 'admin_delete' });
      }
      console.info(JSON.stringify({ event: 'admin.project_permanently_deleted', projectId, at: new Date().toISOString() }));
      return json(res, 200, { deleted: true, permanent: true, projectId });
    }

    const { data: profile, error: profileError } = await admin
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .maybeSingle();
    if (profileError) throw Object.assign(profileError, { viboraStage: 'profile_lookup' });
    if (profile?.role !== 'client' || project.client_id !== user.id) {
      return json(res, 403, { error: 'Only the client who posted this project can remove it.' });
    }
    if (!['open', 'cancelled', 'awaiting_freelancer'].includes(project.status)) {
      return json(res, 409, { error: 'Active or completed projects cannot be deleted.' });
    }

    // Soft-delete so the project disappears from the client/public site while staying visible in /admin.
    const { error: archiveError } = await admin
      .from('projects')
      .update({ status: 'cancelled', updated_at: new Date().toISOString() })
      .eq('id', projectId)
      .eq('client_id', user.id);

    if (!archiveError) {
      console.info(JSON.stringify({ event: 'project.client_removed', projectId, at: new Date().toISOString() }));
      return json(res, 200, { deleted: true, archivedForAdmin: true, projectId });
    }

    // Fallback: if service_role lacks UPDATE grant on projects (42501), try client DELETE with the user's JWT
    // (works immediately when authenticated DELETE grant from marketplace-project-delete.sql is active).
    if (archiveError.code === '42501' && publicKey) {
      const userClient = createClient(url, publicKey, {
        auth: authOptions.auth,
        global: { headers: { Authorization: `Bearer ${token}` } },
      });
      const { data: deletedRows, error: userDeleteError } = await userClient
        .from('projects')
        .delete()
        .eq('id', projectId)
        .eq('client_id', user.id)
        .select('id');
      if (!userDeleteError && deletedRows?.length) {
        return json(res, 200, { deleted: true, archivedForAdmin: false, projectId });
      }
      return json(res, 503, { error: 'Project delete permission is missing in Supabase. Run supabase/marketplace-project-delete.sql in SQL Editor.' });
    }

    throw Object.assign(archiveError, { viboraStage: 'client_archive' });
  } catch (error) {
    const code = String(error?.code || 'unknown');
    const stage = String(error?.viboraStage || 'unknown');
    console.error(JSON.stringify({ event: 'project.delete_failed', code, stage }));
    return json(res, 503, { error: `Project could not be removed (${stage}: ${code}). Run supabase/marketplace-project-delete.sql in Supabase SQL Editor.` });
  }
}
