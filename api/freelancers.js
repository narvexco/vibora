import { createClient } from '@supabase/supabase-js';
import { consumeRequestRateLimit, extractBearerToken, getClientAddress, getSupabaseSecretKey, isApprovedPublicFreelancer } from '../backend/api/security-policy.js';

const cleanText = (value, limit = 180) => (typeof value === 'string'
  ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, limit)
  : '');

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
  if (!consumeRequestRateLimit(`public-freelancers:${address}`, 30)) {
    res.setHeader('Retry-After', '60');
    return json(res, 429, { error: 'Too many directory requests. Wait a minute and try again.' });
  }

  const url = process.env.SUPABASE_URL;
  const serviceKey = getSupabaseSecretKey();
  if (!url || !serviceKey) return json(res, 503, { error: 'Talent directory is not configured.' });

  let stage = 'supabase_client';
  try {
    const admin = createClient(url, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });
    // Contact details are returned only to a verified, signed-in client account.
    // Anonymous visitors can still browse the same public profile directory.
    let requestingClient = false;
    const bearer = extractBearerToken(req.headers.authorization);
    if (bearer) {
      const { data: authData } = await admin.auth.getUser(bearer);
      if (authData?.user?.id) {
        const { data: callerProfile } = await admin.from('profiles').select('role').eq('id', authData.user.id).maybeSingle();
        requestingClient = callerProfile?.role === 'client' && Boolean(authData.user.email_confirmed_at);
      }
    }
    stage = 'profiles_query';
    const { data: profileRows, error: profilesError } = await admin
      .from('profiles')
      .select('id, role, display_name, workspace_name')
      .eq('role', 'freelancer')
      .limit(500);
    if (profilesError) throw profilesError;

    stage = 'auth_users_query';
    const { data: users, error: usersError } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    if (usersError) throw usersError;
    const usersById = new Map((users?.users || []).map((user) => [user.id, user]));
    const { data: ratingRows, error: ratingsError } = await admin.rpc('vibora_public_freelancer_ratings');
    const ratingsUnavailable = ratingsError && ['PGRST202', '42883'].includes(ratingsError.code);
    if (ratingsError && !ratingsUnavailable) throw ratingsError;
    const ratingsById = new Map((ratingsUnavailable ? [] : (ratingRows || [])).map((rating) => [rating.freelancer_id, rating]));
    stage = 'public_work_query';
    const { data: workRows, error: workError } = await admin
      .from('freelancer_work')
      .select('freelancer_id, title, description, status')
      .eq('is_public', true)
      .order('created_at', { ascending: false })
      .limit(300);
    const workspaceSchemaMissing = workError && ['42P01', '42703', 'PGRST204', 'PGRST205'].includes(workError.code);
    if (workError && !workspaceSchemaMissing) throw workError;
    const showcaseByOwner = new Map();
    for (const item of workspaceSchemaMissing ? [] : (workRows || [])) {
      const list = showcaseByOwner.get(item.freelancer_id) || [];
      if (list.length < 6) list.push({ title: cleanText(item.title, 120), description: cleanText(item.description, 300), status: item.status === 'completed' ? 'Completed' : 'In progress' });
      showcaseByOwner.set(item.freelancer_id, list);
    }

    const people = (profileRows || []).flatMap((profile) => {
      const user = usersById.get(profile.id);
      if (!isApprovedPublicFreelancer(profile, user)) return [];
      const metadata = user.user_metadata || {};
      const publicWhatsapp = String(metadata.whatsapp_number || '').replace(/\D/g, '').slice(0, 15);
      // A profile is discoverable only after the freelancer supplies a number and opts in to client contact.
      if (metadata.whatsapp_public !== true || !/^\d{8,15}$/.test(publicWhatsapp)) return [];
      const name = cleanText(profile.display_name || metadata.display_name || metadata.full_name || metadata.name, 72) || 'Independent freelancer';
      const studio = cleanText(profile.workspace_name || metadata.workspace_name, 80) || 'Independent studio';
      const focus = cleanText(metadata.primary_skill || metadata.discipline, 90) || 'Independent freelancer';
      const about = cleanText(metadata.public_bio || metadata.bio, 280) || 'This freelancer is completing their public introduction.';
      const rawSkills = Array.isArray(metadata.skills) ? metadata.skills : String(metadata.skills || '').split(',');
      const skills = rawSkills.map((skill) => cleanText(skill, 40)).filter(Boolean).slice(0, 12);
      const work = showcaseByOwner.get(profile.id) || [];
      const rating = ratingsById.get(profile.id);
      const initials = name.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase();
      const whatsappNumber = requestingClient && metadata.whatsapp_public === true
        ? String(metadata.whatsapp_number || '').replace(/\D/g, '').slice(0, 15)
        : '';
      const safeWhatsappNumber = /^\d{8,15}$/.test(whatsappNumber) ? whatsappNumber : '';
      return [{ id: profile.id, name, studio, focus, about, skills, initials: initials || 'F', work,
        ...(safeWhatsappNumber ? { whatsappNumber: safeWhatsappNumber } : {}),
        rating: rating ? Number(rating.average_rating) : null, reviewCount: rating ? Number(rating.review_count) : 0 }];
    }).slice(0, 100);

    return json(res, 200, { people });
  } catch (error) {
    const details = { event: 'public.freelancer_directory_failed', stage };
    if (Number.isInteger(error?.status)) details.status = error.status;
    if (typeof error?.code === 'string' && /^[A-Z0-9_-]{1,32}$/i.test(error.code)) details.code = error.code;
    if (typeof error?.name === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(error.name)) details.errorType = error.name;
    console.error(JSON.stringify(details));
    return json(res, 503, { error: 'Talent directory is temporarily unavailable.' });
  }
}
