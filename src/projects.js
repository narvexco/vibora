import { getWorkspaceProfile, supabase } from './lib/supabase.js';
import { validateProjectDraft } from './marketplace-utils.js';
import './projects.scss';

const VIBORA_PUBLIC_ORIGIN = import.meta.env.VITE_PUBLIC_APP_URL?.trim() || 'https://vibora-psi.vercel.app';

let activeProjectChatChannels = [];

const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[c]);
const money = (amount, currency = 'INR') => new Intl.NumberFormat('en-IN', {
  style: 'currency', currency, maximumFractionDigits: 0,
}).format(Number(amount) || 0);
const date = (value) => value ? new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Flexible';

export async function renderProjectsPage(root) {
  document.title = 'Projects — Vibora';
  root.innerHTML = '<main class="projects-shell"><div class="projects-loading"><i></i><p>Opening your workspace…</p></div></main>';
  if (!supabase) {
    root.innerHTML = '<main class="projects-shell"><section class="projects-error"><h1>Workspace unavailable</h1><p>Connect Supabase and refresh to manage projects.</p><a href="/">Back to Vibora</a></section></main>';
    return;
  }
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  const user = sessionData?.session?.user;
  if (sessionError || !user) {
    window.history.replaceState(null, '', '/login?role=client');
    window.dispatchEvent(new PopStateEvent('popstate'));
    return;
  }
  const profile = await getWorkspaceProfile(user);
  if (!profile || !['client', 'freelancer'].includes(profile.role)) {
    await supabase.auth.signOut({ scope: 'local' });
    window.history.replaceState(null, '', '/login');
    window.dispatchEvent(new PopStateEvent('popstate'));
    return;
  }
  const isClient = profile.role === 'client';
  const accountActive = isClient || user.app_metadata?.vibora_account_status === 'Active';
  root.innerHTML = `<main class="projects-shell"><header class="projects-topbar"><a class="projects-brand" href="/">vibora<span>.</span></a><nav aria-label="Workspace"><a href="/marketplace">Discover talent</a><a class="is-current" href="/projects">${isClient ? 'My projects' : 'Find projects'}</a><a href="/ai-tools">Assistant</a><a href="/activity">Activity & trust</a>${isClient ? '' : '<a href="/app">My studio</a>'}</nav><div class="projects-account"><button type="button" data-project-theme aria-label="Switch color theme">◐</button><span>${escape(profile.display_name || user.email?.split('@')[0] || 'Vibora member')}</span><button type="button" data-project-signout>Sign out</button></div></header><section class="projects-hero"><div><span class="projects-eyebrow">${isClient ? 'CLIENT WORKSPACE' : 'INDEPENDENT WORK'}</span><h1>${isClient ? 'Bring your next idea\nto life.' : 'Find work that\nfits your craft.'}</h1><p>${isClient ? 'Post a clear brief, review proposals, and choose the person who feels right for the work.' : 'Browse real project briefs and send a thoughtful proposal to clients.'}</p></div><div class="projects-count-card"><span>${isClient ? 'YOUR PROJECTS' : 'OPEN OPPORTUNITIES'}</span><b data-project-count>—</b><small>${isClient ? 'A clearer start for good work' : 'A good fit starts with a good brief'}</small></div></section><div class="projects-notice" data-project-notice hidden role="status"></div>${!accountActive ? '<div class="projects-review-notice"><b>Your freelancer profile is in review.</b><span>You can explore the marketplace, but project applications unlock after admin approval.</span><a href="/app">Complete your profile ↗</a></div>' : ''}<section class="projects-content"><div class="projects-section-head"><div><span class="projects-eyebrow">${isClient ? 'YOUR WORK, IN ONE PLACE' : 'PROJECT BOARD'}</span><h2>${isClient ? 'Project room' : 'Open projects'}</h2></div>${isClient ? '<button class="projects-primary" type="button" data-new-project>Post a project <span>＋</span></button>' : '<div class="project-filters"><label class="projects-search"><span aria-hidden="true">⌕</span><input data-project-search type="search" placeholder="Search projects" aria-label="Search projects"></label><select data-project-category aria-label="Filter by project category"><option value="">All categories</option><option>Design</option><option>Development</option><option>Writing</option><option>Marketing</option><option>Video</option><option>Other</option></select></div>'}</div>${isClient ? '<form class="project-create-form" data-project-create hidden><div class="project-form-heading"><b>Start with the essentials</b><button type="button" data-cancel-project aria-label="Close form">×</button></div><label>Project title<input name="title" maxlength="120" required placeholder="e.g. A new identity for a neighborhood café"></label><label>What do you need?<textarea name="description" rows="4" maxlength="5000" required minlength="30" placeholder="Describe the outcome, audience, and what a good result looks like…"></textarea></label><div class="project-form-grid"><label>Category<select name="category" required><option>Design</option><option>Development</option><option>Writing</option><option>Marketing</option><option>Video</option><option>Other</option></select></label><label>Currency<select name="currency"><option value="INR">INR · ₹</option><option value="USD">USD · $</option><option value="EUR">EUR · €</option><option value="GBP">GBP · £</option></select></label><label>Budget from<input name="budget_min" type="number" min="0" step="1" required placeholder="15000"></label><label>Budget up to<input name="budget_max" type="number" min="1" step="1" required placeholder="50000"></label><label class="project-deadline">Target date <span>optional</span><input name="deadline" type="date"></label></div><div class="project-form-foot"><small>Approved freelancers can review this brief and send a proposal.</small><button class="projects-primary" type="submit">Publish brief <span>↗</span></button></div></form>' : ''}<div class="projects-list" data-project-list aria-live="polite"><div class="projects-loading"><i></i><p>Loading projects…</p></div></div></section><footer class="projects-footer"><span>VIBORA · INDEPENDENT WORK, HELD WITH CARE</span><a href="/marketplace">Browse freelancer profiles ↗</a></footer></main>`;

  const list = root.querySelector('[data-project-list]');
  const notice = root.querySelector('[data-project-notice]');
  const count = root.querySelector('[data-project-count]');
  const setNotice = (message, isError = false) => {
    notice.hidden = !message;
    notice.classList.toggle('is-error', isError);
    notice.textContent = message || '';
  };
  root.querySelector('[data-project-theme]')?.addEventListener('click', () => {
    const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('vibora:theme', theme); } catch { /* Keep the selected theme for this page. */ }
  });
  const backendHint = (error) => ['42P01', 'PGRST205', 'PGRST204'].includes(error?.code)
    ? 'Run supabase/marketplace.sql in your Supabase SQL Editor, then reload this page.'
    : error?.message || 'Please try again.';

  async function loadProjects() {
    await Promise.all(activeProjectChatChannels.map((channel) => supabase.removeChannel(channel).catch(() => {})));
    activeProjectChatChannels = [];
    list.innerHTML = '<div class="projects-loading"><i></i><p>Loading projects…</p></div>';
    const { data: projects, error } = isClient
      ? await supabase.from('projects').select('*').eq('client_id', user.id).order('created_at', { ascending: false }).limit(100)
      : accountActive
        ? await supabase.from('projects').select('*').or('status.eq.open,status.eq.in_progress').order('created_at', { ascending: false }).limit(100)
        : { data: [], error: null };
    if (error) {
      list.innerHTML = `<div class="projects-error"><b>Projects could not load.</b><p>${escape(backendHint(error))}</p></div>`;
      count.textContent = '—';
      return;
    }
    const rows = projects || [];
    count.textContent = String(rows.length).padStart(2, '0');
    if (!rows.length) {
      list.innerHTML = `<div class="projects-empty"><span>✳</span><b>${isClient ? 'What are you trying to solve?' : accountActive ? 'No open projects just yet.' : 'Project access opens after approval.'}</b><p>${isClient ? 'Describe the challenge and approved freelancers can apply with their approach, price, and timeline. Or explore talent first and find a fit for your needs.' : accountActive ? 'Check back soon, or browse freelancer profiles and introduce yourself to a client.' : 'You can finish your profile while the Vibora team reviews your application.'}</p>${isClient ? '<div class="projects-empty-actions"><button type="button" class="projects-primary" data-empty-create>Post your project ↗</button><a class="projects-empty-secondary" href="/ai-tools">Match freelancers to my need ↗</a><a class="projects-empty-secondary" href="/marketplace">Browse all freelancers ↗</a></div>' : '<a href="/marketplace">Explore the marketplace ↗</a>'}</div>`;
      root.querySelector('[data-empty-create]')?.addEventListener('click', () => { createForm.hidden = false; createForm.scrollIntoView({ behavior: 'smooth', block: 'center' }); });
      return;
    }

    let proposalRows = [];
    let publicFreelancers = [];
    if (isClient) {
      const { data, error: proposalError } = await supabase.from('proposals').select('*').in('project_id', rows.map((project) => project.id)).order('created_at', { ascending: false }).limit(500);
      if (proposalError) setNotice(`Projects loaded, but proposals could not be loaded: ${backendHint(proposalError)}`, true);
      proposalRows = data || [];
      try {
        const response = await fetch('/api/freelancers', { headers: { Accept: 'application/json' }, cache: 'no-store' });
        const result = await response.json();
        if (response.ok && Array.isArray(result.people)) publicFreelancers = result.people;
      } catch { /* Proposal IDs remain available if the directory is temporarily offline. */ }
    } else {
      const { data, error: proposalError } = await supabase.from('proposals').select('id, project_id, status').eq('freelancer_id', user.id).limit(500);
      if (proposalError) setNotice(`Projects loaded, but your proposals could not be loaded: ${backendHint(proposalError)}`, true);
      proposalRows = data || [];
    }

    list.innerHTML = rows.map((project) => {
      const projectProposals = proposalRows.filter((proposal) => proposal.project_id === project.id);
      const matchedFreelancer = (id) => publicFreelancers.find((person) => person.id === id);
      const details = `<span class="project-tag">${escape(project.category)}</span><span class="project-tag project-tag--muted">${escape(project.status.replaceAll('_', ' '))}</span><span class="project-meta">${escape(money(project.budget_min, project.currency))} – ${escape(money(project.budget_max, project.currency))}</span><span class="project-meta">Target · ${escape(date(project.deadline))}</span>`;
      const clientApplications = isClient ? `<div class="project-proposals"><b>Proposals <span>${projectProposals.length}</span></b>${projectProposals.length ? projectProposals.map((proposal) => {
        const freelancer = matchedFreelancer(proposal.freelancer_id);
        const profileHref = `/marketplace?profile=${encodeURIComponent(proposal.freelancer_id)}`;
        const whatsappText = `Freelancer for ${project.title}: ${freelancer?.name || 'Vibora freelancer'} · ${freelancer?.focus || 'Independent freelancer'}\nView their Vibora profile: ${VIBORA_PUBLIC_ORIGIN}${profileHref}`;
        const whatsappHref = `https://wa.me/?text=${encodeURIComponent(whatsappText)}`;
        return `<article class="project-proposal"><div><strong>${escape(freelancer?.name || `Freelancer ${proposal.freelancer_id.slice(0, 8)}`)}</strong><small>${escape(freelancer?.focus || 'Vibora freelancer')}</small><p>${escape(proposal.cover_note)}</p><div class="project-proposal-links"><a href="${profileHref}">View full Vibora profile ↗</a><a href="${whatsappHref}" target="_blank" rel="noopener noreferrer">Share profile on WhatsApp ↗</a></div></div><div class="proposal-offer"><b>${escape(money(proposal.proposed_amount, proposal.currency))}</b><small>${proposal.delivery_days} days</small><span class="proposal-state">${escape(proposal.status)}</span>${proposal.status === 'submitted' && project.status === 'open' ? `<button type="button" data-accept-proposal="${escape(proposal.id)}">Choose freelancer</button>` : ''}</div></article>`;
      }).join('') : '<p class="project-subtle">Proposals will appear here when freelancers apply.</p>'}</div>` : '';
      const freelancerApply = !isClient ? `<p class="project-proposal-count">${projectProposals.length ? `Your proposal · ${escape(projectProposals[0].status)}` : 'Interested in the work?'}</p>${projectProposals.length ? '' : accountActive ? `<details class="proposal-compose"><summary>Send a proposal ↗</summary><form data-proposal-form="${escape(project.id)}"><label>Your note<textarea name="cover_note" minlength="30" maxlength="3000" required placeholder="Tell the client how you would approach this work…"></textarea></label><div><label>Your price<input type="number" min="1" step="1" name="proposed_amount" required></label><label>Days to deliver<input type="number" min="1" max="3650" name="delivery_days" required></label></div><button type="submit" class="projects-primary">Submit proposal ↗</button></form></details>` : ''}` : '';
      const selectedProposal = projectProposals.find((proposal) => proposal.status === 'accepted');
      const canChat = (isClient && project.status === 'in_progress') || (!isClient && selectedProposal);
      const projectChat = canChat ? `<details class="project-chat" data-project-chat="${escape(project.id)}"><summary>Open project conversation <span>Live for both project members</span></summary><button type="button" class="project-chat-older" data-chat-older hidden>Load earlier messages</button><div class="project-chat-messages" data-chat-messages aria-live="polite"><p class="project-chat-empty">Say hello and align on the first step.</p></div><form class="project-chat-form" data-chat-form="${escape(project.id)}"><label class="sr-only" for="project-message-${escape(project.id)}">Write a message</label><textarea id="project-message-${escape(project.id)}" name="body" rows="2" maxlength="3000" placeholder="Write a message…" required></textarea><button type="submit" aria-label="Send message">↗</button></form></details>` : '';
      return `<article class="project-card" data-project-card><div class="project-card-heading"><span class="project-index">${escape(project.category.toUpperCase())} · ${escape(new Date(project.created_at).toLocaleDateString(undefined, { month: 'short', year: 'numeric' }))}</span><h3>${escape(project.title)}</h3><p>${escape(project.description)}</p></div><div class="project-card-meta">${details}</div>${clientApplications}${freelancerApply}${projectChat}</article>`;
    }).join('') + '<div class="projects-filter-empty" data-filter-empty hidden>No projects match these filters. Try a different search or category.</div>';

    root.querySelectorAll('[data-accept-proposal]').forEach((button) => button.addEventListener('click', async () => {
      if (!window.confirm('Choose this freelancer for the project? Other submitted proposals will be declined. This does not collect payment.')) return;
      button.disabled = true;
      const { error: acceptError } = await supabase.rpc('accept_vibora_proposal', { p_proposal_id: button.dataset.acceptProposal });
      if (acceptError) { setNotice(backendHint(acceptError), true); button.disabled = false; return; }
      setNotice('Freelancer selected. Your project is now marked in progress. Payment setup is not part of this phase.');
      await loadProjects();
    }));
    root.querySelectorAll('[data-project-chat]').forEach((details) => {
      const projectId = details.dataset.projectChat;
      const messages = details.querySelector('[data-chat-messages]');
      const seen = new Set();
      const appendMessage = (message, prepend = false) => {
        if (!message?.id || seen.has(message.id) || messages.querySelector(`[data-message-id="${message.id}"]`)) return;
        seen.add(message.id);
        messages.querySelector('.project-chat-empty')?.remove();
        const article = document.createElement('article');
        article.className = `project-chat-message${message.sender_id === user.id ? ' is-mine' : ''}`;
        article.dataset.messageId = message.id;
        article.dataset.createdAt = message.created_at;
        const meta = document.createElement('small');
        meta.textContent = `${message.sender_id === user.id ? 'You' : 'Project partner'} · ${new Date(message.created_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`;
        const body = document.createElement('p');
        body.textContent = message.body;
        article.append(meta, body);
        if (prepend) messages.prepend(article);
        else { messages.append(article); messages.scrollTop = messages.scrollHeight; }
      };
      details.addEventListener('toggle', async () => {
        if (!details.open || details.dataset.loaded === 'true') return;
        details.dataset.loaded = 'true';
        const channelId = globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2);
        const channel = supabase.channel(`vibora-project-${projectId}-${channelId}`)
          .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'project_messages', filter: `project_id=eq.${projectId}` }, (event) => appendMessage(event.new))
          .subscribe();
        activeProjectChatChannels.push(channel);
        const { data: recent, error: chatError } = await supabase.from('project_messages')
          .select('id, sender_id, body, created_at').eq('project_id', projectId)
          .order('created_at', { ascending: false }).limit(100);
        if (chatError) {
          messages.innerHTML = `<p class="project-chat-empty">Conversation could not load: ${escape(backendHint(chatError))}</p>`;
          return;
        }
        const existing = (recent || []).reverse();
        existing.forEach(appendMessage);
        const olderButton = details.querySelector('[data-chat-older]');
        olderButton.hidden = recent.length < 100;
        olderButton.addEventListener('click', async () => {
          const oldest = messages.querySelector('[data-created-at]')?.dataset.createdAt;
          if (!oldest) { olderButton.hidden = true; return; }
          olderButton.disabled = true;
          const height = messages.scrollHeight;
          const top = messages.scrollTop;
          const { data: older, error: olderError } = await supabase.from('project_messages')
            .select('id, sender_id, body, created_at').eq('project_id', projectId)
            .lt('created_at', oldest).order('created_at', { ascending: false }).limit(100);
          if (olderError) setNotice(`Earlier messages could not load: ${backendHint(olderError)}`, true);
          const rows = (older || []).reverse();
          rows.forEach((message) => appendMessage(message, true));
          messages.scrollTop = top + (messages.scrollHeight - height);
          olderButton.hidden = rows.length < 100;
          olderButton.disabled = false;
        });
      });
    });
    root.querySelectorAll('[data-chat-form]').forEach((form) => form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const textarea = form.querySelector('textarea');
      const body = String(textarea?.value || '').trim();
      if (!body || body.length > 3000) return;
      const button = form.querySelector('button');
      button.disabled = true;
      const { data: message, error: chatError } = await supabase.from('project_messages')
        .insert({ project_id: form.dataset.chatForm, sender_id: user.id, body })
        .select('id, sender_id, body, created_at').single();
      if (chatError) setNotice(backendHint(chatError), true);
      else { textarea.value = ''; }
      if (!chatError && message) {
        const container = form.closest('.project-chat')?.querySelector('[data-chat-messages]');
        if (container && !container.querySelector(`[data-message-id="${message.id}"]`)) {
          const article = document.createElement('article');
          article.className = 'project-chat-message is-mine';
          article.dataset.messageId = message.id;
          article.dataset.createdAt = message.created_at;
          const meta = document.createElement('small');
          meta.textContent = `You · ${new Date(message.created_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`;
          const text = document.createElement('p');
          text.textContent = message.body;
          container.querySelector('.project-chat-empty')?.remove();
          article.append(meta, text);
          container.append(article);
          container.scrollTop = container.scrollHeight;
        }
      }
      button.disabled = false;
      textarea?.focus();
    }));
    root.querySelectorAll('[data-proposal-form]').forEach((form) => form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const fields = Object.fromEntries(new FormData(form));
      const submit = form.querySelector('[type="submit"]');
      submit.disabled = true;
      const { error: proposalError } = await supabase.from('proposals').insert({
        project_id: form.dataset.proposalForm,
        freelancer_id: user.id,
        cover_note: String(fields.cover_note || '').trim(),
        proposed_amount: Number(fields.proposed_amount),
        currency: projectCurrency(form.dataset.proposalForm, rows),
        delivery_days: Number(fields.delivery_days),
      });
      if (proposalError) {
        setNotice(proposalError.code === '23505' ? 'You already sent a proposal for this project.' : backendHint(proposalError), true);
        submit.disabled = false;
        return;
      }
      setNotice('Your proposal was sent to the client.');
      await loadProjects();
    }));
  }

  const createForm = root.querySelector('[data-project-create]');
  root.querySelector('[data-new-project]')?.addEventListener('click', () => { createForm.hidden = !createForm.hidden; });
  root.querySelector('[data-cancel-project]')?.addEventListener('click', () => { createForm.hidden = true; });
  createForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(createForm));
    const draft = validateProjectDraft(fields);
    if (draft.error) { setNotice(draft.error, true); return; }
    const submit = createForm.querySelector('[type="submit"]');
    submit.disabled = true;
    const { error } = await supabase.from('projects').insert({ client_id: user.id, ...draft.value });
    if (error) { setNotice(backendHint(error), true); submit.disabled = false; return; }
    createForm.reset();
    createForm.hidden = true;
    setNotice('Your project is live for approved freelancers to review.');
    await loadProjects();
  });
  const filterProjects = () => {
    const searchTerm = root.querySelector('[data-project-search]')?.value.trim().toLocaleLowerCase() || '';
    const category = root.querySelector('[data-project-category]')?.value || '';
    root.querySelectorAll('[data-project-card]').forEach((card) => {
      card.hidden = !card.textContent.toLocaleLowerCase().includes(searchTerm)
        || (category && card.querySelector('.project-tag')?.textContent !== category);
    });
    const cards = [...root.querySelectorAll('[data-project-card]')];
    const empty = root.querySelector('[data-filter-empty]');
    if (empty) empty.hidden = cards.some((card) => !card.hidden);
  };
  root.querySelector('[data-project-search]')?.addEventListener('input', filterProjects);
  root.querySelector('[data-project-category]')?.addEventListener('change', filterProjects);
  root.querySelector('[data-project-signout]')?.addEventListener('click', async () => {
    await supabase.auth.signOut();
    window.history.replaceState(null, '', '/');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  await loadProjects();
}

function projectCurrency(projectId, projects) {
  return projects.find((project) => project.id === projectId)?.currency || 'INR';
}
