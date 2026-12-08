import { createClient } from '@supabase/supabase-js';
import { consumeRequestRateLimit, getClientAddress, isApprovedPublicFreelancer } from './security-policy.js';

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
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return json(res, 503, { error: 'Talent directory is not configured.' });

  try {
    const admin = createClient(url, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });
    const { data: profileRows, error: profilesError } = await admin
      .from('profiles')
      .select('id, role, display_name, workspace_name')
      .eq('role', 'freelancer')
      .limit(500);
    if (profilesError) throw profilesError;

    const { data: users, error: usersError } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    if (usersError) throw usersError;
    const usersById = new Map((users?.users || []).map((user) => [user.id, user]));

    const people = (profileRows || []).flatMap((profile) => {
      const user = usersById.get(profile.id);
      if (!isApprovedPublicFreelancer(profile, user)) return [];
      const metadata = user.user_metadata || {};
      const name = cleanText(profile.display_name || metadata.display_name, 72) || 'Independent freelancer';
      const studio = cleanText(profile.workspace_name || metadata.workspace_name, 80) || 'Independent studio';
      const focus = cleanText(metadata.primary_skill || metadata.discipline, 90) || 'Independent freelancer';
      const about = cleanText(metadata.public_bio || metadata.bio, 280);
      const initials = name.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase();
      return [{ name, studio, focus, about, initials: initials || 'F' }];
    }).slice(0, 100);

    return json(res, 200, { people });
  } catch {
    console.error('Public freelancer directory is unavailable.');
    return json(res, 503, { error: 'Talent directory is temporarily unavailable.' });
  }
}
