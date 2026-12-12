import { createClient } from '@supabase/supabase-js';
import { consumeRequestRateLimit, extractBearerToken, getClientAddress, getSupabaseSecretKey, isApprovedPublicFreelancer, requestBodyIsWithinLimit } from '../backend/api/security-policy.js';
import { fallbackAiResult, isPublicAiAction, parseAiRequest, runAiAction } from '../backend/api/ai-service.js';
import { consumeDurableAiLimit, hashAiLimitBucket } from '../backend/api/ai-rate-limit.js';
import { rankFreelancers } from '../src/marketplace-utils.js';

const json = (res, status, body) => res.status(status).json(body);
const authOptions = { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } };

async function getRecommendationProfiles(brief = '') {
  const url = process.env.SUPABASE_URL;
  const secretKey = getSupabaseSecretKey();
  if (!url || !secretKey) return [];
  const admin = createClient(url, secretKey, authOptions);
  const { data: profiles, error } = await admin.from('profiles')
    .select('id, role, display_name, workspace_name').eq('role', 'freelancer').limit(500);
  if (error || !profiles?.length) return [];
  const { data: usersData, error: usersError } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (usersError) return [];
  const users = new Map((usersData?.users || []).map((user) => [user.id, user]));
  const approved = profiles.flatMap((profile) => {
    const user = users.get(profile.id);
    if (!isApprovedPublicFreelancer(profile, user)) return [];
    const metadata = user.user_metadata || {};
    const name = String(profile.display_name || metadata.display_name || metadata.full_name || metadata.name || 'Independent freelancer').slice(0, 72);
    const focus = String(metadata.primary_skill || metadata.discipline || 'Independent freelancer').slice(0, 90);
    const about = String(metadata.public_bio || metadata.bio || '').slice(0, 280);
    const rawSkills = Array.isArray(metadata.skills) ? metadata.skills : String(metadata.skills || '').split(',');
    const skills = rawSkills.map((skill) => String(skill).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 40)).filter(Boolean).slice(0, 12);
    return [{ id: profile.id, name, focus, about, skills }];
  }).slice(0, 100);
  // Do not send unrelated profiles to the model. Only explicit skill/focus matches qualify.
  return rankFreelancers(brief, approved, 20);
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return json(res, 405, { error: 'Method not allowed.' });
  }
  if (!String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) {
    return json(res, 415, { error: 'Send the request as JSON.' });
  }
  if (!requestBodyIsWithinLimit(req.headers['content-length'], req.body, 24_000)) {
    return json(res, 413, { error: 'Request is too large or invalid.' });
  }
  const parsed = parseAiRequest(req.body);
  if (parsed.error) return json(res, 400, { error: parsed.error });
  const token = extractBearerToken(req.headers.authorization);
  const limit = token ? 30 : 10;
  if (!consumeRequestRateLimit(`ai-ip:${getClientAddress(req.headers)}`, limit)) {
    res.setHeader('Retry-After', '60');
    return json(res, 429, { error: 'Too many assistant requests. Wait a minute and try again.' });
  }
  const url = process.env.SUPABASE_URL;
  const secretKey = getSupabaseSecretKey();
  const admin = url && secretKey ? createClient(url, secretKey, authOptions) : null;
  const hasProviderKey = Boolean(String(process.env.AI_API_KEY || '').trim());
  const paidRequest = Boolean(token && hasProviderKey);
  if (paidRequest && !admin) {
    return json(res, 503, { error: 'AI usage protection is unavailable. Configure the server Supabase key and apply supabase/ai-usage-limits.sql before using model-powered tools.' });
  }
  if (paidRequest && admin) {
    const ipBucket = hashAiLimitBucket('ip-minute', getClientAddress(req.headers), secretKey);
    const ipLimit = await consumeDurableAiLimit(admin, ipBucket, limit, 60);
    if (ipLimit.unavailable && paidRequest) {
      return json(res, 503, { error: 'AI usage protection is unavailable. Apply supabase/ai-usage-limits.sql, then try again.' });
    }
    if (!ipLimit.unavailable && !ipLimit.allowed) {
      res.setHeader('Retry-After', '60');
      return json(res, 429, { error: 'Too many assistant requests. Wait a minute and try again.' });
    }
  }
  if (!token) {
    if (!isPublicAiAction(parsed.value.action)) return json(res, 401, { error: 'Sign in to use this freelancer tool.' });
    try {
      const people = parsed.value.action === 'recommend' ? await getRecommendationProfiles(parsed.value.brief) : [];
      return json(res, 200, fallbackAiResult(parsed.value.action, parsed.value, people));
    } catch {
      return json(res, 200, fallbackAiResult(parsed.value.action, parsed.value, []));
    }
  }
  const publicKey = process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!token || !url || !publicKey) return json(res, 401, { error: 'Sign in to use these project tools.' });

  try {
    const client = createClient(url, publicKey, { ...authOptions, global: { headers: { Authorization: `Bearer ${token}` } } });
    const { data: authData, error: authError } = await client.auth.getUser(token);
    if (authError || !authData?.user) return json(res, 401, { error: 'Your sign-in has expired. Sign in again.' });
    const user = authData.user;
    if (!consumeRequestRateLimit(`ai-day:${user.id}:${new Date().toISOString().slice(0, 10)}`, 20, 86_400_000)) {
      res.setHeader('Retry-After', '3600');
      return json(res, 429, { error: 'You have reached today’s assistant limit. Try again tomorrow.' });
    }
    if (paidRequest) {
      const day = new Date().toISOString().slice(0, 10);
      const userBucket = hashAiLimitBucket('user-day', `${user.id}:${day}`, secretKey);
      const userLimit = await consumeDurableAiLimit(admin, userBucket, 20, 86_400);
      if (userLimit.unavailable) {
        return json(res, 503, { error: 'AI usage protection is unavailable. Apply supabase/ai-usage-limits.sql, then try again.' });
      }
      if (!userLimit.allowed) {
        res.setHeader('Retry-After', '3600');
        return json(res, 429, { error: 'You have reached today’s assistant limit. Try again tomorrow.' });
      }
    }
    const { data: profile, error: profileError } = await client.from('profiles').select('role').eq('id', user.id).maybeSingle();
    if (profileError || !['client', 'freelancer'].includes(profile?.role)) return json(res, 403, { error: 'This workspace cannot access the project assistant.' });
    if (['resume', 'proposal', 'skills'].includes(parsed.value.action) && profile.role !== 'freelancer') {
      return json(res, 403, { error: 'This tool is available in the freelancer workspace.' });
    }

    const people = parsed.value.action === 'recommend' ? await getRecommendationProfiles(parsed.value.brief) : [];
    const result = await runAiAction(parsed.value.action, parsed.value, people);
    return json(res, 200, result);
  } catch (error) {
    const event = { event: 'ai.request_failed', action: parsed.value.action };
    if (/^[A-Z0-9_-]{1,32}$/i.test(String(error?.code || ''))) event.code = error.code;
    console.error(JSON.stringify(event));
    return json(res, 503, { error: 'The assistant is temporarily unavailable. Please try again.' });
  }
}
