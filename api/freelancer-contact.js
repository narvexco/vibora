import { createClient } from '@supabase/supabase-js';
import { consumeRequestRateLimit, extractBearerToken, getClientAddress, getSupabaseSecretKey, isApprovedPublicFreelancer } from '../backend/api/security-policy.js';

const validUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const json = (res, status, payload) => res.status(status).json(payload);

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return json(res, 405, { error: 'Method not allowed.' });
  }
  const address = getClientAddress(req.headers);
  if (!consumeRequestRateLimit(`freelancer-contact:${address}`, 20)) {
    res.setHeader('Retry-After', '60');
    return json(res, 429, { error: 'Too many contact requests. Wait a minute and try again.' });
  }

  const projectId = typeof req.query?.projectId === 'string' ? req.query.projectId : '';
  const freelancerId = typeof req.query?.freelancerId === 'string' ? req.query.freelancerId : '';
  const token = extractBearerToken(req.headers.authorization);
  if (!validUuid.test(projectId) || !validUuid.test(freelancerId) || !token) {
    return json(res, 401, { error: 'Sign in to contact a freelancer about an accepted proposal.' });
  }

  const url = process.env.SUPABASE_URL;
  const secret = getSupabaseSecretKey();
  if (!url || !secret) return json(res, 503, { error: 'Freelancer contact is temporarily unavailable.' });

  try {
    const admin = createClient(url, secret, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
    const { data: authData, error: authError } = await admin.auth.getUser(token);
    const client = authData?.user;
    if (authError || !client?.email_confirmed_at) return json(res, 403, { error: 'Confirm your email and sign in to contact a freelancer.' });
    const { data: clientProfile, error: clientProfileError } = await admin.from('profiles').select('role').eq('id', client.id).maybeSingle();
    if (clientProfileError || clientProfile?.role !== 'client') return json(res, 403, { error: 'Only the client who owns this project can contact its freelancer.' });

    const { data: project, error: projectError } = await admin.from('projects')
      .select('id, client_id, status').eq('id', projectId).maybeSingle();
    if (projectError) throw projectError;
    if (!project || project.client_id !== client.id) return json(res, 404, { error: 'Project not found.' });

    const { data: proposal, error: proposalError } = await admin.from('proposals')
      .select('id, status').eq('project_id', project.id).eq('freelancer_id', freelancerId).maybeSingle();
    if (proposalError) throw proposalError;
    const selectedForContact = proposal?.status === 'client_selected' && project.status === 'awaiting_freelancer';
    const mutuallyAccepted = proposal?.status === 'accepted' && project.status === 'in_progress';
    if (!selectedForContact && !mutuallyAccepted) {
      return json(res, 403, { error: 'Accept this freelancer’s proposal first to unlock WhatsApp contact.' });
    }

    const { data: freelancerProfile, error: freelancerProfileError } = await admin.from('profiles')
      .select('id, role, display_name').eq('id', freelancerId).maybeSingle();
    if (freelancerProfileError) throw freelancerProfileError;
    const { data: freelancerData, error: freelancerError } = await admin.auth.admin.getUserById(freelancerId);
    if (freelancerError) throw freelancerError;
    const freelancer = freelancerData?.user;
    if (!isApprovedPublicFreelancer(freelancerProfile, freelancer)) return json(res, 403, { error: 'This freelancer is not currently available for contact.' });
    const metadata = freelancer.user_metadata || {};
    const whatsappNumber = metadata.whatsapp_public === true
      ? String(metadata.whatsapp_number || '').replace(/\D/g, '').slice(0, 15)
      : '';
    if (!/^\d{8,15}$/.test(whatsappNumber)) return json(res, 200, { contactAvailable: false });

    const name = String(freelancerProfile.display_name || metadata.display_name || metadata.full_name || metadata.name || 'Freelancer')
      .replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 72);
    return json(res, 200, { contactAvailable: true, whatsappNumber, freelancerName: name || 'Freelancer' });
  } catch (error) {
    const details = { event: 'project.freelancer_contact_failed' };
    if (typeof error?.code === 'string' && /^[A-Z0-9_-]{1,32}$/i.test(error.code)) details.code = error.code;
    console.error(JSON.stringify(details));
    return json(res, 503, { error: 'Freelancer contact is temporarily unavailable.' });
  }
}
