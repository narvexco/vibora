import { createClient } from '@supabase/supabase-js';
import { consumeRequestRateLimit, extractBearerToken, getClientAddress, getSupabaseSecretKey, isConfiguredMasterAdmin, parseFreelancerMutation, requestBodyIsWithinLimit } from '../backend/api/security-policy.js';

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
  const publicKey = process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY;
  const serviceKey = getSupabaseSecretKey();
  const ownerEmail = process.env.MASTER_ADMIN_EMAIL?.trim().toLowerCase();
  if (!url || !publicKey || !serviceKey || !ownerEmail) {
    const missing = [
      ['SUPABASE_URL', url],
      ['SUPABASE_ANON_KEY or SUPABASE_PUBLISHABLE_KEY', publicKey],
      ['SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY', serviceKey],
      ['MASTER_ADMIN_EMAIL', ownerEmail],
    ].filter(([, value]) => !value).map(([name]) => name);
    return { error: { status: 503, message: `Admin service is missing ${missing.join(', ')} in Vercel Production.` } };
  }

  const token = extractBearerToken(req.headers.authorization);
  if (!token) return { error: { status: 401, message: 'Sign in required.' } };

  const publicClient = createClient(url, publicKey, authOptions);
  const { data, error } = await publicClient.auth.getUser(token);
  const user = data?.user;
  if (error || !user) return { error: { status: 401, message: 'Your sign-in has expired. Sign in again.' } };
  if (!isConfiguredMasterAdmin(user, ownerEmail)) {
    console.warn(JSON.stringify({ event: 'security.admin_permission_denied', route: 'freelancers', at: new Date().toISOString() }));
    return { error: { status: 403, message: 'Master admin access required.' } };
  }
  return {
    admin: createClient(url, serviceKey, authOptions),
    owner: user,
  };
}

function normalizeStatus(value) {
  return accountStatuses.has(value) ? value : 'Review';
}

function safePhoto(value) {
  if (typeof value !== 'string' || value.length > 2048) return '';
  try {
    const url = new URL(value);
    const allowedHosts = new Set(['images.unsplash.com', 'lh3.googleusercontent.com', 'avatars.githubusercontent.com']);
    return url.protocol === 'https:' && allowedHosts.has(url.hostname.toLowerCase()) ? url.toString() : '';
  } catch {
    return '';
  }
}

async function listFreelancers(admin) {
  const [profileResult, clientCountResult] = await Promise.all([
    admin.from('profiles').select('id, role, display_name, workspace_name, created_at')
      .eq('role', 'freelancer').order('created_at', { ascending: false }).limit(1000),
    admin.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'client'),
  ]);
  const { data: profileRows, error: profileError } = profileResult;
  const { count: clientCount, error: clientCountError } = clientCountResult;
  if (profileError) throw Object.assign(profileError, { viboraStage: 'profiles_query' });
  if (clientCountError) throw Object.assign(clientCountError, { viboraStage: 'client_count_query' });

  const { data: userPage, error: usersError } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (usersError) throw Object.assign(usersError, { viboraStage: 'auth_admin_list_users' });
  const usersById = new Map((userPage?.users || []).map((user) => [user.id, user]));

  const { data: clientProfiles, error: clientProfilesError } = await admin.from('profiles')
    .select('id, display_name, workspace_name, created_at').eq('role', 'client').order('created_at', { ascending: false }).limit(1000);
  if (clientProfilesError) throw Object.assign(clientProfilesError, { viboraStage: 'client_profiles_query' });
  const [clientProjectsResult, proposalsResult] = await Promise.all([
    admin.from('projects').select('id, client_id, title, category, status, currency, budget_min, budget_max, created_at').order('created_at', { ascending: false }).limit(2000),
    admin.from('proposals').select('project_id, status, declined_by').limit(4000),
  ]);
  const optionalSchemaCodes = new Set(['42P01', '42703', 'PGRST202', 'PGRST204', 'PGRST205']);
  if (clientProjectsResult.error && !optionalSchemaCodes.has(clientProjectsResult.error.code)) throw Object.assign(clientProjectsResult.error, { viboraStage: 'client_projects_query' });
  if (proposalsResult.error && !optionalSchemaCodes.has(proposalsResult.error.code)) throw Object.assign(proposalsResult.error, { viboraStage: 'client_proposals_query' });
  const projectIds = (clientProjectsResult.data || []).filter((project) => project.status === 'cancelled').map((project) => project.id);
  const projectIdBatches = Array.from({ length: Math.ceil(projectIds.length / 100) }, (_, index) => projectIds.slice(index * 100, (index + 1) * 100));
  const paymentProjectResults = await Promise.all(projectIdBatches.map((ids) => admin
    .from('payment_transactions').select('project_id').in('project_id', ids)));
  const paymentQueryError = paymentProjectResults.find((result) => result.error)?.error;
  if (paymentQueryError && !optionalSchemaCodes.has(paymentQueryError.code)) throw Object.assign(paymentQueryError, { viboraStage: 'project_payment_history_query' });
  const paymentProjectIds = new Set(paymentProjectResults.flatMap((result) => result.data || []).map((row) => row.project_id));
  const projectsByClient = new Map();
  const clientProjectOwnerById = new Map();
  for (const project of clientProjectsResult.data || []) {
    const totals = projectsByClient.get(project.client_id) || { total: 0, open: 0, active: 0 };
    totals.total += 1;
    if (project.status === 'open') totals.open += 1;
    if (project.status === 'in_progress' || project.status === 'awaiting_freelancer') totals.active += 1;
    projectsByClient.set(project.client_id, totals);
    clientProjectOwnerById.set(project.id, project.client_id);
  }
  const proposalsByClient = new Map();
  const clientDeclinesByClient = new Map();
  for (const proposal of proposalsResult.data || []) {
    const ownerId = clientProjectOwnerById.get(proposal.project_id);
    if (!ownerId) continue;
    proposalsByClient.set(ownerId, (proposalsByClient.get(ownerId) || 0) + 1);
    if (proposal.declined_by === 'client') clientDeclinesByClient.set(ownerId, (clientDeclinesByClient.get(ownerId) || 0) + 1);
  }
  const clients = (clientProfiles || []).flatMap((profile) => {
    const user = usersById.get(profile.id);
    if (!user) return [];
    const metadata = user.user_metadata || {};
    const name = String(profile.display_name || metadata.display_name || metadata.full_name || metadata.name || user.email?.split('@')[0] || 'Client')
      .replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 72);
    const rawPhone = user.phone_confirmed_at ? user.phone : metadata.whatsapp_public === true ? metadata.whatsapp_number : '';
    const phone = String(rawPhone || '').replace(/\D/g, '').slice(0, 15);
    const projects = projectsByClient.get(profile.id) || { total: 0, open: 0, active: 0 };
    return [{
      id: profile.id,
      name,
      email: String(user.email || '').slice(0, 254),
      phone: /^\d{8,15}$/.test(phone) ? phone : '',
      joined: profile.created_at ? new Date(profile.created_at).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }) : '—',
      projects: projects.total,
      openProjects: projects.open,
      activeProjects: projects.active,
      proposals: proposalsByClient.get(profile.id) || 0,
      clientProposalDeclines: clientDeclinesByClient.get(profile.id) || 0,
    }];
  });

  // Workspace records are the source of truth for project and bookkeeping totals.
  // Empty tables correctly produce zero values; a missing table is reported as
  // setup-required instead of presenting fabricated financial data.
  const [workResult, chargeResult, ratingResult, reportResult] = await Promise.all([
    admin.from('freelancer_work').select('freelancer_id, status'),
    admin.from('freelancer_charges').select('freelancer_id, amount, status, created_at, currency'),
    admin.rpc('vibora_public_freelancer_ratings'),
    admin.from('project_reports').select('target_user_id, status'),
  ]);
  const workspaceReady = !workResult.error && !chargeResult.error;
  const ratingsReady = !ratingResult.error;
  const reportsReady = !reportResult.error;
  if (ratingResult.error && !optionalSchemaCodes.has(ratingResult.error.code)) throw Object.assign(ratingResult.error, { viboraStage: 'rating_aggregate' });
  if (reportResult.error && !optionalSchemaCodes.has(reportResult.error.code)) throw Object.assign(reportResult.error, { viboraStage: 'report_aggregate' });
  const ratingByOwner = new Map((ratingResult.error ? [] : (ratingResult.data || [])).map((item) => [item.freelancer_id, item]));
  const reportsByOwner = new Map();
  const allReportsByOwner = new Map();
  for (const report of reportResult.error ? [] : (reportResult.data || [])) {
    allReportsByOwner.set(report.target_user_id, (allReportsByOwner.get(report.target_user_id) || 0) + 1);
    const current = reportsByOwner.get(report.target_user_id) || 0;
    reportsByOwner.set(report.target_user_id, current + (report.status === 'open' || report.status === 'triaged' ? 1 : 0));
  }
  const workByOwner = new Map();
  for (const work of workResult.data || []) {
    const current = workByOwner.get(work.freelancer_id) || { active: 0, completed: 0 };
    if (work.status === 'completed') current.completed += 1;
    else current.active += 1;
    workByOwner.set(work.freelancer_id, current);
  }
  const chargeByOwner = new Map();
  for (const charge of chargeResult.data || []) {
    const current = chargeByOwner.get(charge.freelancer_id) || { earned: {}, monthly: {}, pending: {} };
    const amount = Number(charge.amount) || 0;
    const currency = ['INR', 'USD', 'EUR', 'GBP'].includes(charge.currency) ? charge.currency : 'INR';
    if (charge.status === 'paid') {
      current.earned[currency] = (current.earned[currency] || 0) + amount;
      if (charge.created_at && new Date(charge.created_at) >= new Date(new Date().getFullYear(), new Date().getMonth(), 1)) current.monthly[currency] = (current.monthly[currency] || 0) + amount;
    } else if (['sent', 'overdue'].includes(charge.status)) current.pending[currency] = (current.pending[currency] || 0) + amount;
    chargeByOwner.set(charge.freelancer_id, current);
  }
  const money = (totals) => {
    const entries = Object.entries(totals || {}).filter(([, amount]) => amount > 0);
    return entries.length ? entries.map(([currency, amount]) => new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: 0 }).format(amount)).join(' · ') : '₹0';
  };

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
    const work = workByOwner.get(user.id) || { active: 0, completed: 0 };
    const charges = chargeByOwner.get(user.id) || { earned: {}, monthly: {}, pending: {} };
    const rating = ratingByOwner.get(user.id);
    const avatarPath = String(metadata.avatar_path || '');
    const profilePhoto = new RegExp(`^${user.id}/avatar\\.(?:jpg|png|webp)$`).test(avatarPath)
      ? admin.storage.from('vibora-avatars').getPublicUrl(avatarPath).data.publicUrl
      : '';

    return [{
      id: user.id,
      name,
      studio: workspace,
      email,
      focus: metadata.primary_skill || metadata.discipline || 'Independent freelancer',
      photo: profilePhoto || safePhoto(metadata.avatar_url || metadata.picture || metadata.photo_url),
      yearsExperience: Math.max(0, Math.min(60, Number(metadata.years_experience) || 0)),
      avatar: initials,
      tone: 'rose',
      projects: workspaceReady ? work.completed : null,
      activeProjects: workspaceReady ? work.active : null,
      joined,
      status: normalizeStatus(appMetadata.vibora_account_status),
      verified: false,
      emailVerified: Boolean(user.email_confirmed_at),
      rating: ratingsReady && rating && Number(rating.review_count) ? Number(rating.average_rating).toFixed(1) : null,
      reviewCount: ratingsReady ? Number(rating?.review_count) || 0 : null,
      ratingsReady,
      complaintsCount: reportsReady ? reportsByOwner.get(user.id) || 0 : null,
      complaintsTotal: reportsReady ? allReportsByOwner.get(user.id) || 0 : null,
      reportsReady,
      earned: workspaceReady ? money(charges.earned) : null,
      monthly: workspaceReady ? money(charges.monthly) : null,
      pending: workspaceReady ? money(charges.pending) : null,
      workspaceReady,
      planKey,
      plan: plans[planKey],
      source: 'supabase',
    }];
  });

  const clientById = new Map(clients.map((client) => [client.id, client]));
  const projects = (clientProjectsResult.data || []).filter((project) => !(project.status === 'cancelled' && paymentProjectIds.has(project.id))).map((project) => {
    const owner = clientById.get(project.client_id);
    return {
      id: project.id,
      clientId: project.client_id,
      clientName: owner?.name || 'Client',
      clientEmail: owner?.email || '',
      title: String(project.title || 'Untitled project').slice(0, 120),
      category: String(project.category || 'Other'),
      status: String(project.status || 'open'),
      deletedByClient: project.status === 'cancelled',
      currency: String(project.currency || 'INR'),
      budgetMin: Number(project.budget_min) || 0,
      budgetMax: Number(project.budget_max) || 0,
      createdAt: project.created_at || '',
    };
  });

  return { accounts, clients, projects, clientCount: Number(clientCount) || 0 };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET' && req.method !== 'PATCH') {
    res.setHeader('Allow', 'GET, PATCH');
    return json(res, 405, { error: 'Method not allowed.' });
  }
  if (!consumeRequestRateLimit(`admin-ip:${getClientAddress(req.headers)}:freelancers`, 120)) {
    res.setHeader('Retry-After', '60');
    return json(res, 429, { error: 'Too many requests. Wait a minute and try again.' });
  }

  if (req.method === 'PATCH') {
    const rawLength = req.headers['content-length'];
    if (!requestBodyIsWithinLimit(rawLength, req.body)) {
      return json(res, 413, { error: 'Request is too large or invalid.' });
    }
    if (!String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) {
      return json(res, 415, { error: 'Send account changes as JSON.' });
    }
  }

  try {
    const access = await getAuthorizedClients(req);
    if (access.error) return json(res, access.error.status, { error: access.error.message });
    const { admin } = access;
    const requestBudget = req.method === 'GET' ? 60 : 20;
    if (!consumeRequestRateLimit(`admin-freelancers:${access.owner.id}:${req.method}`, requestBudget)) {
      res.setHeader('Retry-After', '60');
      return json(res, 429, { error: 'Too many admin requests. Wait a minute and try again.' });
    }

    if (req.method === 'GET') {
      const directory = await listFreelancers(admin);
      return json(res, 200, { ...directory, source: 'supabase' });
    }

    const mutation = parseFreelancerMutation(req.body);
    if (mutation.error) return json(res, 400, { error: mutation.error });
    const { id, action, plan } = mutation.value;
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
    if (action === 'approve' && !target.email_confirmed_at) {
      return json(res, 409, { error: 'Ask this freelancer to confirm their email before approving workspace access.' });
    }
    if (action === 'delete') {
      const { error: deleteError } = await admin.auth.admin.deleteUser(id);
      if (deleteError) throw deleteError;
      console.info(JSON.stringify({ event: 'master_admin.freelancer_action', action, outcome: 'success', actorId: access.owner.id, targetId: id, at: new Date().toISOString() }));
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
    console.info(JSON.stringify({ event: 'master_admin.freelancer_action', action, outcome: 'success', actorId: access.owner.id, targetId: id, at: new Date().toISOString() }));
    return json(res, 200, {
      account: {
        id,
        status: normalizeStatus(nextMetadata.vibora_account_status),
        planKey: Object.hasOwn(plans, nextMetadata.vibora_plan) ? nextMetadata.vibora_plan : 'starter',
        plan: plans[nextMetadata.vibora_plan] || plans.starter,
      },
    });
  } catch (error) {
    const stage = typeof error?.viboraStage === 'string' ? error.viboraStage : 'unknown';
    const code = typeof error?.code === 'string' && /^[A-Z0-9_-]{1,32}$/i.test(error.code) ? error.code : '';
    console.error(JSON.stringify({ event: 'master_admin.freelancer_service_failed', stage, ...(code ? { code } : {}) }));
    const authAdminKeyRejected = stage === 'auth_admin_list_users'
      && (error?.status === 401 || code === '401' || /invalid api key|invalid jwt/i.test(String(error?.message || '')));
    const message = authAdminKeyRejected
      ? 'Supabase rejected the admin key used to list accounts. In Vercel, set SUPABASE_SERVICE_ROLE_KEY to this project’s legacy service_role key (JWT format), then redeploy. Keep it server-only.'
      : stage === 'profiles_query' && ['42P01', 'PGRST205'].includes(code)
        ? 'The Supabase profiles table is unavailable. Run supabase/schema.sql in this project’s SQL Editor, then retry.'
        : stage === 'report_aggregate' && code === '42501'
          ? 'Supabase is denying the admin reports read. Run the updated supabase/marketplace-operations.sql migration to grant the server-only report permissions, then reload.'
          : ['client_projects_query', 'client_proposals_query'].includes(stage) && code === '42501'
            ? 'Supabase is denying the admin project directory read. Run supabase/admin-marketplace-read.sql in this project’s SQL Editor, then reload the dashboard.'
        : `Freelancer account service failed during ${stage}${code ? ` (${code})` : ''}. Check the Vercel function log for admin-freelancers.`;
    return json(res, 503, { error: message });
  }
}
