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
    } else {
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
    }

    // This server-only function locks the project, removes its derived freelancer
    // work copy, and preserves payment audit rows atomically.
    const { data: removal, error: removalError } = await admin.rpc('vibora_remove_project', {
      p_project_id: projectId,
      p_permanent: permanent,
    });
    if (removalError && !['42883', 'PGRST202', '42501'].includes(removalError.code)) {
      throw Object.assign(removalError, { viboraStage: 'database_remove' });
    }
    if (!removalError) {
      if (removal === 'not_found') return json(res, 404, { error: 'Project not found or already deleted.' });
      if (permanent && removal === 'retained_payment_history') {
        console.info(JSON.stringify({ event: 'admin.project_retained_for_payment_history', projectId, at: new Date().toISOString() }));
        return json(res, 200, {
          deleted: true,
          retainedForPayments: true,
          projectId,
          message: 'The project is removed from live workspaces. Its payment audit record is preserved in the payments ledger.',
        });
      }
      if (removal === 'inactive_project_required') {
        return json(res, 409, { error: 'Only open, awaiting, or already cancelled projects can be removed by a client.' });
      }
      if (permanent && removal !== 'deleted') throw Object.assign(new Error('Unexpected project removal result.'), { viboraStage: 'database_remove' });
      if (!permanent && removal !== 'archived') throw Object.assign(new Error('Unexpected project removal result.'), { viboraStage: 'database_remove' });

      if (permanent) {
        console.info(JSON.stringify({ event: 'admin.project_permanently_deleted', projectId, at: new Date().toISOString() }));
        return json(res, 200, { deleted: true, permanent: true, projectId });
      }
      console.info(JSON.stringify({ event: 'project.client_removed', projectId, at: new Date().toISOString() }));
      return json(res, 200, { deleted: true, archivedForAdmin: true, projectId });
    }

    // Fallback if vibora_remove_project RPC has not been installed yet.
    if (permanent) {
      await admin.from('freelancer_work').delete().eq('source_project_id', projectId);
      const { error: deleteError } = await admin.from('projects').delete().eq('id', projectId);
      if (!deleteError) {
        return json(res, 200, { deleted: true, permanent: true, projectId });
      }
      if (deleteError.code === '23503') {
        const { error: cancelErr } = await admin.from('projects').update({ status: 'cancelled', updated_at: new Date().toISOString() }).eq('id', projectId);
        if (!cancelErr) {
          return json(res, 200, {
            deleted: true,
            retainedForPayments: true,
            projectId,
            message: 'The project is removed from live workspaces. Its payment audit record is preserved in the payments ledger.',
          });
        }
      }
      throw Object.assign(deleteError, { viboraStage: 'database_remove' });
    }

    const { error: archiveError } = await admin
      .from('projects')
      .update({ status: 'cancelled', updated_at: new Date().toISOString() })
      .eq('id', projectId)
      .eq('client_id', user.id);
    if (!archiveError) {
      return json(res, 200, { deleted: true, archivedForAdmin: true, projectId });
    }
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
    }
    throw Object.assign(archiveError, { viboraStage: 'database_remove' });
  } catch (error) {
    const code = String(error?.code || 'unknown');
    const stage = String(error?.viboraStage || 'unknown');
    console.error(JSON.stringify({ event: 'project.delete_failed', code, stage }));
    if (code === '42883' || code === 'PGRST202') {
      return json(res, 503, { error: 'Project removal database function is missing. Run supabase/project-delete-repair.sql in Supabase SQL Editor.' });
    }
    if (code === '42501') {
      return json(res, 503, { error: 'Project removal is blocked by database permissions. Run supabase/project-delete-repair.sql in Supabase SQL Editor.' });
    }
    return json(res, 503, { error: 'Project could not be removed right now. Please try again.' });
  }
}
