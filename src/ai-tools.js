import { getWorkspaceProfile, supabase } from './lib/supabase.js';
import './ai-tools.scss';

const safeText = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const formatRupees = (value) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Number(value) || 0);

export async function renderAiToolsPage(root) {
  document.title = 'Project assistant — Vibora';
  if (!supabase) {
    root.innerHTML = '<main class="ai-tools-shell"><section class="ai-tools-error"><h1>Assistant unavailable</h1><p>Sign-in is not connected on this deployment.</p><a href="/">Back to Vibora</a></section></main>';
    return;
  }
  const { data } = await supabase.auth.getSession();
  const user = data.session?.user;
  if (!user) {
    window.history.replaceState(null, '', '/login');
    window.dispatchEvent(new PopStateEvent('popstate'));
    return;
  }
  const profile = await getWorkspaceProfile(user);
  if (!profile || !['client', 'freelancer'].includes(profile.role)) {
    window.history.replaceState(null, '', '/login');
    window.dispatchEvent(new PopStateEvent('popstate'));
    return;
  }
  const isFreelancer = profile.role === 'freelancer';
  root.innerHTML = `<main class="ai-tools-shell"><header class="ai-tools-topbar"><a class="ai-tools-brand" href="/">vibora<span>.</span></a><nav aria-label="Workspace navigation"><a href="/marketplace">Discover talent</a><a href="/projects">Projects</a>${isFreelancer ? '<a href="/app">My studio</a>' : ''}</nav><button type="button" data-ai-theme aria-label="Switch color theme">◐</button></header><section class="ai-tools-hero"><span class="ai-tools-eyebrow">VIBORA PROJECT ASSISTANT</span><h1>Make the next step<br><em>feel clearer.</em></h1><p>Practical project tools to help you frame the work, find a fit, and prepare a thoughtful next move.</p><div class="ai-provider-state" data-ai-provider-state><i></i><span>Checking assistant mode…</span></div></section><section class="ai-tools-board"><div class="ai-tools-tabs" role="tablist" aria-label="Assistant tools"></div><div class="ai-tools-layout"><form class="ai-tools-form" data-ai-form></form><section class="ai-tools-result" data-ai-result aria-live="polite"><span class="ai-result-icon">✳</span><b>Your project companion</b><p>Choose a tool and share only the details it needs. Results are drafts for you to review.</p></section></div><aside class="ai-tools-privacy"><span>◈</span><p><b>Your notes are not saved by Vibora.</b> When an AI provider is configured, the tool sends the text you submit to that provider to create a result. Resume email addresses and phone numbers are redacted first. Avoid sharing sensitive or confidential details.</p></aside></section><footer class="ai-tools-footer"><span>AI OUTPUT IS A STARTING POINT · YOUR JUDGMENT LEADS</span><a href="/projects">Back to your projects ↗</a></footer></main>`;

  const tools = [
    { id: 'recommend', label: 'Find talent', audience: 'all', intro: 'Describe the outcome and get suggestions from real, approved Vibora profiles.', submit: 'Suggest freelancers' },
    { id: 'estimate', label: 'Scope estimate', audience: 'all', intro: 'Get a broad planning range and the questions that can change the scope.', submit: 'Estimate a range' },
    { id: 'proposal', label: 'Proposal draft', audience: 'freelancer', intro: 'Draft a response using only the experience and skills you provide.', submit: 'Draft proposal' },
    { id: 'resume', label: 'Resume review', audience: 'freelancer', intro: 'Review a pasted resume against a role. Contact details are redacted before any AI call.', submit: 'Review resume' },
    { id: 'skills', label: 'Skill gaps', audience: 'freelancer', intro: 'Compare your current skills to a target role and get a few concrete next steps.', submit: 'Explore skill gaps' },
  ].filter((item) => isFreelancer || item.audience === 'all');
  const tabs = root.querySelector('.ai-tools-tabs');
  const form = root.querySelector('[data-ai-form]');
  const result = root.querySelector('[data-ai-result]');
  const providerState = root.querySelector('[data-ai-provider-state]');
  let activeTool = tools[0];
  tabs.innerHTML = tools.map((item, index) => `<button type="button" role="tab" aria-selected="${index === 0}" class="${index === 0 ? 'is-active' : ''}" data-ai-tab="${item.id}"><span>0${index + 1}</span>${item.label}</button>`).join('');

  const renderForm = () => {
    const commonHead = `<div class="ai-form-intro"><span class="ai-tools-eyebrow">${activeTool.label.toUpperCase()}</span><h2>${activeTool.label}</h2><p>${activeTool.intro}</p></div>`;
    const forms = {
      recommend: '<label>What do you want to make?<textarea name="brief" rows="6" maxlength="3000" minlength="20" required placeholder="I need a mobile-first shop for handmade skincare, including product pages and a simple checkout…"></textarea></label>',
      estimate: '<label>Describe the project scope<textarea name="scope" rows="6" minlength="30" maxlength="4000" required placeholder="List the outcome, key pages or features, and any deadline you already know…"></textarea></label><label>Closest category<select name="category"><option>Design</option><option>Development</option><option>Writing</option><option>Marketing</option><option>Video</option><option>Other</option></select></label>',
      proposal: '<label>Project brief<textarea name="projectBrief" rows="5" minlength="30" maxlength="4000" required placeholder="Paste the client’s project description…"></textarea></label><label>Your relevant experience<textarea name="experience" rows="3" maxlength="3000" placeholder="Add real projects, outcomes, or client experience. Leave blank if you want a placeholder reminder."></textarea></label><label>Your skills<input name="skills" maxlength="700" placeholder="e.g. Figma, user research, responsive design"></label>',
      resume: '<label>Target role<input name="targetRole" required maxlength="120" placeholder="e.g. Product designer"></label><label>Resume text<textarea name="resumeText" rows="8" minlength="80" maxlength="15000" required placeholder="Paste the resume text you want reviewed…"></textarea></label>',
      skills: '<label>Target role or discipline<input name="targetRole" minlength="3" maxlength="120" required placeholder="e.g. Frontend developer"></label><label>Skills you already use<textarea name="currentSkills" rows="4" maxlength="1200" placeholder="Separate skills with commas…"></textarea></label>',
    };
    form.innerHTML = `${commonHead}${forms[activeTool.id]}<p class="ai-tool-feedback" data-ai-feedback role="status" hidden></p><button class="ai-tool-submit" type="submit">${activeTool.submit} <span>↗</span></button>`;
  };

  const renderResult = (data) => {
    result.replaceChildren();
    const badge = document.createElement('span');
    badge.className = `ai-result-source ${data.source === 'ai' ? 'is-ai' : 'is-fallback'}`;
    badge.textContent = data.source === 'ai' ? 'AI DRAFT · REVIEW BEFORE USE' : 'GUIDED FALLBACK · NO MODEL KEY CONNECTED';
    result.append(badge);
    const addHeading = (text) => { const heading = document.createElement('h3'); heading.textContent = text; result.append(heading); };
    const addParagraph = (text, className = 'ai-result-copy') => { const p = document.createElement('p'); p.className = className; p.textContent = text; result.append(p); };
    const addList = (title, items) => {
      if (!Array.isArray(items) || !items.length) return;
      const section = document.createElement('div'); section.className = 'ai-result-list';
      const heading = document.createElement('b'); heading.textContent = title; section.append(heading);
      const list = document.createElement('ul');
      items.forEach((item) => { const li = document.createElement('li'); li.textContent = typeof item === 'string' ? item : item?.skill || item?.reason || ''; list.append(li); });
      section.append(list); result.append(section);
    };
    const output = data.result;
    addHeading(activeTool.label);
    if (output.summary) addParagraph(output.summary);
    if (activeTool.id === 'recommend') {
      if (output.matches?.length) {
        output.matches.forEach((person) => {
          const card = document.createElement('a'); card.className = 'ai-match-card';
          card.href = `/marketplace?search=${encodeURIComponent(person.focus || person.name || '')}`;
          const identity = document.createElement('span');
          const name = document.createElement('b'); name.textContent = person.name || 'Independent freelancer';
          const focus = document.createElement('small'); focus.textContent = person.focus || 'Approved freelancer';
          const why = document.createElement('p'); why.textContent = person.reason || '';
          identity.append(name, focus, why);
          const arrow = document.createElement('span'); arrow.textContent = '↗';
          card.append(identity, arrow); result.append(card);
        });
      } else addParagraph('No close match among the profiles available right now. Browse all approved freelancers.', 'ai-result-copy');
    } else if (activeTool.id === 'estimate') {
      const price = document.createElement('div'); price.className = 'ai-estimate-range';
      const low = document.createElement('b'); low.textContent = formatRupees(output.low);
      const separator = document.createElement('span'); separator.textContent = 'to';
      const high = document.createElement('b'); high.textContent = formatRupees(output.high);
      price.append(low, separator, high); result.append(price);
      addParagraph('Indicative planning range · not a quote or promise of market pricing.');
      addList('Assumptions', output.assumptions); addList('Questions that affect scope', output.questions);
    } else if (activeTool.id === 'proposal') {
      const draft = document.createElement('textarea'); draft.className = 'ai-draft-output'; draft.readOnly = true; draft.value = output.draft || '';
      result.append(draft); addList('Before you use it', output.reminders);
      const copy = document.createElement('button'); copy.type = 'button'; copy.className = 'ai-copy-button'; copy.textContent = 'Copy draft';
      copy.addEventListener('click', async () => { try { await navigator.clipboard.writeText(draft.value); copy.textContent = 'Copied'; } catch { copy.textContent = 'Select and copy the draft'; } });
      result.append(copy);
    } else if (activeTool.id === 'resume') {
      addList('Strengths to evidence', output.strengths); addList('Areas to improve', output.improvementAreas); addList('Role keywords found', output.suggestedKeywords);
    } else {
      addList('Strengths', output.currentStrengths); addList('Priority gaps', output.priorityGaps); addList('Next steps', output.nextSteps);
    }
  };

  const initial = await fetch('/api/public-config', { headers: { Accept: 'application/json' }, cache: 'no-store' }).then((response) => response.json()).catch(() => ({}));
  providerState.querySelector('span').textContent = initial.aiConfigured ? 'AI service connected · review every result' : 'Guided fallback active · add a server AI key for model-generated help';
  providerState.classList.toggle('is-connected', Boolean(initial.aiConfigured));

  tabs.querySelectorAll('[data-ai-tab]').forEach((button) => button.addEventListener('click', () => {
    activeTool = tools.find((item) => item.id === button.dataset.aiTab) || tools[0];
    tabs.querySelectorAll('[data-ai-tab]').forEach((tab) => { tab.classList.toggle('is-active', tab === button); tab.setAttribute('aria-selected', String(tab === button)); });
    renderForm();
    result.innerHTML = '<span class="ai-result-icon">✳</span><b>Your project companion</b><p>Share only the details this tool needs. Results are drafts for you to review.</p>';
  }));

  root.querySelector('[data-ai-theme]')?.addEventListener('click', () => {
    const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('vibora:theme', theme); } catch { /* Theme is still applied to this page. */ }
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(form).entries());
    const feedback = form.querySelector('[data-ai-feedback]');
    const button = form.querySelector('[type="submit"]');
    button.disabled = true; button.textContent = 'Preparing a thoughtful response…';
    feedback.hidden = true;
    try {
      const { data: sessionResult } = await supabase.auth.getSession();
      const response = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionResult.session?.access_token || ''}` },
        body: JSON.stringify({ action: activeTool.id, ...fields }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || 'The assistant could not finish this request.');
      renderResult({ source: payload.source, result: payload });
    } catch (error) {
      feedback.hidden = false; feedback.textContent = error.message || 'Try again in a moment.';
    } finally {
      button.disabled = false; button.innerHTML = `${activeTool.submit} <span>↗</span>`;
    }
  });
  renderForm();
}
