import { getWorkspaceProfile, supabase } from './lib/supabase.js';
import { validateProjectDraft } from './marketplace-utils.js';
import { formatNationalPhoneInput, internationalPhoneOptions, normalizeWhatsAppNumber, readPhoneInput } from './phone-utils.js';
import { svgRadialRing } from './ecosystem.js';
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
let razorpayCheckoutPromise;
function loadRazorpayCheckout() {
  if (window.Razorpay) return Promise.resolve(true);
  if (!razorpayCheckoutPromise) razorpayCheckoutPromise = new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => { razorpayCheckoutPromise = null; resolve(false); };
    document.head.append(script);
  });
  return razorpayCheckoutPromise;
}
const newPaymentRequestKey = () => globalThis.crypto?.randomUUID?.()
  || 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const random = Math.floor(Math.random() * 16);
    return (char === 'x' ? random : (random & 0x3) | 0x8).toString(16);
  });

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
  root.innerHTML = `<main class="projects-shell"><header class="projects-topbar"><a class="projects-brand" href="/">vibora<span>.</span></a><nav aria-label="Workspace"><a href="/marketplace">Discover talent</a><a class="is-current" href="/projects">${isClient ? 'My projects' : 'Find projects'}</a><a href="/ecosystem">Ecosystem &amp; %</a><a href="/ai-tools">Assistant</a><a href="/activity">Activity & trust</a>${isClient ? '' : '<a href="/app">My studio</a>'}</nav><div class="projects-account"><button type="button" data-project-theme aria-label="Switch color theme">◐</button><span>${escape(profile.display_name || user.email?.split('@')[0] || 'Vibora member')}</span><button type="button" data-project-signout>Sign out</button></div></header><section class="projects-hero"><div><span class="projects-eyebrow">${isClient ? 'CLIENT WORKSPACE' : 'INDEPENDENT WORK'}</span><h1>${isClient ? 'Bring your next idea\nto life.' : 'Find work that\nfits your craft.'}</h1><p>${isClient ? 'Describe the problem, review freelancer proposals, then message your preferred person directly.' : 'Browse real project briefs, see what clients need, and send a thoughtful proposal.'}</p></div><div class="projects-count-card"><span>${isClient ? 'YOUR PROJECTS' : 'OPEN OPPORTUNITIES'}</span><b data-project-count>—</b><small>${isClient ? 'A clearer start for good work' : 'A good fit starts with a good brief'}</small></div></section><div class="projects-notice" data-project-notice hidden role="status"></div>${!accountActive ? '<div class="projects-review-notice"><b>Your freelancer profile is in review.</b><span>You can explore the marketplace, but project applications unlock after admin approval.</span><a href="/app">Complete your profile ↗</a></div>' : ''}<section class="projects-content"><div class="projects-section-head"><div><span class="projects-eyebrow">${isClient ? 'YOUR WORK, IN ONE PLACE' : 'PROJECT BOARD'}</span><h2>${isClient ? 'Project room' : 'Open projects'}</h2></div>${isClient ? '<button class="projects-primary" type="button" data-new-project>Post a project <span>＋</span></button><a class="projects-empty-secondary" href="/marketplace">Find a freelancer ↗</a>' : '<div class="project-filters"><label class="projects-search"><span aria-hidden="true">⌕</span><input data-project-search type="search" placeholder="Search projects" aria-label="Search projects"></label><select data-project-category aria-label="Filter by project category"><option value="">All categories</option><option>Design</option><option>Development</option><option>Writing</option><option>Marketing</option><option>Video</option><option>Other</option></select></div>'}</div>${isClient ? '<form class="project-create-form" data-project-create hidden><div class="project-form-heading"><b>Describe the problem you need solved</b><button type="button" data-cancel-project aria-label="Close form">×</button></div><label>What should we call this project?<input name="title" maxlength="120" required placeholder="e.g. A website that helps customers book appointments"></label><label>What problem are you trying to solve?<textarea name="description" rows="4" maxlength="5000" required minlength="30" placeholder="Explain what is difficult today, who it affects, what outcome you want, and any requirements or constraints…"></textarea></label><label>WhatsApp number <span class="profile-field-hint">Choose your country code, then enter your number</span><span class="phone-input phone-input--global"><select name="whatsapp_country" aria-label="WhatsApp country calling code">${internationalPhoneOptions()}</select><input name="whatsapp_number" type="tel" inputmode="tel" autocomplete="tel-national" maxlength="24" placeholder="Phone number" data-global-phone required></span></label><label class="profile-whatsapp-consent"><input name="whatsapp_public" type="checkbox" required><span>I agree that approved freelancers viewing my brief can see this number and contact me</span></label><p class="profile-field-hint">Your number is visible only to approved freelancers who can view your brief.</p><div class="project-form-grid"><label>Category<select name="category" required><option>Design</option><option>Development</option><option>Writing</option><option>Marketing</option><option>Video</option><option>Other</option></select></label><label>Currency<select name="currency"><option value="INR">INR · ₹</option><option value="USD">USD · $</option><option value="EUR">EUR · €</option><option value="GBP">GBP · £</option></select></label><label>Budget from<input name="budget_min" type="number" min="0" step="1" required placeholder="15000"></label><label>Budget up to<input name="budget_max" type="number" min="1" step="1" required placeholder="50000"></label><label class="project-deadline">Target date <span>optional</span><input name="deadline" type="date"></label></div><div class="project-form-foot"><small>Approved freelancers can review your problem and apply with their approach.</small><button class="projects-primary" type="submit">Publish brief <span>↗</span></button></div></form>' : ''}<div class="projects-list" data-project-list aria-live="polite"><div class="projects-loading"><i></i><p>Loading projects…</p></div></div></section><footer class="projects-footer"><span>VIBORA · INDEPENDENT WORK, HELD WITH CARE</span><a href="/marketplace">Browse freelancer profiles ↗</a></footer></main>`;
  if (isClient) root.querySelector('.projects-content')?.insertAdjacentHTML('afterbegin', `<form class="project-contact-settings" data-client-contact-settings><details ${normalizeWhatsAppNumber(user.user_metadata?.whatsapp_number || '', user.user_metadata?.whatsapp_country || 'IN') && user.user_metadata?.whatsapp_public === true ? '' : 'open'}><summary>Required WhatsApp contact preferences</summary><p>Your number is shared only with approved freelancers who can view your open briefs.</p><label>WhatsApp number <span class="profile-field-hint">Choose your country code, then enter your number</span><span class="phone-input phone-input--global"><select name="whatsapp_country" aria-label="WhatsApp country calling code">${internationalPhoneOptions(readPhoneInput(user.user_metadata?.whatsapp_number || '', user.user_metadata?.whatsapp_country || 'IN').country)}</select><input name="whatsapp_number" type="tel" inputmode="tel" autocomplete="tel-national" maxlength="24" placeholder="Phone number" data-global-phone required></span></label><label class="profile-whatsapp-consent"><input name="whatsapp_public" type="checkbox" required ${user.user_metadata?.whatsapp_public === true ? 'checked' : ''}><span>I agree that approved freelancers viewing my brief can see this number and contact me</span></label><button class="projects-empty-secondary" type="submit">Save contact preferences</button></details></form>`);
  if (isClient) root.querySelector('.projects-content')?.insertAdjacentHTML('afterbegin', `<section class="client-wallet" aria-labelledby="client-wallet-title"><div class="client-wallet-head"><span class="client-wallet-mark" aria-hidden="true">₹</span><div><span class="projects-eyebrow">VIBORA PAY · YOUR PREFERENCES</span><h2 id="client-wallet-title">Your payment wallet</h2><p>Save a UPI ID for faster checkout when payments are enabled.</p></div><span class="client-wallet-state" data-client-wallet-state>Loading…</span></div><div class="client-wallet-balance"><span>VIBORA BALANCE</span><strong>—</strong><small>Wallet balance is not available yet. No money is held in Vibora.</small></div><form class="client-wallet-form" data-client-wallet-form><label for="client-wallet-upi">Your UPI ID <small>Example: name@bank</small></label><div><input id="client-wallet-upi" name="upi_vpa" type="text" inputmode="email" maxlength="120" autocomplete="off" placeholder="yourname@bank" pattern="[A-Za-z0-9._-]{2,64}@[A-Za-z][A-Za-z0-9.-]{1,30}" aria-describedby="client-wallet-note"><button type="submit" class="projects-primary" data-client-wallet-save>Save UPI ID</button></div><p data-client-wallet-feedback role="status" hidden></p></form><div class="client-wallet-bank"><span aria-hidden="true">⌑</span><div><b>Bank transfer</b><small>Use your UPI ID only. Direct bank account linking is not available.</small></div><span>NOT CONNECTED</span></div><p class="client-wallet-note" id="client-wallet-note">This saves your UPI ID privately for your account; it does not connect a bank account, add funds, or make a payment. Never enter a UPI PIN, OTP, or bank password. Real payments remain in test mode until Vibora completes payment-provider onboarding.</p></section>`);
  if (isClient) {
    const savedPhone = readPhoneInput(user.user_metadata?.whatsapp_number || '', user.user_metadata?.whatsapp_country || 'IN');
    const phoneInput = root.querySelector('[data-project-create] [name="whatsapp_number"]');
    const projectPhoneCountry = root.querySelector('[data-project-create] [name="whatsapp_country"]');
    const consentInput = root.querySelector('[data-project-create] [name="whatsapp_public"]');
    if (phoneInput) phoneInput.value = savedPhone.nationalNumber;
    if (projectPhoneCountry) projectPhoneCountry.value = savedPhone.country;
    const settingsPhone = root.querySelector('[data-client-contact-settings] [name="whatsapp_number"]');
    const settingsCountry = root.querySelector('[data-client-contact-settings] [name="whatsapp_country"]');
    if (settingsPhone) settingsPhone.value = savedPhone.nationalNumber;
    if (settingsCountry) settingsCountry.value = savedPhone.country;
    root.querySelectorAll('[data-global-phone]').forEach((input) => input.addEventListener('input', () => { const select = input.form?.elements.namedItem('whatsapp_country'); const country = select?.value || 'IN'; if (select && input.value.trim().startsWith('+')) { const detected = readPhoneInput(input.value, country); if (detected.country !== country) select.value = detected.country; } const formatted = formatNationalPhoneInput(input.value, country); if (formatted !== input.value) input.value = formatted; }));
    root.querySelectorAll('[name="whatsapp_country"]').forEach((select) => select.addEventListener('change', () => { const input = select.form?.elements.namedItem('whatsapp_number'); if (input) input.value = formatNationalPhoneInput(input.value, select.value); }));
    if (consentInput) consentInput.checked = user.user_metadata?.whatsapp_public === true;
  }
  if (!isClient && accountActive) root.querySelector('.projects-section-head')?.insertAdjacentHTML('beforeend', '<button class="projects-empty-secondary" type="button" data-refresh-projects>Refresh new briefs ↻</button>');

  const list = root.querySelector('[data-project-list]');
  const notice = root.querySelector('[data-project-notice]');
  const count = root.querySelector('[data-project-count]');
  const setNotice = (message, isError = false) => {
    notice.hidden = !message;
    notice.classList.toggle('is-error', isError);
    notice.textContent = message || '';
  };
  if (isClient) {
    const walletForm = root.querySelector('[data-client-wallet-form]');
    const walletInput = walletForm?.elements.namedItem('upi_vpa');
    const walletState = root.querySelector('[data-client-wallet-state]');
    const walletFeedback = root.querySelector('[data-client-wallet-feedback]');
    const walletTable = 'vibora_payment_preferences';
    const setWalletFeedback = (message, isError = false) => {
      if (!walletFeedback) return;
      walletFeedback.hidden = !message;
      walletFeedback.textContent = message || '';
      walletFeedback.classList.toggle('is-error', isError);
    };
    const loadClientWallet = async () => {
      const { data, error } = await supabase.from(walletTable).select('upi_vpa').eq('user_id', user.id).maybeSingle();
      if (error) {
        walletState.textContent = 'Setup needed';
        setWalletFeedback(error.code === '42P01' || error.code === 'PGRST205'
          ? 'Run supabase/vibora-pay.sql in Supabase SQL Editor, then reload this page.'
          : 'Your private payment preference could not be loaded. Please try again.', true);
        return;
      }
      walletInput.value = data?.upi_vpa || '';
      walletState.textContent = data?.upi_vpa ? 'UPI ID saved' : 'Not connected';
      walletState.dataset.state = data?.upi_vpa ? 'ready' : 'empty';
    };
    walletForm?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const value = String(walletInput?.value || '').trim();
      const vpaPattern = /^[A-Za-z0-9._-]{2,64}@[A-Za-z][A-Za-z0-9.-]{1,30}$/;
      if (value && !vpaPattern.test(value)) {
        setWalletFeedback('Enter a valid UPI ID, such as name@bank, or leave it empty to remove it.', true);
        walletInput?.focus();
        return;
      }
      const button = walletForm.querySelector('[data-client-wallet-save]');
      button.disabled = true;
      walletState.textContent = 'Saving…';
      setWalletFeedback('');
      try {
        const { error } = await supabase.from(walletTable).upsert({ user_id: user.id, account_role: 'client', upi_vpa: value || null }, { onConflict: 'user_id' });
        if (error) throw error;
        walletState.textContent = value ? 'UPI ID saved' : 'Not connected';
        walletState.dataset.state = value ? 'ready' : 'empty';
        setWalletFeedback(value ? 'Saved privately to your account. This does not initiate a charge.' : 'Your UPI ID preference was removed.');
      } catch (error) {
        walletState.textContent = 'Not saved';
        walletState.dataset.state = 'error';
        setWalletFeedback(error?.code === '42P01' || error?.code === 'PGRST205'
          ? 'Run supabase/vibora-pay.sql in Supabase SQL Editor before saving.'
          : 'Could not save the UPI ID. Check your connection and try again.', true);
      } finally {
        button.disabled = false;
      }
    });
    void loadClientWallet();
  }
  root.querySelector('[data-project-theme]')?.addEventListener('click', () => {
    const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('vibora:theme', theme); } catch { /* Keep the selected theme for this page. */ }
  });
  root.querySelector('[data-refresh-projects]')?.addEventListener('click', () => void loadProjects());
  const backendHint = (error) => ['PGRST202', '42883'].includes(error?.code)
    ? 'Run supabase/marketplace-agreement.sql after the marketplace and freelancer workspace SQL, then reload this page.'
    : ['42P01', 'PGRST205', 'PGRST204'].includes(error?.code)
      ? 'Run supabase/marketplace.sql in your Supabase SQL Editor, then reload this page.'
    : error?.message || 'Please try again.';

  async function loadProjects() {
    await Promise.all(activeProjectChatChannels.map((channel) => supabase.removeChannel(channel).catch(() => {})));
    activeProjectChatChannels = [];
    list.innerHTML = '<div class="projects-loading"><i></i><p>Loading projects…</p></div>';
    const { data: projects, error } = isClient
      ? await supabase.from('projects').select('*').eq('client_id', user.id).order('created_at', { ascending: false }).limit(100)
      : accountActive
        ? await supabase.from('projects').select('*').or('status.eq.open,status.eq.awaiting_freelancer,status.eq.in_progress').order('created_at', { ascending: false }).limit(100)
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
    let ecosystemProjectsById = new Map();
    try {
      const { data: authData } = await supabase.auth.getSession();
      const token = authData.session?.access_token || '';
      if (token) {
        const ecoResp = await fetch('/api/ecosystem', { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
        if (ecoResp.ok) {
          const ecoJson = await ecoResp.json().catch(() => ({}));
          for (const ep of ecoJson.projects || []) ecosystemProjectsById.set(ep.id, ep);
        }
      }
    } catch { /* ignore if offline */ }
    if (isClient) {
      const { data, error: proposalError } = await supabase.from('proposals').select('*').in('project_id', rows.map((project) => project.id)).order('created_at', { ascending: false }).limit(500);
      if (proposalError) setNotice(`Projects loaded, but proposals could not be loaded: ${backendHint(proposalError)}`, true);
      proposalRows = data || [];
      try {
        const { data: authData } = await supabase.auth.getSession();
        const response = await fetch('/api/freelancers', { headers: { Accept: 'application/json', Authorization: `Bearer ${authData.session?.access_token || ''}` }, cache: 'no-store' });
        const result = await response.json();
        if (response.ok && Array.isArray(result.people)) publicFreelancers = result.people;
      } catch { /* Proposal IDs remain available if the directory is temporarily offline. */ }
    } else {
      const { data, error: proposalError } = await supabase.from('proposals').select('id, project_id, status').eq('freelancer_id', user.id).limit(500);
      if (proposalError) setNotice(`Projects loaded, but your proposals could not be loaded: ${backendHint(proposalError)}`, true);
      proposalRows = data || [];
    }

    list.innerHTML = rows.map((project) => {
      const projectProposals = proposalRows.filter((proposal) => proposal.project_id === project.id && proposal.status !== 'declined');
      const matchedFreelancer = (id) => publicFreelancers.find((person) => person.id === id);
      const details = `<span class="project-tag">${escape(project.category)}</span><span class="project-tag project-tag--muted">${escape(project.status.replaceAll('_', ' '))}</span><span class="project-meta">${escape(money(project.budget_min, project.currency))} – ${escape(money(project.budget_max, project.currency))}</span><span class="project-meta">Target · ${escape(date(project.deadline))}</span>`;
      const clientApplications = isClient ? `<div class="project-proposals"><b>Proposals <span>${projectProposals.length}</span></b>${projectProposals.length ? projectProposals.map((proposal) => {
        const freelancer = matchedFreelancer(proposal.freelancer_id);
        const profileHref = `/marketplace?profile=${encodeURIComponent(proposal.freelancer_id)}`;
        const selectedForContact = ['client_selected', 'accepted'].includes(proposal.status)
          && ['awaiting_freelancer', 'in_progress'].includes(project.status);
        const contactLink = selectedForContact
          ? `<button type="button" class="project-whatsapp-contact" data-contact-freelancer="${escape(project.id)}" data-freelancer-id="${escape(proposal.freelancer_id)}" data-proposal-id="${escape(proposal.id)}">Open detailed WhatsApp draft ↗</button>`
          : proposal.status === 'submitted' && project.status === 'open'
            ? '<span>Accept this proposal to unlock the freelancer’s WhatsApp contact.</span>'
            : '<span>WhatsApp contact is available only for the proposal you select.</span>';
        return `<article class="project-proposal"><div><strong>${escape(freelancer?.name || `Freelancer ${proposal.freelancer_id.slice(0, 8)}`)}</strong><small>${escape(freelancer?.focus || 'Vibora freelancer')}</small><p>${escape(proposal.cover_note)}</p><div class="project-proposal-links"><a href="${profileHref}">View full Vibora profile ↗</a>${contactLink}</div></div><div class="proposal-offer"><b>${escape(money(proposal.proposed_amount, proposal.currency))}</b><small>${proposal.delivery_days} days</small><span class="proposal-state">${escape(proposal.status === 'client_selected' ? 'awaiting freelancer' : proposal.status)}</span>${proposal.status === 'submitted' && project.status === 'open' ? `<button type="button" data-accept-proposal="${escape(proposal.id)}">Accept proposal</button><button type="button" data-decline-proposal="${escape(proposal.id)}">Decline</button>` : proposal.status === 'client_selected' ? `<button type="button" data-decline-proposal="${escape(proposal.id)}">Cancel invitation</button>` : ''}</div></article>`;
      }).join('') : '<p class="project-subtle">Proposals will appear here when freelancers apply.</p>'}</div>` : '';
      const ownProposal = projectProposals[0];
      const selectedResponse = ownProposal?.status === 'client_selected' ? `<div class="proposal-response"><b>The client selected your proposal.</b><p>Accept to start the project and save it to your private work list, or decline the invitation.</p><button type="button" class="projects-primary" data-freelancer-confirm="${escape(ownProposal.id)}" data-accept="true">Accept project ↗</button><button type="button" class="projects-empty-secondary" data-freelancer-confirm="${escape(ownProposal.id)}" data-accept="false">Decline invitation</button></div>` : '';
      const freelancerApply = !isClient ? `<p class="project-proposal-count">${ownProposal ? `Your proposal · ${escape(ownProposal.status === 'client_selected' ? 'selected by client' : ownProposal.status)}` : 'Interested in the work?'}</p>${selectedResponse}${accountActive ? `<button type="button" class="projects-empty-secondary project-contact-client" data-contact-client="${escape(project.id)}">Contact client on WhatsApp ↗</button>` : ''}${projectProposals.length ? '' : accountActive ? `<details class="proposal-compose"><summary>Send a proposal ↗</summary><form data-proposal-form="${escape(project.id)}"><label>Your note<textarea name="cover_note" minlength="30" maxlength="3000" required placeholder="Tell the client how you would approach this work…"></textarea></label><div><label>Your price<input type="number" min="1" step="1" name="proposed_amount" required></label><label>Days to deliver<input type="number" min="1" max="3650" name="delivery_days" required></label></div><button type="submit" class="projects-primary">Submit proposal ↗</button></form></details>` : ''}` : '';
      const selectedProposal = projectProposals.find((proposal) => proposal.status === 'accepted');
      const paymentControl = isClient && ['in_progress', 'completed'].includes(project.status) && selectedProposal
        ? `<div class="project-payment-box"><div><b>Project payment &amp; escrow</b><small>${project.currency === 'INR' ? 'Pay via UPI, Card, or Netbanking through Razorpay, then release payout to the freelancer’s saved UPI ID.' : 'Razorpay checkout currently supports INR projects only.'}</small></div>${project.currency === 'INR' ? `<div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="projects-primary" data-test-payment data-project="${escape(project.id)}" data-proposal="${escape(selectedProposal.id)}">Pay escrow (UPI / Card) ↗</button><button type="button" class="projects-empty-secondary" data-release-payout="${escape(project.id)}">Release payout ↗</button></div>` : ''}</div>`
        : '';
      const canChat = (isClient && project.status === 'in_progress') || (!isClient && selectedProposal);
      const projectChat = canChat ? `<details class="project-chat" data-project-chat="${escape(project.id)}"><summary>Open project conversation <span>Live for both project members</span></summary><button type="button" class="project-chat-older" data-chat-older hidden>Load earlier messages</button><div class="project-chat-messages" data-chat-messages aria-live="polite"><p class="project-chat-empty">Say hello and align on the first step.</p></div><form class="project-chat-form" data-chat-form="${escape(project.id)}"><label class="sr-only" for="project-message-${escape(project.id)}">Write a message</label><textarea id="project-message-${escape(project.id)}" name="body" rows="2" maxlength="3000" placeholder="Write a message…" required></textarea><button type="submit" aria-label="Send message">↗</button></form></details>` : '';
      const ecoProj = ecosystemProjectsById.get(project.id);
      const showProgress = ['in_progress', 'completed'].includes(project.status) && (isClient || selectedProposal);
      const milestones = ecoProj?.milestones || [];
      const overallPct = ecoProj?.overallPercent ?? (project.status === 'completed' ? 100 : 25);
      const progressPanel = showProgress ? `
        <section class="project-progress-panel" aria-label="Live work progress">
          <div class="project-progress-head">
            <div style="display:flex;align-items:center;gap:12px">
              ${svgRadialRing(overallPct, '#7c3aed', 'Project Progress', 62)}
              <div>
                <b style="display:block;font-size:13px">Live Work Progress · ${overallPct}% Complete</b>
                <small style="color:#78656e">Visible in real time to both Client &amp; Freelancer · <a href="/ecosystem" style="color:#6d28d9">Open full analytics ↗</a></small>
              </div>
            </div>
          </div>
          <div class="project-progress-bar-track"><div class="project-progress-bar-fill" style="width:${overallPct}%"></div></div>
          ${milestones.length ? milestones.map((m) => `
            <div class="milestone-row">
              <div>
                <b style="font-size:12px">${escape(m.title)}</b>
                <small style="display:block;color:#78656e">${m.progress_percent}% · ${escape(m.status.replace('_', ' '))} · ${m.weight_percent}% weight</small>
              </div>
              <div class="milestone-controls">
                ${!isClient && m.status !== 'approved' ? `<button type="button" class="projects-empty-secondary" data-ms-step="${escape(m.id)}" data-ms-pct="${Math.min(100, (Number(m.progress_percent) || 0) + 25)}">+25%</button>` : ''}
                ${!isClient && m.status !== 'approved' && m.status !== 'in_review' ? `<button type="button" class="projects-empty-secondary" data-ms-review="${escape(m.id)}">Submit review</button>` : ''}
                ${isClient && m.status !== 'approved' ? `<button type="button" class="projects-primary" data-ms-approve="${escape(m.id)}">Approve 100% ✓</button>` : ''}
              </div>
            </div>`).join('') : '<small style="display:block;color:#78656e;margin-bottom:8px">No milestones added yet. Add one below to track exact % completion.</small>'}
          <form class="milestone-add-form" data-ms-add="${escape(project.id)}" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">
            <input name="title" required minlength="3" maxlength="120" placeholder="Add milestone (e.g. UI Prototype, API Integration)" style="flex:1;min-width:180px;padding:7px 10px;border:1px solid rgba(75,48,59,0.2);border-radius:8px">
            <input name="weightPercent" type="number" min="5" max="100" value="25" style="width:76px;padding:7px 8px;border:1px solid rgba(75,48,59,0.2);border-radius:8px" title="Weight %">
            <button type="submit" class="projects-empty-secondary">+ Add milestone</button>
          </form>
        </section>` : '';
      const canDeleteProject = isClient && ['open', 'cancelled', 'awaiting_freelancer'].includes(project.status);
      const deleteProject = canDeleteProject ? `<button type="button" class="project-delete-button" data-delete-project="${escape(project.id)}">Delete project</button>` : '';
      return `<article class="project-card" id="project-${escape(project.id)}" data-project-card><div class="project-card-heading"><span class="project-index">${escape(project.category.toUpperCase())} · ${escape(new Date(project.created_at).toLocaleDateString(undefined, { month: 'short', year: 'numeric' }))}</span><h3>${escape(project.title)}</h3><p>${escape(project.description)}</p></div><div class="project-card-meta">${details}</div>${progressPanel}${clientApplications}${paymentControl}${freelancerApply}${projectChat}${deleteProject}</article>`;
    }).join('') + '<div class="projects-filter-empty" data-filter-empty hidden>No projects match these filters. Try a different search or category.</div>';

    root.querySelectorAll('[data-ms-add]').forEach((form) => form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const fd = new FormData(form);
      const sessionResult = await supabase.auth.getSession();
      const token = sessionResult.data.session?.access_token;
      if (!token) return;
      const resp = await fetch('/api/ecosystem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          action: 'create_milestone',
          projectId: form.dataset.msAdd,
          title: String(fd.get('title') || ''),
          weightPercent: Number(fd.get('weightPercent') || 25),
        }),
      });
      const j = await resp.json().catch(() => ({}));
      if (!resp.ok) { setNotice(j.error || 'Could not add milestone.', true); return; }
      setNotice(`Milestone added. Project progress is ${j.overallPercent}%.`);
      await loadProjects();
    }));

    const updateMilestone = async (milestoneId, payload) => {
      const sessionResult = await supabase.auth.getSession();
      const token = sessionResult.data.session?.access_token;
      if (!token) return;
      const resp = await fetch('/api/ecosystem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: 'update_milestone', milestoneId, ...payload }),
      });
      const j = await resp.json().catch(() => ({}));
      if (!resp.ok) { setNotice(j.error || 'Could not update milestone.', true); return; }
      setNotice(`Progress updated (${j.overallPercent}% overall).`);
      await loadProjects();
    };
    root.querySelectorAll('[data-ms-step]').forEach((btn) => btn.addEventListener('click', () => updateMilestone(btn.dataset.msStep, { progressPercent: Number(btn.dataset.msPct), status: 'in_progress' })));
    root.querySelectorAll('[data-ms-review]').forEach((btn) => btn.addEventListener('click', () => updateMilestone(btn.dataset.msReview, { progressPercent: 100, status: 'in_review' })));
    root.querySelectorAll('[data-ms-approve]').forEach((btn) => btn.addEventListener('click', () => updateMilestone(btn.dataset.msApprove, { progressPercent: 100, status: 'approved' })));

    root.querySelectorAll('[data-delete-project]').forEach((button) => button.addEventListener('click', async () => {
      if (!isClient || !window.confirm('Delete this project? Its proposals and project messages will also be permanently deleted.')) return;
      const projectId = button.dataset.deleteProject;
      button.disabled = true;
      try {
        const sessionResult = await supabase.auth.getSession();
        const accessToken = sessionResult.data.session?.access_token;
        if (accessToken) {
          const response = await fetch('/api/project-delete', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${accessToken}`,
            },
            body: JSON.stringify({ projectId }),
          });
          const contentType = String(response.headers.get('content-type') || '').toLowerCase();
          if (contentType.includes('application/json')) {
            const result = await response.json().catch(() => ({}));
            if (!response.ok || !result.deleted) {
              setNotice(result.error || 'Project could not be deleted. Try again in a moment.', true);
              button.disabled = false;
              return;
            }
            setNotice('Project deleted.');
            await loadProjects();
            return;
          }
        }
        const { data: deletedRows, error: deleteError } = await supabase
          .from('projects')
          .delete()
          .eq('id', projectId)
          .eq('client_id', user.id)
          .select('id');
        if (deleteError || !deletedRows?.length) {
          setNotice(deleteError?.code === '42501'
            ? 'Client project deletion is not enabled in Supabase yet. Run supabase/marketplace-project-delete.sql, then refresh.'
            : 'Project could not be deleted. Try again in a moment.', true);
          button.disabled = false;
          return;
        }
        setNotice('Project deleted.');
        await loadProjects();
      } catch {
        setNotice('Project could not be deleted. Check your connection and try again.', true);
        button.disabled = false;
      }
    }));
    root.querySelectorAll('[data-test-payment]').forEach((button) => button.addEventListener('click', async () => {
      button.disabled = true;
      setNotice('Preparing Razorpay checkout…');
      try {
        if (!await loadRazorpayCheckout()) throw new Error('Razorpay Checkout could not load. Check your connection and try again.');
        const sessionResult = await supabase.auth.getSession();
        const accessToken = sessionResult.data.session?.access_token;
        if (!accessToken) throw new Error('Your sign-in expired. Sign in again to continue.');
        const requestKey = button.dataset.requestKey || newPaymentRequestKey();
        button.dataset.requestKey = requestKey;
        const orderResponse = await fetch('/api/payment-order', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
          body: JSON.stringify({ project_id: button.dataset.project, proposal_id: button.dataset.proposal, request_key: requestKey }),
        });
        const orderResult = await orderResponse.json().catch(() => ({}));
        if (!orderResponse.ok) {
          button.dataset.requestKey = '';
          throw new Error(orderResult.error || 'Checkout is unavailable.');
        }
        const isLive = orderResult.mode === 'live';
        const savedUpi = root.querySelector('[data-client-wallet-form] [name="upi_vpa"]')?.value?.trim() || '';
        const checkout = new window.Razorpay({
          key: orderResult.key_id,
          amount: orderResult.amount,
          currency: orderResult.currency,
          name: isLive ? 'Vibora · Project Escrow' : 'Vibora · Test checkout',
          description: isLive ? 'Project milestone escrow payment' : 'Sandbox transaction · no real payment',
          order_id: orderResult.order_id,
          prefill: {
            email: user.email || '',
            ...(savedUpi ? { vpa: savedUpi } : {}),
          },
          theme: { color: '#6d1d3a' },
          handler: async (confirmation) => {
            setNotice('Verifying payment with Razorpay…');
            const verifyResponse = await fetch('/api/payment-verify', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
              body: JSON.stringify({
                transaction_id: orderResult.transaction_id,
                razorpay_order_id: confirmation.razorpay_order_id,
                razorpay_payment_id: confirmation.razorpay_payment_id,
                razorpay_signature: confirmation.razorpay_signature,
              }),
            });
            const verifyResult = await verifyResponse.json().catch(() => ({}));
            if (!verifyResponse.ok) { setNotice(verifyResult.error || 'Payment verification is still pending. Refresh the project in a moment.', true); return; }
            setNotice(isLive ? 'Payment verified and captured! You can release payout once milestones are approved.' : 'Sandbox payment verified. No real money was collected or paid out.');
            await loadProjects();
          },
          modal: { ondismiss: () => setNotice('Checkout closed.') },
        });
        checkout.on('payment.failed', () => setNotice('Razorpay payment failed. Please check your payment method and try again.', true));
        checkout.open();
        setNotice(isLive ? 'Razorpay live checkout opened. Complete payment via UPI, Card, or Netbanking.' : 'Razorpay sandbox opened. Use test-mode payment details only.');
      } catch (error) {
        setNotice(error?.message || 'Checkout could not start.', true);
      } finally {
        button.disabled = false;
      }
    }));

    root.querySelectorAll('[data-release-payout]').forEach((button) => button.addEventListener('click', async () => {
      if (!window.confirm('Release captured payment to the freelancer’s saved UPI ID?')) return;
      button.disabled = true;
      try {
        const sessionResult = await supabase.auth.getSession();
        const accessToken = sessionResult.data.session?.access_token;
        if (!accessToken) throw new Error('Your sign-in expired. Sign in again.');
        const resp = await fetch('/api/payment-payout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
          body: JSON.stringify({ project_id: button.dataset.releasePayout }),
        });
        const j = await resp.json().catch(() => ({}));
        if (!resp.ok) throw new Error(j.error || 'Could not release payout.');
        setNotice(`Payout ${j.payout_status} to ${j.payout_upi_vpa} (${j.payout_reference}).`);
        await loadProjects();
      } catch (error) {
        setNotice(error?.message || 'Could not release payout.', true);
      } finally {
        button.disabled = false;
      }
    }));

    root.querySelectorAll('[data-accept-proposal]').forEach((button) => button.addEventListener('click', async () => {
      if (!window.confirm('Accept this freelancer’s proposal? Their WhatsApp contact will unlock for this project. Work starts after they confirm. Vibora does not collect or hold payment.')) return;
      button.disabled = true;
      const { data: agreementReady, error: readinessError } = await supabase.rpc('vibora_marketplace_agreement_ready');
      if (readinessError || agreementReady !== true) {
        setNotice(readinessError ? backendHint(readinessError) : 'Run supabase/marketplace-agreement.sql before sending project invitations.', true);
        button.disabled = false;
        return;
      }
      const { error: acceptError } = await supabase.rpc('accept_vibora_proposal', { p_proposal_id: button.dataset.acceptProposal });
      if (acceptError) { setNotice(backendHint(acceptError), true); button.disabled = false; return; }
      setNotice('Proposal accepted. WhatsApp contact is unlocked for this project. Work starts after the freelancer confirms.');
      await loadProjects();
    }));
    root.querySelectorAll('[data-decline-proposal]').forEach((button) => button.addEventListener('click', async () => {
      if (!window.confirm('Decline this proposal? The freelancer will be notified.')) return;
      button.disabled = true;
      const { error: declineError } = await supabase.rpc('decline_vibora_proposal', { p_proposal_id: button.dataset.declineProposal });
      if (declineError) { setNotice(backendHint(declineError), true); button.disabled = false; return; }
      setNotice('Proposal removed from your active list. You can still review other applicants.');
      await loadProjects();
    }));
    root.querySelectorAll('[data-freelancer-confirm]').forEach((button) => button.addEventListener('click', async () => {
      const accept = button.dataset.accept === 'true';
      if (accept && !window.confirm('Accept this project? It will be added to your private work list. No payment is collected by Vibora.')) return;
      button.disabled = true;
      const { error: confirmationError } = await supabase.rpc('confirm_vibora_proposal', { p_proposal_id: button.dataset.freelancerConfirm, p_accept: accept });
      if (confirmationError) { setNotice(backendHint(confirmationError), true); button.disabled = false; return; }
      setNotice(accept ? 'Project accepted and added to your private work list.' : 'Invitation declined. The client can review other proposals.');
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
    root.querySelectorAll('[data-contact-freelancer]').forEach((button) => button.addEventListener('click', async () => {
      const popup = window.open('about:blank', '_blank');
      if (popup) popup.opener = null;
      button.disabled = true;
      try {
        const { data: authData } = await supabase.auth.getSession();
        const response = await fetch(`/api/freelancer-contact?projectId=${encodeURIComponent(button.dataset.contactFreelancer)}&freelancerId=${encodeURIComponent(button.dataset.freelancerId)}`, {
          headers: { Authorization: `Bearer ${authData.session?.access_token || ''}`, Accept: 'application/json' },
          cache: 'no-store',
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || 'Freelancer contact is unavailable.');
        if (!result.contactAvailable) {
          popup?.close();
          setNotice('This freelancer has not shared a WhatsApp number. You can still continue in the Vibora project room.');
          return;
        }
        const project = rows.find((item) => item.id === button.dataset.contactFreelancer);
        const proposal = proposalRows.find((item) => item.id === button.dataset.proposalId);
        if (!project || !proposal) throw new Error('Project or proposal details are not available. Refresh and try again.');
        const compact = (value, max) => {
          const text = String(value || '').replace(/\s+/g, ' ').trim();
          return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
        };
        const clientName = String(user.user_metadata?.display_name || user.user_metadata?.full_name || user.email?.split('@')[0] || 'Your Vibora client').slice(0, 72);
        const projectRoom = `${VIBORA_PUBLIC_ORIGIN}/projects#project-${project.id}`;
        const profileHref = `${VIBORA_PUBLIC_ORIGIN}/marketplace?profile=${encodeURIComponent(button.dataset.freelancerId)}`;
        const message = [
          `Hi ${result.freelancerName}! 👋`,
          '',
          `I reviewed and selected your proposal on Vibora. Your approach looks like a strong fit. I’d love to align on the next steps.`,
          '',
          '*PROJECT REQUIREMENTS*',
          `${project.title}`,
          compact(project.description, 1700),
          `Category: ${project.category}`,
          `Budget: ${money(project.budget_min, project.currency)} – ${money(project.budget_max, project.currency)}`,
          `Target date: ${date(project.deadline)}`,
          '',
          '*YOUR PROPOSAL*',
          compact(proposal.cover_note, 1500),
          `Your proposed fee: ${money(proposal.proposed_amount, proposal.currency)}`,
          `Delivery estimate: ${proposal.delivery_days} days`,
          '',
          `Client: ${clientName}`,
          `Full project room: ${projectRoom}`,
          `Your Vibora profile: ${profileHref}`,
        ].filter(Boolean).join('\n');
        const href = `https://wa.me/${encodeURIComponent(result.whatsappNumber)}?text=${encodeURIComponent(message)}`;
        if (popup) popup.location.href = href;
        else window.location.assign(href);
      } catch (error) {
        popup?.close();
        setNotice(error.message || 'Freelancer contact is unavailable.', true);
      } finally {
        button.disabled = false;
      }
    }));

    root.querySelectorAll('[data-contact-client]').forEach((button) => button.addEventListener('click', async () => {
      const popup = window.open('about:blank', '_blank');
      if (popup) popup.opener = null;
      button.disabled = true;
      try {
        const { data: authData } = await supabase.auth.getSession();
        const response = await fetch(`/api/project-contact?projectId=${encodeURIComponent(button.dataset.contactClient)}`, {
          headers: { Authorization: `Bearer ${authData.session?.access_token || ''}`, Accept: 'application/json' },
          cache: 'no-store',
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || 'Client contact is unavailable.');
        if (!result.contactAvailable) {
          popup?.close();
          setNotice('This client has not shared a WhatsApp number. You can still send a proposal through Vibora.');
          return;
        }
        const message = `Hi ${result.clientName}, I saw your project “${result.projectTitle}” on Vibora. I’m interested and would be happy to discuss how I can help.`;
        const href = `https://wa.me/${encodeURIComponent(result.whatsappNumber)}?text=${encodeURIComponent(message)}`;
        if (popup) popup.location.href = href;
        else window.location.assign(href);
      } catch (error) {
        popup?.close();
        setNotice(error.message || 'Client contact is unavailable.', true);
      } finally {
        button.disabled = false;
      }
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
  root.querySelector('[data-client-contact-settings]')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    const enabled = fields.whatsapp_public === 'on';
    const phone = normalizeWhatsAppNumber(fields.whatsapp_number, fields.whatsapp_country || 'IN');
    if (!/^\+\d{8,15}$/.test(phone) || !enabled) { setNotice('Choose your country code, enter a valid WhatsApp number, and agree to share it with approved freelancers viewing your briefs.', true); return; }
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    const { error: saveError } = await supabase.auth.updateUser({ data: { whatsapp_number: phone, whatsapp_public: enabled } });
    if (saveError) setNotice(saveError.message || 'Contact preferences could not be saved.', true);
    else { user.user_metadata = { ...user.user_metadata, whatsapp_number: phone, whatsapp_country: fields.whatsapp_country || 'IN', whatsapp_public: enabled }; setNotice('Your contact preferences are saved. Approved freelancers who can view your open briefs may contact you on WhatsApp.'); }
    button.disabled = false;
  });
  root.querySelector('[data-new-project]')?.addEventListener('click', () => { createForm.hidden = !createForm.hidden; });
  root.querySelector('[data-cancel-project]')?.addEventListener('click', () => { createForm.hidden = true; });
  createForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(createForm));
    const draft = validateProjectDraft(fields);
    if (draft.error) { setNotice(draft.error, true); return; }
    const shareWhatsapp = fields.whatsapp_public === 'on';
    const whatsappNumber = normalizeWhatsAppNumber(fields.whatsapp_number, fields.whatsapp_country || 'IN');
    if (!/^\+\d{8,15}$/.test(whatsappNumber) || !shareWhatsapp) {
      setNotice('Choose your country code, enter a valid WhatsApp number, and agree to share it with approved freelancers viewing this brief.', true);
      return;
    }
    const submit = createForm.querySelector('[type="submit"]');
    submit.disabled = true;
    const { error: contactError } = await supabase.auth.updateUser({ data: { whatsapp_number: whatsappNumber, whatsapp_country: fields.whatsapp_country || 'IN', whatsapp_public: shareWhatsapp } });
    if (contactError) { setNotice(contactError.message || 'WhatsApp contact preference could not be saved.', true); submit.disabled = false; return; }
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
