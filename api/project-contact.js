import { createClient } from '@supabase/supabase-js';
import { consumeRequestRateLimit, extractBearerToken, getClientAddress, getSupabaseSecretKey } from '../backend/api/security-policy.js';

const validUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function json(res, status, payload) {
  return res.status(status).json(payload);
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return json(res, 405, { error: 'Method not allowed.' });
  }
  const address = getClientAddress(req.headers);
  if (!consumeRequestRateLimit(`project-contact:${address}`, 20)) {
    res.setHeader('Retry-After', '60');
    return json(res, 429, { error: 'Too many contact requests. Wait a minute and try again.' });
  }

  const projectId = typeof req.query?.projectId === 'string' ? req.query.projectId : '';
  const token = extractBearerToken(req.headers.authorization);
  if (!validUuid.test(projectId) || !token) return json(res, 401, { error: 'Sign in as an approved freelancer to view client contact options.' });

  const url = process.env.SUPABASE_URL;
  const secret = getSupabaseSecretKey();
  if (!url || !secret) return json(res, 503, { error: 'Client contact is temporarily unavailable.' });

  try {
    const admin = createClient(url, secret, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
    const { data: authData, error: authError } = await admin.auth.getUser(token);
    const freelancer = authData?.user;
    if (authError || !freelancer?.email_confirmed_at || freelancer.app_metadata?.vibora_account_status !== 'Active') {
      return json(res, 403, { error: 'Only approved freelancers can view client contact options.' });
    }
    const { data: profile, error: profileError } = await admin.from('profiles').select('role').eq('id', freelancer.id).maybeSingle();
    if (profileError || profile?.role !== 'freelancer') return json(res, 403, { error: 'Only approved freelancers can view client contact options.' });

    const { data: project, error: projectError } = await admin.from('projects')
      .select('id, client_id, title, status').eq('id', projectId).maybeSingle();
    if (projectError) throw projectError;
    if (!project || !['open', 'awaiting_freelancer', 'in_progress'].includes(project.status)) return json(res, 404, { error: 'This project is no longer open for contact.' });
    if (project.status === 'awaiting_freelancer') {
      const { data: invitation, error: invitationError } = await admin.from('proposals')
        .select('id').eq('project_id', project.id).eq('freelancer_id', freelancer.id).eq('status', 'client_selected').maybeSingle();
      if (invitationError) throw invitationError;
      if (!invitation) return json(res, 403, { error: 'Only the invited freelancer can contact this client right now.' });
    }
    if (project.status === 'in_progress') {
      const { data: acceptedProject, error: acceptedError } = await admin.from('proposals')
        .select('id').eq('project_id', project.id).eq('freelancer_id', freelancer.id).eq('status', 'accepted').maybeSingle();
      if (acceptedError) throw acceptedError;
      if (!acceptedProject) return json(res, 403, { error: 'Only the freelancer selected for this active project can view client contact options.' });
    }

    const { data: clientData, error: clientError } = await admin.auth.admin.getUserById(project.client_id);
    if (clientError) throw clientError;
    const metadata = clientData?.user?.user_metadata || {};
    const rawNumber = metadata.whatsapp_public === true ? String(metadata.whatsapp_number || '').replace(/\D/g, '').slice(0, 15) : '';
    if (!/^\d{8,15}$/.test(rawNumber)) return json(res, 200, { contactAvailable: false });

    const name = String(metadata.display_name || metadata.full_name || metadata.name || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 72) || 'the client';
    return json(res, 200, { contactAvailable: true, whatsappNumber: rawNumber, clientName: name, projectTitle: String(project.title || '').slice(0, 120) });
  } catch (error) {
    const details = { event: 'project.client_contact_failed' };
    if (typeof error?.code === 'string' && /^[A-Z0-9_-]{1,32}$/i.test(error.code)) details.code = error.code;
    console.error(JSON.stringify(details));
    return json(res, 503, { error: 'Client contact is temporarily unavailable.' });
  }
}
