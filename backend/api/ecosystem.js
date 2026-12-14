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

const optionalSchemaCodes = new Set(['42P01', '42703', 'PGRST202', 'PGRST204', 'PGRST205']);

function cleanText(value, max = 240) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

export function computeWeightedProgress(milestones = []) {
  if (!Array.isArray(milestones) || !milestones.length) return 0;
  let totalWeight = 0;
  let weightedSum = 0;
  for (const m of milestones) {
    const w = Math.max(1, Number(m.weight_percent) || 25);
    const p = m.status === 'approved' ? 100 : Math.max(0, Math.min(100, Number(m.progress_percent) || 0));
    totalWeight += w;
    weightedSum += w * p;
  }
  return totalWeight > 0 ? Math.round(weightedSum / totalWeight) : 0;
}

async function getAuthedUser(req) {
  const url = String(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim().replace(/\/$/, '');
  const publicKey = String(
    process.env.SUPABASE_ANON_KEY
      || process.env.SUPABASE_PUBLISHABLE_KEY
      || process.env.VITE_SUPABASE_ANON_KEY
      || process.env.VITE_SUPABASE_PUBLISHABLE_KEY
      || '',
  ).trim();
  const secretKey = getSupabaseSecretKey();
  if (!url || !secretKey) return { error: { status: 503, message: 'Ecosystem service is not configured.' } };

  const token = extractBearerToken(req.headers.authorization);
  if (!token) return { error: { status: 401, message: 'Sign in required.' } };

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
  if (authError || !userData?.user) return { error: { status: 401, message: 'Your sign-in has expired. Sign in again.' } };
  return { admin, user: userData.user };
}

async function safeQuery(promise) {
  try {
    const result = await promise;
    if (result.error && optionalSchemaCodes.has(result.error.code)) {
      return { data: [], schemaMissing: true };
    }
    if (result.error) throw result.error;
    return { data: result.data || [], schemaMissing: false };
  } catch (err) {
    if (optionalSchemaCodes.has(err?.code)) return { data: [], schemaMissing: true };
    throw err;
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (!['GET', 'POST'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST');
    return json(res, 405, { error: 'Method not allowed.' });
  }
  if (!consumeRequestRateLimit(`ecosystem:${getClientAddress(req.headers)}`, 60)) {
    res.setHeader('Retry-After', '60');
    return json(res, 429, { error: 'Too many requests. Wait a minute and try again.' });
  }

  const auth = await getAuthedUser(req);
  if (auth.error) return json(res, auth.error.status, { error: auth.error.message });
  const { admin, user } = auth;

  try {
    const { data: profile } = await admin
      .from('profiles')
      .select('id, role, display_name, workspace_name, created_at')
      .eq('id', user.id)
      .maybeSingle();
    const role = profile?.role === 'freelancer' ? 'freelancer' : 'client';

    if (req.method === 'GET') {
      const [
        projectsRes,
        proposalsRes,
        milestonesRes,
        paymentsRes,
        clientsRes,
        workRes,
        resumeRes,
        openProjectsRes,
      ] = await Promise.all([
        role === 'client'
          ? safeQuery(admin.from('projects').select('id, title, category, status, currency, budget_min, budget_max, deadline, created_at, client_id').eq('client_id', user.id).neq('status', 'cancelled').order('created_at', { ascending: false }).limit(50))
          : safeQuery(admin.from('proposals').select('id, project_id, price_amount, currency, status, delivery_days, created_at').eq('freelancer_id', user.id).order('created_at', { ascending: false }).limit(50)),
        role === 'client'
          ? safeQuery(admin.from('proposals').select('id, project_id, freelancer_id, price_amount, currency, status, delivery_days').limit(100))
          : safeQuery(admin.from('projects').select('id, title, category, status, currency, budget_min, budget_max, deadline, created_at, client_id').neq('status', 'cancelled').limit(100)),
        safeQuery(admin.from('project_milestones').select('*').or(`client_id.eq.${user.id},freelancer_id.eq.${user.id}`).order('created_at', { ascending: true }).limit(200)),
        safeQuery(admin.from('payment_transactions').select('id, project_id, amount_paise, currency, status, created_at, captured_at').or(`client_id.eq.${user.id},freelancer_id.eq.${user.id}`).order('created_at', { ascending: false }).limit(100)),
        safeQuery(admin.from('freelancer_clients').select('id, client_name, company, status, created_at').eq('freelancer_id', user.id).limit(50)),
        safeQuery(admin.from('freelancer_work').select('id, title, status, amount, currency, source_project_id, created_at').eq('freelancer_id', user.id).limit(50)),
        safeQuery(admin.from('freelancer_resumes').select('*').eq('user_id', user.id).maybeSingle()),
        safeQuery(admin.from('projects').select('id, title, category, currency, budget_min, budget_max, created_at').eq('status', 'open').order('created_at', { ascending: false }).limit(6)),
      ]);

      let userProjects = [];
      if (role === 'client') {
        userProjects = projectsRes.data;
      } else {
        const myProposals = new Map(projectsRes.data.map((p) => [p.project_id, p]));
        userProjects = proposalsRes.data
          .filter((proj) => myProposals.has(proj.id))
          .map((proj) => ({ ...proj, myProposal: myProposals.get(proj.id) }));
      }

      const milestonesByProject = {};
      for (const m of milestonesRes.data) {
        if (!milestonesByProject[m.project_id]) milestonesByProject[m.project_id] = [];
        milestonesByProject[m.project_id].push(m);
      }

      const projectsWithProgress = userProjects.map((proj) => {
        const ms = milestonesByProject[proj.id] || [];
        const overallPercent = proj.status === 'completed'
          ? 100
          : ms.length
            ? computeWeightedProgress(ms)
            : proj.status === 'in_progress'
              ? 25
              : 0;
        return {
          ...proj,
          milestones: ms,
          overallPercent,
        };
      });

      const capturedPaise = paymentsRes.data
        .filter((t) => t.status === 'captured')
        .reduce((sum, t) => sum + (Number(t.amount_paise) || 0), 0);
      const pendingPaise = paymentsRes.data
        .filter((t) => t.status === 'created' || t.status === 'authorized')
        .reduce((sum, t) => sum + (Number(t.amount_paise) || 0), 0);
      const workAmount = workRes.data
        .filter((w) => w.status === 'completed' || w.status === 'in_progress')
        .reduce((sum, w) => sum + (Number(w.amount) || 0), 0);
      const totalEarningsInr = Math.round(capturedPaise / 100) + workAmount;
      const pendingPaymentsInr = Math.round(pendingPaise / 100);
      const activeProjectsCount = projectsWithProgress.filter((p) => ['in_progress', 'awaiting_freelancer', 'open'].includes(p.status)).length;
      const completedProjectsCount = projectsWithProgress.filter((p) => p.status === 'completed').length;

      const avgProgress = projectsWithProgress.length
        ? Math.round(projectsWithProgress.reduce((s, p) => s + p.overallPercent, 0) / projectsWithProgress.length)
        : 0;
      const allMilestones = milestonesRes.data;
      const approvedMilestones = allMilestones.filter((m) => m.status === 'approved').length;

      return json(res, 200, {
        ecosystemSchemaReady: !milestonesRes.schemaMissing,
        profile: {
          id: user.id,
          role,
          name: profile?.display_name || user.user_metadata?.display_name || user.email?.split('@')[0] || 'Vibora member',
          workspace: profile?.workspace_name || '',
          email: user.email || '',
        },
        kpis: {
          activeProjects: activeProjectsCount,
          completedProjects: completedProjectsCount,
          totalEarningsInr,
          pendingPaymentsInr,
          clientCount: clientsRes.data.length,
          avgProgressPercent: avgProgress,
          totalMilestones: allMilestones.length,
          approvedMilestones,
        },
        projects: projectsWithProgress,
        recommendedProjects: openProjectsRes.data,
        recentActivity: [
          ...paymentsRes.data.slice(0, 3).map((t) => ({
            title: t.status === 'captured' ? `Escrow payment released (₹${Math.round(Number(t.amount_paise) / 100).toLocaleString('en-IN')})` : `Escrow order created (₹${Math.round(Number(t.amount_paise) / 100).toLocaleString('en-IN')})`,
            at: t.captured_at || t.created_at,
          })),
          ...allMilestones.slice(-3).reverse().map((m) => ({
            title: `Milestone "${m.title}" at ${m.progress_percent}% (${m.status.replace('_', ' ')})`,
            at: m.updated_at || m.created_at,
          })),
        ].slice(0, 5),
        clients: clientsRes.data,
        resume: Array.isArray(resumeRes.data) ? resumeRes.data[0] || null : resumeRes.data || null,
      });
    }

    if (!String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')
      || !requestBodyIsWithinLimit(req.headers['content-length'], req.body, 24_000)) {
      return json(res, 400, { error: 'Invalid or oversized ecosystem request.' });
    }

    const action = req.body?.action;

    if (action === 'create_milestone') {
      const projectId = typeof req.body.projectId === 'string' ? req.body.projectId.trim() : '';
      const title = cleanText(req.body.title, 140);
      const description = cleanText(req.body.description || '', 400);
      const weightPercent = Math.max(5, Math.min(100, Math.round(Number(req.body.weightPercent) || 25)));
      if (!uuidPattern.test(projectId) || title.length < 3) {
        return json(res, 400, { error: 'Provide a valid project and milestone title (at least 3 characters).' });
      }
      const { data: project, error: projErr } = await admin.from('projects').select('id, client_id, status').eq('id', projectId).maybeSingle();
      if (projErr) throw projErr;
      if (!project) return json(res, 404, { error: 'Project not found.' });

      const { data: acceptedProposal } = await admin
        .from('proposals')
        .select('freelancer_id')
        .eq('project_id', projectId)
        .eq('status', 'accepted')
        .maybeSingle();

      const freelancerId = acceptedProposal?.freelancer_id || null;
      if (project.client_id !== user.id && freelancerId !== user.id) {
        return json(res, 403, { error: 'Only project members can add milestones.' });
      }

      const { data: inserted, error: insertErr } = await admin
        .from('project_milestones')
        .insert({
          project_id: projectId,
          client_id: project.client_id,
          freelancer_id: freelancerId,
          title,
          description,
          weight_percent: weightPercent,
          progress_percent: 0,
          status: 'pending',
          updated_by: user.id,
        })
        .select('*')
        .single();
      if (insertErr) throw insertErr;

      const { data: allMs } = await admin.from('project_milestones').select('*').eq('project_id', projectId).order('created_at', { ascending: true });
      return json(res, 200, {
        milestone: inserted,
        milestones: allMs || [inserted],
        overallPercent: computeWeightedProgress(allMs || [inserted]),
      });
    }

    if (action === 'update_milestone') {
      const milestoneId = typeof req.body.milestoneId === 'string' ? req.body.milestoneId.trim() : '';
      if (!uuidPattern.test(milestoneId)) return json(res, 400, { error: 'Choose a valid milestone.' });
      const { data: existing, error: fetchErr } = await admin.from('project_milestones').select('*').eq('id', milestoneId).maybeSingle();
      if (fetchErr) throw fetchErr;
      if (!existing) return json(res, 404, { error: 'Milestone not found.' });

      const isProjectClient = existing.client_id === user.id;
      const isProjectFreelancer = existing.freelancer_id === user.id;
      if (!isProjectClient && !isProjectFreelancer) {
        return json(res, 403, { error: 'Only project members can update this milestone.' });
      }

      const allowedStatuses = new Set(['pending', 'in_progress', 'in_review', 'approved']);
      let nextStatus = allowedStatuses.has(req.body.status) ? req.body.status : existing.status;
      if (nextStatus === 'approved' && !isProjectClient) {
        return json(res, 403, { error: 'Only the client can approve a milestone.' });
      }
      let nextProgress = Number.isFinite(Number(req.body.progressPercent))
        ? Math.max(0, Math.min(100, Math.round(Number(req.body.progressPercent))))
        : existing.progress_percent;
      if (nextStatus === 'approved') nextProgress = 100;
      if (nextProgress === 100 && nextStatus === 'in_progress' && !isProjectClient) nextStatus = 'in_review';

      const { data: updated, error: updateErr } = await admin
        .from('project_milestones')
        .update({
          progress_percent: nextProgress,
          status: nextStatus,
          updated_by: user.id,
          updated_at: new Date().toISOString(),
        })
        .eq('id', milestoneId)
        .select('*')
        .single();
      if (updateErr) throw updateErr;

      const { data: allMs } = await admin.from('project_milestones').select('*').eq('project_id', existing.project_id).order('created_at', { ascending: true });
      return json(res, 200, {
        milestone: updated,
        milestones: allMs || [updated],
        overallPercent: computeWeightedProgress(allMs || [updated]),
      });
    }

    if (action === 'save_resume') {
      const payload = {
        user_id: user.id,
        full_name: cleanText(req.body.fullName || '', 100),
        headline: cleanText(req.body.headline || '', 120),
        email: cleanText(req.body.email || '', 140),
        phone: cleanText(req.body.phone || '', 40),
        location: cleanText(req.body.location || '', 100),
        linkedin_url: cleanText(req.body.linkedinUrl || '', 200),
        summary: cleanText(req.body.summary || '', 2000),
        experience: Array.isArray(req.body.experience) ? req.body.experience.slice(0, 8) : [],
        skills: Array.isArray(req.body.skills) ? req.body.skills.slice(0, 20).map((s) => cleanText(String(s), 40)).filter(Boolean) : [],
        education: Array.isArray(req.body.education) ? req.body.education.slice(0, 5) : [],
        template_id: ['modern', 'editorial', 'obsidian'].includes(req.body.templateId) ? req.body.templateId : 'modern',
        ats_score: Math.max(0, Math.min(100, Math.round(Number(req.body.atsScore) || 0))),
        score_breakdown: req.body.scoreBreakdown && typeof req.body.scoreBreakdown === 'object' ? req.body.scoreBreakdown : {},
        recommended_keywords: Array.isArray(req.body.recommendedKeywords) ? req.body.recommendedKeywords.slice(0, 12).map((s) => cleanText(String(s), 40)).filter(Boolean) : [],
        updated_at: new Date().toISOString(),
      };
      const { data: saved, error: saveErr } = await admin
        .from('freelancer_resumes')
        .upsert(payload, { onConflict: 'user_id' })
        .select('*')
        .single();
      if (saveErr) throw saveErr;
      return json(res, 200, { saved: true, resume: saved });
    }

    return json(res, 400, { error: 'Choose a supported ecosystem action.' });
  } catch (error) {
    console.error(JSON.stringify({ event: 'ecosystem.error', code: error?.code || 'unknown' }));
    if (optionalSchemaCodes.has(error?.code)) {
      return json(res, 503, { error: 'Apply supabase/ecosystem.sql in Supabase SQL Editor to enable live milestones and resume storage.' });
    }
    return json(res, 503, { error: 'Ecosystem service is temporarily unavailable.' });
  }
}
