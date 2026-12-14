import { fastSignOut, getWorkspaceProfile, supabase } from './lib/supabase.js';
import './operations.scss';

const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
let activityChannel;

export async function renderOperationsPage(root) {
  document.title = 'Project activity — Vibora';
  if (!supabase) {
    root.innerHTML = '<main class="ops-page"><section><h1>Activity is unavailable</h1><p>Connect Vibora authentication, then reload.</p></section></main>';
    return;
  }
  const { data: sessionData } = await supabase.auth.getSession();
  const user = sessionData.session?.user;
  if (!user) {
    window.history.replaceState(null, '', '/login?next=%2Factivity');
    window.dispatchEvent(new PopStateEvent('popstate'));
    return;
  }
  const profile = await getWorkspaceProfile(user);
  if (!profile || !['client', 'freelancer'].includes(profile.role)) {
    window.history.replaceState(null, '', '/login?next=%2Factivity');
    window.dispatchEvent(new PopStateEvent('popstate'));
    return;
  }
  const isClient = profile.role === 'client';
  root.innerHTML = `<main class="ops-page"><header class="ops-top"><a href="/" class="ops-brand">vibora<span>.</span></a><nav><a href="/marketplace">Discover</a><a href="/projects">Projects</a><a href="/ai-tools">Assistant</a><a class="is-current" href="/activity">Activity & trust</a>${isClient ? '' : '<a href="/app">My studio</a>'}</nav><div style="display:flex;align-items:center;gap:12px"><span>${escape(profile.display_name || user.email || 'Vibora member')}</span><button type="button" data-ops-signout style="border:1px solid rgba(46,31,36,0.16);border-radius:8px;padding:6px 10px;background:transparent;color:inherit;font-size:12px;cursor:pointer">Sign out</button></div></header><section class="ops-hero"><span>YOUR PROJECT WORKSPACE</span><h1>Good work needs<br><em>clear follow-through.</em></h1><p>Stay on top of project updates, close finished work, leave feedback, and raise a concern if something needs attention.</p></section><div class="ops-notice" data-ops-notice hidden role="status"></div><div class="ops-grid"><section class="ops-panel"><header><span>LIVE UPDATES</span><h2>Notifications <b data-notification-count>0</b></h2></header><div class="ops-notifications" data-notifications><p class="ops-empty">Loading your updates…</p></div></section><section class="ops-panel"><header><span>PROJECT CLOSEOUT</span><h2>${isClient ? 'In progress & completed' : 'Your selected projects'}</h2></header><div class="ops-projects" data-ops-projects><p class="ops-empty">Loading projects…</p></div></section></div><footer class="ops-foot"><span>VIBORA · TRUST IS BUILT ONE PROJECT AT A TIME</span><a href="/projects">Back to projects ↗</a></footer></main>`;
  root.querySelector('[data-ops-signout]')?.addEventListener('click', () => fastSignOut('/login'));
  const notice = root.querySelector('[data-ops-notice]');
  const notify = (text, error = false) => { notice.hidden = !text; notice.textContent = text || ''; notice.classList.toggle('is-error', error); };
  const feedbackHint = (error) => ['42P01', 'PGRST205', 'PGRST204'].includes(error?.code)
    ? 'Apply supabase/marketplace-operations.sql in the Supabase SQL Editor, then reload this page.'
    : error?.message || 'Please try again.';

  async function loadNotifications() {
    const host = root.querySelector('[data-notifications]');
    const { data, error } = await supabase.from('notifications').select('id, title, body, href, created_at, read_at').eq('recipient_id', user.id).order('created_at', { ascending: false }).limit(50);
    if (error) { host.innerHTML = `<p class="ops-empty">${escape(feedbackHint(error))}</p>`; return; }
    const rows = data || [];
    root.querySelector('[data-notification-count]').textContent = String(rows.filter((item) => !item.read_at).length);
    host.innerHTML = rows.length ? rows.map((item) => `<a class="ops-notification ${item.read_at ? '' : 'is-unread'}" data-notification="${escape(item.id)}" href="${escape(item.href)}"><i></i><span><b>${escape(item.title)}</b><small>${escape(item.body)}</small><time>${escape(new Date(item.created_at).toLocaleString())}</time></span></a>`).join('') : '<p class="ops-empty">You’re all caught up. Project proposals and messages will appear here.</p>';
    host.querySelectorAll('[data-notification]').forEach((item) => item.addEventListener('click', async (event) => {
      event.preventDefault();
      if (item.classList.contains('is-unread')) {
        const { error: readError } = await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', item.dataset.notification).eq('recipient_id', user.id);
        if (readError) notify('This update could not be marked as read. Opening your projects anyway.', true);
      }
      window.location.assign(item.href);
    }));
  }

  async function loadProjects() {
    const host = root.querySelector('[data-ops-projects]');
    let projects = [];
    let accepted = [];
    if (isClient) {
      const result = await supabase.from('projects').select('id, client_id, title, status, updated_at').eq('client_id', user.id).in('status', ['in_progress', 'completed']).order('updated_at', { ascending: false }).limit(100);
      if (result.error) { host.innerHTML = `<p class="ops-empty">${escape(feedbackHint(result.error))}</p>`; return; }
      projects = result.data || [];
      if (projects.length) {
        const proposals = await supabase.from('proposals').select('project_id, freelancer_id').in('project_id', projects.map((item) => item.id)).eq('status', 'accepted').limit(100);
        if (proposals.error) { host.innerHTML = `<p class="ops-empty">${escape(feedbackHint(proposals.error))}</p>`; return; }
        accepted = proposals.data || [];
      }
    } else {
      const proposals = await supabase.from('proposals').select('project_id, freelancer_id').eq('freelancer_id', user.id).eq('status', 'accepted').limit(100);
      if (proposals.error) { host.innerHTML = `<p class="ops-empty">${escape(feedbackHint(proposals.error))}</p>`; return; }
      accepted = proposals.data || [];
      if (accepted.length) {
        const result = await supabase.from('projects').select('id, client_id, title, status, updated_at').in('id', accepted.map((item) => item.project_id)).in('status', ['in_progress', 'completed']).order('updated_at', { ascending: false }).limit(100);
        if (result.error) { host.innerHTML = `<p class="ops-empty">${escape(feedbackHint(result.error))}</p>`; return; }
        projects = result.data || [];
      }
    }
    if (!projects.length) { host.innerHTML = '<p class="ops-empty">No selected projects to close out yet. Projects appear here after a client chooses a proposal.</p>'; return; }
    const reviewResult = await supabase.from('project_reviews').select('project_id').eq('reviewer_id', user.id).in('project_id', projects.map((item) => item.id));
    if (reviewResult.error) { host.innerHTML = `<p class="ops-empty">${escape(feedbackHint(reviewResult.error))}</p>`; return; }
    const reviewed = new Set((reviewResult.data || []).map((item) => item.project_id));
    host.innerHTML = projects.map((project) => {
      const partner = accepted.find((item) => item.project_id === project.id);
      const targetId = isClient ? partner?.freelancer_id : project.client_id;
      const status = project.status.replaceAll('_', ' ');
      const reviewForm = project.status === 'completed' && !reviewed.has(project.id) && targetId
        ? `<form class="ops-review-form" data-review-form="${escape(project.id)}" data-reviewee="${escape(targetId)}"><b>Share an honest review</b><label>Rating<select name="rating" required><option value="">Choose 1–5</option><option value="5">5 · Excellent</option><option value="4">4 · Good</option><option value="3">3 · As expected</option><option value="2">2 · Needs improvement</option><option value="1">1 · Poor</option></select></label><label>What went well or could improve?<textarea name="comment" minlength="10" maxlength="1200" required></textarea></label><button type="submit">Submit review</button></form>`
        : project.status === 'completed' && reviewed.has(project.id) ? '<p class="ops-reviewed">You’ve submitted your review for this project.</p>' : '';
      const reportForm = targetId ? `<details class="ops-report"><summary>Report a project concern</summary><form data-report-form="${escape(project.id)}" data-target="${escape(targetId)}"><label>Concern<select name="category"><option value="payment">Payment</option><option value="conduct">Conduct</option><option value="scope">Scope or deliverables</option><option value="communication">Communication</option><option value="safety">Safety</option><option value="other">Other</option></select></label><label>What happened?<textarea name="details" minlength="30" maxlength="2000" required placeholder="Describe the issue and any steps already taken…"></textarea></label><button type="submit">Send privately to Vibora</button></form></details>` : '';
      const complete = isClient && project.status === 'in_progress' ? `<button type="button" class="ops-complete" data-complete="${escape(project.id)}">Mark complete</button>` : '';
      return `<article class="ops-project"><div><span class="ops-status">${escape(status)}</span><h3>${escape(project.title)}</h3><small>Updated ${escape(new Date(project.updated_at).toLocaleDateString())}</small></div>${complete}${reviewForm}${reportForm}</article>`;
    }).join('');
    host.querySelectorAll('[data-complete]').forEach((button) => button.addEventListener('click', async () => {
      if (!window.confirm('Mark this project complete? Both project members will then be able to leave a review.')) return;
      button.disabled = true;
      const { error } = await supabase.rpc('complete_vibora_project', { p_project_id: button.dataset.complete });
      if (error) { notify(feedbackHint(error), true); button.disabled = false; return; }
      notify('Project marked complete. Both project members can now leave a review.');
      await loadProjects();
    }));
    host.querySelectorAll('[data-review-form]').forEach((form) => form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(form));
      const button = form.querySelector('[type="submit"]'); button.disabled = true;
      const { error } = await supabase.from('project_reviews').insert({ project_id: form.dataset.reviewForm, reviewer_id: user.id, reviewee_id: form.dataset.reviewee, rating: Number(values.rating), comment: String(values.comment || '').trim() });
      if (error) { notify(feedbackHint(error), true); button.disabled = false; return; }
      notify('Thank you. Your review has been recorded.'); await loadProjects();
    }));
    host.querySelectorAll('[data-report-form]').forEach((form) => form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(form));
      const button = form.querySelector('[type="submit"]'); button.disabled = true;
      const { error } = await supabase.from('project_reports').insert({ project_id: form.dataset.reportForm, reporter_id: user.id, target_user_id: form.dataset.target, category: values.category, details: String(values.details || '').trim() });
      if (error) { notify(feedbackHint(error), true); button.disabled = false; return; }
      form.innerHTML = '<p class="ops-reviewed">Your report was sent privately to Vibora for review.</p>';
      notify('Your report was submitted.');
    }));
  }

  if (activityChannel) await supabase.removeChannel(activityChannel).catch(() => {});
  activityChannel = supabase.channel(`vibora-activity-${user.id}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${user.id}` }, () => { void loadNotifications(); })
    .subscribe();
  await Promise.all([loadNotifications(), loadProjects()]);
}
