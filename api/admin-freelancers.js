import { createClient } from '@supabase/supabase-js';

const authOptions = {
  auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
};

const accountStatuses = new Set(['Active', 'Review', 'Paused', 'Frozen', 'Removed']);
const plans = {
  starter: 'Starter · Trial',
  pro: 'Pro · ₹799/mo',
  studio: 'Studio · ₹1,499/mo',
};

function json(res, status, payload) {
  return res.status(status).json(payload);
}

async function getAuthorizedClients(req) {
  const url = process.env.SUPABASE_URL;
  const publicKey = process.env.SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const ownerEmail = process.env.MASTER_ADMIN_EMAIL?.trim().toLowerCase();
  if (!url || !publicKey || !serviceKey || !ownerEmail) {
    const missing = [
      ['SUPABASE_URL', url],
      ['SUPABASE_ANON_KEY', publicKey],
      ['SUPABASE_SERVICE_ROLE_KEY', serviceKey],
      ['MASTER_ADMIN_EMAIL', ownerEmail],
    ].filter(([, value]) => !value).map(([name]) => name);
    return { error: { status: 503, message: `Admin service is missing ${missing.join(', ')} in Vercel Production.` } };
  }

  const token = req.headers.authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return { error: { status: 401, message: 'Sign in required.' } };

  const publicClient = createClient(url, publicKey, authOptions);
  const { data, error } = await publicClient.auth.getUser(token);
  const user = data?.user;
  if (error || !user) return { error: { status: 401, message: 'Your sign-in has expired. Sign in again.' } };
  if (user.email?.trim().toLowerCase() !== ownerEmail || user.app_metadata?.role !== 'master_admin') {
    return { error: { status: 403, message: 'Master admin access required.' } };
  }

  return {
    admin: createClient(url, serviceKey, authOptions),
    owner: user,
  };
}

function normalizeStatus(value) {
  return accountStatuses.has(value) ? value : 'Active';
}

function safePhoto(value) {
  return typeof value === 'string' && /^https:\/\/[^\s"'<>]+$/i.test(value) ? value : '';
}

async function listFreelancers(admin) {
  const { data: profileRows, error: profileError } = await admin
    .from('profiles')
    .select('id, role, display_name, workspace_name, created_at')
    .eq('role', 'freelancer')
    .order('created_at', { ascending: false })
    .limit(1000);
  if (profileError) throw profileError;

  const { data: userPage, error: usersError } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (usersError) throw usersError;
  const usersById = new Map((userPage?.users || []).map((user) => [user.id, user]));

  const accounts = (profileRows || []).flatMap((profile) => {
    const user = usersById.get(profile.id);
    if (!user) return [];
    const metadata = user.user_metadata || {};
    const appMetadata = user.app_metadata || {};
    const email = user.email || '';
    const name = profile.display_name || metadata.display_name || metadata.full_name || email.split('@')[0] || 'Freelancer';
    const workspace = profile.workspace_name || metadata.workspace_name || `${name}'s Studio`;
    const initials = name.trim().split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase() || 'F';
    const createdAt = profile.created_at || user.created_at;
    const joined = createdAt
      ? new Date(createdAt).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })
      : '—';
    const planKey = Object.hasOwn(plans, appMetadata.vibora_plan) ? appMetadata.vibora_plan : 'starter';

    return [{
      id: user.id,
      name,
      studio: workspace,
      email,
      focus: metadata.primary_skill || metadata.discipline || 'Independent freelancer',
      photo: safePhoto(metadata.avatar_url || metadata.picture || metadata.photo_url),
      avatar: initials,
      tone: 'rose',
      projects: null,
      joined,
      status: normalizeStatus(appMetadata.vibora_account_status),
      verified: false,
      emailVerified: Boolean(user.email_confirmed_at),
      rating: null,
      earned: null,
      monthly: null,
      planKey,
      plan: plans[planKey],
      complaints: [],
      source: 'supabase',
    }];
  });

  return accounts;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET' && req.method !== 'PATCH') {
    res.setHeader('Allow', 'GET, PATCH');
    return json(res, 405, { error: 'Method not allowed.' });
  }

  try {
    const access = await getAuthorizedClients(req);
    if (access.error) return json(res, access.error.status, { error: access.error.message });
    const { admin } = access;

    if (req.method === 'GET') {
      const accounts = await listFreelancers(admin);
      return json(res, 200, { accounts, source: 'supabase' });
    }

    const { id, action, plan } = req.body || {};
    if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) {
      return json(res, 400, { error: 'Choose a valid freelancer account.' });
    }
    const { data: profile, error: profileError } = await admin
      .from('profiles')
      .select('id, role')
      .eq('id', id)
      .maybeSingle();
    if (profileError) throw profileError;
    if (!profile || profile.role !== 'freelancer') return json(res, 404, { error: 'Freelancer account not found.' });

    const { data: targetResult, error: userError } = await admin.auth.admin.getUserById(id);
    if (userError || !targetResult?.user) return json(res, 404, { error: 'Freelancer account not found.' });
    const target = targetResult.user;
    if (action === 'delete') {
      const { error: deleteError } = await admin.auth.admin.deleteUser(id);
      if (deleteError) throw deleteError;
      return json(res, 200, { account: { id, deleted: true } });
    }
    const nextMetadata = { ...(target.app_metadata || {}) };
    const update = { app_metadata: nextMetadata };

    if (action === 'approve' || action === 'reactivate') {
      nextMetadata.vibora_account_status = 'Active';
      update.ban_duration = 'none';
    } else if (action === 'pause') {
      nextMetadata.vibora_account_status = 'Paused';
      update.ban_duration = '720h';
    } else if (action === 'freeze') {
      nextMetadata.vibora_account_status = 'Frozen';
      update.ban_duration = '876000h';
    } else if (action === 'remove') {
      nextMetadata.vibora_account_status = 'Removed';
      update.ban_duration = '876000h';
    } else if (action === 'set_plan' && Object.hasOwn(plans, plan)) {
      nextMetadata.vibora_plan = plan;
    } else {
      return json(res, 400, { error: 'Choose a supported account action.' });
    }

    const { error: updateError } = await admin.auth.admin.updateUserById(id, update);
    if (updateError) throw updateError;
    return json(res, 200, {
      account: {
        id,
        status: normalizeStatus(nextMetadata.vibora_account_status),
        planKey: Object.hasOwn(plans, nextMetadata.vibora_plan) ? nextMetadata.vibora_plan : 'starter',
        plan: plans[nextMetadata.vibora_plan] || plans.starter,
      },
    });
  } catch (error) {
    console.error('Master admin freelancer service failed.');
    return json(res, 503, { error: 'Freelancer account service is temporarily unavailable.' });
  }
}
