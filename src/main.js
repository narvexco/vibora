import './style.scss';
import './premium-motion.scss';
import './admin-reports.scss';
import { renderProjectsPage } from './projects.js';
import { renderAiToolsPage } from './ai-tools.js';
import { renderOperationsPage } from './operations.js';
import { renderEcosystemPage } from './ecosystem.js';
import { rankFreelancers } from './marketplace-utils.js';
import { openFreelancerProfileEditor } from './freelancer-profile-editor.js';
import { getPostAuthDestination } from './lib/auth-navigation.js';
import { checkGoogleOAuthProvider, fastSignOut, getWorkspaceProfile, initializeSupabase, recordAuthEvent, supabase, supabaseConfigured } from './lib/supabase.js';

const VIBORA_PRODUCTION_ORIGIN = import.meta.env.VITE_PUBLIC_APP_URL?.trim() || 'https://vibora-psi.vercel.app';
function publicFreelancerAvatarUrl(userId, path) {
  if (!supabase || typeof path !== 'string' || !new RegExp(`^${userId}/avatar\\.(?:jpg|png|webp)$`).test(path)) return '';
  return supabase.storage.from('vibora-avatars').getPublicUrl(path).data.publicUrl || '';
}
function applyTheme(theme, save = false) {
  const selected = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = selected;
  if (save) {
    try { localStorage.setItem('vibora:theme', selected); } catch { /* Theme still applies for this page. */ }
  }
  document.querySelectorAll('[data-theme-toggle]').forEach((button) => {
    button.setAttribute('aria-label', `Switch to ${selected === 'dark' ? 'light' : 'dark'} theme`);
    button.setAttribute('aria-pressed', String(selected === 'dark'));
  });
}
function themeToggleMarkup() {
  const dark = document.documentElement.dataset.theme === 'dark';
  return `<button type="button" class="theme-toggle" data-theme-toggle aria-label="Switch to ${dark ? 'light' : 'dark'} theme" aria-pressed="${dark}"><svg class="theme-toggle__sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/></svg><svg class="theme-toggle__moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.8 15.4A8.7 8.7 0 0 1 8.6 3.2 8.8 8.8 0 1 0 20.8 15.4Z"/></svg><span class="sr-only">Switch theme</span></button>`;
}
function authRedirectUrl(path, params = {}) {
  const localHost = ['localhost', '127.0.0.1'].includes(window.location.hostname);
  const base = localHost ? window.location.origin : VIBORA_PRODUCTION_ORIGIN;
  const target = new URL(path, base);
  for (const [key, value] of Object.entries(params)) target.searchParams.set(key, value);
  return target.toString();
}

async function assertPasswordNotBreached(password) {
  if (password.length < 12) throw new Error('Use a password with at least 12 characters.');
  if (password.length > 256) throw new Error('Choose a shorter password.');
  if (!globalThis.crypto?.subtle) throw new Error('Secure password screening is unavailable in this browser.');
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(password)));
  const hash = [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
  const response = await fetch(`https://api.pwnedpasswords.com/range/${hash.slice(0, 5)}`, {
    headers: { 'Add-Padding': 'true' },
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
  });
  if (!response.ok) throw new Error('Password safety could not be checked. Try again in a moment.');
  const suffix = hash.slice(5);
  const compromised = (await response.text()).split(/\r?\n/).some((line) => {
    const [candidate, count] = line.trim().split(':');
    return candidate?.toUpperCase() === suffix && Number(count) > 0;
  });
  if (compromised) throw new Error('Choose a password that has not appeared in known data breaches.');
}

const icons = {
  overview: '<rect x="3" y="3" width="7" height="7" rx="1.4"/><rect x="14" y="3" width="7" height="7" rx="1.4"/><rect x="3" y="14" width="7" height="7" rx="1.4"/><rect x="14" y="14" width="7" height="7" rx="1.4"/>',
  leads: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  projects: '<path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z"/><path d="m3.5 7.7 8.5 4.5 8.5-4.5M12 21v-9"/>',
  shield: '<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/>',
  copilot: '<path d="M12 3v3m0 12v3M3 12h3m12 0h3M5.64 5.64l2.12 2.12m8.48 8.48 2.12 2.12m0-12.72-2.12 2.12m-8.48 8.48-2.12 2.12"/><circle cx="12" cy="12" r="4"/>',
  payments: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20m-15 5h3"/>',
  bank: '<path d="m3 9 9-6 9 6M4 10h16M6 10v8m4-8v8m4-8v8m4-8v8M3 21h18"/>',
  analytics: '<path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-4 4"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a8 8 0 0 1-1.6.9l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.6-.9l-1.7.7-1.4-2.4L7.6 15a8 8 0 0 1 0-1.9l-1.4-1.2 1.4-2.4 1.7.7a8 8 0 0 1 1.6-.9l.3-1.8H14l.3 1.8a8 8 0 0 1 1.6.9l1.7-.7 1.4 2.4-1.4 1.2a8 8 0 0 1-.2 1.9Z"/>',
  arrow: '<path d="M7 17 17 7M7 7h10v10"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 13h4"/>',
  plus: '<path d="M12 5v14m-7-7h14"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
};
const icon = (name, size = 18) => `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${icons[name] ?? icons.arrow}</svg>`;
const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(`vibora:${key}`)) ?? fallback; } catch { return fallback; } };
const state = {
  route: 'overview',
  lead: read('lead', 'new'),
  leadFilter: 'all',
  projectStarted: read('projectStarted', false),
  intakeStep: 0,
  intakeAnswers: [],
  hourlyRate: read('hourlyRate', 1500),
  quote: read('quote', 145000),
  warning: false,
};
const persist = (key, value) => localStorage.setItem(`vibora:${key}`, JSON.stringify(value));

const navItems = [
  ['overview', 'Overview'], ['leads', 'Leads', '04'], ['projects', 'Projects'],
  ['shield', 'Vibora Shield'], ['copilot', 'Copilot'], ['payments', 'Payments'], ['analytics', 'Analytics'],
];
const app = document.querySelector('#app');
let toastRegion = document.querySelector('.toast-region');
let modalLayer = document.querySelector('.modal-layer');
let modalHistoryOpen = false;
let modalPreviousUrl = '';

async function renderFreelancerLaunchWorkspace() {
  document.title = 'Your studio — Vibora';
  let account = { name: 'Your studio', workspace: '', email: '', role: 'freelancer' };
  try { account = { ...account, ...JSON.parse(sessionStorage.getItem('vibora:account') || '{}') }; } catch { /* Use the signed-in profile below. */ }
  const safeName = escapeAdminHtml(account.name || 'Your studio');
  const initials = escapeAdminHtml(String(account.name || 'V').trim().split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase() || 'V');
  app.innerHTML = `<main class="freelancer-launch" id="freelancer-home"><aside class="workspace-side-nav"><a class="workspace-side-brand" href="/">${wordmark}<small>Independent work,<br>protected.</small></a><nav aria-label="Freelancer workspace"><a class="is-current" href="#freelancer-home">${icon('overview',17)}<span>Dashboard</span></a><a href="/projects">${icon('search',17)}<span>Find Work</span></a><a href="#freelancer-work">${icon('projects',17)}<span>My Projects</span></a><a href="/activity">${icon('bell',17)}<span>Messages</span></a><a href="#freelancer-payments">${icon('payments',17)}<span>Wallet</span></a><a href="#freelancer-profile">${icon('leads',17)}<span>Profile</span></a><a href="#freelancer-settings">${icon('settings',17)}<span>Settings</span></a></nav><a class="workspace-side-bottom" href="/marketplace">View public profiles ${icon('arrow',13)}</a></aside><header class="freelancer-launch-nav"><label class="freelancer-dashboard-search">${icon('search',18)}<input type="search" data-dashboard-search aria-label="Search workspace" placeholder="Search for projects, skills…"></label><span class="freelancer-launch-secure">${icon('lock',13)} PRIVATE WORKSPACE</span><a class="freelancer-notification-link" href="/activity" aria-label="Notifications">${icon('bell',18)}<i aria-hidden="true"></i></a><button type="button" class="freelancer-header-profile" data-profile-edit><span class="freelancer-header-avatar" data-header-avatar>${initials}</span><span><b data-header-freelancer-name>${safeName}</b><small data-header-freelancer-status>Freelancer</small></span><span aria-hidden="true">⌄</span></button><button type="button" class="freelancer-signout" data-freelancer-signout>Sign out ${icon('arrow',13)}</button></header>
    <section class="freelancer-launch-hero"><span class="public-kicker"><i></i> YOUR INDEPENDENT PRACTICE</span><h1>Independent work,<br><em>protected.</em></h1><p>A clear home to find good-fit projects, keep your work organized, and build your independent practice with Vibora.</p><div class="freelancer-launch-actions"><a class="public-button" href="/projects">Explore projects <span>→</span></a><button type="button" class="freelancer-edit-link" data-profile-edit>Complete your profile ${icon('arrow',12)}</button><span class="freelancer-account-status" data-freelancer-status>${icon('clock',13)} PROFILE IN REVIEW</span><button type="button" class="freelancer-review-refresh" data-refresh-freelancer-status hidden>Check approval status ↻</button></div><span class="freelancer-hero-shield" aria-hidden="true">${icon('shield',52)}</span></section>
    <section class="freelancer-dashboard-stats" data-dashboard-stats hidden><article><span class="freelancer-stat-icon freelancer-stat-icon--violet">${icon('projects',20)}</span><div><small>ACTIVE PROJECTS</small><b data-dashboard-active>0</b></div></article><article><span class="freelancer-stat-icon freelancer-stat-icon--green">${icon('payments',20)}</span><div><small>TOTAL EARNINGS</small><b data-dashboard-earned>₹0</b></div></article><article><span class="freelancer-stat-icon freelancer-stat-icon--gold">★</span><div><small>CLIENT RATING</small><b data-dashboard-rating>—</b><small data-dashboard-rating-note>Review records</small></div></article><article><span class="freelancer-stat-icon freelancer-stat-icon--blue">${icon('clock',20)}</span><div><small>PENDING PAYMENTS</small><b data-dashboard-pending>₹0</b></div><a href="#freelancer-payments" aria-label="View wallet">${icon('arrow',16)}</a></article></section>
    <section class="freelancer-launch-grid"><article class="freelancer-studio-card" id="freelancer-profile"><div class="freelancer-studio-card__head"><span class="public-kicker">YOUR PROFILE PREVIEW</span><button type="button" class="freelancer-edit-link" data-profile-edit>Edit profile ${icon('arrow',12)}</button></div><div class="freelancer-studio-identity"><span class="freelancer-studio-avatar" data-freelancer-avatar>${initials}</span><div><h2 data-freelancer-name>${safeName}</h2><p data-freelancer-workspace>${escapeAdminHtml(account.workspace || 'Add your studio name')}</p></div></div><p class="freelancer-studio-focus" data-freelancer-focus>Choose the skills you want clients to find.</p><p class="freelancer-studio-experience" data-freelancer-experience></p><div class="freelancer-studio-tags" data-freelancer-skills></div><p class="freelancer-studio-bio" data-freelancer-bio>Your introduction will appear here after you add it.</p><div class="freelancer-studio-foot"><span>${icon('shield',13)} Only you can see this preview while it is under review</span><span data-freelancer-profile-state>PROFILE NEEDS DETAILS</span></div></article>
      <article class="freelancer-first-work"><span class="freelancer-orbit" aria-hidden="true"><i></i><b></b><strong>V</strong></span><div><span class="public-kicker" data-workspace-opening-label>YOUR NEXT GOOD THING</span><h2 data-workspace-opening-title>No projects yet.</h2><p data-workspace-opening-copy>Your account is being reviewed. You can prepare your profile now; after approval, your private tools for clients, work, and earnings will unlock.</p><span class="freelancer-data-note" data-workspace-opening-note>PROFILE PREVIEW · NOT PUBLIC YET</span></div></article>
    </section><section class="freelancer-manage" data-approved-workspace hidden><div class="freelancer-manage-head"><div><span class="public-kicker">YOUR PRIVATE STUDIO</span><h2>Keep your work <em>in motion.</em></h2><p>Manage your own client list, projects, and money records in this private workspace.</p></div><div class="freelancer-manage-actions"><button type="button" class="button button--quiet" data-add-client>${icon('plus',14)} Add client</button><button type="button" class="button button--quiet" data-add-work>${icon('plus',14)} Add work</button><button type="button" class="button button--primary" data-add-charge>${icon('plus',14)} Add charge</button></div></div><div class="freelancer-earnings-strip"><article><small>RECORDED AS PAID</small><b data-earnings-paid>₹0</b></article><article><small>OPEN CHARGES</small><b data-earnings-open>₹0</b></article><article><small>PROJECT VALUE</small><b data-earnings-projects>₹0</b></article><span>Private bookkeeping records · Vibora does not collect or transfer money.</span></div><section class="freelancer-dashboard-panels"><article class="freelancer-chart-panel"><div class="freelancer-panel-heading"><div><span class="public-kicker">EARNINGS OVERVIEW</span><h3>Paid records <em data-dashboard-range>· last 6 months</em></h3></div><span class="freelancer-panel-icon">${icon('payments',17)}</span></div><b class="freelancer-chart-total" data-dashboard-chart-total>₹0</b><p class="freelancer-chart-caption">Recorded paid charges only · no payment is collected by Vibora.</p><div class="freelancer-chart-bars" data-dashboard-chart aria-label="Monthly recorded earnings"></div></article><article class="freelancer-protected-panel"><span class="freelancer-panel-icon">${icon('shield',20)}</span><div><span class="public-kicker">VIBORA WORKSPACE</span><h3>Clear work.<br><em>Safer handoffs.</em></h3><p>Keep projects, agreements, and payment records in one place. Live escrow and payouts are not enabled.</p><a href="#freelancer-payments">Manage payout preference →</a></div><span class="freelancer-protected-badge">✓ PRIVATE BY DEFAULT</span></article><article class="freelancer-activity-panel"><div class="freelancer-panel-heading"><div><span class="public-kicker">RECENT ACTIVITY</span><h3>Latest updates</h3></div><a href="/activity">View all →</a></div><div data-dashboard-activity><p class="freelancer-record-empty">Your latest work and payment updates will appear here.</p></div></article></section><section class="freelancer-recommended-panel"><div class="freelancer-panel-heading"><div><span class="public-kicker">OPEN OPPORTUNITIES</span><h3>Recommended projects</h3></div><a href="/projects">View all →</a></div><div class="freelancer-recommended-list" data-dashboard-recommendations><p class="freelancer-record-empty">Loading open projects…</p></div></section><section id="freelancer-payments" class="vibora-pay-card" aria-labelledby="vibora-pay-title"><div class="vibora-pay-brand"><span class="vibora-pay-mark">₹</span><div><span class="public-kicker">VIBORA PAY · PAYOUT PREFERENCE</span><h3 id="vibora-pay-title">Choose where payouts should go.</h3><p>Add a UPI ID you control. It stays private to your account.</p></div><span class="vibora-pay-status" data-payout-status>Loading…</span></div><form class="vibora-pay-form" data-payout-form><label for="payout-upi-id">UPI ID <small>Example: name@bank</small></label><div class="vibora-pay-entry"><input id="payout-upi-id" name="upi_vpa" type="text" inputmode="email" autocomplete="off" maxlength="120" placeholder="yourname@bank" pattern="[A-Za-z0-9._-]{2,64}@[A-Za-z][A-Za-z0-9.-]{1,30}" aria-describedby="payout-privacy-note"><button type="submit" class="button button--primary" data-payout-save>Save UPI ID</button></div><p class="vibora-pay-feedback" data-payout-feedback aria-live="polite" hidden></p></form><div class="vibora-pay-bank"><span class="vibora-pay-bank-icon">⌑</span><span><b>Bank payout account</b><small>Provider-hosted linking becomes available when live marketplace payouts are approved.</small></span><span class="vibora-pay-bank-state">NOT CONNECTED</span></div><p class="vibora-pay-note" id="payout-privacy-note">Your UPI ID is stored in a private, owner-only record. Bank account linking and real payouts will be completed through a verified payment provider after Vibora enables live marketplace payouts. Never enter a UPI PIN, OTP, card PIN, or bank password here.</p></section><div class="freelancer-manage-grid"><article class="freelancer-manage-card"><div><span>CLIENTS</span><b data-client-count>0</b></div><div class="freelancer-record-list" data-client-list><p class="freelancer-record-empty">Your clients will appear here.</p></div></article><article class="freelancer-manage-card" id="freelancer-work"><div><span>YOUR WORK</span><b data-work-count>0</b></div><div class="freelancer-record-list" data-work-list><p class="freelancer-record-empty">Add a project to keep its details in one place.</p></div></article><article class="freelancer-manage-card"><div><span>CHARGES & EARNINGS</span><b data-charge-count>0</b></div><div class="freelancer-record-list" data-charge-list><p class="freelancer-record-empty">Track a quote, payment request, or amount received.</p></div></article></div><article class="freelancer-account-settings" id="freelancer-settings"><div><span class="public-kicker">ACCOUNT & PERSONAL DETAILS</span><h3>Your account, your keys.</h3><p><span>Email address</span><b data-freelancer-account-email></b></p></div><button type="button" class="button button--quiet" data-change-freelancer-password>${icon('lock',14)} Change password</button></article><p class="freelancer-manage-feedback" data-workspace-feedback hidden></p></section><footer class="freelancer-launch-footer">${wordmark}<span>INDEPENDENT WORK, HELD WITH CARE.</span><a href="/">Visit Vibora ↗</a></footer></main>`;

  app.querySelector('[data-freelancer-signout]')?.addEventListener('click', () => {
    fastSignOut('/login?role=freelancer');
  });
  const openProfileEditor = (profile, user) => openFreelancerProfileEditor({
    profile, user, supabase, modalLayer, openModal, closeModal, showToast,
    escapeHtml: escapeAdminHtml, renderWorkspace: renderFreelancerLaunchWorkspace,
  });

  app.querySelectorAll('[data-profile-edit]').forEach((button) => button.addEventListener('click', async () => {
    if (!supabase) return showToast('Profile unavailable', 'Supabase authentication is not configured.', 'warning');
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return navigateTo('/login?role=freelancer', true);
    const profile = await getWorkspaceProfile(data.user);
    if (!profile || profile.role !== 'freelancer') return showToast('Profile unavailable', 'This account is not a freelancer workspace.', 'warning');
    openProfileEditor(profile, data.user);
  }));

  if (supabase) {
    const { data: refreshed } = await supabase.auth.refreshSession();
    const { data: verified } = refreshed?.user ? { data: refreshed } : await supabase.auth.getUser();
    const user = verified?.user;
    if (user && getRouteUrl().pathname === '/app') {
      const profile = await getWorkspaceProfile(user);
      if (!profile || profile.role !== 'freelancer') return navigateTo('/login?role=freelancer', true);
      const freshName = profile.display_name || user.user_metadata?.display_name || account.name || 'Your studio';
      const workspace = profile.workspace_name || user.user_metadata?.workspace_name || '';
      const focus = user.user_metadata?.primary_skill || '';
      const profileSkills = Array.isArray(user.user_metadata?.skills) ? user.user_metadata.skills.slice(0, 4) : String(user.user_metadata?.skills || '').split(',').map((skill) => skill.trim()).filter(Boolean).slice(0, 4);
      const bio = user.user_metadata?.public_bio || '';
      const yearsExperience = Math.max(0, Math.min(60, Number(user.user_metadata?.years_experience) || 0));
      const status = user.app_metadata?.vibora_account_status || 'Review';
      const paymentNavItem = app.querySelector('.workspace-side-nav a[href="#freelancer-payments"]');
      if (paymentNavItem) paymentNavItem.hidden = status !== 'Active';
      app.querySelector('[data-freelancer-name]').textContent = freshName;
      app.querySelector('[data-header-freelancer-name]').textContent = freshName;
      app.querySelector('[data-header-freelancer-status]').textContent = status === 'Active' ? 'Approved freelancer' : 'Profile under review';
      const avatarNode = app.querySelector('[data-freelancer-avatar]');
      const avatarUrl = publicFreelancerAvatarUrl(user.id, user.user_metadata?.avatar_path);
      if (avatarNode) avatarNode.innerHTML = avatarUrl ? `<img src="${escapeAdminHtml(avatarUrl)}" alt="">` : escapeAdminHtml(freshName.trim().split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase() || 'F');
      const headerAvatar = app.querySelector('[data-header-avatar]');
      if (headerAvatar) headerAvatar.innerHTML = avatarUrl ? `<img src="${escapeAdminHtml(avatarUrl)}" alt="">` : escapeAdminHtml(freshName.trim().split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase() || 'F');
      app.querySelector('[data-freelancer-workspace]').textContent = workspace || 'Add your studio name';
      app.querySelector('[data-freelancer-focus]').textContent = focus || 'Choose the skills you want clients to find.';
      app.querySelector('[data-freelancer-experience]').textContent = yearsExperience ? `${yearsExperience} years of experience` : '';
      let skillTags = app.querySelector('[data-freelancer-skills]');
      if (!skillTags) {
        skillTags = document.createElement('div');
        skillTags.className = 'freelancer-studio-tags';
        skillTags.dataset.freelancerSkills = '';
        app.querySelector('[data-freelancer-focus]')?.after(skillTags);
      }
      skillTags.replaceChildren(...profileSkills.map((skill) => { const tag = document.createElement('span'); tag.textContent = skill; return tag; }));
      app.querySelector('[data-freelancer-bio]').textContent = bio || 'Your introduction will appear here after you add it.';
      app.querySelector('[data-freelancer-profile-state]').textContent = focus && bio ? 'PROFILE COMPLETE' : 'PROFILE NEEDS DETAILS';
      const statusNode = app.querySelector('[data-freelancer-status]');
      statusNode.innerHTML = status === 'Active' ? `${icon('check',13)} ${focus && bio ? 'APPROVED · PROFILE LIVE' : 'APPROVED · FINISH YOUR PROFILE'}` : `${icon('clock',13)} PROFILE IN REVIEW`;
      statusNode.classList.toggle('is-approved', status === 'Active');
      const approvalRefresh = app.querySelector('[data-refresh-freelancer-status]');
      if (approvalRefresh) {
        approvalRefresh.hidden = status === 'Active';
        approvalRefresh.addEventListener('click', async () => {
          approvalRefresh.disabled = true;
          approvalRefresh.textContent = 'Checking…';
          try {
            const { data: update, error: refreshError } = await supabase.auth.refreshSession();
            if (refreshError) throw refreshError;
            if (!update.session?.user) throw new Error('Sign in again to refresh account access.');
            await renderFreelancerLaunchWorkspace();
            showToast(update.session.user.app_metadata?.vibora_account_status === 'Active' ? 'You’re approved' : 'Still in review', update.session.user.app_metadata?.vibora_account_status === 'Active' ? 'Your private studio is ready.' : 'Your private tools will unlock after approval.');
          } catch {
            approvalRefresh.disabled = false;
            approvalRefresh.textContent = 'Check approval status ↻';
            showToast('Could not refresh status', 'Please try again in a moment.', 'warning');
          }
        }, { once: true });
      }
      const approvedWorkspace = app.querySelector('[data-approved-workspace]');
      if (status === 'Active' && approvedWorkspace) {
        approvedWorkspace.hidden = false;
        app.querySelector('[data-dashboard-stats]').hidden = false;
        app.querySelector('.freelancer-launch-hero>p').textContent = 'Your profile is approved. Keep your clients, projects, and charge records organized in your private studio.';
        app.querySelector('[data-workspace-opening-label]').textContent = 'YOUR OWNER WORKSPACE';
        app.querySelector('[data-workspace-opening-title]').textContent = 'A home for your work.';
        app.querySelector('[data-workspace-opening-copy]').textContent = 'Your private studio is active. Add clients, organize projects, and track charges from this owner account.';
        app.querySelector('[data-workspace-opening-note]').textContent = 'APPROVED · YOUR WORKSPACE IS PRIVATE';
        app.querySelector('[data-freelancer-account-email]').textContent = user.email || 'Email unavailable';
        await setupFreelancerManagement(user);
      } else if (approvedWorkspace) {
        approvedWorkspace.hidden = true;
        app.querySelector('[data-dashboard-stats]').hidden = true;
        if (approvalRefresh) approvalRefresh.hidden = false;
        app.querySelector('.freelancer-launch-hero>p').textContent = 'Your account is in review. You can complete your profile now; your private client and work tools open as soon as the Vibora team approves your account.';
      }
    }
  }
  renderPremiumInteractions(app);
}

async function setupFreelancerManagement(user) {
  const feedback = app.querySelector('[data-workspace-feedback]');
  const listNodes = {
    clients: app.querySelector('[data-client-list]'),
    work: app.querySelector('[data-work-list]'),
    charges: app.querySelector('[data-charge-list]'),
  };
  let records = { clients: [], work: [], charges: [] };
  const tableNames = { clients: 'freelancer_clients', work: 'freelancer_work', charges: 'freelancer_charges' };
  const emptyText = {
    clients: 'Your clients will appear here.',
    work: 'Add a project to keep its details in one place.',
    charges: 'Track a quote, payment request, or amount received.',
  };
  const money = (amount, currency) => {
    try { return new Intl.NumberFormat('en-IN', { style: 'currency', currency: currency || 'INR', maximumFractionDigits: 2 }).format(Number(amount) || 0); }
    catch { return `${currency || 'INR'} ${Number(amount) || 0}`; }
  };
  const display = (value) => escapeAdminHtml(String(value ?? ''));
  const redraw = () => {
    const clientById = new Map(records.clients.map((client) => [client.id, client]));
    const workById = new Map(records.work.map((item) => [item.id, item]));
    app.querySelector('[data-client-count]').textContent = String(records.clients.length);
    app.querySelector('[data-work-count]').textContent = String(records.work.length);
    app.querySelector('[data-charge-count]').textContent = String(records.charges.length);
    const paid = records.charges.filter((charge) => charge.status === 'paid').reduce((sum, charge) => sum + Number(charge.amount || 0), 0);
    const open = records.charges.filter((charge) => ['draft', 'sent', 'overdue'].includes(charge.status)).reduce((sum, charge) => sum + Number(charge.amount || 0), 0);
    const projectValue = records.work.reduce((sum, item) => sum + Number(item.amount || 0), 0);
    const activeWork = records.work.filter((item) => item.status !== 'completed');
    const formatMoney = (amount) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(amount);
    app.querySelector('[data-earnings-paid]').textContent = formatMoney(paid);
    app.querySelector('[data-earnings-open]').textContent = formatMoney(open);
    app.querySelector('[data-earnings-projects]').textContent = formatMoney(projectValue);
    app.querySelector('[data-dashboard-active]').textContent = String(activeWork.length);
    app.querySelector('[data-dashboard-earned]').textContent = formatMoney(paid);
    app.querySelector('[data-dashboard-pending]').textContent = formatMoney(open);
    app.querySelector('[data-dashboard-chart-total]').textContent = formatMoney(paid);
    const months = Array.from({ length: 6 }, (_, index) => {
      const date = new Date();
      date.setDate(1);
      date.setMonth(date.getMonth() - (5 - index));
      return { year: date.getFullYear(), month: date.getMonth(), label: date.toLocaleDateString('en', { month: 'short' }), amount: 0 };
    });
    records.charges.filter((charge) => charge.status === 'paid' && charge.created_at).forEach((charge) => {
      const date = new Date(charge.created_at);
      const month = months.find((item) => item.year === date.getFullYear() && item.month === date.getMonth());
      if (month) month.amount += Number(charge.amount) || 0;
    });
    const chartMaximum = Math.max(...months.map((month) => month.amount), 1);
    const chartPoints = months.map((month, index) => ({ ...month, x: 12 + index * 116, y: 92 - (month.amount / chartMaximum) * 68 }));
    const chartLine = chartPoints.map(({ x, y }) => `${x},${y}`).join(' ');
    const chartArea = `12,102 ${chartLine} 592,102`;
    app.querySelector('[data-dashboard-chart]').innerHTML = `<svg class="freelancer-chart-svg" viewBox="0 0 604 112" role="img" aria-label="Recorded paid earnings for the last six months"><defs><linearGradient id="earnings-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#943fff" stop-opacity=".35"/><stop offset="1" stop-color="#943fff" stop-opacity="0"/></linearGradient><filter id="earnings-glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs><path class="freelancer-chart-gridline" d="M12 34H592 M12 68H592 M12 102H592"/><polygon class="freelancer-chart-area" points="${chartArea}"/><polyline class="freelancer-chart-line" points="${chartLine}"/>${chartPoints.map((point) => `<circle class="freelancer-chart-dot" cx="${point.x}" cy="${point.y}" r="3.5"><title>${escapeAdminHtml(`${point.label}: ${formatMoney(point.amount)}`)}</title></circle>`).join('')}</svg><div class="freelancer-chart-months">${months.map((month) => `<small>${escapeAdminHtml(month.label)}</small>`).join('')}</div>`;
    const activities = [
      ...records.work.map((item) => ({ date: item.updated_at || item.created_at, title: item.title, detail: item.status === 'completed' ? 'Project completed' : 'Project in progress', mark: '▰' })),
      ...records.charges.map((charge) => ({ date: charge.updated_at || charge.created_at, title: charge.description, detail: `${formatMoney(Number(charge.amount) || 0)} · ${charge.status}`, mark: '↗' })),
    ].sort((left, right) => new Date(right.date || 0) - new Date(left.date || 0)).slice(0, 3);
    app.querySelector('[data-dashboard-activity]').innerHTML = activities.length ? activities.map((item) => `<article class="freelancer-activity-item"><i>${item.mark}</i><span><b>${display(item.title)}</b><small>${display(item.detail)}</small></span></article>`).join('') : '<p class="freelancer-record-empty">New project and payment updates will appear here as you add real records.</p>';
    listNodes.clients.innerHTML = records.clients.length ? records.clients.map((client) => `<article class="freelancer-record"><span><b>${display(client.name)}</b><small>${display(client.company || client.email || 'Client record')}</small></span><button type="button" data-workspace-delete="clients" data-id="${display(client.id)}" aria-label="Remove ${display(client.name)}">×</button></article>`).join('') : `<p class="freelancer-record-empty">${emptyText.clients}</p>`;
    listNodes.work.innerHTML = records.work.length ? records.work.map((item) => `<article class="freelancer-record"><span><b>${display(item.title)}</b><small>${display(item.status === 'completed' ? 'Completed' : 'In progress')} · ${money(item.amount, item.currency)}${clientById.has(item.client_id) ? ` · ${display(clientById.get(item.client_id).name)}` : ''}</small></span><button type="button" data-workspace-delete="work" data-id="${display(item.id)}" aria-label="Remove ${display(item.title)}">×</button></article>`).join('') : `<p class="freelancer-record-empty">${emptyText.work}</p>`;
    listNodes.charges.innerHTML = records.charges.length ? records.charges.map((charge) => `<article class="freelancer-record"><span><b>${display(charge.description)}</b><small>${money(charge.amount, charge.currency)} · ${display(charge.status)}${clientById.has(charge.client_id) ? ` · ${display(clientById.get(charge.client_id).name)}` : ''}${workById.has(charge.work_id) ? ` · ${display(workById.get(charge.work_id).title)}` : ''}</small></span><button type="button" data-workspace-delete="charges" data-id="${display(charge.id)}" aria-label="Remove ${display(charge.description)}">×</button></article>`).join('') : `<p class="freelancer-record-empty">${emptyText.charges}</p>`;
  };
  const load = async () => {
    let timeoutId;
    try {
      const requests = Promise.all(Object.entries(tableNames).map(async ([key, table]) => {
        const { data, error } = await supabase.from(table).select('*').eq('freelancer_id', user.id).order('created_at', { ascending: false }).limit(100);
        if (error) throw error;
        return [key, data || []];
      }));
      const timeout = new Promise((_, reject) => { timeoutId = window.setTimeout(() => reject(new Error('Workspace request timed out.')), 15000); });
      const results = await Promise.race([requests, timeout]);
      records = Object.fromEntries(results);
      feedback.hidden = true;
      redraw();
    } catch (error) {
      feedback.hidden = false;
      feedback.textContent = error?.code === '42P01' || error?.code === 'PGRST205'
        ? 'Workspace storage needs setup. Apply supabase/freelancer-workspace.sql in Supabase SQL Editor, then reload.'
        : error?.message === 'Workspace request timed out.'
          ? 'Your workspace is taking too long to respond. Check the connection and retry.'
          : 'Your private records could not be loaded. Check the connection and try again.';
      Object.values(listNodes).forEach((list) => {
        list.innerHTML = '<p class="freelancer-record-empty">Could not load this list. <button type="button" data-workspace-retry>Try again</button></p>';
        list.querySelector('[data-workspace-retry]')?.addEventListener('click', () => void load());
      });
    } finally {
      window.clearTimeout(timeoutId);
    }
  };
  const optionList = (items, label) => `<option value="">${label}</option>${items.map((item) => `<option value="${display(item.id)}">${display(item.title || item.name)}</option>`).join('')}`;
  const openForm = (kind) => {
    const clientOptions = optionList(records.clients, 'No client linked');
    const workOptions = optionList(records.work, 'No project linked');
    const content = kind === 'clients'
      ? `<form data-freelancer-record-form="clients" class="freelancer-profile-form"><p class="freelancer-profile-intro">This client list is private to your workspace.</p><label>Client name<input class="modal__input" name="name" maxlength="100" required></label><label>Email (optional)<input class="modal__input" name="email" type="email" maxlength="254"></label><label>Company (optional)<input class="modal__input" name="company" maxlength="120"></label><label>Private notes (optional)<textarea class="modal__input" name="notes" maxlength="1000" rows="3"></textarea></label><div class="freelancer-profile-feedback" aria-live="polite" hidden></div><button class="button button--primary" type="submit">Save client</button></form>`
      : kind === 'work'
        ? `<form data-freelancer-record-form="work" class="freelancer-profile-form"><p class="freelancer-profile-intro">Add a current or completed project. Amounts are private bookkeeping; choose whether this project appears in your public portfolio.</p><label>Project name<input class="modal__input" name="title" maxlength="120" required></label><label>Client<select class="modal__input" name="client_id">${clientOptions}</select></label><label>Details<textarea class="modal__input" name="description" maxlength="2000" rows="3"></textarea></label><label>Project amount (INR)<input class="modal__input" name="amount" type="number" min="0" step="0.01" value="0" required></label><label>Status<select class="modal__input" name="status"><option value="in_progress">In progress</option><option value="completed">Completed</option></select></label><label class="freelancer-public-toggle"><input type="checkbox" name="is_public"><span>Show in my public portfolio</span></label><div class="freelancer-profile-feedback" aria-live="polite" hidden></div><button class="button button--primary" type="submit">Save work</button></form>`
        : `<form data-freelancer-record-form="charges" class="freelancer-profile-form"><p class="freelancer-profile-intro">Create a private quote or receivable record. No payment is collected by Vibora.</p><label>Description<input class="modal__input" name="description" maxlength="160" required placeholder="e.g. Website design milestone"></label><label>Client<select class="modal__input" name="client_id">${clientOptions}</select></label><label>Project<select class="modal__input" name="work_id">${workOptions}</select></label><label>Amount (INR)<input class="modal__input" name="amount" type="number" min="0.01" step="0.01" required></label><label>Status<select class="modal__input" name="status"><option value="draft">Draft</option><option value="sent">Sent</option><option value="paid">Paid</option><option value="overdue">Overdue</option></select></label><label>Due date (optional)<input class="modal__input" name="due_date" type="date"></label><div class="freelancer-profile-feedback" aria-live="polite" hidden></div><button class="button button--primary" type="submit">Save charge</button></form>`;
    openModal(kind === 'clients' ? 'Add a client' : kind === 'work' ? 'Add your work' : 'Record a charge', content, true);
    modalLayer.querySelector('[data-freelancer-record-form]')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const feedbackNode = form.querySelector('.freelancer-profile-feedback');
      const submit = form.querySelector('[type="submit"]');
      const values = Object.fromEntries(new FormData(form).entries());
      let row;
      if (kind === 'clients') row = { name: String(values.name).trim(), email: String(values.email || '').trim().toLowerCase(), company: String(values.company || '').trim(), notes: String(values.notes || '').trim() };
      if (kind === 'work') row = { title: String(values.title).trim(), client_id: values.client_id || null, description: String(values.description || '').trim(), amount: Number(values.amount), currency: 'INR', status: values.status, is_public: values.is_public === 'on' };
      if (kind === 'charges') row = { description: String(values.description).trim(), client_id: values.client_id || null, work_id: values.work_id || null, amount: Number(values.amount), currency: 'INR', status: values.status, due_date: values.due_date || null };
      submit.disabled = true;
      submit.textContent = kind === 'clients' ? 'Saving client…' : kind === 'work' ? 'Saving work…' : 'Saving charge…';
      const saveController = new AbortController();
      const saveTimeout = window.setTimeout(() => saveController.abort(), 15000);
      try {
        const { error } = await supabase.from(tableNames[kind]).insert({ freelancer_id: user.id, ...row }).abortSignal(saveController.signal);
        if (error) throw error;
        closeModal();
        await load();
        showToast(kind === 'clients' ? 'Client saved' : kind === 'work' ? 'Work saved' : 'Charge recorded', 'Your private workspace has been updated.');
      } catch (error) {
        feedbackNode.hidden = false;
        feedbackNode.textContent = error?.code === '42P01' || error?.code === 'PGRST205'
          ? 'Workspace storage is not set up yet. Apply supabase/freelancer-workspace.sql in Supabase, then try again.'
          : saveController.signal.aborted || error?.name === 'AbortError'
            ? 'The save took too long to confirm. Refresh the list before retrying so you do not create a duplicate.'
            : 'This could not be saved. Confirm that your account is approved and workspace storage is set up.';
        submit.disabled = false;
        submit.textContent = kind === 'clients' ? 'Save client' : kind === 'work' ? 'Save work' : 'Save charge';
      } finally {
        window.clearTimeout(saveTimeout);
      }
    });
  };
  app.querySelector('[data-add-client]')?.addEventListener('click', () => openForm('clients'));
  app.querySelector('[data-add-work]')?.addEventListener('click', () => openForm('work'));
  app.querySelector('[data-add-charge]')?.addEventListener('click', () => openForm('charges'));
  app.querySelector('[data-change-freelancer-password]')?.addEventListener('click', () => openFreelancerPasswordSettings(user));
  const payoutForm = app.querySelector('[data-payout-form]');
  const payoutInput = payoutForm?.elements.namedItem('upi_vpa');
  const payoutStatus = app.querySelector('[data-payout-status]');
  const payoutFeedback = app.querySelector('[data-payout-feedback]');
  const loadPayoutPreference = async () => {
    if (!supabase || !payoutInput || !payoutStatus) return;
    payoutStatus.textContent = 'Loading…';
    const { data, error } = await supabase.from('vibora_payment_preferences').select('upi_vpa').eq('user_id', user.id).eq('account_role', 'freelancer').maybeSingle();
    if (error) {
      payoutStatus.textContent = 'Setup needed';
      if (payoutFeedback) {
        payoutFeedback.hidden = false;
        payoutFeedback.textContent = error.code === '42P01' || error.code === 'PGRST205'
          ? 'Run supabase/vibora-pay.sql in Supabase SQL Editor, then reload to save your payout preference.'
          : 'Your payout preference is private and could not be loaded. Try again in a moment.';
      }
      return;
    }
    payoutInput.value = data?.upi_vpa || '';
    payoutStatus.textContent = data?.upi_vpa ? 'UPI ID saved' : 'Not set up';
    payoutStatus.dataset.state = data?.upi_vpa ? 'ready' : 'empty';
    if (payoutFeedback) payoutFeedback.hidden = true;
  };
  payoutForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!payoutFeedback || !payoutInput || !payoutStatus) return;
    const value = String(payoutInput.value || '').trim();
    const vpaPattern = /^[A-Za-z0-9._-]{2,64}@[A-Za-z][A-Za-z0-9.-]{1,30}$/;
    if (value && !vpaPattern.test(value)) {
      payoutFeedback.hidden = false;
      payoutFeedback.textContent = 'Enter a valid UPI ID, such as name@bank, or leave it empty to remove it.';
      payoutInput.focus();
      return;
    }
    const saveButton = payoutForm.querySelector('[data-payout-save]');
    saveButton.disabled = true;
    payoutStatus.textContent = 'Saving…';
    payoutFeedback.hidden = true;
    try {
      const { error } = await supabase.from('vibora_payment_preferences').upsert({ user_id: user.id, account_role: 'freelancer', upi_vpa: value || null }, { onConflict: 'user_id' });
      if (error) throw error;
      payoutStatus.textContent = value ? 'UPI ID saved' : 'Not set up';
      payoutStatus.dataset.state = value ? 'ready' : 'empty';
      payoutFeedback.hidden = false;
      payoutFeedback.textContent = value ? 'Saved privately to your account. Live payouts still require Vibora’s verified payment-provider onboarding.' : 'Your UPI ID preference was removed.';
      showToast(value ? 'Payout preference saved' : 'UPI ID removed', 'Only your signed-in account can view this preference.');
    } catch (error) {
      payoutStatus.textContent = 'Not saved';
      payoutStatus.dataset.state = 'error';
      payoutFeedback.hidden = false;
      payoutFeedback.textContent = error?.code === '42P01' || error?.code === 'PGRST205'
        ? 'Run supabase/vibora-pay.sql in Supabase SQL Editor before saving this preference.'
        : 'The UPI ID could not be saved. Check your connection and try again.';
    } finally {
      saveButton.disabled = false;
    }
  });
  void loadPayoutPreference();
  Object.values(listNodes).forEach((list) => list.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-workspace-delete]');
    if (!button) return;
    const kind = button.dataset.workspaceDelete;
    const id = button.dataset.id;
    if (!tableNames[kind] || !id || !window.confirm('Remove this item from your private workspace?')) return;
    const { error } = await supabase.from(tableNames[kind]).delete().eq('id', id).eq('freelancer_id', user.id);
    if (error) {
      feedback.hidden = false;
      feedback.textContent = 'This item could not be removed. Refresh and try again.';
      return;
    }
    await load();
  }));
  const dashboardSearch = app.querySelector('[data-dashboard-search]');
  dashboardSearch?.addEventListener('input', () => {
    const query = dashboardSearch.value.trim().toLowerCase();
    app.querySelectorAll('.freelancer-record,.freelancer-activity-item,.freelancer-recommended-item').forEach((item) => { item.hidden = Boolean(query) && !item.textContent.toLowerCase().includes(query); });
  });
  const loadDashboardExtras = async () => {
    const recommendationList = app.querySelector('[data-dashboard-recommendations]');
    const [projectResult, proposalResult, ratingResult] = await Promise.all([
      supabase.from('projects').select('id, title, category, budget_min, budget_max, currency, created_at').eq('status', 'open').order('created_at', { ascending: false }).limit(8),
      supabase.from('proposals').select('project_id').eq('freelancer_id', user.id).limit(500),
      supabase.rpc('vibora_public_freelancer_ratings'),
    ]);
    const ratingNode = app.querySelector('[data-dashboard-rating]');
    const ratingNote = app.querySelector('[data-dashboard-rating-note]');
    if (ratingResult.error) {
      ratingNode.textContent = '—';
      ratingNote.textContent = 'Ratings unavailable';
    } else {
      const rating = (ratingResult.data || []).find((entry) => entry.freelancer_id === user.id);
      const reviewCount = Number(rating?.review_count) || 0;
      ratingNode.textContent = reviewCount ? Number(rating.average_rating).toFixed(1) : 'New';
      ratingNote.textContent = reviewCount ? `${reviewCount} verified ${reviewCount === 1 ? 'review' : 'reviews'}` : 'No client reviews yet';
    }
    if (projectResult.error) {
      recommendationList.innerHTML = '<p class="freelancer-record-empty">Open project suggestions are unavailable right now. Use Find Work to refresh the project board.</p>';
      return;
    }
    const applied = new Set((proposalResult.data || []).map((proposal) => proposal.project_id));
    const recommendations = (projectResult.data || []).filter((project) => !applied.has(project.id)).slice(0, 3);
    recommendationList.innerHTML = recommendations.length ? recommendations.map((project) => `<a class="freelancer-recommended-item" href="/projects"><span class="freelancer-recommend-icon">${icon(project.category === 'Design' ? 'overview' : project.category === 'Development' ? 'copilot' : 'projects',18)}</span><span><b>${display(project.title)}</b><small>${display(project.category)} · ${money(project.budget_min, project.currency)}–${money(project.budget_max, project.currency)}</small></span><i>↗</i></a>`).join('') : '<p class="freelancer-record-empty">No new open briefs right now. Check back soon or browse all projects.</p>';
  };
  void loadDashboardExtras();
  await load();
}

function openFreelancerPasswordSettings(user) {
  const email = String(user.email || '').trim();
  openModal('Password & sign-in', `<form id="freelancer-password-form" class="freelancer-profile-form"><p class="freelancer-profile-intro">Your account email is <b>${escapeAdminHtml(email || 'not available')}</b>. Password changes are sent securely to Supabase.</p><label>Current password<input class="modal__input" name="currentPassword" type="password" autocomplete="current-password" required></label><label>New password<input class="modal__input" name="newPassword" type="password" autocomplete="new-password" minlength="12" maxlength="256" required></label><label>Confirm new password<input class="modal__input" name="confirmPassword" type="password" autocomplete="new-password" minlength="12" maxlength="256" required></label><div class="freelancer-profile-feedback" aria-live="polite" hidden></div><button class="button button--primary" type="submit">Update password ${icon('arrow',14)}</button><button class="freelancer-password-reset" type="button" data-email-password-reset>Send a password reset link instead</button></form>`, true);
  const form = modalLayer.querySelector('#freelancer-password-form');
  const feedback = form?.querySelector('.freelancer-profile-feedback');
  const submit = form?.querySelector('[type="submit"]');
  const showError = (message) => { feedback.hidden = false; feedback.textContent = message; };
  form?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(form).entries());
    const currentPassword = String(values.currentPassword || '');
    const nextPassword = String(values.newPassword || '');
    if (!email) return showError('Your account email is not available. Sign in again and try once more.');
    if (nextPassword !== values.confirmPassword) return showError('The new passwords do not match.');
    if (nextPassword === currentPassword) return showError('Choose a password different from your current one.');
    submit.disabled = true;
    try {
      await assertPasswordNotBreached(nextPassword);
      const { error: reauthError } = await supabase.auth.signInWithPassword({ email, password: currentPassword });
      if (reauthError) throw new Error('The current password is incorrect.');
      const { error } = await supabase.auth.updateUser({ password: nextPassword });
      if (error) throw error;
      closeModal();
      showToast('Password updated', 'Your new password is ready to use.');
    } catch (error) {
      console.error('Freelancer password update failed:', error);
      showError(error?.message || 'The password could not be updated. Try again.');
      submit.disabled = false;
    }
  });
  modalLayer.querySelector('[data-email-password-reset]')?.addEventListener('click', async (event) => {
    const button = event.currentTarget;
    if (!email) return showError('Your account email is not available. Sign in again and try once more.');
    button.disabled = true;
    button.textContent = 'Sending reset link…';
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: authRedirectUrl('/reset-password', { role: 'freelancer' }) });
      if (error) throw error;
      showError('Password reset instructions were sent to your account email.');
    } catch (error) {
      console.error('Freelancer password reset request failed:', error);
      showError('We could not send a reset link. Check your connection and try again.');
      button.disabled = false;
      button.textContent = 'Send a password reset link instead';
    }
  });
}

function renderFreelancerWorkspace() {
  void renderFreelancerLaunchWorkspace();
}
let toastTimer;
function showToast(title, message = '', type = 'success') {
  const safeType = ['success', 'warning', 'info'].includes(type) ? type : 'success';
  toastRegion.innerHTML = `<div class="toast toast--${safeType}"><span class="toast__icon">${icon(safeType === 'warning' ? 'shield' : 'check',15)}</span><span><b></b><small></small></span><button aria-label="Dismiss notification">×</button></div>`;
  const toast = toastRegion.firstElementChild;
  toast.querySelector('b').textContent = String(title ?? '');
  const messageNode = toast.querySelector('small');
  messageNode.textContent = String(message ?? '');
  messageNode.hidden = !message;
  requestAnimationFrame(() => toast.classList.add('is-visible'));
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { toast.classList.remove('is-visible'); setTimeout(() => toast.remove(), 250); }, 3800);
  toast.querySelector('button').addEventListener('click', () => toast.remove());
}
function openModal(title, content, wide = false) {
  const safeTitle = escapeAdminHtml(title);
  if (modalLayer.getAttribute('aria-hidden') !== 'false' && location.protocol !== 'file:') {
    modalPreviousUrl = `${location.pathname}${location.search}${location.hash}`;
    history.pushState({ ...(history.state || {}), viboraModal: true }, '', `${location.pathname}${location.search}#dialog`);
    modalHistoryOpen = true;
  }
  modalLayer.innerHTML = `<div class="modal-backdrop" data-action="close-modal"><section class="modal ${wide ? 'modal--wide' : ''}" role="dialog" aria-modal="true" aria-label="${safeTitle}"><div class="modal__head"><div><p class="overline">VIBORA WORKSPACE</p><h2>${safeTitle}</h2></div><button class="icon-button modal-close" data-action="close-modal" aria-label="Close dialog">×</button></div>${content}</section></div>`;
  modalLayer.querySelectorAll('a, button, [role="button"]').forEach((element) => { element.dataset.touchFx = 'true'; });
  modalLayer.setAttribute('aria-hidden', 'false'); document.body.classList.add('modal-open');
  modalLayer.querySelector('.modal__input')?.focus();
}
function closeModal(options = {}) {
  modalLayer.setAttribute('aria-hidden', 'true');
  modalLayer.innerHTML = '';
  document.body.classList.remove('modal-open');
  if (modalHistoryOpen) {
    if (options.navigating) {
      modalHistoryOpen = false;
      const { viboraModal: _ignored, ...state } = history.state || {};
      history.replaceState(state, '', modalPreviousUrl || `${location.pathname}${location.search}`);
    } else if (options.fromHistory) modalHistoryOpen = false;
    else history.back();
  }
}
modalLayer.addEventListener('click', (event) => {
  if (event.target.closest('a[href]') && modalHistoryOpen) closeModal({ navigating: true });
});
function setRoute(route) {
  state.route = route;
  document.querySelectorAll('.route-panel').forEach((panel) => panel.classList.toggle('is-visible', panel.dataset.panel === route));
  document.querySelectorAll('[data-route]').forEach((button) => button.classList.toggle('is-active', button.dataset.route === route && button.classList.contains('nav-item') || button.dataset.route === route && button.closest('.mobile-nav')));
  const item = navItems.find(([id]) => id === route);
  document.querySelector('.route-label').textContent = item?.[1] ?? 'Settings';
  document.querySelector('#sidebar').classList.remove('is-open');
  window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
function updateLeadStatus(status) {
  state.lead = status; persist('lead', status);
  document.querySelectorAll('.lead-card__eyebrow').forEach((node) => { node.innerHTML = `<span class="lead-pulse"></span> ${status === 'accepted' ? 'QUOTE PREPARED' : status === 'negotiating' ? 'COUNTER PROPOSED' : status.toUpperCase()}`; });
}
function responseMessage(text, type = 'success') {
  document.querySelectorAll('.lead-response').forEach((node) => { node.innerHTML = `<div class="response-banner response-banner--${type}">${icon(type === 'warning' ? 'clock' : 'check',14)} ${text}</div>`; });
}
function openIntake() {
  state.intakeStep = 0; state.intakeAnswers = [];
  renderIntake();
}
const intakeQuestions = [
  { title: 'What kind of project are you thinking about?', hint: 'Choose the closest fit. You can always add detail.', choices: ['A website', 'A brand identity', 'A digital product', 'Something else'] },
  { title: 'What should this project help you do?', hint: 'A sentence is enough to start.', choices: ['Find more customers', 'Make a process easier', 'Launch something new', 'Tell a better story'] },
  { title: 'Who is this experience for?', hint: 'Describe the people you hope to reach.', choices: ['New customers', 'Existing clients', 'My internal team', 'A wider community'] },
  { title: 'What would a successful launch include?', hint: 'Name the most important things you need delivered.', choices: ['A clear landing page', 'A complete website', 'A working product', 'A flexible brand system'] },
  { title: 'Do you have references or content ready?', hint: 'We’ll ask for links and assets when you share your brief.', choices: ['Yes, I have both', 'Some references', 'I need help creating them', 'Not sure yet'] },
  { title: 'When would you like to get started?', hint: 'We’ll compare this against the freelancer’s availability.', choices: ['As soon as possible', 'In the next month', 'I have a fixed launch date', 'I’m still exploring'] },
  { title: 'Have you set a budget range?', hint: 'An honest range helps us find a realistic fit.', choices: ['Under ₹50k', '₹50k–₹1.5L', '₹1.5L–₹3L', 'I need guidance'] },
];
function renderIntake() {
  const step = state.intakeStep;
  const question = intakeQuestions[step];
  const progress = Math.round((step / intakeQuestions.length) * 100);
  const finish = step >= intakeQuestions.length;
  openModal(finish ? 'A clearer brief, together.' : 'Let’s get the brief right.', `<div class="intake-intro"><span class="copilot-icon">${icon('copilot',17)}</span><span>CLIENT INTAKE <i>· AI-ASSISTED DEMO</i></span><small>${finish ? 'REQUIREMENTS READY' : `UNDERSTANDING YOUR PROJECT · ${step + 1}/${intakeQuestions.length}`}</small></div>${finish ? `<div class="intake-complete"><div class="intake-success">${icon('check',20)}</div><h3>Your first draft is ready.</h3><p>We have enough context to prepare a clear requirement summary. A freelancer will review the scope, rate, and timeline before any quote is sent.</p><div class="intake-summary"><span>PROJECT TYPE</span><b>${state.intakeAnswers[0] ?? 'Digital project'}</b><span>GOAL</span><b>${state.intakeAnswers[1] ?? 'To be clarified'}</b><span>BUDGET RANGE</span><b>${state.intakeAnswers[6] ?? 'Needs guidance'}</b></div><span class="demo-ai-note">${icon('shield',13)} Draft only · No quote is sent automatically</span><button class="button button--primary" data-action="finish-intake">Finish intake ${icon('arrow',14)}</button></div>` : `<div class="intake-progress"><i style="width:${progress}%"></i></div><div class="intake-chat"><div class="intake-message"><span class="copilot-icon">${icon('copilot',15)}</span><div><small>VIBORA COPILOT</small><h3>${question.title}</h3><p>${question.hint}</p></div></div><div class="quick-replies">${question.choices.map((choice) => `<button data-action="answer-intake" data-answer="${choice.replaceAll('"','&quot;')}">${choice}</button>`).join('')}</div><form id="intake-form" class="intake-form"><input class="modal__input" name="answer" placeholder="Or write your own answer…" aria-label="Your answer"><button class="button button--primary" type="submit">Continue ${icon('arrow',13)}</button></form><div class="intake-privacy">${icon('lock',12)} Only shared with the freelancer you choose. You can edit or delete this conversation.</div></div>`}`, true);
}

document.addEventListener('click', (event) => {
  const route = event.target.closest('[data-route]');
  if (route) { event.preventDefault(); setRoute(route.dataset.route); return; }
  const action = event.target.closest('[data-action]');
  if (action) {
    const type = action.dataset.action;
    if (type === 'open-intake') openIntake();
    if (type === 'open-summary') setRoute('copilot');
    if (type === 'close-modal' && (!action.classList.contains('modal-backdrop') || event.target === action)) closeModal();
    if (type === 'accept-lead') { updateLeadStatus('accepted'); responseMessage('Quote draft prepared. Review the scope and milestone schedule before sending it to Priya.'); showToast('Lead accepted', 'Quote draft prepared for your review.'); }
    if (type === 'counter-lead') openModal('Shape a counter-offer', `<p class="modal-copy">Adjust the scope or price. Copilot will help you word the change; you decide what to send.</p><form id="counter-form" class="stacked-form"><label>Counter price<span class="input-affix"><b>₹</b><input name="price" type="number" value="${state.quote}" min="1" required></span></label><label>Scope or timeline change<textarea name="note" class="modal__input" rows="3" placeholder="e.g. Keep the launch date, move copywriting to phase two" required></textarea></label><div class="ai-disclaimer">${icon('copilot',13)} AI-assisted wording · Review before sending</div><button class="button button--primary" type="submit">Draft counter-offer ${icon('arrow',14)}</button></form>`);
    if (type === 'ask-more') { const copy = 'Copilot drafted two clarifying questions: who will provide final copy and photography, and who will manage hosting and domain setup? Review before sending.'; responseMessage(copy, 'info'); showToast('Follow-up drafted', 'Two open scope questions are ready for your review.'); }
    if (type === 'decline-lead') openModal('Decline this lead?', `<p class="modal-copy">Copilot will prepare a polite note for Priya. The draft stays private until you review and send it.</p><div class="decline-preview">“Thanks for thinking of me for the Solace project. I’m not the right fit for this timeline, but I appreciate the thoughtful brief.”</div><div class="modal-actions"><button class="button button--quiet" data-action="close-modal">Keep reviewing</button><button class="button button--outline" data-action="confirm-decline">Prepare decline draft</button></div>`);
    if (type === 'confirm-decline') { closeModal(); updateLeadStatus('declined'); responseMessage('A polite decline draft is ready. It has not been sent.', 'info'); showToast('Decline draft prepared'); }
    if (type === 'start-work') {
      if (state.projectStarted) { showToast('Work is in progress'); return; }
      state.projectStarted = true; persist('projectStarted', true); document.querySelectorAll('.milestone.is-active small').forEach((el) => { el.textContent = '₹58,000 · In progress'; }); document.querySelectorAll('[data-action="start-work"]').forEach((el) => { el.innerHTML = `In progress ${icon('check',13)}`; el.className = 'button button--quiet'; }); showToast('You’re clear to start', 'Milestone 2 is funded and secured by the payment partner.');
    }
    if (type === 'funding-info') openModal('Funding comes first.', `<div class="funding-detail-modal">${icon('lock',22)}<h3>Northstar is safely locked</h3><p>The ₹72,000 strategy milestone must be funded through a licensed payment partner before the Start Work action becomes available.</p><div class="funding-provider-note">${icon('shield',14)} Vibora never holds funds. No payment has been made.</div><button class="button button--outline" data-action="close-modal">Got it</button></div>`);
    if (type === 'delivery-log') openModal('Delivery & review log', `<div class="delivery-log"><div><span>${icon('check',13)}</span><p><b>Design milestone submitted</b><small>Shan · Nov 02, 2026 · 9:18 AM</small></p><em>HASH · 8A72…F04C</em></div><div><span>${icon('clock',13)}</span><p><b>Client opened preview</b><small>Priya Mehta · Nov 02, 2026 · 11:04 AM</small></p><em>VIEW ONLY</em></div><div><span>${icon('clock',13)}</span><p><b>Auto-approval reminder scheduled</b><small>Day 1 reminder · Nov 03, 2026</small></p><em>IN 18 HRS</em></div><div class="delivery-note">Demo evidence log · Production delivery receipts are signed and stored server-side.</div></div>`);
    if (type === 'open-chat') openModal('Conversation with Priya', `<div class="chat-window"><div class="chat-msg chat-msg--client"><small>PRIYA · 10:42 AM</small><p>We need a new website before our next clinic opens. It should feel less clinical and make booking easier.</p></div><div class="chat-msg chat-msg--you"><small>YOU · DRAFT</small><p>That sounds like a thoughtful next step. Could you share your preferred launch date and whether the copy is already in progress?</p><span>Not sent · Review before sending</span></div><div class="chat-warning" hidden>${icon('shield',14)} Payments outside Vibora aren’t protected. Keep payment details and project conversations here.</div><form id="chat-form" class="chat-input"><input class="modal__input" name="message" placeholder="Write a message to Priya…" aria-label="Message Priya"><button class="button button--primary" type="submit">Review draft</button></form></div>`);
    if (type === 'invoices' || type === 'toast-quote') showToast(type === 'invoices' ? 'Invoice export is in demo mode' : 'Quote details', type === 'invoices' ? 'Connect a payment provider to issue downloadable invoices.' : 'Quote remains in review. No message has been sent.', 'info');
    if (type === 'followup') { showToast('Follow-up draft prepared', 'Review the note before sending it to Alex.'); }
    if (type === 'save-rates') { const value = Number(document.querySelector('#hourly-rate').value) || 0; state.hourlyRate = value; persist('hourlyRate', value); showToast('Rate card saved', `Copilot now uses ₹${value.toLocaleString('en-IN')}/hr as your floor.`); }
    if (type === 'reset-demo') openModal('Reset the demo workspace?', `<p class="modal-copy">This clears your lead decision, project start, quote edits, and rate card from this browser.</p><div class="modal-actions"><button class="button button--quiet" data-action="close-modal">Cancel</button><button class="button button--primary" data-action="confirm-reset">Reset demo</button></div>`);
    if (type === 'confirm-reset') { ['lead','projectStarted','quote','hourlyRate'].forEach((key) => localStorage.removeItem(`vibora:${key}`)); location.reload(); }
    if (type === 'range') showToast('Showing this month');
    if (type === 'answer-intake') { state.intakeAnswers.push(action.dataset.answer); state.intakeStep++; renderIntake(); }
    if (type === 'finish-intake') { closeModal(); if(getRouteUrl().pathname==='/marketplace')showToast('Brief draft complete', 'Your project brief is ready for you to review in this demo.');else {setRoute('leads');showToast('Intake completed', 'A requirement draft is ready for freelancer review.');} }
  }
  const internalLink = event.target.closest('a[href^="/"]');
  if (internalLink && !internalLink.hasAttribute('download') && internalLink.target !== '_blank' && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
    event.preventDefault();
    navigateTo(internalLink.getAttribute('href'));
    return;
  }
  const filter = event.target.closest('[data-lead-filter]');
  if (filter) { document.querySelector('.segmented-control .is-active')?.classList.remove('is-active'); filter.classList.add('is-active'); document.querySelectorAll('.lead-table-card').forEach((card) => { card.hidden = filter.dataset.leadFilter !== 'all' && card.dataset.stage !== filter.dataset.leadFilter; }); }
  const toastClose = event.target.closest('.toast button'); if (toastClose) toastClose.closest('.toast').remove();
  const mobileMenu = event.target.closest('.mobile-menu'); if (mobileMenu) document.querySelector('#sidebar').classList.toggle('is-open');
  const accountSignout=event.target.closest('.user-menu,.mobile-avatar,.sidebar-user .user-avatar');if(accountSignout&&getRouteUrl().pathname==='/app'){fastSignOut('/login?role=freelancer');}
  const toggle = event.target.closest('.toggle'); if (toggle) toggle.classList.toggle('is-on');
});

document.addEventListener('submit', (event) => {
  event.preventDefault();
  if (event.target.id === 'admin-password-form') {
    void updateMasterPassword(event.target);
    return;
  }
  if (event.target.id === 'counter-form') {
    const data = new FormData(event.target); state.quote = Number(data.get('price')) || state.quote; persist('quote', state.quote); document.querySelectorAll('.quote-estimate b,.quote-total b').forEach((el) => { el.textContent = `₹${state.quote.toLocaleString('en-IN')}`; }); updateLeadStatus('negotiating'); closeModal(); responseMessage(`A ₹${state.quote.toLocaleString('en-IN')} counter quote is drafted with your scope note. Review it before sending.`, 'info'); showToast('Counter-offer drafted', 'Your revised quote is ready to review.');
  }
  if (event.target.id === 'intake-form') { const data = new FormData(event.target); state.intakeAnswers.push(String(data.get('answer') || '').trim()); state.intakeStep++; renderIntake(); }
  if (event.target.id === 'chat-form') {
    const data = new FormData(event.target); const message = String(data.get('message') || '').trim(); const warning = /(?:\b\d[\d\s()+-]{7,}\d\b|@|\b(?:upi|paytm|phonepe|gpay|whatsapp|telegram)\b|pay\s+(?:me\s+)?directly)/i.test(message);
    const box = modalLayer.querySelector('.chat-warning'); box.hidden = !warning;
    if (warning) { showToast('Payment safety reminder', 'Payments outside Vibora are not protected.', 'warning'); }
    else if (message) showToast('Draft ready for review', 'No message was sent.');
    event.target.querySelector('input').value = '';
  }
});

window.addEventListener('keydown', (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k' && document.querySelector('#global-search')) { event.preventDefault(); document.querySelector('#global-search').focus(); }
  if (event.key === 'Escape') closeModal();
});

// Treat contact details and direct-payment language as a gentle warning, not an accusation.
document.addEventListener('input', (event) => {
  if (event.target.name !== 'message') return;
  const warning = /(?:\b\d[\d\s()+-]{7,}\d\b|@|\b(?:upi|paytm|phonepe|gpay|whatsapp|telegram)\b|pay\s+(?:me\s+)?directly)/i.test(event.target.value);
  const box = modalLayer.querySelector('.chat-warning'); if (box) box.hidden = !warning;
});

// Public marketing and role-specific authentication routes.
const authRoles = {
  account: { title: 'Vibora account', eyebrow: 'ONE DOOR · RIGHT WORKSPACE', icon: '✳', detail: 'Sign in to your client or freelancer workspace and pick up where your next good thing begins.' },
  'master-admin': { title: 'Master administrator', eyebrow: 'PLATFORM CONTROL', icon: '⌘', detail: 'Manage the marketplace, review risk events, and keep the platform running.' },
  'freelancer-admin': { title: 'Freelancer workspace', eyebrow: 'INDEPENDENT STUDIO', icon: '✳', detail: 'Meet better clients, protect your milestones, and build a calmer business.' },
  customer: { title: 'Customer account', eyebrow: 'CLIENT PORTAL', icon: '↗', detail: 'Find trusted independent talent and keep every project in one clear place.' },
};
const wordmark = '<a class="public-brand" href="/"><span class="brand__mark"><i></i><i></i><i></i></span><span>vibora<span class="brand__dot">.</span></span></a>';
function getSignedInAccount() {
  try {
    const parsed = JSON.parse(sessionStorage.getItem('vibora:account') || 'null');
    return parsed && ['client', 'freelancer', 'master-admin'].includes(parsed.role) ? parsed : null;
  } catch {
    return null;
  }
}

function renderLanding() {
  document.title = 'Vibora — Find independent talent and shape better work';
  const signedAccount = getSignedInAccount();
  const workspaceHref = signedAccount?.role === 'freelancer' ? '/app' : signedAccount?.role === 'master-admin' ? '/admin' : '/projects';
  const publicAuthLinks = signedAccount
    ? `<a class="public-login" href="${workspaceHref}">Workspace</a><button type="button" class="public-login" data-public-signout style="border:0;background:transparent;cursor:pointer">Sign out</button>`
    : '<a class="public-login" href="/login">Sign in</a>';
  app.innerHTML = `<div class="public-site"><header class="public-nav">${wordmark}<nav aria-label="Main navigation"><a href="#platform">Platform</a><a href="#appledeck">AppleDeck</a><a href="#safety">How it works</a></nav><div class="public-nav__actions">${themeToggleMarkup()}${publicAuthLinks}<a class="public-button public-button--small" href="/marketplace">Browse talent <span>↗</span></a></div></header>
    <main><section class="public-hero" id="platform"><div class="hero-grain"></div><div class="hero-copy"><span class="public-kicker"><i></i> THE WORKSPACE FOR INDEPENDENT WORK</span><h1>Make room<br>for <em>great work.</em></h1><p>Explore independent talent freely. Create an account only when you’re ready to start a conversation.</p><div class="hero-actions"><a class="public-button" href="/marketplace">Browse freelancers <span>↗</span></a><a class="hero-text-link" href="/signup?role=freelancer">Build your freelance practice <span>→</span></a></div><div class="hero-proof"><div class="proof-avatars"><i>J</i><i>M</i><i>A</i><b>+</b></div><span><b>Independent by nature.</b><br>Better together by design.</span><span class="proof-separator"></span><span class="proof-secure">${icon('shield',15)} Clear work, at every step</span></div></div>
    <div class="hero-product" aria-label="Vibora first cohort preview"></div>
    <div class="hero-bottomline"><span>BUILT FOR THE PEOPLE WHO MAKE THINGS HAPPEN</span><span>INDEPENDENT TALENT <i>✳</i> THOUGHTFUL CLIENTS <i>✳</i> BETTER PROJECTS</span></div></section>
    <section class="home-talent-section" id="featured-talent"><div class="home-talent-heading"><div><span class="public-kicker">REAL PEOPLE · REAL PROFILES</span><h2>Meet the talent<br><em>building Vibora.</em></h2><p>Browse approved freelancer profiles without signing in. New profiles appear as they complete review.</p></div><a class="public-button public-button--small" href="/marketplace">Browse all talent <span>↗</span></a></div><div class="home-talent-grid" data-home-talent aria-live="polite"><article class="home-talent-state"><span class="home-talent-orbit">✳</span><b>Finding the first cohort…</b><small>Loading approved freelancer profiles</small></article></div></section>
    <section class="public-intro" id="safety"><p class="public-kicker">A BETTER WAY TO WORK, TOGETHER</p><h2>Less chasing.<br><em>More making.</em></h2><p class="intro-aside">Vibora brings trust, clear agreements, and thoughtful tools into one workspace, so good work can start with confidence.</p><div class="intro-rule"></div><div class="value-grid value-grid--payments"><article><span>01 / FIND YOUR FIT</span><div>${icon('projects',19)}</div><h3>Good people.<br>Right projects.</h3><p>A considered marketplace helps clients discover independent talent who match the work and the way they want to work.</p></article><article><span>02 / GET ON THE SAME PAGE</span><div>${icon('copilot',19)}</div><h3>Clarity before<br>the kickoff.</h3><p>Copilot shapes conversations into a useful brief, a grounded estimate, and the questions worth asking early.</p></article><article><span>03 / DO YOUR BEST WORK</span><div>${icon('shield',19)}</div><h3>Safe milestones.<br>Clear handoffs.</h3><p>Shield keeps scope, approvals, delivery, and handoff visible so everyone knows what happens next.</p></article><article class="value-grid-payment"><span>04 / VIBORA PAY</span><div class="payment-method-markers"><span><b class="payment-upi-glyph" aria-hidden="true">₹</b>UPI</span><span>${icon('bank',15)}BANK TRANSFER</span></div><h3>Pay with more<br>peace of mind.</h3><p>UPI checkout and freelancer bank payouts are being prepared. Real transfers are not live yet.</p><small class="payment-setup-state"><i></i> PAYMENT SETUP IN PROGRESS</small></article></div></section>
    <section class="deck-section" id="appledeck"><div class="deck-kicker"><span>THE VIBORA TOOLKIT</span><span>PRODUCT STORY / 01—03</span></div><div class="deck-heading"><div><p class="public-kicker">MEET YOUR NEW WORKFLOW</p><h2>Smart tools.<br><em>Human choices.</em></h2></div><p>Everything helpful about a great studio manager, built right into the way you work.</p></div><div class="appledeck-stage"><button class="deck-arrow deck-arrow--prev" data-deck="prev" aria-label="Previous feature">←</button><div class="deck-cards"><article class="deck-feature deck-feature--active"><div class="deck-feature__meta"><span>01 / LISTEN CLOSELY</span><span>${icon('copilot',16)}</span></div><div class="deck-feature__art art--copilot"><div class="signal-ring signal-ring--a"></div><div class="signal-ring signal-ring--b"></div><div class="signal-core">${icon('copilot',26)}</div><span class="signal-tag signal-tag--one">THE REAL NEED</span><span class="signal-tag signal-tag--two">NEXT RIGHT STEP</span><span class="signal-tag signal-tag--three">YOUR CALL</span></div><div class="deck-feature__copy"><span>01 — COPILOT</span><h3>Find the signal<br>in every brief.</h3><p>From first conversation to considered quote, Copilot helps you get to the heart of a project.</p><a href="/signup?role=freelancer">See how it works ↗</a></div></article><article class="deck-feature"><div class="deck-feature__meta"><span>02 / PROTECT THE WORK</span><span>${icon('shield',16)}</span></div><div class="deck-feature__art art--shield"><div class="shield-halo"></div><div class="shield-crystal">${icon('lock',29)}</div><span class="shield-orbit-label shield-orbit-label--a">FUNDED</span><span class="shield-orbit-label shield-orbit-label--b">REVIEWED</span><span class="shield-orbit-label shield-orbit-label--c">RELEASED</span></div><div class="deck-feature__copy"><span>02 — SHIELD</span><h3>Security for<br>every milestone.</h3><p>Keep the next step visible before work moves ahead. Keep the finish line clear for everyone.</p><a href="/signup?role=freelancer">Discover Shield ↗</a></div></article><article class="deck-feature"><div class="deck-feature__meta"><span>03 / FIND YOUR PEOPLE</span><span>${icon('leads',16)}</span></div><div class="deck-feature__art art--market"><div class="market-tiles"><span>IDEAS</span><b>✳</b><span>PEOPLE</span><b>↗</b><span>PROJECTS</span><b>∞</b><span>IN MOTION</span></div><span class="market-caption">INDEPENDENT, TOGETHER</span></div><div class="deck-feature__copy"><span>03 — MARKETPLACE</span><h3>Good work<br>finds a way.</h3><p>Connect the people with the vision to the people with the craft. Make the first introduction count.</p><a href="/marketplace">Explore the marketplace ↗</a></div></article></div><button class="deck-arrow deck-arrow--next" data-deck="next" aria-label="Next feature">→</button><div class="deck-pagination"><div class="deck-dots"><button class="is-active" data-deck-index="0" aria-label="Feature 1"></button><button data-deck-index="1" aria-label="Feature 2"></button><button data-deck-index="2" aria-label="Feature 3"></button></div><span class="deck-count">01 <i>/</i> 03</span></div></div></section>
    <section class="closing-cta"><div class="closing-glow"></div><span class="public-kicker">YOUR NEXT CHAPTER STARTS HERE</span><h2>Make good work<br><em>feel good, too.</em></h2><p>A thoughtful workspace for the people who care about what they make.</p><div><a class="public-button" href="/signup?role=client">I’m looking to hire <span>↗</span></a><a class="public-button public-button--glass" href="/signup?role=freelancer">I’m an independent <span>↗</span></a></div></section></main>
    <footer class="public-footer">${wordmark}<span>INDEPENDENT WORK, HELD WITH CARE.</span><div><a href="/login">Sign in</a><a href="/signup?role=client">Create a client account</a></div><small>© 2026 VIBORA STUDIO</small></footer><div class="apple-dock" role="navigation" aria-label="AppleDeck quick navigation"><a href="#platform" aria-label="Home" title="Home">⌂</a><a href="#safety" aria-label="Platform" title="Platform">✳</a><a class="dock-apple" href="#appledeck" aria-label="AppleDeck" title="AppleDeck">◈</a><a href="/signup?role=freelancer" aria-label="Freelancer" title="Freelancers">↗</a><a href="/marketplace" aria-label="Client" title="Browse freelancers">◎</a></div><aside class="project-guide" data-project-guide><button class="project-guide-launch" type="button" data-guide-toggle aria-expanded="false" aria-controls="project-guide-panel"><span class="project-guide-launch-mark" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M8 9.5h8a4 4 0 0 1 4 4v2a3 3 0 0 1-3 3h-1.4l-2-2h-3.2l-2 2H7a3 3 0 0 1-3-3v-2a4 4 0 0 1 4-4Z"/><path d="M9 13h.01M15 13h.01M12 4v3m-2-1.5h4"/></svg></span><span>Tell us what you want to make</span><span class="project-guide-launch-arrow">↗</span></button><section class="project-guide-panel" id="project-guide-panel" role="dialog" aria-label="Vibora project guide" hidden><header class="project-guide-head"><span class="project-guide-avatar" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M8 9.5h8a4 4 0 0 1 4 4v2a3 3 0 0 1-3 3h-1.4l-2-2h-3.2l-2 2H7a3 3 0 0 1-3-3v-2a4 4 0 0 1 4-4Z"/><path d="M9 13h.01M15 13h.01M12 4v3m-2-1.5h4"/></svg></span><div><b>Your project guide</b><small>Here to help you find the right talent</small></div><button type="button" data-guide-close aria-label="Close project guide">×</button></header><p class="project-guide-disclosure">I’m an automated guide. Your notes stay in this browser and are not sent to Vibora.</p><div class="project-guide-chat" data-guide-chat aria-live="polite"><article class="guide-message guide-message--assistant"><b>Vibora guide</b><p>Hi! What would you like to make, and what kind of freelancer are you looking for? A rough idea is a great place to start.</p></article></div><div class="guide-recommendations" data-guide-recommendations aria-live="polite"></div><form class="project-guide-form" data-guide-form><label class="sr-only" for="project-guide-input">Describe what you want to make</label><textarea id="project-guide-input" name="message" maxlength="1000" rows="2" placeholder="I want to make…" required></textarea><button type="submit" aria-label="Send your project details">↗</button></form><div class="project-guide-actions"><button type="button" data-guide-map disabled>Create project map</button><button type="button" data-guide-clear>Start over</button></div><div class="project-guide-map" data-guide-map-output hidden></div><small class="project-guide-foot">Suggestions come from approved public profiles. Review each profile before you reach out.</small></section></aside></div>`;
  app.querySelector('[data-public-signout]')?.addEventListener('click', () => fastSignOut('/login'));
  const proof = app.querySelector('.hero-proof');
  if (proof) proof.innerHTML = `<span class="launch-proof-mark">${icon('copilot',16)}</span><span><b>Opening the doors.</b><br>For the people who make things.</span><span class="proof-separator"></span><span class="proof-secure">${icon('shield',15)} One thoughtful first cohort</span>`;
  const heroProduct = app.querySelector('.hero-product');
  if (heroProduct) {
    heroProduct.innerHTML = [
      '<div class="launch-product-orbit launch-product-orbit--one"></div>',
      '<div class="launch-product-orbit launch-product-orbit--two"></div>',
      '<div class="launch-product-glass"><div class="launch-product-top"><span>' + wordmark + '</span><span class="launch-product-live"><i></i> FIRST COHORT</span></div>',
      '<div class="launch-product-core"><div class="launch-product-sigil">✳<i></i></div><span>AN INDEPENDENT WORKSPACE</span><h2>Good work<br><em>starts here.</em></h2><p>Vibora is preparing a thoughtful first chapter for clients and independent talent.</p></div>',
      '<div class="launch-product-foot"><span><i></i> OPENING VIBORA</span><span>BUILT FOR REAL PEOPLE</span></div></div>',
      '<span class="floating-note floating-note--top"><span>✳</span><b>Room to do your best work</b></span>',
      '<span class="floating-note floating-note--bottom"><span class="pulse-ring"></span><span><b>Clarity before the kickoff.</b><small>One good step at a time.</small></span></span>',
    ].join('');
  }
  setupPublicInteractions();
  setupHomeTalentPreview();
  setupProjectGuide();
  renderPremiumInteractions(app);
}

function setupHomeTalentPreview() {
  const grid = app.querySelector('[data-home-talent]');
  if (!grid) return;
  fetch('/api/freelancers', { headers: { Accept: 'application/json' }, cache: 'no-store' })
    .then(async (response) => {
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !Array.isArray(result.people)) throw new Error('Freelancer directory unavailable.');
      const people = result.people.slice(0, 3);
      publicFreelancerProfiles = result.people;
      if (!people.length) {
        grid.innerHTML = '<article class="home-talent-state home-talent-state--empty"><span class="home-talent-orbit">✳</span><b>The first profiles are on their way.</b><small>There are no approved freelancer accounts to show yet. New profiles appear here after review.</small><a href="/signup?role=freelancer">Join as an independent freelancer ↗</a></article>';
        return;
      }
      grid.innerHTML = people.map((person, index) => {
        const name = escapeAdminHtml(person.name || 'Independent freelancer');
        const studio = escapeAdminHtml(person.studio || 'Independent studio');
        const focus = escapeAdminHtml(person.focus || 'Independent freelancer');
        const about = escapeAdminHtml(person.about || 'A new independent profile, ready to be discovered.');
        const initials = escapeAdminHtml(person.initials || 'F');
        return `<button type="button" class="home-talent-card" data-home-talent-profile="${index}"><span class="home-talent-card__top"><i>${initials}</i><small><b></b> APPROVED</small></span><span class="home-talent-card__name">${name}</span><span class="home-talent-card__studio">${studio}</span><span class="home-talent-card__focus">${focus}</span><span class="home-talent-card__about">${about}</span><span class="home-talent-card__link">View profile <b>↗</b></span></button>`;
      }).join('');
      grid.querySelectorAll('[data-home-talent-profile]').forEach((card) => card.addEventListener('click', () => {
        const person = people[Number(card.dataset.homeTalentProfile)];
        if (!person) return;
        const work = Array.isArray(person.work) && person.work.length
          ? `<div class="public-profile-work"><span class="public-kicker">SELECTED WORK</span>${person.work.map((item) => `<article><b>${escapeAdminHtml(item.title)}</b><p>${escapeAdminHtml(item.description || 'Project details available on request.')}</p></article>`).join('')}</div>`
          : '<p class="public-profile-no-work">Selected work will appear here when this freelancer adds it.</p>';
      openModal(person.name || 'Freelancer profile', `<div class="public-profile-modal"><span class="talent-avatar talent-avatar--rose">${escapeAdminHtml(person.initials || 'F')}</span><p class="public-profile-modal__studio">${escapeAdminHtml(person.studio || 'Independent studio')}</p><h3>${escapeAdminHtml(person.focus || 'Independent freelancer')}</h3><p>${escapeAdminHtml(person.about || '')}</p><span class="profile-data-state">APPROVED FOR DISCOVERY</span>${work}<a class="public-button public-button--small" href="/projects">Start a project ↗</a></div>`, true);
      }));
      renderPremiumInteractions(app);
    })
    .catch(() => {
      grid.innerHTML = '<article class="home-talent-state home-talent-state--error"><span class="home-talent-orbit">↻</span><b>Profiles are temporarily unavailable.</b><small>Please open the public directory and try again.</small><a href="/marketplace">Open freelancer directory ↗</a></article>';
    });
}

let publicFreelancerProfiles = [];

function setupProjectGuide() {
  const widget = app.querySelector('[data-project-guide]');
  if (!widget) return;
  const panel = widget.querySelector('.project-guide-panel');
  const launcher = widget.querySelector('[data-guide-toggle]');
  const chat = widget.querySelector('[data-guide-chat]');
  const form = widget.querySelector('[data-guide-form]');
  const input = form?.querySelector('textarea');
  const mapButton = widget.querySelector('[data-guide-map]');
  const mapOutput = widget.querySelector('[data-guide-map-output]');
  const recommendations = widget.querySelector('[data-guide-recommendations]');
  const notes = [];
  const isHindi = (text) => /[\u0900-\u097F]/.test(text) || /\b(kya|kaise|mujhe|chahiye|banana|karna|hai|mera|meri|hum)\b/i.test(text);
  const appendMessage = (text, side) => {
    const article = document.createElement('article');
    article.className = `guide-message guide-message--${side}`;
    const label = document.createElement('b');
    label.textContent = side === 'client' ? (isHindi(text) ? 'आप' : 'You') : 'Vibora guide · automated';
    const body = document.createElement('p');
    body.textContent = text;
    article.append(label, body);
    chat.append(article);
    chat.scrollTop = chat.scrollHeight;
  };
  launcher?.addEventListener('click', () => {
    const open = panel.hidden;
    panel.hidden = !open;
    launcher.setAttribute('aria-expanded', String(open));
    if (open) input?.focus();
  });
  widget.querySelector('[data-guide-close]')?.addEventListener('click', () => {
    panel.hidden = true;
    launcher?.setAttribute('aria-expanded', 'false');
    launcher?.focus();
  });
  form?.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = String(input?.value || '').trim();
    if (!text) return;
    notes.push(text.slice(0, 1000));
    appendMessage(text.slice(0, 1000), 'client');
    const hindi = isHindi(text);
    const combined = notes.join(' ');
    const matches = rankFreelancers(combined, publicFreelancerProfiles);
    appendMessage(hindi
      ? `समझ गया — “${text.slice(0, 90)}” आपके project brief में जोड़ दिया है। मैं आपके काम से मिलते-जुलते freelancers ढूँढ रहा हूँ। Audience, जरूरी deliverables या deadline भी बताना चाहेंगे?`
      : `That sounds like a great project. I’ve added “${text.slice(0, 90)}” to your brief. I’m looking for freelancers whose profiles fit. Who is it for, and do you have a deadline or must-have deliverables?`, 'assistant');
    if (recommendations) {
      recommendations.replaceChildren();
      if (matches.length) {
        const heading = document.createElement('b');
        heading.className = 'guide-recommendations-title';
        heading.textContent = hindi ? 'आपके काम के लिए संभावित मेल' : 'Freelancers who may fit';
        recommendations.append(heading);
        matches.forEach((person) => {
          const link = document.createElement('a');
          link.href = `/marketplace?search=${encodeURIComponent(person.focus || person.name || '')}`;
          link.className = 'guide-recommendation';
          const identity = document.createElement('span');
          const name = document.createElement('b');
          name.textContent = person.name || 'Independent freelancer';
          const focus = document.createElement('small');
          focus.textContent = person.focus || person.studio || 'Independent freelancer';
          identity.append(name, focus);
          const arrow = document.createElement('span');
          arrow.textContent = '↗';
          link.append(identity, arrow);
          recommendations.append(link);
        });
      } else {
        const note = document.createElement('small');
        note.className = 'guide-recommendations-empty';
        note.textContent = hindi
          ? (publicFreelancerProfiles.length ? 'अभी सटीक मेल नहीं मिला। पूरी directory देखें या अपने काम के बारे में थोड़ा और बताएं।' : 'Freelancer directory अभी लोड हो रही है। कुछ देर बाद Browse freelancers देखें।')
          : (publicFreelancerProfiles.length ? 'No close profile match yet. Tell me a little more or browse the full directory.' : 'The freelancer directory is still loading. You can also browse all profiles.');
        recommendations.append(note);
      }
    }
    input.value = '';
    mapButton.disabled = false;
    mapOutput.hidden = true;
  });
  mapButton?.addEventListener('click', () => {
    if (!notes.length) return;
    const combined = notes.join(' ');
    const categories = [
      { title: isHindi(combined) ? 'लक्ष्य' : 'Goal', value: notes[0] },
      { title: isHindi(combined) ? 'दर्शक' : 'Audience', value: /\b(for|audience|customer|client|user|users|customer|ग्राहक|लोगों|यूज़र)\b/i.test(combined) ? notes.find((note) => /\b(for|audience|customer|client|user|users|ग्राहक|लोगों|यूज़र)\b/i.test(note)) || notes[0] : (isHindi(combined) ? 'अभी तय करना बाकी' : 'To be clarified') },
      { title: isHindi(combined) ? 'काम / deliverables' : 'Deliverables', value: /\b(website|web|app|brand|logo|design|content|video|website|ऐप|वेबसाइट|डिज़ाइन|ब्रांड)\b/i.test(combined) ? (combined.match(/[^.!?।]*(?:website|web|app|brand|logo|design|content|video|ऐप|वेबसाइट|डिज़ाइन|ब्रांड)[^.!?।]*/i)?.[0] || notes[0]) : (isHindi(combined) ? 'अभी तय करना बाकी' : 'To be clarified') },
      { title: isHindi(combined) ? 'खुला सवाल' : 'Next useful question', value: isHindi(combined) ? 'समय-सीमा, जरूरी परिणाम और सफलता कैसी दिखेगी?' : 'What is the timeline, key outcome, and how will success be measured?' },
    ];
    mapOutput.replaceChildren();
    const title = document.createElement('b');
    title.className = 'project-map-title';
    title.textContent = isHindi(combined) ? 'आपका शुरुआती project map' : 'Your starting project map';
    mapOutput.append(title);
    const grid = document.createElement('div');
    grid.className = 'project-map-nodes';
    categories.forEach((category, index) => {
      const node = document.createElement('article');
      node.className = 'project-map-node';
      const number = document.createElement('small');
      number.textContent = `0${index + 1} · ${category.title}`;
      const value = document.createElement('p');
      value.textContent = category.value;
      node.append(number, value);
      grid.append(node);
    });
    mapOutput.append(grid);
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'project-map-copy';
    copy.textContent = isHindi(combined) ? 'Brief कॉपी करें' : 'Copy this brief';
    copy.addEventListener('click', async () => {
      const brief = categories.map((item) => `${item.title}: ${item.value}`).join('\n');
      try { await navigator.clipboard.writeText(brief); copy.textContent = isHindi(combined) ? 'कॉपी हो गया' : 'Copied'; }
      catch { copy.textContent = isHindi(combined) ? 'कॉपी उपलब्ध नहीं' : 'Clipboard unavailable'; }
    });
    mapOutput.append(copy);
    mapOutput.hidden = false;
  });
  widget.querySelector('[data-guide-clear]')?.addEventListener('click', () => {
    notes.length = 0;
    chat.querySelectorAll('.guide-message:not(:first-child)').forEach((message) => message.remove());
    input.value = '';
    mapButton.disabled = true;
    mapOutput.hidden = true;
    recommendations?.replaceChildren();
  });
}

let adminDirectoryStatus = 'idle';
let adminDirectoryAccounts = [];
let adminDirectoryClients = [];
let adminDirectoryProjects = [];
let adminDirectoryClientCount = null;
let adminDirectoryError = '';
let adminDirectoryRequest = null;
let adminRevealObserver = null;
let adminScrollHandler = null;

function escapeAdminHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

async function loadAdminFreelancers() {
  if (adminDirectoryRequest || adminDirectoryStatus !== 'idle') return adminDirectoryRequest;
  adminDirectoryStatus = 'loading';
  adminDirectoryRequest = (async () => {
    try {
      if (!supabase) throw new Error('Supabase is not configured.');
      const { data } = await supabase.auth.getSession();
      if (!data.session?.access_token) throw new Error('Sign in again to load the directory.');
      const response = await fetch('/api/admin-freelancers', {
        headers: { Authorization: `Bearer ${data.session.access_token}` },
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'The live directory is unavailable.');
      adminDirectoryAccounts = Array.isArray(result.accounts) ? result.accounts : [];
      adminDirectoryClients = Array.isArray(result.clients) ? result.clients : [];
      adminDirectoryProjects = Array.isArray(result.projects) ? result.projects : [];
      adminDirectoryClientCount = Number.isInteger(result.clientCount) ? result.clientCount : null;
      adminDirectoryStatus = 'live';
    } catch (error) {
      adminDirectoryError = error?.message || 'The live directory is unavailable.';
      adminDirectoryStatus = 'unavailable';
    } finally {
      adminDirectoryRequest = null;
      if (getRouteUrl().pathname === '/admin' && masterPreviewAuthenticated) renderAdminDashboard();
    }
  })();
  return adminDirectoryRequest;
}

function renderAdminDashboard() {
  if (!masterPreviewAuthenticated) { navigateTo('/auth/master-admin/login', true); return; }
  document.title = 'Master Admin — Vibora Platform';
  const accounts = [];
  app.innerHTML=`<div class="admin-page"><aside class="admin-sidebar"><div class="admin-brandline">${wordmark}<span class="admin-workspace-chip">PLATFORM</span><button class="admin-sidebar-toggle" type="button" aria-label="Collapse sidebar" aria-expanded="true" title="Collapse sidebar">${icon('menu',15)}</button></div><div class="admin-profile"><div class="admin-profile-avatar">M</div><div><b>Master Admin</b><small>Master administrator</small></div><span class="admin-online"></span></div><div class="admin-nav-label">PLATFORM</div><nav class="admin-nav"><a class="is-current" data-admin-nav href="#overview" aria-current="page">${icon('overview',16)}<span>Overview</span></a><a data-admin-nav href="#review-queue">${icon('clock',16)}<span>Review queue</span><b data-review-count>0</b></a><a data-admin-nav href="#directory">${icon('leads',16)}<span>Freelancers</span><b>0</b></a><a data-admin-nav href="#trust-reports">${icon('shield',16)}<span>Trust reports</span><b data-report-count>…</b></a><a data-admin-nav href="#platform-pulse">${icon('payments',16)}<span>Transactions</span></a><a data-admin-nav href="#analytics">${icon('analytics',16)}<span>Platform analytics</span></a></nav><div class="admin-sidebar-bottom"><div class="admin-access-card"><span>${icon('lock',14)}</span><b>Master access</b><small>Full platform permissions</small></div><a class="admin-sidebar-link" href="/">${icon('chevron',15)} Back to Vibora site</a><a class="admin-sidebar-link" data-admin-signout href="/auth/master-admin/login">${icon('settings',15)} Sign out</a></div></aside><main class="admin-main"><header class="admin-topbar"><div><span class="admin-crumb">VIBORA PLATFORM</span><span class="admin-crumb-divider">/</span><b>Overview</b></div><div class="admin-topbar-right"><span class="admin-live-label"><i></i> SYSTEM OPERATIONAL</span><button class="admin-top-icon" aria-label="Notifications">${icon('bell',16)}<i></i></button><span class="admin-top-avatar">M</span></div></header><div class="admin-content"><div class="admin-page-title" id="overview"><div><span class="admin-kicker">MONDAY, DECEMBER 07, 2026 <i>·</i> MASTER CONTROL</span><h1>Good morning, Narvex<span>.</span></h1><p>A clear view of the people and projects moving Vibora forward.</p></div><button class="admin-date-button">${icon('clock',14)} Last 30 days <span>⌄</span></button></div>
    <div class="admin-sample-data-note"><span>LIVE WORKSPACE</span> Freelancer accounts and controls load securely from Supabase.</div><section class="admin-panel admin-review-queue" id="review-queue" aria-labelledby="review-queue-title"><div class="admin-panel-head"><div><span class="admin-section-kicker">YOUR ATTENTION</span><h2 id="review-queue-title">Freelancer review queue <span data-review-heading-count>0</span></h2><p>Review each profile before granting full freelancer workspace access.</p></div><span class="review-queue-live"><i></i> PRIVATE</span></div><div class="admin-review-list" data-review-list></div><div class="admin-review-empty" data-review-empty hidden><span class="admin-review-empty__mark">✓</span><div><b>All caught up.</b><p>New freelancer applications will appear here after they sign up.</p></div></div></section><div class="admin-metrics"><article><div class="admin-metric-label">TOTAL FREELANCERS<span class="admin-metric-icon">${icon('leads',15)}</span></div><div class="admin-metric-value">0</div><div class="admin-metric-note">Loading freelancer accounts</div></article><article><div class="admin-metric-label">ACTIVE PROJECTS<span class="admin-metric-icon admin-metric-icon--green">${icon('projects',15)}</span></div><div class="admin-metric-value">—</div><div class="admin-metric-note">Project data not connected</div></article><article><div class="admin-metric-label">TOTAL REVENUE<span class="admin-metric-icon admin-metric-icon--amber">${icon('payments',15)}</span></div><div class="admin-metric-value">—</div><div class="admin-metric-note">Payment data not connected</div></article><article><div class="admin-metric-label">PENDING PAYMENTS<span class="admin-metric-icon admin-metric-icon--rose">${icon('clock',15)}</span></div><div class="admin-metric-value">—</div><div class="admin-metric-note">Payment data not connected</div></article></div>

    <div class="admin-overview-grid"><section class="admin-panel freelancer-directory" id="directory"><div class="admin-panel-head"><div><span class="admin-section-kicker">THE PEOPLE BEHIND THE WORK</span><h2>Freelancer accounts <span>0</span></h2><p>Review, verify, and manage marketplace access.</p></div><button class="admin-export-button" data-admin-export>${icon('arrow',14)} Export list</button></div><div class="admin-directory-toolbar"><label class="admin-search">${icon('search',15)}<input type="search" id="freelancer-search" placeholder="Find a freelancer or studio…"></label><select id="freelancer-filter" aria-label="Filter account status"><option value="all">All accounts</option><option value="Active">Active</option><option value="Review">Needs review</option><option value="Paused">Paused</option></select></div><div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>FREELANCER</th><th>ACCOUNT STATUS</th><th>PROJECTS</th><th>VALUE COMPLETED</th><th>JOINED</th><th></th></tr></thead><tbody></tbody></table><div class="admin-no-results" hidden>No freelancers match those filters.</div></div><div class="admin-directory-foot"><span>Loading live freelancer accounts</span><button data-admin-more>View all accounts <span>→</span></button></div></section>
    </div></div></main></div>`;
  const dashboardContent = app.querySelector('.admin-content');
  const freelancerNav = app.querySelector('.admin-nav a[href="#directory"]');
  const clientNav = document.createElement('a');
  clientNav.className = 'admin-nav-link';
  clientNav.dataset.adminNav = 'true';
  clientNav.href = '#clients';
  clientNav.innerHTML = `${icon('leads',16)}<span>Clients</span><b>${adminDirectoryStatus === 'live' ? adminDirectoryClients.length : '…'}</b>`;
  freelancerNav?.after(clientNav);
  const clientPanel = document.createElement('section');
  clientPanel.className = 'admin-panel admin-client-directory';
  clientPanel.id = 'clients';
  clientPanel.innerHTML = '<div class="admin-panel-head"><div><span class="admin-section-kicker">CLIENT WORKSPACES</span><h2>Clients <span data-admin-client-count>…</span></h2><p>Review client contact details, briefs, and proposal activity.</p></div><label class="admin-search">Search clients <input type="search" data-admin-client-search placeholder="Name, email, phone…"></label></div><div class="admin-client-list" data-admin-client-list><p>Loading client accounts…</p></div><p class="admin-client-policy">Repeated declines are a human review signal only, never an automatic fraud finding. Payment tests are not live revenue; no payout or email collection is configured.</p>';
  dashboardContent?.querySelector('.admin-overview-grid')?.after(clientPanel);
  const renderAdminClients = () => {
    const list = clientPanel.querySelector('[data-admin-client-list]');
    const filter = clientPanel.querySelector('[data-admin-client-search]');
    clientPanel.querySelector('[data-admin-client-count]').textContent = adminDirectoryStatus === 'live' ? String(adminDirectoryClients.length) : '…';
    if (adminDirectoryStatus !== 'live') { list.innerHTML = `<p>${escapeAdminHtml(adminDirectoryError || 'Loading client accounts…')}</p>`; return; }
    const query = filter.value.trim().toLowerCase();
    const clients = adminDirectoryClients.filter((client) => `${client.name} ${client.email} ${client.phone}`.toLowerCase().includes(query));
    list.innerHTML = clients.length ? clients.map((client) => `<article class="admin-client-row"><div><b>${escapeAdminHtml(client.name)}</b><small>${escapeAdminHtml(client.email || 'Email unavailable')}</small></div><div><b>${escapeAdminHtml(client.phone ? `+${client.phone}` : 'Phone not provided')}</b><small>${client.projects} briefs · ${client.openProjects} open · ${client.proposals} proposals</small></div><div class="admin-client-activity"><small>Client declines</small><b>${Number(client.clientProposalDeclines) || 0}</b>${Number(client.clientProposalDeclines) >= 3 ? '<span>Review pattern</span>' : ''}</div><small>Joined ${escapeAdminHtml(client.joined)}</small></article>`).join('') : '<p class="admin-client-empty">No client accounts match.</p>';
  };
  clientPanel.querySelector('[data-admin-client-search]')?.addEventListener('input', renderAdminClients);
  renderAdminClients();
  const projectsPanel = document.createElement('section');
  projectsPanel.className = 'admin-panel admin-client-directory';
  projectsPanel.id = 'admin-client-projects';
  projectsPanel.innerHTML = '<div class="admin-panel-head"><div><span class="admin-section-kicker">PLATFORM PROJECTS · ADMIN CONTROL</span><h2>Client projects <span data-admin-project-count>…</span></h2><p>Includes projects removed by clients from the public board. Only master admins can permanently delete them.</p></div></div><div class="admin-directory-toolbar"><label class="admin-search"><span>⌕</span><input type="search" placeholder="Search project title, client, or status…" data-admin-project-search aria-label="Search client projects"></label></div><div class="admin-client-list" data-admin-project-list><p>Loading client projects…</p></div>';
  dashboardContent?.append(projectsPanel);
  const renderAdminProjects = () => {
    const list = projectsPanel.querySelector('[data-admin-project-list]');
    const filter = projectsPanel.querySelector('[data-admin-project-search]');
    projectsPanel.querySelector('[data-admin-project-count]').textContent = adminDirectoryStatus === 'live' ? String(adminDirectoryProjects.length) : '…';
    if (adminDirectoryStatus !== 'live') { list.innerHTML = `<p>${escapeAdminHtml(adminDirectoryError || 'Loading client projects…')}</p>`; return; }
    const query = filter.value.trim().toLowerCase();
    const items = adminDirectoryProjects.filter((p) => `${p.title} ${p.clientName} ${p.clientEmail} ${p.status} ${p.deletedByClient ? 'deleted by client' : ''}`.toLowerCase().includes(query));
    list.innerHTML = items.length ? items.map((p) => `<article class="admin-client-row"><div><b>${escapeAdminHtml(p.title)}</b><small>${escapeAdminHtml(p.category)} · ${escapeAdminHtml(p.clientName)} (${escapeAdminHtml(p.clientEmail || 'No email')})</small></div><div><b>${escapeAdminHtml(p.currency)} ${escapeAdminHtml(String(p.budgetMax || p.budgetMin))}</b><small>${p.deletedByClient ? 'Deleted by client (hidden from site)' : `Status: ${escapeAdminHtml(p.status)}`}</small></div><div class="admin-client-activity"><span style="${p.deletedByClient ? 'background:#fde8e8;color:#9b1c1c;border-color:#f8b4b4' : ''}">${p.deletedByClient ? 'Deleted by client' : escapeAdminHtml(p.status)}</span></div><button type="button" class="admin-action admin-action--pause" data-admin-delete-project="${escapeAdminHtml(p.id)}">Delete permanently</button></article>`).join('') : '<p class="admin-client-empty">No client projects match.</p>';
    list.querySelectorAll('[data-admin-delete-project]').forEach((btn) => btn.addEventListener('click', async () => {
      if (!window.confirm('Permanently delete this project from the database? This cannot be undone.')) return;
      btn.disabled = true;
      try {
        const { data } = await supabase.auth.getSession();
        const resp = await fetch('/api/project-delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token || ''}` },
          body: JSON.stringify({ projectId: btn.dataset.adminDeleteProject, permanent: true }),
        });
        const j = await resp.json().catch(() => ({}));
        if (!resp.ok || !j.deleted) throw new Error(j.error || 'Could not permanently delete project.');
        adminDirectoryProjects = adminDirectoryProjects.filter((item) => item.id !== btn.dataset.adminDeleteProject);
        renderAdminProjects();
      } catch (err) {
        window.alert(err?.message || 'Could not delete project.');
        btn.disabled = false;
      }
    }));
  };
  projectsPanel.querySelector('[data-admin-project-search]')?.addEventListener('input', renderAdminProjects);
  renderAdminProjects();
  const paymentPanel = document.createElement('section');
  paymentPanel.className = 'admin-panel admin-payment-ledger';
  paymentPanel.id = 'platform-pulse';
  paymentPanel.innerHTML = '<div class="admin-panel-head"><div><span class="admin-section-kicker">PAYMENTS · TEST MODE</span><h2>Sandbox transaction ledger <span data-payment-count>…</span></h2><p>Verified Razorpay test events only. No live payments, escrow, or freelancer payouts.</p></div><button class="admin-export-button" type="button" data-payment-retry>Refresh ledger ↻</button></div><div class="admin-payment-summary" data-payment-summary><span>Captured in test mode <b>—</b></span><span>Live revenue <b>Not enabled</b></span></div><div class="admin-payment-list" data-payment-list><p>Loading sandbox records…</p></div>';
  dashboardContent?.append(paymentPanel);
  const renderAdminPayments = async () => {
    const list = paymentPanel.querySelector('[data-payment-list]');
    const summary = paymentPanel.querySelector('[data-payment-summary]');
    list.innerHTML = '<p>Loading sandbox records…</p>';
    try {
      const { data } = await supabase.auth.getSession();
      const response = await fetch('/api/admin-payments', { headers: { Authorization: `Bearer ${data.session?.access_token || ''}`, Accept: 'application/json' }, cache: 'no-store' });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Payment ledger could not load.');
      const rows = Array.isArray(result.transactions) ? result.transactions : [];
      paymentPanel.querySelector('[data-payment-count]').textContent = String(rows.length);
      const captured = rows.filter((row) => row.status === 'captured').reduce((sum, row) => sum + (Number(row.amount_paise) || 0), 0);
      summary.innerHTML = `<span>Captured in test mode <b>${escapeAdminHtml(new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(captured / 100))}</b></span><span>Live revenue <b>Not enabled</b></span>`;
      list.innerHTML = rows.length ? rows.map((row) => `<article class="admin-payment-row"><div><b>${escapeAdminHtml(row.project_title)}</b><small>${escapeAdminHtml(row.client_name)} → ${escapeAdminHtml(row.freelancer_name)}</small></div><div><b>${escapeAdminHtml(new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format((Number(row.amount_paise) || 0) / 100))}</b><small>${escapeAdminHtml(row.mode)} mode · ${escapeAdminHtml(new Date(row.created_at).toLocaleString())}</small></div><span class="admin-payment-state admin-payment-state--${escapeAdminHtml(row.status)}">${escapeAdminHtml(row.status)}</span></article>`).join('') : '<p class="admin-payment-empty">No sandbox transactions yet. Apply the payments SQL and configure Razorpay test keys to enable checkout.</p>';
    } catch (error) {
      paymentPanel.querySelector('[data-payment-count]').textContent = '—';
      summary.innerHTML = '<span>Captured in test mode <b>—</b></span><span>Live revenue <b>Not enabled</b></span>';
      list.innerHTML = `<p class="admin-payment-empty">${escapeAdminHtml(error?.message || 'Payment ledger unavailable.')}</p>`;
    }
  };
  paymentPanel.querySelector('[data-payment-retry]')?.addEventListener('click', () => void renderAdminPayments());
  void renderAdminPayments();
  const reportsPanel = document.createElement('section');
  reportsPanel.className = 'admin-panel admin-trust-reports';
  reportsPanel.id = 'trust-reports';
  reportsPanel.innerHTML = '<div class="admin-panel-head"><div><span class="admin-section-kicker">TRUST & SAFETY</span><h2>Project reports <span data-report-total>…</span></h2><p>Review project concerns submitted by clients and freelancers.</p></div><span class="review-queue-live"><i></i> PRIVATE</span></div><div class="admin-report-list" data-admin-reports><p>Loading reports securely…</p></div>';
  dashboardContent?.append(reportsPanel);
  dashboardContent?.querySelector('.admin-analytics')?.remove();
  dashboardContent?.querySelector('.admin-side-stack')?.remove();
  dashboardContent?.querySelector('.admin-footer')?.remove();
  dashboardContent?.querySelector('.admin-overview-grid')?.classList.add('admin-overview-grid--directory-only');
  dashboardContent?.querySelector('.admin-date-button')?.remove();
  app.querySelector('.admin-top-icon')?.remove();
  const metricStrip = dashboardContent?.querySelector('.admin-metrics');
  if (metricStrip) {
    metricStrip.classList.add('admin-launch-snapshot');
    dashboardContent?.querySelector('.admin-page-title')?.after(metricStrip);
    const labels = ['FREELANCER WORKSPACES', 'PENDING REVIEW', 'CLIENT ACCOUNTS', 'PLATFORM PROJECTS'];
    metricStrip.querySelectorAll('.admin-metric-label').forEach((label, i) => {
      if (label.firstChild && labels[i]) label.firstChild.textContent = labels[i];
    });
  }
  const directory = dashboardContent?.querySelector('.freelancer-directory');
  const tableWrap = directory?.querySelector('.admin-table-wrap');
  if (tableWrap) {
    const emptyState = document.createElement('section');
    emptyState.className = 'admin-launch-empty';
    emptyState.id = 'admin-launch-empty';
    emptyState.hidden = true;
    emptyState.innerHTML = `<div class="admin-launch-empty-art" aria-hidden="true"><span>V</span><i></i><b></b></div><div class="admin-launch-empty-copy"><span class="admin-section-kicker">THE FIRST COHORT</span><h3>No freelancer accounts yet.</h3><p>Your directory is ready. New accounts will appear here for review; only approved freelancers show up in the public marketplace.</p><a href="/" class="admin-empty-link">Preview the public launch ${icon('arrow',13)}</a></div>`;
    tableWrap.after(emptyState);
  }
  app.querySelectorAll('.admin-nav a[href="#analytics"]').forEach(link => link.remove());
  app.querySelector('.admin-nav a[href="#overview"] i')?.remove();
  const adminLiveLabel = app.querySelector('.admin-live-label');
  if (adminLiveLabel) adminLiveLabel.innerHTML = '<i></i> PRIVATE CONTROL ROOM';
  const liveNote = dashboardContent?.querySelector('.admin-sample-data-note');
  if (liveNote) liveNote.innerHTML = '<span>LIVE DIRECTORY</span> Freelancer profiles enter review first. Only approved accounts become discoverable.';
  const metricCards = [...(dashboardContent?.querySelectorAll('.admin-metrics article') || [])];
  const metricCopy = [
    ['0', 'Loading your live directory'],
    ['0', 'Awaiting review'],
    ['0', 'Registered clients'],
    ['0', 'Total posted briefs'],
  ];
  metricCards.forEach((card, index) => {
    const value = card.querySelector('.admin-metric-value');
    const note = card.querySelector('.admin-metric-note');
    if (value) value.textContent = metricCopy[index]?.[0] ?? '—';
    if (note) note.textContent = metricCopy[index]?.[1] ?? 'Not connected';
  });
  const sidebar=app.querySelector('.admin-page');const sidebarToggle=app.querySelector('.admin-sidebar-toggle');const sidebarStorageKey='vibora:adminSidebarCollapsed';const setSidebarCollapsed=collapsed=>{sidebar.classList.toggle('admin-page--collapsed',collapsed);sidebarToggle?.setAttribute('aria-expanded',String(!collapsed));sidebarToggle?.setAttribute('aria-label',collapsed?'Expand sidebar':'Collapse sidebar');sidebarToggle?.setAttribute('title',collapsed?'Expand sidebar':'Collapse sidebar');};setSidebarCollapsed(localStorage.getItem(sidebarStorageKey)==='1');sidebarToggle?.addEventListener('click',()=>{const collapsed=!sidebar.classList.contains('admin-page--collapsed');setSidebarCollapsed(collapsed);localStorage.setItem(sidebarStorageKey,collapsed?'1':'0');});
  document.querySelectorAll('[data-admin-nav]').forEach(link=>link.addEventListener('click',()=>{document.querySelectorAll('[data-admin-nav]').forEach(item=>{item.classList.toggle('is-current',item===link);if(item===link)item.setAttribute('aria-current','page');else item.removeAttribute('aria-current');});}));
  document.querySelector('[data-admin-signout]')?.addEventListener('click', event => { event.preventDefault(); lockMasterAdminSession(true); });
  const isLiveDirectory = adminDirectoryStatus === 'live';
  setupAdminDashboardEnhancements(isLiveDirectory ? adminDirectoryAccounts : accounts, {
    live: isLiveDirectory,
    status: adminDirectoryStatus,
    error: adminDirectoryError,
    clientCount: adminDirectoryClientCount,
  });
  void loadAdminReports();
  if (adminDirectoryStatus === 'idle') void loadAdminFreelancers();
}
function adminStatusLabel(status) {
  const value = ['Active', 'Review', 'Paused', 'Frozen', 'Removed'].includes(status) ? status : 'Active';
  const className = value.toLowerCase();
  const label = value === 'Review' ? 'NEEDS REVIEW' : value.toUpperCase();
  return `<span class="admin-status admin-status--${className}"><i></i>${label}</span>`;
}

async function loadAdminReports() {
  const host = document.querySelector('[data-admin-reports]');
  if (!host || !supabase) return;
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const response = await fetch('/api/admin-reports', { headers: { Authorization: `Bearer ${sessionData.session?.access_token || ''}` }, cache: 'no-store' });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || 'Reports could not be loaded.');
    const reports = Array.isArray(payload.reports) ? payload.reports : [];
    document.querySelector('[data-report-count]')?.replaceChildren(document.createTextNode(String(reports.filter((item) => item.status === 'open').length)));
    document.querySelector('[data-report-total]')?.replaceChildren(document.createTextNode(String(reports.length)));
    host.innerHTML = reports.length ? reports.map((report) => `<article class="admin-report-card"><div><span class="admin-report-status admin-report-status--${escapeAdminHtml(report.status)}">${escapeAdminHtml(report.status.toUpperCase())}</span><b>${escapeAdminHtml(report.category)}</b><small>Project ${escapeAdminHtml(String(report.project_id).slice(0, 8))} · ${escapeAdminHtml(new Date(report.created_at).toLocaleDateString())}</small><p>${escapeAdminHtml(report.details)}</p></div><div class="admin-report-actions">${report.status !== 'triaged' ? `<button type="button" data-report-status="triaged" data-id="${escapeAdminHtml(report.id)}">Mark triaged</button>` : ''}${report.status !== 'resolved' ? `<button type="button" data-report-status="resolved" data-id="${escapeAdminHtml(report.id)}">Resolve</button>` : ''}${report.status !== 'dismissed' ? `<button type="button" data-report-status="dismissed" data-id="${escapeAdminHtml(report.id)}">Dismiss</button>` : ''}</div></article>`).join('') : '<div class="admin-report-empty"><b>No project reports.</b><p>Submitted concerns will appear here for private review.</p></div>';
    host.querySelectorAll('[data-report-status]').forEach((button) => button.addEventListener('click', async () => {
      button.disabled = true;
      try {
        const { data } = await supabase.auth.getSession();
        const update = await fetch('/api/admin-reports', { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token || ''}` }, body: JSON.stringify({ id: button.dataset.id, status: button.dataset.reportStatus }) });
        const result = await update.json().catch(() => ({}));
        if (!update.ok) throw new Error(result.error || 'Report status could not be updated.');
        showToast('Report updated', `Status changed to ${result.report.status}.`);
        await loadAdminReports();
      } catch (error) { button.disabled = false; showToast('Report update failed', error.message || 'Please retry.', 'warning'); }
    }));
  } catch (error) {
    host.innerHTML = `<div class="admin-report-empty"><b>Reports could not load.</b><p>${escapeAdminHtml(error?.message || 'Apply supabase/marketplace-operations.sql, then reload.')}</p></div>`;
    document.querySelector('[data-report-count]')?.replaceChildren(document.createTextNode('!'));
  }
}

function adminPlanKey(account) {
  if (['starter', 'pro', 'studio'].includes(account.planKey)) return account.planKey;
  if (String(account.plan || '').startsWith('Studio')) return 'studio';
  if (String(account.plan || '').startsWith('Pro')) return 'pro';
  return 'starter';
}

function adminPlanLabel(key) {
  return ({ starter: 'Starter · Trial', pro: 'Pro · ₹799/mo', studio: 'Studio · ₹1,499/mo' })[key] || 'Starter · Trial';
}

function bindAvatarFallbacks(root) {
  root.querySelectorAll('img[data-fallback-avatar]').forEach((image) => image.addEventListener('error', () => {
    image.hidden = true;
    if (image.nextElementSibling) image.nextElementSibling.hidden = false;
  }, { once: true }));
}

function buildAdminProfileMarkup(account, status, live) {
  const safeName = escapeAdminHtml(account.name || 'Freelancer');
  const studio = escapeAdminHtml(account.studio || 'Independent studio');
  const focus = escapeAdminHtml(account.focus || 'Independent freelancer');
  const email = escapeAdminHtml(account.email || 'No email on file');
  const photo = /^https:\/\/[^\s"'<>]+$/i.test(account.photo || '') ? escapeAdminHtml(account.photo) : '';
  const initials = escapeAdminHtml(account.avatar || 'F');
  const experience = Number(account.yearsExperience) > 0 ? `<small>${escapeAdminHtml(account.yearsExperience)} years’ experience</small>` : '';
  const planKey = adminPlanKey(account);
  const rating = account.ratingsReady === false ? 'Unavailable' : account.rating && account.rating !== 'New' ? escapeAdminHtml(account.rating) : '—';
  const projects = account.projects !== null && account.projects !== undefined && Number.isFinite(Number(account.projects)) ? escapeAdminHtml(account.projects) : '—';
  const earned = account.workspaceReady === false ? 'Unavailable' : account.earned ? escapeAdminHtml(account.earned) : '₹0';
  const monthly = account.workspaceReady === false ? 'Unavailable' : account.monthly ? escapeAdminHtml(account.monthly) : '₹0';
  const workspaceDataNote = account.workspaceReady === false
    ? 'Workspace totals are unavailable. Apply the freelancer workspace and admin read grants in Supabase, then refresh.'
    : 'Figures reflect project and charge records entered in the freelancer workspace. Vibora does not process or transfer payments.';
  const profileType = live ? 'LIVE SUPABASE ACCOUNT' : 'PREVIEW PROFILE';
  const actions = status === 'Active' || status === 'Review'
    ? `${status === 'Review' ? '<button class="profile-control-button profile-control-button--primary" data-profile-action="approve">Approve account</button>' : ''}<button class="profile-control-button" data-profile-action="pause">Pause account</button><button class="profile-control-button profile-control-button--danger" data-profile-action="freeze">Freeze account</button><button class="profile-control-button profile-control-button--danger" data-profile-action="remove">Remove from marketplace</button><button class="profile-control-button profile-control-button--delete" data-profile-action="delete">Delete account</button>`
    : `<button class="profile-control-button profile-control-button--primary" data-profile-action="reactivate">Reactivate account</button><button class="profile-control-button profile-control-button--danger" data-profile-action="remove">Remove from marketplace</button><button class="profile-control-button profile-control-button--delete" data-profile-action="delete">Delete account</button>`;

  return `<div class="admin-profile-detail" data-profile-live="${live ? 'true' : 'false'}">
    <section class="admin-profile-showcase" data-profile-tilt>
      <div class="profile-showcase-orbit profile-showcase-orbit--one"></div><div class="profile-showcase-orbit profile-showcase-orbit--two"></div>
      <div class="profile-showcase-person"><div class="profile-showcase-photo">${photo ? `<img src="${photo}" alt="${safeName}" loading="lazy" data-fallback-avatar>` : ''}<span ${photo ? 'hidden' : ''}>${initials}</span></div><div><span class="profile-live-state"><i></i>${profileType}</span><h3>${safeName}</h3><p>${studio} <i>·</i> ${focus}</p>${experience}<div class="profile-contact-line">${email}</div></div></div>
      <div class="profile-showcase-badges">${adminStatusLabel(status)}${account.emailVerified ? '<span class="profile-email-badge">EMAIL CONFIRMED</span>' : account.verified ? '<span class="profile-email-badge">VERIFIED PREVIEW</span>' : ''}</div>
      <div class="profile-showcase-foot"><span>MEMBER SINCE <b>${escapeAdminHtml(account.joined || '—')}</b></span><span>ACCOUNT ID <b>${escapeAdminHtml(String(account.id || '').slice(0, 8).toUpperCase() || '—')}</b></span></div>
    </section>
    <nav class="admin-profile-tabs" role="tablist" aria-label="Freelancer profile sections"><button type="button" role="tab" aria-selected="true" class="is-active" data-profile-tab="overview">Overview</button><button type="button" role="tab" aria-selected="false" data-profile-tab="earnings">Earnings</button><button type="button" role="tab" aria-selected="false" data-profile-tab="trust">Ratings & concerns</button><button type="button" role="tab" aria-selected="false" data-profile-tab="controls">Account controls</button></nav>
    <section class="admin-profile-panel is-active" role="tabpanel" data-profile-panel="overview"><div class="profile-stat-grid profile-stat-grid--premium"><article><small>CLIENT RATING</small><b>${rating === '—' ? 'No reviews yet' : `★ ${rating}`}</b><span>${account.ratingsReady === false ? 'Review data unavailable' : Number(account.reviewCount) ? `Based on ${Number(account.reviewCount)} completed project ${Number(account.reviewCount) === 1 ? 'review' : 'reviews'}` : 'No client reviews submitted yet'}</span></article><article><small>COMPLETED PROJECTS</small><b>${projects}</b><span>${account.workspaceReady === false ? 'Workspace ledger unavailable' : `${Number(account.activeProjects) || 0} currently in progress`}</span></article><article><small>RECORDED AS PAID</small><b>${earned}</b><span>Freelancer bookkeeping records</span></article><article><small>PAID THIS MONTH</small><b>${monthly}</b><span>Recorded this calendar month</span></article></div><div class="profile-overview-note"><span class="profile-note-mark">✳</span><div><b>${live ? 'Live account and workspace' : 'Sample workspace profile'}</b><p>${live ? escapeAdminHtml(workspaceDataNote) : 'Preview figures are examples only.'}</p></div></div></section>
    <section class="admin-profile-panel" role="tabpanel" data-profile-panel="earnings" hidden><div class="profile-panel-heading"><div><span class="admin-section-kicker">BOOKKEEPING</span><h4>Earnings overview</h4></div><span class="profile-data-state">RECORDED TOTALS</span></div><div class="profile-earnings-grid"><article><small>RECORDED AS PAID</small><b>${earned}</b></article><article><small>PAID THIS MONTH</small><b>${monthly}</b></article><article><small>OPEN CHARGES</small><b>${account.workspaceReady === false ? 'Unavailable' : account.pending ? escapeAdminHtml(account.pending) : '₹0'}</b></article></div><div class="profile-data-empty"><span>↗</span><div><b>Workspace ledger totals</b><p>${escapeAdminHtml(workspaceDataNote)}</p></div></div></section>
    <section class="admin-profile-panel" role="tabpanel" data-profile-panel="trust" hidden><div class="profile-panel-heading"><div><span class="admin-section-kicker">CLIENT EXPERIENCE</span><h4>Ratings & concerns</h4></div><span class="profile-data-state">LIVE SUPABASE RECORDS</span></div><div class="profile-trust-grid"><article><span>★</span><div><small>AVERAGE RATING</small><b>${rating === 'Unavailable' ? 'Unavailable' : rating === '—' ? 'No reviews yet' : rating}</b><small>${account.ratingsReady === false ? 'Review data unavailable' : `${Number(account.reviewCount) || 0} completed project ${Number(account.reviewCount) === 1 ? 'review' : 'reviews'}`}</small></div></article><article><span>◎</span><div><small>OPEN CONCERNS</small><b>${account.reportsReady === false ? 'Unavailable' : Number(account.complaintsCount) || 0}</b><small>${account.reportsReady === false ? 'Report data unavailable' : `${Number(account.complaintsTotal) || 0} total reports on this account`}</small></div></article></div><div class="profile-data-empty"><span>✳</span><div><b>${account.reportsReady === false ? 'Complaint records unavailable' : Number(account.complaintsCount) ? 'Open reports need review' : 'No open complaints'}</b><p>Ratings come from completed project reviews; complaint counts come from client reports stored in Supabase. Open Trust reports to read and resolve report details.</p></div></div></section>
    <section class="admin-profile-panel" role="tabpanel" data-profile-panel="controls" hidden><div class="profile-panel-heading"><div><span class="admin-section-kicker">PLATFORM PERMISSIONS</span><h4>Account controls</h4></div>${adminStatusLabel(status)}</div><div class="profile-account-controls"><div><b>Access status</b><p>Pause applies a temporary 30-day sign-in hold. Freeze blocks access until you reactivate the account.</p><div class="profile-control-actions">${actions}</div></div><div class="profile-plan-control"><label for="profile-plan-${escapeAdminHtml(account.id)}">Plan entitlement <span>Billing connection is not active</span></label><div><select id="profile-plan-${escapeAdminHtml(account.id)}" data-profile-plan>${[['starter','Starter · Trial'],['pro','Pro · ₹799/mo'],['studio','Studio · ₹1,499/mo']].map(([key,label])=>`<option value="${key}" ${key===planKey?'selected':''}>${label}</option>`).join('')}</select><button type="button" data-profile-plan-save>Save plan</button></div></div></div><p class="profile-security-note">Account changes are recorded in protected Supabase auth metadata and can only be performed by the master administrator.</p></section>
  </div>`;
}

function statusActionDescription(action) {
  if (action === 'freeze') return ['Freeze freelancer account?', 'Sign-in will be blocked until you reactivate this account.'];
  if (action === 'remove') return ['Remove freelancer from marketplace?', 'This account will be blocked and marked removed. You can reactivate it later.'];
  if (action === 'delete') return ['Permanently delete freelancer?', 'This permanently deletes the freelancer login and profile. This cannot be undone.'];
  if (action === 'pause') return ['Pause freelancer account?', 'A temporary 30-day sign-in hold will be applied.'];
  if (action === 'approve') return ['Approve freelancer account?', 'This account will be marked active and any sign-in hold will be lifted.'];
  return ['Reactivate freelancer account?', 'This account will be marked active and can sign in again.'];
}

function showFreelancerActionConfirmation(account, action, live) {
  const [title, copy] = statusActionDescription(action);
  const safeId = escapeAdminHtml(account.id);
  const destructiveCheck = action === 'delete' ? '<label class="delete-confirm-label">Type DELETE to confirm<input class="modal__input" data-delete-confirm autocomplete="off" spellcheck="false"></label>' : '';
  const actionLabel = action === 'freeze' ? 'Freeze account' : action === 'pause' ? 'Pause for 30 days' : action === 'approve' ? 'Approve account' : action === 'remove' ? 'Remove from marketplace' : action === 'delete' ? 'Delete permanently' : 'Reactivate account';
  openModal(title, `<div class="admin-action-confirm"><span class="admin-action-confirm-icon">${icon(action === 'freeze' || action === 'delete' ? 'lock' : 'shield',18)}</span><p>${copy}</p>${destructiveCheck}<div class="delete-confirm-error" role="alert" hidden>Enter DELETE exactly to continue.</div><div class="modal-actions"><button type="button" class="button button--quiet" data-action="close-modal">Cancel</button><button type="button" class="button ${action === 'freeze' || action === 'delete' ? 'button--danger' : 'button--primary'}" data-confirm-account-action="${action}" data-id="${safeId}" data-live="${live ? 'true' : 'false'}">${actionLabel}</button></div></div>`);
  modalLayer.querySelector('[data-confirm-account-action]')?.addEventListener('click', () => {
    if (action === 'delete' && modalLayer.querySelector('[data-delete-confirm]')?.value !== 'DELETE') {
      modalLayer.querySelector('.delete-confirm-error').hidden = false;
      return;
    }
    void commitFreelancerStatus(account, action, live);
  });
}

async function commitFreelancerStatus(account, action, live) {
  const nextStatus = action === 'freeze' ? 'Frozen' : action === 'pause' ? 'Paused' : action === 'remove' ? 'Removed' : 'Active';
  if (live) {
    try {
      const { data } = await supabase.auth.getSession();
      const response = await fetch('/api/admin-freelancers', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token || ''}` },
        body: JSON.stringify({ id: account.id, action }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'The account could not be updated.');
      adminDirectoryAccounts = result.account.deleted
        ? adminDirectoryAccounts.filter((item) => item.id !== account.id)
        : adminDirectoryAccounts.map((item) => item.id === account.id ? { ...item, status: result.account.status } : item);
      closeModal();
      renderAdminDashboard();
      showToast(result.account.deleted ? 'Freelancer account deleted' : 'Freelancer access updated', result.account.deleted ? `${account.name}'s account and profile were deleted.` : `${account.name} is now ${result.account.status.toLowerCase()}.`);
    } catch (error) {
      closeModal();
      showToast('Account update failed', error?.message || 'Please try again.', 'warning');
    }
    return;
  }

  const saved = (() => { try { return JSON.parse(localStorage.getItem('vibora:adminAccounts') || '{}'); } catch { return {}; } })();
  saved[account.id] = nextStatus;
  if (account.email) saved[account.email] = nextStatus;
  localStorage.setItem('vibora:adminAccounts', JSON.stringify(saved));
  closeModal();
  renderAdminDashboard();
  showToast('Preview account updated', `${account.name} is now ${nextStatus.toLowerCase()} in this browser preview.`, 'info');
}

async function saveFreelancerPlan(account, planKey, live) {
  if (!['starter', 'pro', 'studio'].includes(planKey)) return;
  if (live) {
    try {
      const { data } = await supabase.auth.getSession();
      const response = await fetch('/api/admin-freelancers', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token || ''}` },
        body: JSON.stringify({ id: account.id, action: 'set_plan', plan: planKey }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'The plan could not be updated.');
      adminDirectoryAccounts = adminDirectoryAccounts.map((item) => item.id === account.id ? { ...item, planKey, plan: result.account.plan } : item);
      closeModal();
      renderAdminDashboard();
      showToast('Plan entitlement saved', 'This updates workspace access only; billing is not connected.', 'info');
    } catch (error) {
      showToast('Plan update failed', error?.message || 'Please try again.', 'warning');
    }
    return;
  }

  const plans = (() => { try { return JSON.parse(localStorage.getItem('vibora:adminPlans') || '{}'); } catch { return {}; } })();
  plans[account.id] = adminPlanLabel(planKey);
  localStorage.setItem('vibora:adminPlans', JSON.stringify(plans));
  closeModal();
  renderAdminDashboard();
  showToast('Preview plan saved', 'This plan change is stored only in this browser preview.', 'info');
}

function openAdminFreelancerProfile(account, status, live) {
  const title = `${account.name || 'Freelancer'} · Profile`;
  openModal(title, buildAdminProfileMarkup(account, status, live), true);
  modalLayer.querySelector('.modal')?.classList.add('admin-profile-dialog');
  bindAvatarFallbacks(modalLayer);

  const tabButtons = [...modalLayer.querySelectorAll('[data-profile-tab]')];
  tabButtons.forEach((button) => button.addEventListener('click', () => {
    const selected = button.dataset.profileTab;
    tabButtons.forEach((tab) => {
      const active = tab === button;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
    });
    modalLayer.querySelectorAll('[data-profile-panel]').forEach((panel) => {
      const active = panel.dataset.profilePanel === selected;
      panel.hidden = !active;
      panel.classList.toggle('is-active', active);
    });
  }));
  modalLayer.querySelectorAll('[data-profile-action]').forEach((button) => button.addEventListener('click', () => {
    showFreelancerActionConfirmation(account, button.dataset.profileAction, live);
  }));
  modalLayer.querySelector('[data-profile-plan-save]')?.addEventListener('click', () => {
    const planKey = modalLayer.querySelector('[data-profile-plan]')?.value || 'starter';
    void saveFreelancerPlan(account, planKey, live);
  });

  const tilt = modalLayer.querySelector('[data-profile-tilt]');
  if (tilt && !matchMedia('(prefers-reduced-motion: reduce)').matches && matchMedia('(hover: hover)').matches) {
    tilt.addEventListener('pointermove', (event) => {
      const bounds = tilt.getBoundingClientRect();
      const x = (event.clientX - bounds.left) / bounds.width;
      const y = (event.clientY - bounds.top) / bounds.height;
      tilt.style.setProperty('--profile-rotate-x', `${(0.5 - y) * 5}deg`);
      tilt.style.setProperty('--profile-rotate-y', `${(x - 0.5) * 6}deg`);
      tilt.style.setProperty('--profile-spot-x', `${x * 100}%`);
      tilt.style.setProperty('--profile-spot-y', `${y * 100}%`);
    });
    tilt.addEventListener('pointerleave', () => {
      tilt.style.setProperty('--profile-rotate-x', '0deg');
      tilt.style.setProperty('--profile-rotate-y', '0deg');
    });
  }
}

function setupAdminScrollExperience() {
  const root = document.querySelector('.admin-page');
  const content = document.querySelector('.admin-content');
  if (!root || !content) return;
  adminRevealObserver?.disconnect();
  if (adminScrollHandler) window.removeEventListener('scroll', adminScrollHandler);
  root.classList.add('admin-motion-on');

  let progress = root.querySelector('.admin-scroll-progress');
  if (!progress) {
    progress = document.createElement('div');
    progress.className = 'admin-scroll-progress';
    progress.setAttribute('aria-hidden', 'true');
    root.prepend(progress);
  }
  const updateProgress = () => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    progress.style.transform = `scaleX(${max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0})`;
  };
  adminScrollHandler = updateProgress;
  window.addEventListener('scroll', adminScrollHandler, { passive: true });
  updateProgress();

  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) {
    content.querySelectorAll('[data-admin-reveal]').forEach((element) => element.classList.add('is-visible'));
    return;
  }
  const targets = content.querySelectorAll('.admin-page-title, .admin-metrics > article, .admin-overview-grid > .admin-panel, .admin-side-stack > .admin-panel, .admin-analytics-heading, .admin-analytics-grid > .admin-panel, .admin-footer');
  adminRevealObserver = new IntersectionObserver((entries, observer) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-visible');
      observer.unobserve(entry.target);
    });
  }, { threshold: 0.08, rootMargin: '0px 0px -8% 0px' });
  targets.forEach((element, index) => {
    element.dataset.adminReveal = 'true';
    element.style.setProperty('--reveal-delay', String(index % 4));
    adminRevealObserver.observe(element);
  });
}

function setupAdminDashboardEnhancements(accounts, { live, status, error, clientCount }) {
  const page = document.querySelector('.admin-page');
  const content = document.querySelector('.admin-content');
  if (!page || !content) return;

  const previewStatuses = (() => { try { return JSON.parse(localStorage.getItem('vibora:adminAccounts') || '{}'); } catch { return {}; } })();
  const displayedAccounts = accounts.map((account) => {
    const savedStatus = live ? '' : previewStatuses[account.id] || previewStatuses[account.email];
    const safeStatus = ['Active', 'Review', 'Paused', 'Frozen', 'Removed'].includes(savedStatus || account.status) ? (savedStatus || account.status) : 'Active';
    return { ...account, status: safeStatus };
  });
  const reviewAccounts = displayedAccounts.filter((account) => account.status === 'Review');
  const reviewList = content.querySelector('[data-review-list]');
  const reviewEmpty = content.querySelector('[data-review-empty]');
  const reviewCount = content.querySelector('[data-review-count]');
  const reviewHeadingCount = content.querySelector('[data-review-heading-count]');
  if (reviewCount) reviewCount.textContent = status === 'loading' || status === 'idle' ? '…' : status === 'unavailable' ? '!' : String(reviewAccounts.length);
  if (reviewHeadingCount) reviewHeadingCount.textContent = status === 'loading' || status === 'idle' ? '…' : String(reviewAccounts.length);
  if (reviewList) {
    reviewList.innerHTML = reviewAccounts.map((account) => {
      const id = escapeAdminHtml(account.id);
      const name = escapeAdminHtml(account.name || 'Freelancer');
      const studio = escapeAdminHtml(account.studio || 'Independent studio');
      const focus = escapeAdminHtml(account.focus || 'Independent freelancer');
      const email = escapeAdminHtml(account.email || 'Email unavailable');
      const avatar = escapeAdminHtml(account.avatar || 'F');
      const photo = /^https:\/\/[^\s"'<>]+$/i.test(account.photo || '') ? escapeAdminHtml(account.photo) : '';
      const approval = account.emailVerified
        ? `<button type="button" class="admin-review-approve" data-admin-action="approve" data-id="${id}">Approve & grant access <span>↗</span></button>`
        : '<button type="button" class="admin-review-approve" disabled title="Email confirmation is required first">Confirm email first</button>';
      return `<article class="admin-review-card"><span class="admin-review-avatar">${photo ? `<img src="${photo}" alt="" loading="lazy" data-fallback-avatar><b class="avatar-fallback" hidden>${avatar}</b>` : `<b class="avatar-fallback">${avatar}</b>`}</span><div class="admin-review-identity"><span class="admin-review-status"><i></i> NEEDS REVIEW</span><b>${name}</b><small>${studio} · ${focus}</small><small class="admin-review-email">${email} ${account.emailVerified ? '· email confirmed' : '· email not confirmed'}</small></div><div class="admin-review-actions"><button type="button" class="admin-review-open" data-admin-profile data-id="${id}">Review profile</button>${approval}</div></article>`;
    }).join('');
    bindAvatarFallbacks(reviewList);
  }
  if (reviewEmpty) {
    reviewEmpty.hidden = reviewAccounts.length > 0 || status === 'loading' || status === 'idle';
    reviewEmpty.querySelector('b').textContent = status === 'unavailable' ? 'Review queue unavailable.' : 'All caught up.';
    reviewEmpty.querySelector('p').textContent = status === 'unavailable' ? (error || 'Reconnect to the live freelancer directory to review applications.') : 'New freelancer applications will appear here after they sign up.';
  }
  const note = content.querySelector('.admin-sample-data-note');
  if (note) {
    note.innerHTML = live
      ? '<span>LIVE DIRECTORY</span> Freelancer accounts and, when configured, project activity, recorded earnings, client ratings, and complaint counts are loaded from Supabase.'
      : status === 'loading'
        ? '<span>CONNECTING</span> Loading live freelancer workspaces. Your account list will appear here.'
      : status === 'unavailable'
        ? `<span>DIRECTORY OFFLINE</span> ${escapeAdminHtml(error || 'Live freelancer accounts could not be loaded. Check the Supabase server settings in Vercel.')} <button type="button" class="admin-directory-retry" data-admin-directory-retry>Try again</button>`
        : '<span>CONNECTING</span> Loading your live freelancer accounts from Supabase.';
    note.querySelector('[data-admin-directory-retry]')?.addEventListener('click', () => {
      adminDirectoryStatus = 'idle';
      adminDirectoryError = '';
      renderAdminDashboard();
    });
  }
  const metricEls = [...content.querySelectorAll('.admin-metrics article')];
  const metricValues = [
    [live ? `${displayedAccounts.length}<small>LIVE</small>` : `${status === 'loading' || status === 'idle' ? '…' : '0'}<small>${status === 'unavailable' ? 'OFFLINE' : 'LIVE'}</small>`, live ? (displayedAccounts.length ? 'Accounts in protected directory' : 'Ready for first freelancer') : 'Loading live directory'],
    [live ? `${reviewAccounts.length}<small>${reviewAccounts.length ? 'QUEUE' : 'CLEAR'}</small>` : '…', reviewAccounts.length ? 'Need admin approval' : 'All applications reviewed'],
    [live && clientCount !== null ? `${clientCount}<small>CLIENTS</small>` : '…', 'Registered client accounts'],
    [live ? `${adminDirectoryProjects.length}<small>BRIEFS</small>` : '…', `${adminDirectoryProjects.filter((p) => p.deletedByClient).length} archived by client`],
  ];
  metricEls.forEach((card, idx) => {
    const v = card.querySelector('.admin-metric-value');
    const n = card.querySelector('.admin-metric-note');
    if (v && metricValues[idx]) v.innerHTML = metricValues[idx][0];
    if (n && metricValues[idx]) n.textContent = metricValues[idx][1];
  });
  const directoryHeading = content.querySelector('.freelancer-directory h2');
  if (directoryHeading) {
    const badge = directoryHeading.querySelector('span');
    if (badge) badge.textContent = live ? String(displayedAccounts.length) : status === 'loading' || status === 'idle' ? '…' : '0';
  }
  const platformPeopleNote = content.querySelector('.admin-page-title p');
  if (platformPeopleNote && live) {
    const clientPhrase = clientCount === null ? 'Client count unavailable' : `${clientCount} client ${clientCount === 1 ? 'account' : 'accounts'} are listed separately`;
    platformPeopleNote.textContent = `${displayedAccounts.length} freelancer ${displayedAccounts.length === 1 ? 'account' : 'accounts'} · ${clientPhrase}.`;
  }
  const directoryIntro = content.querySelector('.freelancer-directory .admin-panel-head p');
  if (directoryIntro && live && clientCount !== null) {
    directoryIntro.textContent = `Review and manage freelancer access. ${clientCount} client ${clientCount === 1 ? 'account is' : 'accounts are'} counted separately.`;
  }
  const navCount = page.querySelector('.admin-nav a[href="#directory"] b');
  if (navCount) navCount.textContent = live ? String(displayedAccounts.length) : status === 'loading' || status === 'idle' ? '…' : '0';
  const foot = content.querySelector('.admin-directory-foot > span');
  if (foot) foot.textContent = live
    ? `Showing ${displayedAccounts.length} live freelancer ${displayedAccounts.length === 1 ? 'account' : 'accounts'} from Supabase`
    : status === 'unavailable' ? 'Live directory could not be reached' : status === 'loading' || status === 'idle' ? 'Loading live accounts…' : 'No freelancer accounts registered yet';
  const more = content.querySelector('[data-admin-more]');
  if (more) more.hidden = true;
  const isFreshLaunch = live && displayedAccounts.length === 0;
  const freshLaunchState = content.querySelector('#admin-launch-empty');
  if (freshLaunchState) freshLaunchState.hidden = !isFreshLaunch;
  const toolbar = content.querySelector('.admin-directory-toolbar');
  if (toolbar) toolbar.hidden = isFreshLaunch;
  const tableWrap = content.querySelector('.admin-table-wrap');
  if (tableWrap) tableWrap.hidden = isFreshLaunch;
  const exportList = content.querySelector('[data-admin-export]');
  if (exportList) exportList.hidden = isFreshLaunch;
  const directoryFoot = content.querySelector('.admin-directory-foot');
  if (directoryFoot) directoryFoot.hidden = isFreshLaunch;

  const tableBody = content.querySelector('.admin-table tbody');
  if (tableBody) {
    const rowMarkup = displayedAccounts.map((account) => {
      const id = escapeAdminHtml(account.id);
      const name = escapeAdminHtml(account.name || 'Freelancer');
      const studio = escapeAdminHtml(account.studio || 'Independent studio');
      const focus = escapeAdminHtml(account.focus || 'Independent freelancer');
      const email = escapeAdminHtml(account.email || 'No email on file');
      const avatar = escapeAdminHtml(account.avatar || 'F');
      const joined = escapeAdminHtml(account.joined || '—');
      const tone = ['rose', 'blue', 'peach', 'gold', 'lilac'].includes(account.tone) ? account.tone : 'rose';
      const photo = /^https:\/\/[^\s"'<>]+$/i.test(account.photo || '') ? escapeAdminHtml(account.photo) : '';
      const statusBadge = adminStatusLabel(account.status);
      const rating = account.rating && account.rating !== 'New' ? `<span class="directory-rating">★ ${escapeAdminHtml(account.rating)}</span>` : '';
      const verified = account.emailVerified ? '<i title="Email confirmed">✓</i>' : account.verified ? '<i title="Preview verified">✓</i>' : '';
      const projects = account.projects !== null && account.projects !== undefined && Number.isFinite(Number(account.projects)) ? escapeAdminHtml(account.projects) : '—';
      const earned = account.workspaceReady === false ? 'Unavailable' : account.earned ? escapeAdminHtml(account.earned) : '₹0';
      const plan = escapeAdminHtml(account.plan || adminPlanLabel(adminPlanKey(account)));
      const actions = account.status === 'Review'
        ? `<button class="admin-action admin-action--approve" data-admin-action="approve" data-id="${id}">Approve account</button><button class="admin-action admin-action--pause" data-admin-action="freeze" data-id="${id}">Freeze</button>`
        : account.status === 'Frozen' || account.status === 'Paused'
          ? `<button class="admin-action admin-action--approve" data-admin-action="reactivate" data-id="${id}">Reactivate account</button>${account.status === 'Paused' ? `<button class="admin-action admin-action--pause" data-admin-action="freeze" data-id="${id}">Freeze account</button>` : ''}`
          : `<button class="admin-action admin-action--pause" data-admin-action="pause" data-id="${id}">Pause account</button><button class="admin-action admin-action--pause" data-admin-action="freeze" data-id="${id}">Freeze account</button>`;
      return `<tr data-admin-row="${id}" data-name="${escapeAdminHtml(`${account.name || ''} ${account.studio || ''} ${account.focus || ''}`.toLowerCase())}" data-status="${escapeAdminHtml(account.status)}" tabindex="0" aria-label="Open ${name}'s freelancer profile"><td><button type="button" class="directory-profile-trigger" data-admin-profile data-id="${id}" aria-label="Open ${name}'s profile"><span class="directory-avatar directory-avatar--${tone}">${photo ? `<img src="${photo}" alt="" loading="lazy" data-fallback-avatar><b class="avatar-fallback" hidden>${avatar}</b>` : `<b class="avatar-fallback">${avatar}</b>`}</span><span class="directory-person-copy"><b>${name}${verified}</b><small>${studio} <em>·</em> ${focus} ${rating}</small></span></button></td><td class="admin-status-cell">${statusBadge}</td><td><b class="table-project-count">${projects}</b></td><td><b class="table-money">${earned}</b></td><td class="table-date">${joined}</td><td><button class="admin-row-menu" data-admin-account="${id}" aria-label="Manage ${name}">···</button></td></tr><tr class="admin-detail-row" data-detail-row="${id}" hidden><td colspan="6"><div class="admin-account-detail"><span><b>${email}</b><small>${focus} · ${projects} completed projects · ${joined}</small><small>Account plan: ${plan} · billing connection not active</small></span><div><button class="admin-action" data-admin-profile data-id="${id}">Open full profile ↗</button><button class="admin-action" data-admin-plan data-id="${id}">Change plan</button>${actions}</div></div></td></tr>`;
    }).join('');
    tableBody.innerHTML = rowMarkup;
    bindAvatarFallbacks(tableBody);
  }

  if (status === 'loading' || status === 'idle') {
    if (reviewList) reviewList.innerHTML = '<div class="admin-review-loading"><i></i><span>Loading applications securely…</span></div>';
  }

  const statusFilter = content.querySelector('#freelancer-filter');
  if (statusFilter && !statusFilter.querySelector('option[value="Frozen"]')) statusFilter.insertAdjacentHTML('beforeend', '<option value="Frozen">Frozen</option>');
  if (statusFilter && !statusFilter.querySelector('option[value="Removed"]')) statusFilter.insertAdjacentHTML('beforeend', '<option value="Removed">Removed</option>');
  const noResults = content.querySelector('.admin-no-results');
  if (noResults) noResults.textContent = status === 'unavailable'
    ? 'Live directory unavailable. Check the setup message above.'
    : status === 'loading' || status === 'idle' ? 'Loading live freelancer accounts…'
      : live && !displayedAccounts.length ? 'No freelancer accounts yet. New freelancer sign-ups will appear here.' : 'No freelancers match those filters.';
  const renderRows = () => {
    const query = (content.querySelector('#freelancer-search')?.value || '').trim().toLowerCase();
    const filter = statusFilter?.value || 'all';
    let visibleCount = 0;
    displayedAccounts.forEach((account) => {
      const row = content.querySelector(`[data-admin-row="${CSS.escape(String(account.id))}"]`);
      const detail = content.querySelector(`[data-detail-row="${CSS.escape(String(account.id))}"]`);
      if (!row) return;
      const matches = (filter === 'all' || account.status === filter)
        && (`${account.name} ${account.studio} ${account.focus} ${account.email}`.toLowerCase().includes(query));
      row.hidden = !matches;
      row.dataset.status = account.status;
      row.querySelector('.admin-status-cell').innerHTML = adminStatusLabel(account.status);
      if (detail) detail.hidden = true;
      if (matches) visibleCount += 1;
    });
    if (noResults) noResults.hidden = visibleCount > 0;
  };
  content.querySelector('#freelancer-search')?.addEventListener('input', renderRows);
  statusFilter?.addEventListener('change', renderRows);
  renderRows();

  displayedAccounts.forEach((account) => {
    const row = content.querySelector(`[data-admin-row="${CSS.escape(String(account.id))}"]`);
    const status = account.status;
    row?.addEventListener('click', (event) => {
      if (event.target.closest('button')) return;
      openAdminFreelancerProfile(account, status, live);
    });
    row?.addEventListener('keydown', (event) => {
      if (event.target === row && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        openAdminFreelancerProfile(account, status, live);
      }
    });
    row?.querySelector('[data-admin-profile]')?.addEventListener('click', () => openAdminFreelancerProfile(account, status, live));
    row?.querySelector('[data-admin-account]')?.addEventListener('click', () => {
      content.querySelectorAll('.admin-detail-row').forEach((detail) => { detail.hidden = true; });
      const detail = content.querySelector(`[data-detail-row="${CSS.escape(String(account.id))}"]`);
      if (detail) detail.hidden = false;
    });
    row?.querySelectorAll('[data-admin-action]').forEach((button) => button.addEventListener('click', () => {
      showFreelancerActionConfirmation(account, button.dataset.adminAction, live);
    }));
    row?.querySelector('[data-admin-plan]')?.addEventListener('click', () => {
      const current = adminPlanKey(account);
      const next = current === 'starter' ? 'pro' : current === 'pro' ? 'studio' : 'starter';
      void saveFreelancerPlan(account, next, live);
    });
  });

  content.querySelectorAll('[data-admin-profile]').forEach((button) => {
    const clone = button.cloneNode(true);
    button.replaceWith(clone);
    const account = displayedAccounts.find((item) => item.id === clone.dataset.id);
    if (account) clone.addEventListener('click', () => openAdminFreelancerProfile(account, account.status, live));
  });
  content.querySelectorAll('[data-admin-action]').forEach((button) => {
    const clone = button.cloneNode(true);
    button.replaceWith(clone);
    const account = displayedAccounts.find((item) => item.id === clone.dataset.id);
    if (account) clone.addEventListener('click', () => showFreelancerActionConfirmation(account, clone.dataset.adminAction, live));
  });
  content.querySelectorAll('[data-admin-plan]').forEach((button) => {
    const clone = button.cloneNode(true);
    button.replaceWith(clone);
    const account = displayedAccounts.find((item) => item.id === clone.dataset.id);
    if (account) clone.addEventListener('click', () => {
      const current = adminPlanKey(account);
      const next = current === 'starter' ? 'pro' : current === 'pro' ? 'studio' : 'starter';
      void saveFreelancerPlan(account, next, live);
    });
  });

  const exportButton = content.querySelector('[data-admin-export]');
  if (exportButton) {
    const clone = exportButton.cloneNode(true);
    exportButton.replaceWith(clone);
    clone.addEventListener('click', () => {
      const rows = [['Name', 'Email', 'Studio', 'Status', 'Rating', 'Plan'], ...displayedAccounts.map((account) => [account.name, account.email, account.studio, account.status, account.rating || '', account.plan || adminPlanLabel(adminPlanKey(account))])];
      const csv = rows.map((row) => row.map((value) => `"${String(value ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'vibora-freelancers.csv';
      link.click();
      URL.revokeObjectURL(url);
    });
  }

  const passwordButton = page.querySelector('.admin-top-avatar');
  if (passwordButton) {
    const button = document.createElement('button');
    button.className = 'admin-security-trigger';
    button.type = 'button';
    button.innerHTML = `${icon('lock', 14)}<span>Change password</span>`;
    button.setAttribute('aria-label', 'Change master admin password');
    button.addEventListener('click', openAdminPasswordModal);
    passwordButton.before(button);
  }

  const currentDate = content.querySelector('.admin-kicker');
  if (currentDate) {
    const date = new Intl.DateTimeFormat('en-IN', { weekday: 'long', month: 'long', day: '2-digit', year: 'numeric' }).format(new Date()).toUpperCase();
    currentDate.innerHTML = `${date} <i>·</i> VIBORA CONTROL ROOM`;
  }
  const pageHeading = content.querySelector('.admin-page-title h1');
  if (pageHeading) pageHeading.innerHTML = 'Your platform, at day one<span>.</span>';
  const pageIntro = content.querySelector('.admin-page-title p');
  if (pageIntro) pageIntro.textContent = 'Your freelancer space is ready. New accounts will arrive here for review.';
  setupAdminScrollExperience();
  renderPremiumInteractions(app);
}

function openAdminPasswordModal() {
  openModal('Change master password', `<form id="admin-password-form" class="admin-password-form"><p class="admin-password-intro">Update the password for your master administrator sign-in. The new password is sent directly to Supabase and is never saved in Vibora.</p><label>Current password<input name="currentPassword" type="password" autocomplete="current-password" required class="modal__input" placeholder="Confirm your current password"></label><label>New password<input name="newPassword" type="password" autocomplete="new-password" minlength="12" required class="modal__input" placeholder="At least 12 characters"></label><label>Confirm new password<input name="confirmPassword" type="password" autocomplete="new-password" minlength="8" required class="modal__input" placeholder="Enter it once more"></label><div class="admin-password-feedback" aria-live="polite" hidden></div><button class="button button--primary admin-password-submit" type="submit">Update password <span>↗</span></button><p class="admin-password-foot">Only the signed-in master account can change its own password. Freelancer passwords are never visible to admins.</p></form>`);
}

async function updateMasterPassword(form) {
  const data = new FormData(form);
  const currentPassword = String(data.get('currentPassword') || '');
  const newPassword = String(data.get('newPassword') || '');
  const confirmPassword = String(data.get('confirmPassword') || '');
  const feedback = form.querySelector('.admin-password-feedback');
  const submit = form.querySelector('[type="submit"]');
  const showError = (message) => {
    feedback.hidden = false;
    feedback.textContent = message;
    feedback.classList.add('is-error');
  };
  feedback.hidden = true;
  feedback.classList.remove('is-error');
  if (!supabase) return showError('Supabase authentication is not configured.');
  if (newPassword.length < 12) return showError('Choose a password with at least 12 characters.');
  if (newPassword !== confirmPassword) return showError('The new passwords do not match.');

  submit.disabled = true;
  submit.textContent = 'Updating securely…';
  try {
    await assertPasswordNotBreached(newPassword);
    const { data: sessionData } = await supabase.auth.getSession();
    const email = sessionData.session?.user?.email;
    if (!email) throw new Error('Your admin session expired. Sign in again.');
    const { error: reauthError } = await supabase.auth.signInWithPassword({ email, password: currentPassword });
    if (reauthError) throw new Error('The current password is incorrect.');
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw error;
    form.reset();
    closeModal();
    showToast('Master password updated', 'Your new password is active for the master admin sign-in.');
  } catch (error) {
    showError(error?.message || 'The password could not be updated. Try again.');
    submit.disabled = false;
    submit.innerHTML = 'Update password <span>↗</span>';
  }
}

function renderCustomerMarketplaceLaunch() {
  document.title = 'Discover Freelancers — Vibora Marketplace';
  const signedAccount = getSignedInAccount();
  const marketAuth = signedAccount
    ? `<a href="${signedAccount.role === 'freelancer' ? '/app' : '/projects'}">Workspace</a><button type="button" data-market-signout style="border:1px solid rgba(46,31,36,0.16);border-radius:8px;padding:5px 10px;background:transparent;color:inherit;font-size:12px;cursor:pointer">Sign out</button>`
    : '<a href="/login?role=client">Sign in</a>';
  app.innerHTML = '<main class="marketplace-page marketplace-launch-page">'
    + '<header class="marketplace-nav">' + wordmark + '<div class="marketplace-nav__links"><a href="#talent-grid">Freelancers</a><a href="#how-it-works">How it works</a></div><div class="marketplace-nav__right"><span>PUBLIC DIRECTORY</span>' + marketAuth + '</div></header>'
    + '<section class="marketplace-hero"><span class="public-kicker"><i></i> THE FIRST VIBORA COHORT</span><h1>Find your people.<br>Make <em>something matter.</em></h1><p>Meet independent talent, find a good fit, and bring your next idea into focus. Approved freelancer profiles appear here as they join.</p><div class="marketplace-search"><span>' + icon('search', 17) + '</span><input id="talent-search" type="search" placeholder="Search by name, studio, or skill…" aria-label="Search approved freelancers"><span class="marketplace-search-note">APPROVED TALENT</span></div><div class="marketplace-trust"><span>' + icon('check', 13) + ' Open directory · no account needed</span><span>' + icon('shield', 13) + ' Private account details stay private</span><span>' + icon('copilot', 13) + ' A clear start for every project</span></div></section>'
    + '<section class="talent-section" id="talent-grid"><div class="talent-section-head"><div><span class="public-kicker">THE VIBORA DIRECTORY</span><h2>Independent minds.<br><em>Real profiles.</em></h2></div><span class="talent-live-count" data-talent-count>LOADING</span></div><div class="talent-grid" data-public-freelancers></div>'
    + '<div class="marketplace-empty" data-directory-empty hidden><span class="marketplace-empty-mark">' + icon('leads', 25) + '</span><span class="public-kicker">A GOOD THING IS TAKING SHAPE</span><h3>Our first freelancer profiles are on their way.</h3><p>Vibora is opening with a thoughtful first cohort. Once freelancers complete their profiles and you approve them, they will appear here. There are no sample accounts or made-up ratings.</p></div>'
    + '<div class="marketplace-empty marketplace-empty--error" data-directory-error hidden><span class="marketplace-empty-mark">' + icon('shield', 25) + '</span><span class="public-kicker">DIRECTORY TEMPORARILY UNAVAILABLE</span><h3>We could not load freelancer profiles.</h3><p>Try again in a moment.</p><button class="public-button public-button--small" type="button" data-directory-retry>Try again <span>↻</span></button></div><div class="talent-empty" hidden>No approved profiles match that search. Try another name or skill.</div></section>'
    + '<section class="marketplace-how" id="how-it-works"><div><span class="public-kicker">A THOUGHTFUL WAY TO BEGIN</span><h2>Good work begins<br><em>with good people.</em></h2><p>Vibora is in its first chapter. The directory will grow as independent professionals join and complete their profiles.</p></div><div class="marketplace-how__steps"><article><span>01</span><b>Independent talent joins</b><p>Freelancers create an account and shape a clear profile around their work.</p></article><article><span>02</span><b>Profiles are reviewed</b><p>The master administrator approves profiles before they become discoverable.</p></article><article><span>03</span><b>Clients find a fit</b><p>Search real profiles and choose the independent talent that fits your project.</p></article></div></section>'
    + '<footer class="marketplace-footer">' + wordmark + '<span>EARLY ACCESS · A NEW HOME FOR INDEPENDENT WORK</span><a href="/">Back to Vibora ↗</a></footer></main>';

  const list = app.querySelector('[data-public-freelancers]');
  const empty = app.querySelector('[data-directory-empty]');
  const error = app.querySelector('[data-directory-error]');
  const count = app.querySelector('[data-talent-count]');
  const search = app.querySelector('#talent-search');
  const searchBar = search.closest('.marketplace-search');
  const noMatch = app.querySelector('.talent-empty');
  const signInLink = app.querySelector('.marketplace-nav__right a');
  app.querySelector('[data-market-signout]')?.addEventListener('click', () => fastSignOut('/login'));
  const renderFullProfile = (person) => {
    const name = escapeAdminHtml(person.name || 'Independent freelancer');
    const studio = escapeAdminHtml(person.studio || 'Independent studio');
    const focus = escapeAdminHtml(person.focus || 'Independent freelancer');
    const skillTags = (Array.isArray(person.skills) ? person.skills : []).slice(0, 4).map((skill) => `<span>${escapeAdminHtml(skill)}</span>`).join('');
    const about = escapeAdminHtml(person.about || 'A new independent profile, ready to be discovered.');
    const initials = escapeAdminHtml(person.initials || 'F');
    const photoUrl = person.photoUrl ? escapeAdminHtml(person.photoUrl) : '';
    const avatar = photoUrl ? `<img src="${photoUrl}" alt="${name}" loading="eager">` : initials;
    const experience = Number(person.yearsExperience) > 0 ? `<span>${Number(person.yearsExperience)} years’ experience</span>` : '';
    const profilePath = `/marketplace?profile=${encodeURIComponent(person.id)}`;
    const projects = Array.isArray(person.work) ? person.work : [];
    app.innerHTML = `<main class="marketplace-page public-profile-page"><header class="marketplace-nav"><a class="public-profile-back" href="/marketplace">← <span>All freelancers</span></a>${wordmark}<div class="marketplace-nav__right"><span>APPROVED PROFILE</span><a href="/login?role=client&amp;next=%2Fprojects">Sign in</a></div></header><section class="public-profile-hero"><div class="public-profile-identity"><span class="talent-avatar talent-avatar--rose">${avatar}</span><span class="public-kicker"><i></i> APPROVED FOR DISCOVERY</span><h1>${name}<em>.</em></h1><p>${studio} · ${focus}</p><div class="public-profile-skill-tags">${skillTags || `<span>${focus}</span>`}${experience}</div><div class="public-profile-rating">${Number(person.reviewCount) > 0 ? `★ ${Number(person.rating).toFixed(1)} · ${Number(person.reviewCount)} verified ${Number(person.reviewCount) === 1 ? 'review' : 'reviews'}` : 'New to Vibora · No reviews yet'}</div></div><div class="public-profile-intro"><span class="public-kicker">A LITTLE ABOUT THEIR WORK</span><p>${about}</p><div class="public-profile-actions"><a class="public-button public-button--small" href="/projects">Start a project ↗</a><span class="public-profile-contact-note">WhatsApp contact unlocks after you select this freelancer’s proposal.</span></div></div></section><section class="public-profile-work-page"><div><span class="public-kicker">SELECTED WORK</span><h2>Work that speaks<br><em>for itself.</em></h2></div>${projects.length ? `<div class="public-profile-work">${projects.map((item) => `<article><b>${escapeAdminHtml(item.title)}</b><p>${escapeAdminHtml(item.description || 'Project details available on request.')}</p><small>${escapeAdminHtml(item.status || 'Selected work')}</small></article>`).join('')}</div>` : '<p class="public-profile-no-work">Selected projects will appear here when this freelancer adds them to their portfolio.</p>'}</section><footer class="marketplace-footer">${wordmark}<span>VIBORA · A CLEARER WAY TO FIND GOOD WORK</span><a href="/marketplace">Back to all talent ↗</a></footer></main>`;
    document.title = `${person.name || 'Freelancer'} — Vibora`;
  };
  void (async () => {
    if (!supabase) return;
    const { data: sessionData } = await supabase.auth.getSession();
    const user = sessionData.session?.user;
    if (!user) return;
    const profile = await getWorkspaceProfile(user);
    if (!profile) return;
    signInLink.textContent = 'My workspace';
    signInLink.href = profile.role === 'freelancer' ? '/app' : '/projects';
  })();
  const renderPeople = (people) => {
    const linkedProfile = new URLSearchParams(window.location.search).get('profile');
    if (linkedProfile) {
      const person = people.find((entry) => entry.id === linkedProfile);
      if (person) renderFullProfile(person);
      else {
        app.innerHTML = `<main class="marketplace-page public-profile-page"><header class="marketplace-nav">${wordmark}<a href="/marketplace">← All freelancers</a></header><section class="marketplace-empty"><h1>Profile unavailable</h1><p>This profile is not public or may have been removed.</p><a class="public-button public-button--small" href="/marketplace">Browse approved freelancers ↗</a></section></main>`;
      }
      return;
    }
    list.innerHTML = people.map((person, index) => {
      const name = escapeAdminHtml(person.name || 'Independent freelancer');
      const studio = escapeAdminHtml(person.studio || 'Independent studio');
      const focus = escapeAdminHtml(person.focus || 'Independent freelancer');
      const about = escapeAdminHtml(person.about || 'A new independent profile, ready to be discovered.');
      const initials = escapeAdminHtml(person.initials || 'F');
      const skillTags = (Array.isArray(person.skills) ? person.skills : []).slice(0, 4).map((skill) => `<span>${escapeAdminHtml(skill)}</span>`).join('');
      const ratingProof = Number(person.reviewCount) > 0
        ? '<span>★ ' + escapeAdminHtml(Number(person.rating).toFixed(1)) + ' · ' + escapeAdminHtml(person.reviewCount) + ' verified project review' + (Number(person.reviewCount) === 1 ? '' : 's') + '</span>'
        : '<span>New to Vibora</span>';
      const searchText = escapeAdminHtml([person.name, person.studio, person.focus, person.about, ...(person.skills || [])].join(' ').toLowerCase());
      const avatar = person.photoUrl ? '<img src="' + escapeAdminHtml(person.photoUrl) + '" alt="" loading="lazy" decoding="async">' : initials;
      const experience = Number(person.yearsExperience) > 0 ? '<span>' + escapeAdminHtml(person.yearsExperience) + ' yrs experience</span>' : '';
      return '<button class="talent-card talent-card--live" type="button" data-public-profile data-profile-id="' + escapeAdminHtml(person.id) + '" data-search="' + searchText + '" style="--talent-order:' + index + '">'
        + '<span class="talent-card__top"><span class="talent-avatar talent-avatar--rose">' + avatar + '</span><span class="talent-profile-state"><i></i> APPROVED</span></span>'
        + '<span class="talent-card__identity"><b>' + name + '</b><small>' + studio + '</small></span><span class="talent-card__tags"><span>' + focus + '</span>' + skillTags + experience + '</span>'
        + '<span class="talent-card__about">' + about + '</span><span class="talent-card__proof">' + ratingProof + '<b>Meet this freelancer ↗</b></span></button>';
    }).join('');
    list.querySelectorAll('[data-public-profile]').forEach((card) => card.addEventListener('click', () => {
      const person = people.find((entry) => entry.id === card.dataset.profileId);
      if (!person) return;
      const profilePath = '/marketplace?profile=' + encodeURIComponent(person.id);
      window.history.pushState(null, '', profilePath);
      renderFullProfile(person);
      setupPublicInteractions();
      renderPremiumInteractions(app);
    }));
    const updateSearch = () => {
      const term = search.value.trim().toLowerCase();
      let visible = 0;
      list.querySelectorAll('.talent-card').forEach((card) => {
        const matches = card.dataset.search.includes(term);
        card.hidden = !matches;
        if (matches) visible += 1;
      });
      noMatch.hidden = visible > 0;
    };
    search.addEventListener('input', updateSearch);
    const initialSearch = new URLSearchParams(window.location.search).get('search');
    if (initialSearch) {
      search.value = initialSearch;
      updateSearch();
    }
    count.textContent = people.length + ' ' + (people.length === 1 ? 'PROFILE' : 'PROFILES');
    empty.hidden = people.length > 0;
    searchBar.hidden = people.length === 0;
    renderPremiumInteractions(app);
  };

  const load = async () => {
    empty.hidden = true;
    error.hidden = true;
    count.textContent = 'LOADING';
    try {
      const response = await fetch('/api/freelancers', { headers: { Accept: 'application/json' }, cache: 'no-store' });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !Array.isArray(result.people)) throw new Error('Directory unavailable');
      renderPeople(result.people);
    } catch {
      count.textContent = '';
      error.hidden = false;
      searchBar.hidden = true;
    }
  };
  app.querySelector('[data-directory-retry]')?.addEventListener('click', load);
  load();
  setupPublicInteractions();
  renderPremiumInteractions(app);
}

function renderCustomerMarketplace() {
  return renderCustomerMarketplaceLaunch();
}
function renderPasswordReset() {
  document.title = 'Choose a new password — Vibora';
  app.innerHTML = `<main class="auth-page auth-page--reset"><section class="auth-panel"><div class="auth-panel__top">${wordmark}<a href="/login">Back to sign in</a></div><div class="auth-form-wrap"><div class="auth-form-heading"><span class="public-kicker">ACCOUNT RECOVERY</span><h2>Choose a new password<i>.</i></h2><p>Use a long, unique password you have not used on another site.</p></div><form id="reset-password-form" class="auth-form"><label class="auth-field"><span>New password</span><input name="password" type="password" autocomplete="new-password" minlength="12" maxlength="256" required></label><label class="auth-field"><span>Confirm new password</span><input name="confirmPassword" type="password" autocomplete="new-password" minlength="12" maxlength="256" required></label><button class="public-button auth-submit" type="submit">Update password <span>↗</span></button><div class="auth-feedback" aria-live="polite" hidden></div></form></div></section></main>`;
  app.querySelector('.auth-panel__top')?.insertAdjacentHTML('afterbegin', themeToggleMarkup());
  app.querySelector('[data-theme-toggle]')?.addEventListener('click', () => applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark', true));
  const form = app.querySelector('#reset-password-form');
  form?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = new FormData(form);
    const password = String(data.get('password') || '');
    const confirmPassword = String(data.get('confirmPassword') || '');
    const feedback = form.querySelector('.auth-feedback');
    const submit = form.querySelector('[type="submit"]');
    const message = (text, isError = false) => {
      feedback.hidden = false;
      feedback.textContent = text;
      form.classList.toggle('auth-form--error', isError);
    };
    if (password !== confirmPassword) return message('The new passwords do not match.', true);
    if (!supabase) return message('Password recovery is unavailable. Try again later.', true);
    submit.disabled = true;
    try {
      await assertPasswordNotBreached(password);
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      await supabase.auth.signOut({ scope: 'local' });
      navigateTo('/login?role=' + (new URLSearchParams(getRouteUrl().search).get('role') === 'master-admin' ? 'master-admin' : 'client'), true);
      showToast('Password updated', 'Sign in with your new password.');
    } catch (error) {
      message(error?.message || 'This recovery link has expired. Request a new one and try again.', true);
      submit.disabled = false;
    }
  });
}

function beginResendCooldown(button, seconds = 60) {
  let remaining = seconds;
  button.disabled = true;
  button.textContent = `Email sent · try again in ${remaining}s`;
  const timer = window.setInterval(() => {
    remaining -= 1;
    if (!button.isConnected || remaining <= 0) {
      window.clearInterval(timer);
      if (button.isConnected) {
        button.disabled = false;
        button.textContent = 'Resend email';
      }
      return;
    }
    button.textContent = `Resend email · ${remaining}s`;
  }, 1000);
}

function renderEmailConfirmationCard(email, role) {
  const wrap = app.querySelector('.auth-form-wrap');
  if (!wrap) return;
  wrap.innerHTML = '<section class="auth-confirmation" aria-labelledby="confirmation-title"><div class="auth-confirmation__icon" aria-hidden="true">✉</div><span class="public-kicker">ONE SMALL STEP LEFT</span><h2 id="confirmation-title">Check your inbox<i>.</i></h2><p>Vibora requested a confirmation email. Check Inbox, Spam, and Promotions before trying the latest link below.</p><div class="auth-confirmation__address"><small>EMAIL ADDRESS</small><b data-confirmation-email></b></div><div class="auth-confirmation__delivery-note">If no message arrives, the project owner needs to configure a custom email sender in Supabase Auth → SMTP Settings. Supabase’s default sender does not deliver to general public signups.</div><div class="auth-feedback" data-confirmation-feedback aria-live="polite" hidden></div><button class="social-signin auth-resend" type="button" data-resend-confirmation>Resend email</button><a class="auth-confirmation__back" href="/login?role=${encodeURIComponent(role)}">Back to sign in <span>↗</span></a></section>';
  wrap.querySelector('[data-confirmation-email]').textContent = email;
  const button = wrap.querySelector('[data-resend-confirmation]');
  const feedback = wrap.querySelector('[data-confirmation-feedback]');
  button?.addEventListener('click', async () => {
    if (!supabase || !email) return;
    button.disabled = true;
    button.textContent = 'Sending…';
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email,
        options: { emailRedirectTo: authRedirectUrl('/auth/callback', { role, flow: 'email-confirmation' }) },
      });
      if (error) throw error;
      feedback.hidden = false;
      feedback.classList.remove('is-error');
      feedback.textContent = 'Supabase accepted the resend request. Use the newest email if it arrives; check Spam and Promotions too.';
      beginResendCooldown(button);
    } catch (error) {
      console.error('Vibora confirmation resend failed:', error);
      feedback.hidden = false;
      feedback.classList.add('is-error');
      feedback.textContent = friendlyAuthError(error, 'signup');
      button.disabled = false;
      button.textContent = 'Resend email';
    }
  });
}

function attachResendControl(feedback, email, role) {
  if (!feedback || !email || !supabase || feedback.querySelector('[data-inline-resend]')) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'auth-inline-resend';
  button.dataset.inlineResend = 'true';
  button.textContent = 'Resend confirmation email';
  button.addEventListener('click', async () => {
    button.disabled = true;
    button.textContent = 'Sending…';
    const address = feedback.closest('#auth-form')?.querySelector('[name="email"]')?.value.trim().toLowerCase() || email;
    if (!address) { button.disabled = false; button.textContent = 'Enter your email, then resend'; return; }
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup', email: address,
        options: { emailRedirectTo: authRedirectUrl('/auth/callback', { role, flow: 'email-confirmation' }) },
      });
      if (error) throw error;
      feedback.hidden = false;
      feedback.classList.remove('is-error');
      feedback.textContent = 'Supabase accepted the resend request. Use the newest email if it arrives; check Spam and Promotions too.';
      beginResendCooldown(button);
    } catch (error) {
      console.error('Vibora confirmation resend failed:', error);
      const existing = button.parentElement;
      let message = existing?.querySelector('[data-resend-error]');
      if (!message) {
        message = document.createElement('span');
        message.dataset.resendError = 'true';
        message.className = 'auth-inline-resend-error';
        message.setAttribute('role', 'status');
        button.insertAdjacentElement('afterend', message);
      }
      message.textContent = friendlyAuthError(error, 'signup');
      button.disabled = false;
      button.textContent = 'Resend confirmation email';
    }
  });
  feedback.append(button);
}

function friendlyAuthError(error, mode) {
  const code = String(error?.code || error?.status || '').toLowerCase();
  const message = String(error?.message || '').toLowerCase();
  if (code.includes('email_address_not_authorized') || message.includes('email address not authorized')) return 'Supabase blocked delivery to this address because custom SMTP is not configured. Set up a custom SMTP provider in Supabase Authentication → SMTP Settings, then resend.';
  if (code.includes('over_email_send_rate_limit') || code === '429' || message.includes('email rate limit')) return 'Supabase’s email limit was reached. Configure a custom SMTP provider in Supabase Authentication → SMTP Settings, wait for the limit window, then resend.';
  if (message.includes('redirect') && (message.includes('not allowed') || message.includes('url'))) return 'Supabase rejected the confirmation link destination. Add https://vibora-psi.vercel.app/auth/callback under Supabase Authentication → URL Configuration → Redirect URLs.';
  if (message.includes('smtp') || message.includes('email provider')) return 'Supabase could not send this email. Check the SMTP host, port, username, password, and verified sender address in Supabase Authentication → SMTP Settings.';
  if (code.includes('email_not_confirmed') || message.includes('email not confirmed')) return 'Please confirm your email first. Check your inbox or resend the confirmation link below.';
  if (code.includes('user_already_exists') || code.includes('email_exists') || message.includes('already registered') || message.includes('already been registered')) {
    return mode === 'signup'
      ? 'An account already uses this email. Sign in instead, or use the same sign-in method you used before.'
      : 'We could not sign you in with those details. Check your email and password, then try again.';
  }
  if (message.includes('invalid login credentials')) return 'Email or password is incorrect. Check both and try again.';
  if (message.includes('password')) return error.message;
  if (mode === 'signup') return 'We could not create the account or request its confirmation email. Check the Supabase Auth logs and SMTP configuration, then try again.';
  return 'We could not complete that request. Check your details and try again.';
}

async function startGoogleOAuth(button, feedback, role) {
  if ((!supabaseConfigured || !supabase) && !(await initializeSupabase())) {
    feedback.hidden = false;
    feedback.classList.add('is-error');
      feedback.textContent = 'Vibora account service is not connected on this deployment. Reload once; if this continues, set SUPABASE_URL and SUPABASE_ANON_KEY (or SUPABASE_PUBLISHABLE_KEY) in Vercel Production and Preview, then redeploy.';
    return;
  }
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  button.innerHTML = '<span class="google-mark" aria-hidden="true">G</span><span class="auth-spinner" aria-hidden="true"></span> Connecting to Google…';
  try {
    const redirectParams = { role };
    const requestedNext = new URLSearchParams(getRouteUrl().search).get('next');
    if (requestedNext === '/ai-tools') redirectParams.next = requestedNext;
    const redirectTo = authRedirectUrl('/auth/callback', redirectParams);
    await checkGoogleOAuthProvider(redirectTo);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo,
        queryParams: { access_type: 'offline', prompt: 'select_account' },
      },
    });
    if (error) throw error;
  } catch (error) {
    console.error('Vibora Google OAuth start failed:', error);
    feedback.hidden = false;
    feedback.classList.add('is-error');
    const detail = String(error?.message || '').toLowerCase();
    feedback.textContent = detail.includes('provider is not enabled') || detail.includes('unsupported provider')
      ? 'Google sign-in is disabled for this Supabase project. In the same project shown in your Vercel variables, open Authentication → Sign In / Providers → Google, turn it on, add the Google Client ID and Secret, save, then try again.'
      : error?.message || 'Google sign-in could not start. Check the Google provider and callback URL settings, then try again.';
    button.disabled = false;
    button.removeAttribute('aria-busy');
    button.innerHTML = '<span class="google-mark" aria-hidden="true">G</span> Continue with Google';
  }
}

async function completeOAuthCallback() {
  document.title = 'Confirming your Vibora account';
  app.innerHTML = '<main class="oauth-callback"><div class="oauth-callback__mark">✳</div><span class="public-kicker">SECURE ACCOUNT SETUP</span><h1>Opening your<br><em>workspace.</em></h1><p>Finishing your sign-in and preparing your private Vibora studio.</p><span class="oauth-callback__spinner" aria-label="Loading"></span></main>';
  const callbackUrl = getRouteUrl();
  const params = new URLSearchParams(callbackUrl.search);
  const requestedRole = params.get('role');
  const isEmailConfirmation = params.get('flow') === 'email-confirmation';
  const role = requestedRole === 'freelancer' || requestedRole === 'master-admin' ? requestedRole : 'client';
  let oauthStage = 'init';
  try {
    oauthStage = 'parse_callback_error';
    const hashParams = callbackUrl.hash ? new URLSearchParams(callbackUrl.hash.slice(1)) : null;
    const oauthErrorCode = params.get('error') || hashParams?.get('error') || '';
    const oauthErrorDescription = params.get('error_description') || hashParams?.get('error_description') || '';
    if (oauthErrorCode) {
      if (oauthErrorDescription.toLowerCase().includes('redirect')) {
        throw new Error('Google sign-in redirect URL is not allowed in Supabase. Add this site’s /auth/callback URL under Supabase Authentication → URL Configuration → Redirect URLs.');
      }
      throw new Error(oauthErrorDescription ? `Google sign-in failed: ${oauthErrorDescription}` : 'Google could not sign you in. Choose an account with access to this app, then try again.');
    }
    oauthStage = 'supabase_init';
    if (!supabase) throw new Error('Vibora sign-in is not configured.');
    oauthStage = 'get_session';
    let { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (!sessionData?.session && params.get('code')) {
      oauthStage = 'exchange_code';
      const exchange = await supabase.auth.exchangeCodeForSession(params.get('code'));
      if (exchange.error) {
        exchange.error.isOAuthExchange = true;
        throw exchange.error;
      }
      sessionData = exchange.data;
      sessionError = null;
    }
    const session = sessionData?.session;
    if (sessionError || !session?.access_token) throw new Error(sessionError?.message || 'Google sign-in could not be completed.');

    if (role === 'master-admin' || session.user?.app_metadata?.role === 'master_admin') {
      oauthStage = 'admin_bootstrap';
      showAdminLoading();
      const user = await bootstrapMasterAdmin(session);
      masterPreviewAuthenticated = true;
      sessionStorage.setItem(masterAdminTabKey, '1');
      sessionStorage.setItem(masterAdminStartedKey, String(Date.now()));
      sessionStorage.setItem(masterAdminActivityKey, String(Date.now()));
      adminDirectoryStatus = 'idle';
      adminDirectoryError = '';
      sessionStorage.setItem('vibora:account', JSON.stringify({ name: user.user_metadata?.display_name || 'Vibora admin', email: user.email || '', role: 'master-admin' }));
      navigateTo('/admin', true);
      return;
    }

    oauthStage = 'oauth_onboard_fetch';
    let response;
    try {
      response = await fetch('/api/oauth-onboard', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ role }),
      });
    } catch {
      const networkError = new Error('Google sign-in reached Vibora, but the workspace setup endpoint could not be reached. Check your connection and try again.');
      networkError.isServerMessage = true;
      throw networkError;
    }
    const contentType = String(response.headers.get('content-type') || '').toLowerCase();
    const result = contentType.includes('application/json') ? await response.json().catch(() => null) : null;
    if (!result || typeof result !== 'object') {
      const isLocalHost = ['localhost', '127.0.0.1'].includes(window.location.hostname);
      const nonJsonError = new Error(
        isLocalHost
          ? 'Google sign-in reached Vibora, but /api/oauth-onboard is not running on this local server. Run with Vercel (vercel dev) or test on the deployed Vercel URL.'
          : `Google sign-in reached Vibora, but /api/oauth-onboard returned an unexpected response (HTTP ${response.status}). Check the Vercel function log for oauth-onboard.`,
      );
      nonJsonError.isServerMessage = true;
      throw nonJsonError;
    }
    if (!response.ok || !['client', 'freelancer'].includes(result.role)) {
      const onboardError = new Error(result.error || `Google sign-in reached Vibora, but /api/oauth-onboard failed (HTTP ${response.status}). Check the Vercel function log for oauth-onboard.`);
      onboardError.isServerMessage = true;
      throw onboardError;
    }
    const { data: userResult, error: userError } = await supabase.auth.getUser();
    if (userError || !userResult?.user) throw new Error('Your Google sign-in expired. Try again.');
    const loadedProfile = await getWorkspaceProfile(userResult.user);
    if (loadedProfile && loadedProfile.role !== result.role) {
      throw new Error('Your workspace is still being prepared. Sign in again shortly.');
    }
    const profile = loadedProfile || {
      role: result.role,
      display_name: result.displayName || '',
      workspace_name: result.workspaceName || '',
    };
    sessionStorage.setItem('vibora:account', JSON.stringify({
      name: profile.display_name || userResult.user.user_metadata?.full_name || userResult.user.email?.split('@')[0] || 'Vibora member',
      workspace: profile.workspace_name || '',
      email: userResult.user.email || '',
      role: result.role,
    }));
    if (result.role === 'freelancer') sessionStorage.setItem('vibora:freelancerPreviewAuth', '1');
    recordAuthEvent('login_completed', result.role, session.access_token);
    navigateTo(getPostAuthDestination(params.get('next'), result.role), true);
  } catch (error) {
    console.error(isEmailConfirmation ? 'Vibora email confirmation callback failed:' : 'Vibora OAuth callback failed:', error);
    await supabase?.auth.signOut({ scope: 'local' });
    if (isEmailConfirmation) {
      const query = new URLSearchParams({ role, auth_error: 'confirmation_failed' });
      navigateTo(`/login?${query.toString()}`, true);
      return;
    }
    const rawError = String(error?.message || '').toLowerCase();
    const errorCode = String(error?.code || '').toLowerCase();
    const knownWorkspaceErrors = new Set([
      'Google sign-in setup is incomplete on the server.',
      'Vibora received your Google sign-in, but Supabase rejected SUPABASE_ANON_KEY. Set it to this project’s Publishable key (or legacy anon key) in Vercel Production, then redeploy.',
      'Your Google sign-in expired. Try again.',
      'Confirm your email before opening a workspace.',
      'Your account role could not be verified. Contact Vibora support.',
      'Your account workspace is still being created. Please open the confirmation link again.',
      'Your account workspace needs support. Contact Vibora support.',
      'This account already belongs to a different workspace. Sign in using its account type.',
      'This Google account already has a Vibora workspace. Choose the matching account type to sign in.',
      'Your workspace is still being prepared. Sign in again shortly.',
      'Google sign-in could not be completed.',
      'Your workspace could not be prepared. Sign in again, or use email sign-in.',
      'Vibora received your Google sign-in, but Supabase rejected a server API key. In Vercel Production, set SUPABASE_SECRET_KEY to the Supabase Secret key for this same project (or use its service_role key), then redeploy.',
      'Google sign-in reached Vibora, but Supabase denied profile access. Check that the current schema grants server access to public.profiles.',
      'Google sign-in reached Vibora, but the profiles table is missing. Apply supabase/schema.sql to this Supabase project.',
      'Google sign-in reached Vibora, but account setup failed. Check Vercel Runtime Logs for oauth-onboard and confirm the Supabase server keys match this project.',
    ]);
    const serverMessage = String(error?.message || error?.error_description || '').trim();
    const errorMessage = error?.isServerMessage
      || knownWorkspaceErrors.has(serverMessage)
      || serverMessage.startsWith('Google sign-in setup is incomplete on the server: add ')
      || serverMessage.startsWith('Google sign-in redirect URL is not allowed in Supabase.')
      || serverMessage.startsWith('Google sign-in failed:')
      ? serverMessage
      : error?.message === 'Google could not sign you in. Choose an account with access to this app, then try again.'
        ? error.message
        : error?.message === 'Vibora sign-in is not configured.'
          ? 'Sign-in is not connected on this deployment. Check the Supabase project URL and public key in Vercel.'
          : errorCode === 'invalid_api_key' || rawError.includes('invalid api key')
            ? 'Google returned to Vibora, but the Supabase key configured for this deployment was rejected. Check the Vercel Supabase keys and redeploy.'
            : rawError.includes('code verifier') || rawError.includes('pkce')
              ? 'Google returned to Vibora, but this browser could not verify the sign-in session. Start again in the same browser tab.'
              : rawError.includes('identity_already_exists') || rawError.includes('email_exists') || rawError.includes('already registered')
                ? 'A Vibora account already uses this Google email. Sign in using the method you originally chose; account linking is not available yet.'
                : error?.isOAuthExchange
                  ? `Google returned to Vibora, but the sign-in session could not be verified (${serverMessage || errorCode || 'exchange failed'}). Please try signing in again.`
                  : `Google sign-in reached Vibora, but could not finish at [${oauthStage}]: ${serverMessage || errorCode || error?.name || 'Unknown error'}`;
    const query = new URLSearchParams({ role: role === 'master-admin' ? 'master-admin' : role, oauth_error: errorMessage });
    navigateTo(`/login?${query.toString()}`, true);
  }
}

function renderAuthPage() {
  // A public profile can be opened in a dialog before the visitor chooses to
  // sign in. Always dismiss that layer before replacing the page with auth UI.
  if (modalLayer.getAttribute('aria-hidden') === 'false') closeModal({ navigating: true });
  const { pathname, search } = getRouteUrl();
  if(pathname.startsWith('/auth/')){
    const [,kind,action]=pathname.split('/');
    if(kind==='master-admin'){navigateTo('/login?role=master-admin', true);}
    else {const role=kind==='freelancer-admin'?'freelancer':'client';navigateTo(action==='signup'?`/signup?role=${role}`:`/login?role=${role}`, true);}
    return;
  }
  const isSignup=pathname==='/signup';
  const requestedRole=new URLSearchParams(search).get('role');
  const role=requestedRole==='master-admin'&&!isSignup?'master-admin':requestedRole==='freelancer'?'freelancer':'client';
  const isMasterLogin=role==='master-admin';
  const roleTitle=isMasterLogin?'Master admin dashboard':role==='client'?'Client workspace':'Freelancer workspace';
  const roleDescription=isMasterLogin?'Restricted platform access.':role==='client'?'Find independent talent, share a brief, and keep every project in one clear place.':'Meet better clients, protect milestones, and manage your independent work.';
  document.title=`${isSignup?'Create account':'Sign in'} — Vibora`;
  const field=(label,name,type='text',placeholder='')=>`<label class="auth-field"><span>${label}</span>${name==='password'?`<span class="auth-password-wrap"><input name="${name}" type="password" placeholder="${placeholder}" required minlength="${isSignup?'12':'1'}" maxlength="256" autocomplete="${isSignup?'new-password':'current-password'}"><button type="button" class="auth-password-toggle" data-password-toggle aria-label="Show password" aria-pressed="false">◉</button></span>`:`<input name="${name}" type="${type}" placeholder="${placeholder}" required maxlength="${name==='name'?'72':name==='workspace'?'80':'254'}" autocomplete="${name==='email'?'email':name==='name'?'name':'organization'}">`}</label>`;
  app.innerHTML=`<main class="auth-page"><section class="auth-visual"><div class="auth-visual__wash"></div><header>${wordmark}<a href="/" class="back-home">${icon('chevron',14)} <span>Back to Vibora</span></a></header><div class="auth-story"><span class="public-kicker"><i></i> ONE VIBORA ACCOUNT · THE RIGHT ACCESS</span><div class="auth-symbol">✳<span>V</span></div><h1>Work moves<br>better <em>together.</em></h1><p>One account for clients and independent talent, with a workspace shaped around your role.</p><div class="auth-story__quote"><span>“</span><p>Good work deserves a place that takes it seriously.</p><small>THE VIBORA PRINCIPLE</small></div></div><div class="auth-visual__foot"><span>01 — PEOPLE FIRST</span><span>VIBORA WORKSPACE · 2026</span></div></section><section class="auth-panel"><div class="auth-panel__top"><span>✳ &nbsp; ${isSignup?'Create a Vibora account':'Vibora account'}</span><div class="auth-panel__controls">${themeToggleMarkup()}<a href="${isSignup?'/login':'/signup'}">${isSignup?'Already have an account?':'New to Vibora?'} <b>${isSignup?'Sign in':'Create account'}</b></a></div></div><div class="auth-form-wrap"><div class="auth-form-heading"><span class="public-kicker">${isSignup?'YOUR NEXT CHAPTER':'ONE ACCOUNT · DIFFERENT WORKSPACES'}</span><h2>${isSignup?'Create your account':'Welcome back'}<i>.</i></h2><p>${isSignup?'Choose how you’ll use Vibora. You can explore a different workspace after signing in.':'Sign in once. Your role determines which workspace and tools you can access.'}</p></div><div class="auth-role-picker" role="group" aria-label="Choose account type" ${isMasterLogin?'hidden':''}><button type="button" data-account-role="client" class="${role==='client'?'is-active':''}">I’m hiring</button><button type="button" data-account-role="freelancer" class="${role==='freelancer'?'is-active':''}">I’m a freelancer</button></div>${isMasterLogin?'':'<a class="auth-browse-link" href="/marketplace">Browse freelancer profiles without signing in ↗</a>'}<form class="auth-form" id="auth-form" data-role="${role}" data-mode="${isSignup?'signup':'login'}">${isSignup?field('Your name','name','text','e.g. Alex Morgan'):''}${isSignup&&role==='freelancer'?field('Studio or workspace name','workspace','text','e.g. North Studio'):''}${field(isMasterLogin?'Admin email':'Email address','email','email',isMasterLogin?'admin@example.com':'you@example.com')}${field('Password','password','password',isSignup?'At least 12 characters':'Enter your password')}<div class="auth-options"><label><input type="checkbox"><span>Keep me signed in</span></label>${isSignup?'<span>One account, role-based access</span>':'<a href="#forgot">Forgot password?</a>'}</div><button class="public-button auth-submit" type="submit">${isSignup?'Create account':`Continue to ${roleTitle}`} <span>↗</span></button><div class="auth-feedback" aria-live="polite" hidden></div></form><div class="auth-divider"><span>OR</span></div><button type="button" class="social-signin" data-google-signin><span class="google-mark" aria-hidden="true">G</span> Continue with Google</button><p class="auth-demo-note">${icon('lock',12)} Google opens an account chooser. New accounts sign up; existing accounts sign in.</p><div class="auth-switch-role"><span>Workspace access follows your account role.</span><div><span>${roleDescription}</span></div></div></div><footer class="auth-panel__foot"><span>SECURE BY DESIGN <i>·</i> HUMAN BY DEFAULT</span><span>© VIBORA 2026</span></footer></section></main>`;
  if (isMasterLogin) {
    app.querySelector('.auth-divider')?.remove();
    app.querySelector('.social-signin')?.remove();
    app.querySelector('.auth-demo-note')?.remove();
  }
  app.querySelector('.auth-options label')?.remove();
  document.querySelectorAll('[data-account-role]').forEach(button=>button.addEventListener('click',()=>{
    const selected=button.dataset.accountRole;
    const params=new URLSearchParams(search); params.set('role',selected);
    navigateTo(`${pathname}?${params.toString()}`, true);
  }));
  setupPublicInteractions();
  renderPremiumInteractions(app);
}
function setupPublicInteractions() {
  document.querySelectorAll('[data-theme-toggle]').forEach((button) => button.addEventListener('click', () => {
    applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark', true);
  }));
  document.querySelectorAll('[data-password-toggle]').forEach((button) => button.addEventListener('click', () => {
    const input = button.closest('.auth-password-wrap')?.querySelector('input');
    if (!input) return;
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    button.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    button.setAttribute('aria-pressed', String(show));
  }));
  let activeCard=0; const updateDeck = (next) => { const cards=[...document.querySelectorAll('.deck-feature')]; if(!cards.length)return; activeCard=(next+cards.length)%cards.length; cards.forEach((card,index)=>card.classList.toggle('deck-feature--active',index===activeCard)); document.querySelectorAll('[data-deck-index]').forEach((dot,index)=>dot.classList.toggle('is-active',index===activeCard)); const count=document.querySelector('.deck-count'); if(count)count.innerHTML=`0${activeCard+1} <i>/</i> 03`; };
  document.querySelectorAll('[data-deck]').forEach((button)=>button.addEventListener('click',()=>updateDeck(activeCard+(button.dataset.deck==='next'?1:-1))));
  document.querySelectorAll('[data-deck-index]').forEach((button)=>button.addEventListener('click',()=>updateDeck(Number(button.dataset.deckIndex))));
  const cardStage=document.querySelector('.deck-cards'); let startX=0; cardStage?.addEventListener('touchstart',(e)=>startX=e.touches[0].clientX,{passive:true}); cardStage?.addEventListener('touchend',(e)=>{const dx=e.changedTouches[0].clientX-startX;if(Math.abs(dx)>45)updateDeck(activeCard+(dx<0?1:-1));},{passive:true});
  document.querySelectorAll('[data-google-signin]').forEach((button) => button.addEventListener('click', async () => {
    const feedback = document.querySelector('.auth-feedback');
    const role = document.querySelector('#auth-form')?.dataset.role || 'client';
    if (feedback) { feedback.hidden = true; feedback.classList.remove('is-error'); }
    await startGoogleOAuth(button, feedback, role);
  }));
  const oauthError = new URLSearchParams(getRouteUrl().search).get('oauth_error');
  if (oauthError) {
    const feedback = document.querySelector('.auth-feedback');
    if (feedback) {
      feedback.hidden = false;
      feedback.classList.add('is-error');
      feedback.textContent = oauthError;
    }
  }
  const confirmationError = new URLSearchParams(getRouteUrl().search).get('auth_error');
  if (confirmationError === 'confirmation_failed') {
    const form = document.querySelector('#auth-form');
    const feedback = form?.querySelector('.auth-feedback');
    if (feedback) {
      feedback.hidden = false;
      feedback.textContent = 'This confirmation link expired or could not be verified. Enter your email below and request a fresh link.';
      const emailField = form.querySelector('[name="email"]');
      emailField?.addEventListener('input', () => attachResendControl(feedback, emailField.value.trim().toLowerCase(), form.dataset.role));
      if (emailField?.value) attachResendControl(feedback, emailField.value.trim().toLowerCase(), form.dataset.role);
    }
  }
  document.querySelector('.auth-options a[href="#forgot"]')?.addEventListener('click', (event) => {
    event.preventDefault();
    openModal('Reset your password', '<form id="password-reset-request" class="admin-password-form"><p class="admin-password-intro">We will send a single-use recovery link if an account exists for that email address.</p><label>Email address<input name="email" type="email" autocomplete="email" required class="modal__input" placeholder="you@example.com"></label><div class="admin-password-feedback" aria-live="polite" hidden></div><button class="button button--primary" type="submit">Send recovery link <span>↗</span></button></form>');
    const form = modalLayer.querySelector('#password-reset-request');
    form?.addEventListener('submit', async (submitEvent) => {
      submitEvent.preventDefault();
      const email = String(new FormData(form).get('email') || '').trim().toLowerCase();
      const feedback = form.querySelector('.admin-password-feedback');
      const button = form.querySelector('[type="submit"]');
      button.disabled = true;
      try {
        if (!supabase) throw new Error('');
        const role = new URLSearchParams(getRouteUrl().search).get('role') === 'master-admin' ? 'master-admin' : 'client';
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: authRedirectUrl('/reset-password', { role }) });
        if (error) throw error;
      } catch {
        // Keep the response generic so the form cannot reveal whether an account exists.
      }
      feedback.hidden = false;
      feedback.classList.remove('is-error');
      feedback.textContent = 'If an account exists for that address, a single-use recovery link is on its way.';
      button.disabled = true;
      button.textContent = 'Email requested';
    });
  });
  document.querySelector('#auth-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const feedback = form.querySelector('.auth-feedback');
    const submit = form.querySelector('[type="submit"]');
    const data = new FormData(form);
    const email = String(data.get('email') || '').trim().toLowerCase();
    const password = String(data.get('password') || '');
    const role = form.dataset.role;
    const showFeedback = (message, error = false) => {
      feedback.hidden = false;
      feedback.textContent = message;
      form.classList.toggle('auth-form--error', error);
    };

    submit.disabled = true;
    if ((!supabaseConfigured || !supabase) && !(await initializeSupabase())) {
      showFeedback('Vibora account service is not connected on this deployment. Reload once; if this continues, set SUPABASE_URL and SUPABASE_ANON_KEY (or SUPABASE_PUBLISHABLE_KEY) in Vercel Production and Preview, then redeploy.', true);
      submit.disabled = false;
      return;
    }

    try {
      if (form.dataset.mode === 'signup') {
        await assertPasswordNotBreached(password);
        const { data: result, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              role,
              display_name: String(data.get('name') || email.split('@')[0]).trim(),
              workspace_name: String(data.get('workspace') || '').trim(),
            },
            emailRedirectTo: authRedirectUrl('/auth/callback', { role, flow: 'email-confirmation', ...(new URLSearchParams(getRouteUrl().search).get('next') === '/ai-tools' ? { next: '/ai-tools' } : {}) }),
          },
        });
        if (error) throw error;
        if (result?.user && Array.isArray(result.user.identities) && result.user.identities.length === 0) {
          throw new Error('An account already uses this email. Sign in instead, or use Google sign-in if you registered with Google.');
        }
        if (!result.session) {
          renderEmailConfirmationCard(email, role);
          return;
        }
        const profile = await getWorkspaceProfile(result.user);
        if (!profile || profile.role !== role) throw new Error('Your profile is still being prepared. Please confirm your email, then sign in.');
        sessionStorage.setItem('vibora:account', JSON.stringify({ name: profile.display_name, workspace: profile.workspace_name, email, role: profile.role }));
        recordAuthEvent('signup_completed', role, result.session.access_token);
        if (role === 'freelancer') sessionStorage.setItem('vibora:freelancerPreviewAuth', '1');
        navigateTo(getPostAuthDestination(new URLSearchParams(getRouteUrl().search).get('next'), role));
        return;
      }

      const { data: result, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      let user = result.user;
      if (role === 'master-admin') {
        showAdminLoading();
        try {
          user = await bootstrapMasterAdmin(result.session);
        } catch (bootstrapError) {
          await supabase.auth.signOut();
          renderAuthPage();
          const restoredFeedback = document.querySelector('.auth-feedback');
          if (restoredFeedback) {
            restoredFeedback.hidden = false;
            restoredFeedback.textContent = bootstrapError?.message || 'This account does not have master administrator access.';
            restoredFeedback.closest('.auth-form')?.classList.add('auth-form--error');
          }
          return;
        }
        masterPreviewAuthenticated = true;
        sessionStorage.setItem(masterAdminTabKey, '1');
        sessionStorage.setItem(masterAdminStartedKey, String(Date.now()));
        sessionStorage.setItem(masterAdminActivityKey, String(Date.now()));
        adminDirectoryStatus = 'idle';
        adminDirectoryError = '';
        sessionStorage.setItem('vibora:account', JSON.stringify({ name: user.user_metadata?.display_name || 'Vibora admin', email: user.email || email, role }));
        navigateTo('/admin', true);
        return;
      }

      const profile = await getWorkspaceProfile(user);
      if (!profile || profile.role !== role) {
        await supabase.auth.signOut();
        showFeedback('This account is registered for a different workspace. Choose its account type and try again.', true);
        return;
      }
      sessionStorage.setItem('vibora:account', JSON.stringify({ name: profile.display_name, workspace: profile.workspace_name, email, role: profile.role }));
      recordAuthEvent('login_completed', role, result.session.access_token);
      if (role === 'freelancer') sessionStorage.setItem('vibora:freelancerPreviewAuth', '1');
      navigateTo(getPostAuthDestination(new URLSearchParams(getRouteUrl().search).get('next'), role));
    } catch (error) {
      const message = friendlyAuthError(error, form.dataset.mode);
      showFeedback(message, true);
      if (message.startsWith('Please confirm your email first')) attachResendControl(feedback, email, role);
      if (/already uses this email/i.test(message)) {
        const signInLink = document.createElement('a');
        signInLink.href = `/login?role=${encodeURIComponent(role)}`;
        signInLink.textContent = 'Go to sign in';
        feedback.append(signInLink);
      }
    } finally {
      if (submit.isConnected) submit.disabled = false;
    }
  });
  const observer = new IntersectionObserver((entries)=>entries.forEach((entry)=>{if(entry.isIntersecting){entry.target.classList.add('is-revealed');observer.unobserve(entry.target);}}),{threshold:.02}); document.querySelectorAll('.public-intro,.deck-section,.closing-cta').forEach((el)=>observer.observe(el));
}

let premiumInteractionController = null;
let premiumRevealObserver = null;
function renderPremiumInteractions(root = app) {
  premiumInteractionController?.abort();
  premiumRevealObserver?.disconnect();
  document.querySelector('#vibora-cursor')?.remove();
  document.body.classList.remove('has-premium-cursor');
  if (!root) return;
  premiumInteractionController = new AbortController();
  const { signal } = premiumInteractionController;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const desktopPointer = matchMedia('(hover: hover) and (pointer: fine)').matches;

  root.querySelectorAll('a, button, [role="button"], .talent-card').forEach((element) => {
    element.dataset.touchFx = 'true';
  });

  if (desktopPointer && !reducedMotion) {
    const cursor = document.createElement('div');
    cursor.id = 'vibora-cursor';
    cursor.className = 'vibora-cursor';
    cursor.setAttribute('aria-hidden', 'true');
    cursor.innerHTML = '<svg class="vibora-cursor__arrow" viewBox="0 0 80 80" aria-hidden="true"><path d="M9 5Q6 4 6 9v56q0 9 8 3l16-14 10 18q3 6 9 3l9-4q6-3 3-9L52 43l19-4q9-2 2-10L18 7Q12 5 9 5Z"/></svg>';
    document.body.append(cursor);
    document.body.classList.add('has-premium-cursor');
    document.addEventListener('pointermove', (event) => {
      if (event.pointerType !== 'mouse') return;
      cursor.style.transform = 'translate3d(' + event.clientX + 'px,' + event.clientY + 'px,0)';
      cursor.classList.add('is-visible');
    }, { signal, passive: true });
    document.addEventListener('pointerover', (event) => {
      if (event.pointerType !== 'mouse') return;
      const target = event.target.closest('a, button, [role="button"], .talent-card');
      cursor.classList.toggle('is-interactive', Boolean(target));
      cursor.classList.toggle('is-input', Boolean(event.target.closest('input, textarea, select, [contenteditable="true"]')));
    }, { signal, passive: true });
    document.addEventListener('pointerout', (event) => {
      if (event.pointerType !== 'mouse') return;
      if (!event.relatedTarget) cursor.classList.remove('is-visible', 'is-interactive');
    }, { signal, passive: true });
    document.addEventListener('pointerdown', (event) => { if (event.pointerType === 'mouse') cursor.classList.add('is-pressed'); }, { signal, passive: true });
    document.addEventListener('pointerup', () => cursor.classList.remove('is-pressed'), { signal, passive: true });
    window.addEventListener('blur', () => cursor.classList.remove('is-visible'), { signal });

    root.querySelectorAll('.public-button, .auth-submit').forEach((button) => {
      button.addEventListener('pointermove', (event) => {
        if (event.pointerType !== 'mouse') return;
        const bounds = button.getBoundingClientRect();
        const dx = event.clientX - (bounds.left + bounds.width / 2);
        const dy = event.clientY - (bounds.top + bounds.height / 2);
        button.style.setProperty('--mag-x', Math.max(-7, Math.min(7, dx * .07)) + 'px');
        button.style.setProperty('--mag-y', Math.max(-6, Math.min(6, dy * .1)) + 'px');
      }, { signal, passive: true });
      button.addEventListener('pointerleave', () => {
        button.style.setProperty('--mag-x', '0px');
        button.style.setProperty('--mag-y', '0px');
      }, { signal, passive: true });
    });

    root.querySelectorAll('.talent-card--live, .admin-launch-empty, .admin-launch-snapshot article, .launch-product-glass').forEach((element) => {
      element.addEventListener('pointermove', (event) => {
        if (event.pointerType !== 'mouse') return;
        const bounds = element.getBoundingClientRect();
        const x = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width));
        const y = Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height));
        element.style.setProperty('--tilt-x', ((.5 - y) * 4.5).toFixed(2) + 'deg');
        element.style.setProperty('--tilt-y', ((x - .5) * 6).toFixed(2) + 'deg');
        element.style.setProperty('--shine-x', (x * 100).toFixed(1) + '%');
        element.style.setProperty('--shine-y', (y * 100).toFixed(1) + '%');
      }, { signal, passive: true });
      element.addEventListener('pointerleave', () => {
        element.style.setProperty('--tilt-x', '0deg');
        element.style.setProperty('--tilt-y', '0deg');
      }, { signal, passive: true });
    });
  }

  let activeTouchTarget = null;
  document.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'touch') return;
    activeTouchTarget = event.target.closest('[data-touch-fx="true"]');
    if (!activeTouchTarget) return;
    const bounds = activeTouchTarget.getBoundingClientRect();
    activeTouchTarget.style.setProperty('--touch-x', (event.clientX - bounds.left) + 'px');
    activeTouchTarget.style.setProperty('--touch-y', (event.clientY - bounds.top) + 'px');
    activeTouchTarget.classList.add('is-touching');
  }, { signal, capture: true, passive: true });
  const clearTouch = () => {
    const target = activeTouchTarget;
    activeTouchTarget = null;
    if (target) window.setTimeout(() => target.classList.remove('is-touching'), 260);
  };
  document.addEventListener('pointerup', clearTouch, { signal, capture: true, passive: true });
  document.addEventListener('pointercancel', clearTouch, { signal, capture: true, passive: true });

  const revealTargets = root.querySelectorAll('.public-intro, .deck-section, .closing-cta, .talent-section, .marketplace-how, .admin-page-title, .admin-launch-snapshot, .admin-overview-grid > .admin-panel, .admin-launch-empty');
  if (reducedMotion || !('IntersectionObserver' in window)) {
    revealTargets.forEach((element) => element.classList.add('is-premium-visible'));
    return;
  }
  premiumRevealObserver = new IntersectionObserver((entries, observer) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-premium-visible');
      observer.unobserve(entry.target);
    });
  }, { threshold: .08, rootMargin: '0px 0px -7% 0px' });
  revealTargets.forEach((element, index) => {
    element.classList.add('is-premium-reveal');
    element.style.setProperty('--reveal-order', String(index % 5));
    premiumRevealObserver.observe(element);
  });
}

let masterPreviewAuthenticated = false;
const masterAdminTabKey = 'vibora:masterAdminTab';
const masterAdminStartedKey = 'vibora:masterAdminStartedAt';
const masterAdminActivityKey = 'vibora:masterAdminActivityAt';
const masterAdminIdleLimit = 15 * 60 * 1000;
const masterAdminAbsoluteLimit = 8 * 60 * 60 * 1000;
function lockMasterAdminSession(redirect = false) {
  const hadMasterSession = masterPreviewAuthenticated || sessionStorage.getItem(masterAdminTabKey) === '1';
  if (!hadMasterSession) return;
  masterPreviewAuthenticated = false;
  sessionStorage.removeItem(masterAdminTabKey);
  sessionStorage.removeItem(masterAdminStartedKey);
  sessionStorage.removeItem(masterAdminActivityKey);
  sessionStorage.removeItem('vibora:account');
  adminDirectoryAccounts = [];
  adminDirectoryStatus = 'idle';
  adminDirectoryError = '';
  if (hadMasterSession && supabase) void supabase.auth.signOut({ scope: 'local' }).catch(() => {});
  if (redirect && getRouteUrl().pathname === '/admin') navigateTo('/login?role=master-admin', true);
}
function recordMasterAdminActivity() {
  if (masterPreviewAuthenticated && getRouteUrl().pathname === '/admin') {
    sessionStorage.setItem(masterAdminActivityKey, String(Date.now()));
  }
}
['pointerdown', 'keydown', 'touchstart'].forEach((eventName) => window.addEventListener(eventName, recordMasterAdminActivity, { passive: true }));
window.setInterval(() => {
  if (!masterPreviewAuthenticated || getRouteUrl().pathname !== '/admin') return;
  const started = Number(sessionStorage.getItem(masterAdminStartedKey));
  const activity = Number(sessionStorage.getItem(masterAdminActivityKey));
  const now = Date.now();
  if (!started || !activity || now - started > masterAdminAbsoluteLimit || now - activity > masterAdminIdleLimit) {
    lockMasterAdminSession(true);
  }
}, 30000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') lockMasterAdminSession(false);
  else if (getRouteUrl().pathname === '/admin' && !masterPreviewAuthenticated) navigateTo('/login?role=master-admin', true);
});
window.addEventListener('pagehide', () => lockMasterAdminSession(false));

async function bootstrapMasterAdmin(session) {
  if (!supabase || !session?.access_token) {
    const err = new Error('Supabase sign-in is not ready. Check the VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY deployment variables.');
    err.isServerMessage = true;
    throw err;
  }
  let response = await fetch('/api/admin-bootstrap', {
    method: 'POST',
    headers: { Authorization: `Bearer ${session.access_token}` },
  });
  if (response.status === 401) {
    const { data: refreshed } = await supabase.auth.refreshSession();
    if (refreshed?.session?.access_token) {
      response = await fetch('/api/admin-bootstrap', {
        method: 'POST',
        headers: { Authorization: `Bearer ${refreshed.session.access_token}` },
      });
    }
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.authorized) {
    const err = new Error(result.error || 'Master admin access is not configured yet.');
    err.isServerMessage = true;
    throw err;
  }
  const { data, error } = await supabase.auth.refreshSession();
  const refreshedUser = data.session?.user;
  if (error || !refreshedUser || refreshedUser.app_metadata?.role !== 'master_admin') {
    const err = new Error('Admin access could not be refreshed. Sign in again.');
    err.isServerMessage = true;
    throw err;
  }
  return refreshedUser;
}
function showAdminLoading() {
  document.title = 'Opening your platform desk — Vibora';
  app.innerHTML = `<main class="admin-loader"><div class="loader-sky"><i></i><i></i><i></i><i></i><i></i></div><div class="loader-card"><div class="loader-mascot"><span class="mascot-ear mascot-ear--left"></span><span class="mascot-ear mascot-ear--right"></span><span class="mascot-face">☺</span><i class="mascot-blush mascot-blush--left"></i><i class="mascot-blush mascot-blush--right"></i><span class="mascot-heart">♥</span><span class="mascot-sparkle">✦</span></div><div class="loader-wordmark">${wordmark}</div><span class="loader-kicker">MASTER ADMIN · VERIFIED</span><h1>Your little corner<br>of <em>Vibora</em> is opening</h1><p>Waking up your workspace and gathering the good stuff…</p><div class="loader-progress"><i></i></div><div class="loader-status"><span><i></i> Preparing your platform desk</span><b class="loader-dots"><i></i><i></i><i></i></b></div></div><p class="loader-footer">A little patience. A lot of good work. <span>✿</span></p></main>`;
}
function getRouteUrl() {
  if (location.protocol === 'file:') {
    const raw = location.hash.startsWith('#/') ? location.hash.slice(1) : '/';
    return new URL(raw, 'http://vibora.local');
  }
  return new URL(location.href);
}
function navigateTo(target, replace = false) {
  if (modalLayer.getAttribute('aria-hidden') === 'false') closeModal({ navigating: true });
  if (location.protocol === 'file:') {
    const nextHash = `#${target.startsWith('/') ? target : `/${target}`}`;
    if (location.hash === nextHash) { renderCurrentRoute(); return; }
    if (replace) location.replace(nextHash);
    else location.hash = nextHash;
    return;
  }
  if (replace) history.replaceState(null, '', target);
  else history.pushState(null, '', target);
  renderCurrentRoute();
}
function updateRouteSeo({ pathname, search = '' }) {
  const origin = VIBORA_PRODUCTION_ORIGIN.replace(/\/$/, '');
  const meta = {
    '/': {
      title: 'Vibora — Find independent talent and shape better work',
      description: 'Discover independent talent, explore real freelancer profiles, and shape clearer project briefs with Vibora’s practical project tools.',
      noindex: false,
    },
    '/marketplace': {
      title: 'Discover Freelancers — Vibora Marketplace',
      description: 'Browse real, admin-approved freelancer profiles by skills and specialty, then explore a fit for your project.',
      noindex: false,
    },
    '/ai-tools': {
      title: 'AI Project Planning Tools — Vibora',
      description: 'Explore freelancer matches, estimate project scope, and prepare clearer briefs with Vibora’s project planning tools.',
      noindex: false,
    },
    '/login': {
      title: 'Sign In — Vibora',
      description: 'Sign in to your Vibora client or freelancer workspace.',
      noindex: true,
    },
    '/signup': {
      title: 'Create Account — Vibora',
      description: 'Create a Vibora account as a client or freelancer and organize independent work in one workspace.',
      noindex: true,
    },
  };
  const profileQuery = pathname === '/marketplace' && new URLSearchParams(search).has('profile');
  const noindex = profileQuery || pathname.startsWith('/admin') || pathname.startsWith('/auth/') || pathname === '/reset-password' || pathname === '/app' || pathname === '/ecosystem' || pathname === '/projects' || pathname === '/activity';
  const entry = meta[pathname] || { title: document.title || 'Vibora', description: 'Vibora — a safer, smarter workspace for independent work.', noindex };
  const canonicalUrl = `${origin}${pathname === '/index.html' ? '/' : pathname}`;
  document.title = entry.title;
  document.querySelector('meta[name="description"]')?.setAttribute('content', entry.description);
  document.querySelector('meta[name="robots"]')?.setAttribute('content', entry.noindex ? 'noindex, nofollow' : 'index, follow');
  document.querySelector('link[rel="canonical"]')?.setAttribute('href', canonicalUrl);
  document.querySelector('meta[property="og:title"]')?.setAttribute('content', entry.title);
  document.querySelector('meta[property="og:description"]')?.setAttribute('content', entry.description);
  document.querySelector('meta[property="og:url"]')?.setAttribute('content', canonicalUrl);
  document.querySelector('meta[name="twitter:title"]')?.setAttribute('content', entry.title);
  document.querySelector('meta[name="twitter:description"]')?.setAttribute('content', entry.description);
}

function renderCurrentRoute() {
  const { pathname } = getRouteUrl();
  updateRouteSeo({ pathname, search: getRouteUrl().search });
  if (masterPreviewAuthenticated && pathname !== '/admin') lockMasterAdminSession(false);
  if (pathname === '/auth/callback') void completeOAuthCallback();
  else if (pathname.startsWith('/auth/')) renderAuthPage();
  else if (pathname === '/reset-password') renderPasswordReset();
  else if (pathname === '/admin') {
    if (masterPreviewAuthenticated) renderAdminDashboard();
    else navigateTo('/login?role=master-admin', true);
  }
  else if (pathname === '/login' || pathname === '/signup') renderAuthPage();
  else if (pathname === '/projects') void renderProjectsPage(app);
  else if (pathname === '/ecosystem') {
    const getAccount = () => {
      try { return JSON.parse(sessionStorage.getItem('vibora:account') || 'null'); } catch { return null; }
    };
    void renderEcosystemPage(app, { supabase, navigateTo, getAccount });
  }
  else if (pathname === '/ai-tools') void renderAiToolsPage(app);
  else if (pathname === '/activity') void renderOperationsPage(app);
  else if (pathname === '/marketplace') {
    renderCustomerMarketplace();
  } else if (pathname === '/' || pathname === '/index.html') renderLanding();
  else if (pathname === '/app') {
    const authed = (() => { try { return sessionStorage.getItem('vibora:freelancerPreviewAuth') === '1'; } catch { return false; } })();
    if (authed) renderFreelancerWorkspace();
    else navigateTo('/auth/freelancer-admin/login', true);
  } else renderLanding();
}
window.addEventListener('popstate', () => {
  if (modalHistoryOpen) { closeModal({ fromHistory: true }); return; }
  renderCurrentRoute();
});
window.addEventListener('hashchange', () => { if (location.protocol === 'file:') renderCurrentRoute(); });
async function hydrateSupabaseSession() {
  if (!supabaseConfigured || !supabase) return;
  const { data } = await supabase.auth.getSession();
  const user = data.session?.user;
  if (!user) return;
  const isMasterAdmin = user.app_metadata?.role === 'master_admin';
  if (isMasterAdmin && getRouteUrl().pathname !== '/reset-password') {
    const started = Number(sessionStorage.getItem(masterAdminStartedKey));
    const activity = Number(sessionStorage.getItem(masterAdminActivityKey));
    if (sessionStorage.getItem(masterAdminTabKey) !== '1' || !started || !activity
      || Date.now() - started > masterAdminAbsoluteLimit || Date.now() - activity > masterAdminIdleLimit) {
      await supabase.auth.signOut({ scope: 'local' });
      sessionStorage.removeItem('vibora:account');
      sessionStorage.removeItem(masterAdminTabKey);
      sessionStorage.removeItem(masterAdminStartedKey);
      sessionStorage.removeItem(masterAdminActivityKey);
      return;
    }
    masterPreviewAuthenticated = true;
    sessionStorage.setItem('vibora:account', JSON.stringify({ name: user.user_metadata?.display_name || 'Vibora admin', email: user.email, role: 'master-admin' }));
    return;
  }
  const profile = await getWorkspaceProfile(user);
  if (profile) {
    sessionStorage.setItem('vibora:account', JSON.stringify({ name: profile.display_name, workspace: profile.workspace_name, email: user.email, role: profile.role }));
    if (profile.role === 'freelancer') sessionStorage.setItem('vibora:freelancerPreviewAuth', '1');
  }
  masterPreviewAuthenticated = false;
}

async function bootVibora() {
  await initializeSupabase();
  try { await hydrateSupabaseSession(); }
  catch (error) { console.warn('Vibora session could not be restored:', error.message); }
  renderCurrentRoute();
}
void bootVibora();
