import './style.scss';
import { getWorkspaceProfile, recordAuthEvent, supabase, supabaseConfigured } from './lib/supabase.js';

const icons = {
  overview: '<rect x="3" y="3" width="7" height="7" rx="1.4"/><rect x="14" y="3" width="7" height="7" rx="1.4"/><rect x="3" y="14" width="7" height="7" rx="1.4"/><rect x="14" y="14" width="7" height="7" rx="1.4"/>',
  leads: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  projects: '<path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z"/><path d="m3.5 7.7 8.5 4.5 8.5-4.5M12 21v-9"/>',
  shield: '<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/>',
  copilot: '<path d="M12 3v3m0 12v3M3 12h3m12 0h3M5.64 5.64l2.12 2.12m8.48 8.48 2.12 2.12m0-12.72-2.12 2.12m-8.48 8.48-2.12 2.12"/><circle cx="12" cy="12" r="4"/>',
  payments: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20m-15 5h3"/>',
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

function renderFreelancerWorkspace() {
  const signedInAccount = (() => { try { return JSON.parse(sessionStorage.getItem('vibora:account') || 'null'); } catch { return null; } })();
  const workspaceName = signedInAccount?.name || 'Shan';
  const workspaceInitial = workspaceName.split(/\s+/).map((part) => part[0]).join('').slice(0, 1).toUpperCase();
  const workspaceStudio = signedInAccount?.workspace || `${workspaceName}'s workspace`;
  document.title = 'Vibora Workspace — Independent work, protected';
  app.innerHTML = `
  <aside class="sidebar" id="sidebar">
    <a href="#overview" class="brand" data-route="overview" aria-label="Vibora home"><span class="brand__mark"><i></i><i></i><i></i></span><span>vibora<span class="brand__dot">.</span></span></a>
    <button class="workspace-select"><span class="workspace-avatar">${workspaceInitial}</span><span><b>${workspaceStudio}</b><small>Freelancer account</small></span><span class="workspace-caret">⌄</span></button>
    <div class="nav-caption">WORKSPACE</div>
    <nav class="primary-nav" aria-label="Workspace navigation">
      ${navItems.map(([id, label, badge]) => `<button class="nav-item ${id === 'overview' ? 'is-active' : ''}" data-route="${id}">${icon(id)}<span>${label}</span>${badge ? `<b class="nav-badge">${badge}</b>` : ''}</button>`).join('')}
    </nav>
    <div class="sidebar__spacer"></div>
    <div class="shield-mini"><div class="shield-mini__icon">${icon('shield', 17)}</div><div><b>Shield is watching</b><span>Your work is protected</span></div><span class="online-dot"></span></div>
    <button class="nav-item nav-item--bottom" data-route="settings">${icon('settings')}<span>Settings</span></button>
    <div class="sidebar-user"><div class="user-avatar">${workspaceInitial}</div><div><b>${workspaceName}</b><small>Independent studio</small></div><button class="user-menu" aria-label="Open account menu">···</button></div>
  </aside>

  <div class="mobile-topbar"><button class="mobile-menu" aria-label="Open navigation">${icon('menu')}</button><a href="#overview" class="brand" data-route="overview"><span class="brand__mark"><i></i><i></i><i></i></span><span>vibora<span class="brand__dot">.</span></span></a><button class="mobile-avatar" aria-label="Account">${workspaceInitial}</button></div>

  <div class="app-frame">
    <header class="topbar"><div class="breadcrumbs"><span>Workspace</span>${icon('chevron',13)}<b class="route-label">Overview</b></div><div class="topbar__actions"><label class="search-box">${icon('search',16)}<input id="global-search" type="search" placeholder="Search anything..." aria-label="Search workspace"><kbd>⌘ K</kbd></label><button class="icon-button notification-button" aria-label="Notifications">${icon('bell',17)}<i></i></button><span class="topbar-divider"></span><div class="avatar-stack"><span class="user-avatar user-avatar--small">${workspaceInitial}</span><b>${workspaceName}</b></div></div></header>

    <main class="main-content">
      <section class="route-panel is-visible" data-panel="overview" aria-label="Overview dashboard">
        <div class="page-heading"><div><p class="overline"><span class="live-dot"></span> <span class="workspace-today"></span> <span class="overline-divider">/</span> INDEPENDENT WORK, PROTECTED</p><h1>Good morning, ${workspaceName}<span class="heading-period">.</span></h1><p class="page-subtitle">Your work is moving. Your payments are protected.</p></div><button class="button button--primary" data-action="open-intake">${icon('plus',16)} New project</button></div>

        <div class="metrics-grid">
          <article class="metric-card"><div class="metric-card__head"><span>Revenue this month</span><span class="metric-icon metric-icon--rose">${icon('payments',16)}</span></div><div class="metric-value">₹8,42,000<span class="metric-trend">↗ 12.8%</span></div><div class="metric-card__foot"><span>Compared to last month</span><span class="mini-bars"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span></div></article>
          <article class="metric-card"><div class="metric-card__head"><span>Protected in Shield</span><span class="metric-icon metric-icon--mauve">${icon('shield',16)}</span></div><div class="metric-value">₹58,000</div><div class="metric-card__foot"><span>1 funded milestone</span><span class="metric-secure">${icon('lock',12)} SECURED</span></div></article>
          <article class="metric-card"><div class="metric-card__head"><span>Active projects</span><span class="metric-icon metric-icon--blue">${icon('projects',16)}</span></div><div class="metric-value">03<span class="metric-context">projects</span></div><div class="metric-card__foot"><span>2 on track · 1 needs attention</span><span class="status-dot status-dot--amber"></span></div></article>
          <article class="metric-card"><div class="metric-card__head"><span>Lead conversion</span><span class="metric-icon metric-icon--gold">${icon('analytics',16)}</span></div><div class="metric-value">38<span class="metric-context">%</span><span class="metric-trend">↗ 6.2%</span></div><div class="metric-card__foot"><span>7 of 18 leads this month</span><span class="sparkline">⌁</span></div></article>
        </div>

        <div class="dashboard-grid">
          <div class="dashboard-main-column">
            <article class="lead-card" id="lead-card">
              <div class="lead-card__top"><div class="lead-card__eyebrow"><span class="lead-pulse"></span> ${state.lead === 'new' ? 'NEW LEAD' : state.lead.toUpperCase()}</div><span class="ai-label">${icon('copilot',14)} COPILOT SUMMARY <i>DEMO</i></span></div>
              <div class="lead-card__identity"><div class="client-avatar client-avatar--peach">P</div><div class="client-meta"><h2>${state.lead === 'new' ? 'Priya Mehta' : 'Priya Mehta'} <span>· Solace Health</span></h2><p>Verified payment method <span class="identity-check">${icon('check',11)}</span><span class="identity-separator">·</span> Member since 2023</p></div><div class="reliability reliability--high"><i></i><span><b>HIGH</b><small>PAYMENT RELIABILITY</small></span></div></div>
              <div class="lead-divider"></div>
              <div class="lead-summary-layout"><div class="lead-summary"><span class="field-label">THE PROJECT</span><h3>Website refresh for a growing care clinic</h3><p>Solace needs a warm, modern clinic website that makes it easier for patients to understand their care and request appointments.</p><div class="deliverable-chips"><span>6-page website</span><span>Appointment request flow</span><span>Mobile-first design</span></div></div><div class="lead-quote"><span class="field-label">BUDGET & MATCH</span><div class="quote-range"><b>₹1.2–1.6L</b><span>client range</span></div><div class="quote-match"><div class="match-bar"><i></i></div><span><b>Good match</b> · 91%</span></div><div class="quote-estimate"><span>Your estimate</span><b>₹${Number(state.quote).toLocaleString('en-IN')}</b></div></div></div>
              <div class="lead-facts"><div><span class="field-label">TIMELINE</span><p><span class="fact-status fact-status--good">${icon('check',12)} FEASIBLE</span> 4–5 weeks</p></div><div><span class="field-label">DELIVERABLES</span><p>Design system, 6 pages, booking flow</p></div><div><span class="field-label">SCOPE FLAGS</span><p><span class="fact-status fact-status--watch">2 TO CLARIFY</span> Content & hosting</p></div></div>
              <div class="lead-card__footer"><span class="recommendation-tag">${icon('copilot',13)} <b>RECOMMENDATION</b> Accept or clarify content ownership</span><div class="lead-actions"><button class="button button--quiet" data-action="decline-lead">Decline</button><button class="button button--outline" data-action="ask-more">Ask client more</button><button class="button button--primary" data-action="accept-lead">${state.lead === 'accepted' ? 'Quote sent' : 'Accept lead'} ${icon('arrow',14)}</button><button class="icon-button icon-button--more" data-action="counter-lead" aria-label="Counter this quote">···</button></div></div>
              <div class="lead-expanders"><details><summary>Show full brief <span>+</span></summary><div class="detail-body"><p><b>Goal</b> Make it simple for families to learn about services and request an appointment.</p><p><b>Audience</b> Patients and caregivers in the local community.</p><p><b>References</b> Calm editorial layouts, accessible type, warm neutral palette.</p><p><b>Assumptions</b> Client supplies approved copy, photography, and hosting access.</p><p><b>Needs clarification</b> Is copywriting included? Who manages hosting and domain?</p></div></details><details><summary>Show quotation <span>+</span></summary><div class="detail-body quote-detail"><p>UI/UX discovery <b>₹25,000</b></p><p>Visual system & page design <b>₹55,000</b></p><p>Responsive implementation <b>₹50,000</b></p><p>QA & handover <b>₹15,000</b></p><p class="quote-total"><span>Estimated total</span><b>₹${Number(state.quote).toLocaleString('en-IN')}</b></p><small>AI-assisted draft · Review and edit before sending</small></div></details><details><summary>Show conversation <span>+</span></summary><div class="detail-body conversation-detail"><p><span>PRIYA · 10:42 AM</span> We need a new website before our next clinic opens. It should feel less clinical and make booking easier.</p><p><span>COPILOT · DRAFT</span> Do you already have approved copy and photography for the new site?</p><button class="text-button" data-action="open-chat">Open conversation ↗</button></div></details></div>
              <div class="lead-response" aria-live="polite"></div>
            </article>

            <article class="panel projects-panel"><div class="panel-heading"><div><p class="overline">YOUR WORK, IN MOTION</p><h2>Active projects <span class="count-badge">3</span></h2></div><button class="text-button" data-route="projects">View all projects ${icon('arrow',13)}</button></div><div class="project-list">
              <div class="project-row"><div class="project-brand project-brand--rose">S</div><div class="project-row__info"><div class="project-row__title"><b>Solace Health — Website</b><span class="status-pill status-pill--progress">IN PROGRESS</span></div><p>Priya Mehta <span>·</span> Milestone 2 of 3</p><div class="project-progress"><i style="width:62%"></i></div></div><div class="project-row__money"><b>₹58,000</b><small>${icon('lock',11)} FUNDED & SECURED</small></div><button class="row-chevron" data-route="shield" aria-label="Open Solace project">${icon('chevron',16)}</button></div>
              <div class="project-row"><div class="project-brand project-brand--sand">N</div><div class="project-row__info"><div class="project-row__title"><b>Northstar — Brand refresh</b><span class="status-pill status-pill--waiting">AWAITING FUNDING</span></div><p>Jamie Chen <span>·</span> Milestone 1 of 3</p><div class="project-progress"><i style="width:10%"></i></div></div><div class="project-row__money"><b>₹72,000</b><small class="unfunded-label">${icon('lock',11)} NOT YET FUNDED</small></div><button class="row-chevron" data-route="shield" aria-label="Open Northstar project">${icon('chevron',16)}</button></div>
              <div class="project-row"><div class="project-brand project-brand--lilac">A</div><div class="project-row__info"><div class="project-row__title"><b>Atelier No. 8 — Storefront</b><span class="status-pill status-pill--review">IN REVIEW</span></div><p>Marcus Reed <span>·</span> Milestone 3 of 3</p><div class="project-progress"><i style="width:91%"></i></div></div><div class="project-row__money"><b>$920</b><small>${icon('lock',11)} FUNDED & SECURED</small></div><button class="row-chevron" data-route="projects" aria-label="Open Atelier project">${icon('chevron',16)}</button></div>
            </div></article>
          </div>

          <aside class="dashboard-side-column"><article class="shield-card"><div class="shield-card__header"><div class="shield-emblem">${icon('shield',19)}</div><div><span class="overline">VIBORA SHIELD</span><h3>Your work. Protected.</h3></div><span class="shield-status"><i></i> ACTIVE</span></div><p class="shield-card__copy">Work only moves forward when the next milestone is funded and secured.</p><div class="shield-timeline"><div class="shield-step is-done"><span>${icon('check',12)}</span><div><b>Milestone 1 released</b><small>Discovery · ₹43,500</small></div><time>OCT 18</time></div><div class="shield-step is-done"><span>${icon('check',12)}</span><div><b>Milestone 2 funded</b><small>Design · ₹58,000</small></div><time>OCT 29</time></div><div class="shield-step is-current"><span>3</span><div><b>Milestone 2 in progress</b><small>Funds held by payment partner</small></div><time>NOW</time></div><div class="shield-step is-upcoming"><span>4</span><div><b>Development</b><small>Next milestone · ₹43,500</small></div><time>LOCKED</time></div></div><button class="shield-card__link" data-route="shield">Open Shield dashboard ${icon('arrow',13)}</button></article>
            <article class="copilot-teaser"><div class="copilot-teaser__top"><span class="copilot-icon">${icon('copilot',17)}</span><span class="ai-label">AI-ASSISTED <i>DEMO</i></span></div><h3>Your quiet<br>co-pilot.</h3><p>Turn a client conversation into a clear brief, fair quote, and next step.</p><button class="button button--light" data-route="copilot">Explore Copilot ${icon('arrow',14)}</button><div class="copilot-glow"></div></article>
            <article class="activity-card"><div class="panel-heading panel-heading--compact"><div><p class="overline">JUST NOW</p><h3>Recent activity</h3></div><button class="icon-button" aria-label="More activity">···</button></div><div class="activity-item"><span class="activity-icon activity-icon--green">${icon('payments',13)}</span><div><b>Milestone funded</b><p>₹58,000 secured for Solace</p><small>12 min ago</small></div></div><div class="activity-item"><span class="activity-icon activity-icon--rose">${icon('copilot',13)}</span><div><b>New lead summarized</b><p>Priya Mehta · Solace Health</p><small>38 min ago</small></div></div><div class="activity-item"><span class="activity-icon activity-icon--blue">${icon('check',13)}</span><div><b>Delivery approved</b><p>Brand guidelines · Northstar</p><small>Yesterday</small></div></div></article>
          </aside>
        </div>
        <footer class="page-footer"><span>VIBORA WORKSPACE <i>·</i> DEMO MODE</span><span>${icon('shield',12)} Payments stay with our licensed partners. Vibora never holds your funds.</span></footer>
      </section>

      <section class="route-panel" data-panel="leads" aria-label="Leads"><div class="page-heading"><div><p class="overline"><span class="live-dot"></span> COPILOT-ASSISTED INTAKE</p><h1>Every good thing starts somewhere<span class="heading-period">.</span></h1><p class="page-subtitle">A clear view of who's reaching out and what they're looking for.</p></div><button class="button button--primary" data-action="open-intake">${icon('plus',16)} Start client intake</button></div><div class="lead-toolbar"><div class="segmented-control"><button class="is-active" data-lead-filter="all">All leads <span>04</span></button><button data-lead-filter="new">New <span>02</span></button><button data-lead-filter="quoted">Quoted <span>01</span></button><button data-lead-filter="cold">Cold <span>01</span></button></div><button class="button button--outline" data-action="open-intake">${icon('plus',14)} New intake</button></div><div class="leads-list"><article class="lead-table-card" data-stage="new"><div class="lead-table-avatar avatar--peach">P</div><div class="lead-table-main"><div class="lead-table-title"><b>Website refresh for a care clinic</b><span class="stage-tag stage-tag--new">NEW</span><span class="reliability reliability--high"><i></i> HIGH RELIABILITY</span></div><p>Priya Mehta <span>·</span> Solace Health <span>·</span> Received 38m ago</p><div class="lead-table-foot"><span>6-page website</span><span>₹1.2–1.6L budget</span><span>4–5 weeks</span></div></div><button class="button button--outline" data-action="open-summary">Review lead ${icon('arrow',13)}</button></article><article class="lead-table-card" data-stage="new"><div class="lead-table-avatar avatar--lilac">D</div><div class="lead-table-main"><div class="lead-table-title"><b>Portfolio site for an architecture practice</b><span class="stage-tag stage-tag--new">NEW</span><span class="reliability reliability--medium"><i></i> MEDIUM</span></div><p>Dev Patel <span>·</span> Form & Field Studio <span>·</span> Received 2h ago</p><div class="lead-table-foot"><span>5-page site + CMS</span><span>₹80k–1.2L budget</span><span>6 weeks</span></div></div><button class="button button--outline" data-action="open-summary">Review lead ${icon('arrow',13)}</button></article><article class="lead-table-card" data-stage="quoted"><div class="lead-table-avatar avatar--sand">J</div><div class="lead-table-main"><div class="lead-table-title"><b>Brand identity for a food startup</b><span class="stage-tag stage-tag--quoted">QUOTE SENT</span><span class="reliability reliability--high"><i></i> HIGH</span></div><p>Jamie Chen <span>·</span> Northstar Foods <span>·</span> Updated yesterday</p><div class="lead-table-foot"><span>Identity system</span><span>$2.4k quoted</span><span>Awaiting reply</span></div></div><button class="button button--quiet" data-action="toast-quote">View quote ${icon('arrow',13)}</button></article><article class="lead-table-card" data-stage="cold"><div class="lead-table-avatar avatar--slate">A</div><div class="lead-table-main"><div class="lead-table-title"><b>Online store for a homeware label</b><span class="stage-tag stage-tag--cold">COLD</span><span class="reliability reliability--new"><i></i> NEW CLIENT</span></div><p>Alex Morgan <span>·</span> Stillwater Objects <span>·</span> No reply for 9 days</p><div class="lead-table-foot"><span>E-commerce</span><span>Budget unclear</span><span>Follow-up overdue</span></div></div><button class="button button--quiet" data-action="followup">Follow up ${icon('arrow',13)}</button></article></div><div class="inline-note">${icon('copilot',15)} <span>Copilot keeps every lead moving. Your CRM updates as the conversation changes.</span><button data-route="copilot">See how it works ↗</button></div></section>

      <section class="route-panel" data-panel="projects" aria-label="Projects"><div class="page-heading"><div><p class="overline">YOUR CLIENT WORKSPACE</p><h1>Projects, with no surprises<span class="heading-period">.</span></h1><p class="page-subtitle">Every milestone, approval, and payment in one considered place.</p></div><button class="button button--primary" data-action="open-intake">${icon('plus',16)} New project</button></div><div class="project-summary-strip"><span>${icon('projects',15)} 03 ACTIVE PROJECTS</span><span>${icon('lock',15)} ₹58,000 SECURED</span><span>${icon('clock',15)} 01 AWAITING CLIENT FUNDING</span></div><div class="large-project-list"><article class="large-project"><div class="large-project__head"><div class="project-brand project-brand--rose">S</div><div><span class="status-pill status-pill--progress">IN PROGRESS</span><h2>Solace Health — Website refresh</h2><p>Priya Mehta · Solace Health</p></div><span class="project-money">₹1,45,000 <small>PROJECT TOTAL</small></span></div><div class="project-milestones"><div class="milestone is-complete"><span>${icon('check',12)}</span><div><b>Discovery & direction</b><small>₹25,000 · Released Oct 22</small></div></div><div class="milestone is-active"><span>02</span><div><b>Visual system & page design</b><small>₹55,000 · ${state.projectStarted ? 'In progress' : 'Funded and secured'}</small></div><button data-action="start-work" class="button ${state.projectStarted ? 'button--quiet' : 'button--primary'}">${state.projectStarted ? 'In progress' : 'Start work'} ${icon(state.projectStarted ? 'check' : 'arrow',13)}</button></div><div class="milestone is-locked"><span>${icon('lock',12)}</span><div><b>Responsive development</b><small>₹50,000 · Unlocks after milestone 2</small></div></div><div class="milestone is-locked"><span>${icon('lock',12)}</span><div><b>QA & handover</b><small>₹15,000 · Unlocks after milestone 3</small></div></div></div><div class="large-project__foot"><span>${icon('shield',14)} Only approved work is released for payment.</span><button class="text-button" data-route="shield">Open payment protection ${icon('arrow',13)}</button></div></article><article class="large-project"><div class="large-project__head"><div class="project-brand project-brand--sand">N</div><div><span class="status-pill status-pill--waiting">AWAITING FUNDING</span><h2>Northstar — Brand refresh</h2><p>Jamie Chen · Northstar Foods</p></div><span class="project-money">₹2,40,000 <small>PROJECT TOTAL</small></span></div><div class="funding-lock-banner">${icon('lock',16)} <div><b>Work is safely locked</b><p>Your first milestone must be funded by the client before you can start.</p></div><button class="button button--outline" data-action="funding-info">Funding details ${icon('arrow',13)}</button></div><div class="milestone-compact"><span class="milestone-step">01</span><div><b>Strategy & positioning</b><small>₹72,000 · 30% of project</small></div><span class="status-pill status-pill--waiting">NOT FUNDED</span></div></article></div></section>

      <section class="route-panel" data-panel="shield" aria-label="Vibora Shield dashboard"><div class="page-heading"><div><p class="overline"><span class="live-dot"></span> FUNDING-GATED BY DESIGN</p><h1>Your work should never be at risk<span class="heading-period">.</span></h1><p class="page-subtitle">The next milestone is funded before work begins. Every time.</p></div><span class="shield-hero-badge">${icon('shield',15)} SHIELD ACTIVE</span></div><div class="shield-metrics"><article><span class="field-label">HELD SECURELY</span><b>₹58,000</b><small>Across 1 funded milestone</small></article><article><span class="field-label">AWAITING RELEASE</span><b>₹58,000</b><small>Client has 5 days to review</small></article><article><span class="field-label">AUTO-APPROVAL</span><b>5 <small>days</small></b><small>Reminders on days 1, 3, and 4</small></article><article><span class="field-label">PAYMENT RELIABILITY</span><b class="score-word">HIGH <i>·</i> 94</b><small>Verified method · on-time history</small></article></div><div class="shield-content-grid"><article class="panel shield-rules-panel"><div class="panel-heading"><div><p class="overline">RULES, ENFORCED</p><h2>Protection by default</h2></div>${icon('shield',20)}</div><div class="protection-rule"><span class="rule-check">${icon('check',13)}</span><div><b>No funding, no work</b><p>The next milestone must be secured by a licensed payment partner before you can begin.</p></div><span class="rule-status">ON</span></div><div class="protection-rule"><span class="rule-check">${icon('check',13)}</span><div><b>Deliverables stay protected</b><p>Final source files unlock after the milestone payment is approved and released.</p></div><span class="rule-status">ON</span></div><div class="protection-rule"><span class="rule-check">${icon('check',13)}</span><div><b>Revision limits are in the contract</b><p>Extra rounds become a funded change order before additional work starts.</p></div><span class="rule-status">ON</span></div><div class="protection-rule"><span class="rule-check">${icon('check',13)}</span><div><b>Everything leaves a record</b><p>Milestone decisions and delivery timestamps are logged for both parties.</p></div><span class="rule-status">ON</span></div><div class="shield-fineprint">Funds are processed and held by a licensed payment partner. Vibora never holds client funds.</div></article><article class="panel payment-timeline-panel"><div class="panel-heading"><div><p class="overline">SOLACE HEALTH · WEBSITE</p><h2>Payment timeline</h2></div><span class="status-pill status-pill--progress">ACTIVE</span></div><div class="payment-timeline"><div class="timeline-event is-released"><i>${icon('check',12)}</i><span class="timeline-line"></span><div><b>Funds released</b><p>Discovery approved · ₹43,500 paid out</p><small>Oct 22, 2026 · 11:42 AM</small></div></div><div class="timeline-event is-funded"><i>${icon('lock',12)}</i><span class="timeline-line"></span><div><b>Milestone 2 funded</b><p>₹58,000 secured before work began</p><small>Oct 29, 2026 · Payment partner confirmed</small></div></div><div class="timeline-event is-current"><i>3</i><span class="timeline-line"></span><div><b>Design submitted for review</b><p>Client review window · 5 days remaining</p><small>Submitted Nov 02, 2026 · Reminder Nov 03</small></div></div><div class="timeline-event is-upcoming"><i>4</i><div><b>Milestone approved</b><p>Funds release after approval or review window</p><small>Waiting on client</small></div></div></div><button class="button button--outline button--full" data-action="delivery-log">View delivery log ${icon('arrow',14)}</button></article></div><article class="panel protection-fund-note"><div class="fund-note-icon">✳</div><div><span class="overline">OPTIONAL · NOT ENABLED</span><h3>Freelancer Protection Fund</h3><p>A platform-fee contribution concept for verified non-payment cases. Business and legal review required before launch.</p></div><span class="review-tag">NEEDS LEGAL REVIEW</span></article></section>

      <section class="route-panel" data-panel="copilot" aria-label="Vibora Copilot"><div class="page-heading"><div><p class="overline"><span class="live-dot"></span> YOUR HUMAN-IN-THE-LOOP ASSISTANT</p><h1>Less admin. More good work<span class="heading-period">.</span></h1><p class="page-subtitle">Copilot does the prep. You make every decision that matters.</p></div><button class="button button--primary" data-action="open-intake">${icon('plus',16)} Start new intake</button></div><div class="copilot-layout"><div class="copilot-lead-wrap"><div class="section-bar"><div><span class="overline">READY FOR YOUR REVIEW</span><h2>The short version</h2></div><span class="ai-label">${icon('copilot',14)} AI-ASSISTED <i>DEMO MODE</i></span></div><article class="lead-card lead-card--standalone"><div class="lead-card__top"><div class="lead-card__eyebrow"><span class="lead-pulse"></span> NEW LEAD · 38 MIN AGO</div><span class="status-pill status-pill--new">REVIEW NEEDED</span></div><div class="lead-card__identity"><div class="client-avatar client-avatar--peach">P</div><div class="client-meta"><h2>Priya Mehta <span>· Solace Health</span></h2><p>Verified payment method · Client since 2023</p></div><div class="reliability reliability--high"><i></i><span><b>HIGH</b><small>RELIABILITY</small></span></div></div><div class="copilot-summary-block"><span class="field-label">NEED IN 3 LINES</span><p>Solace Health is opening a new clinic and needs a calmer, more welcoming website. Patients should understand services and request an appointment without calling. Priya wants a first launch in four to five weeks.</p></div><div class="copilot-summary-grid"><div><span class="field-label">DELIVERABLES</span><p>6 pages · responsive design · request form</p></div><div><span class="field-label">TIMELINE</span><p><span class="fact-status fact-status--good">FEASIBLE</span> 4–5 weeks</p></div><div><span class="field-label">BUDGET</span><p>₹1.2–1.6L <span class="fact-status fact-status--good">GOOD MATCH</span></p></div><div><span class="field-label">SCOPE RISKS</span><p><span class="fact-status fact-status--watch">CLARIFY</span> Copy & hosting</p></div></div><div class="safety-strip">${icon('shield',15)} <span><b>PAYMENT SAFETY</b> · Verified method · First milestone must be funded through Shield</span><span class="safety-confidence">HIGH</span></div><div class="ai-recommendation"><div><span class="field-label">COPILOT SUGGESTS</span><p><b>Accept or ask one clarifying question.</b> Budget and timeline align with your rate card.</p></div><span class="recommendation-check">${icon('check',16)}</span></div><div class="lead-card__footer"><span class="ai-edit-note">AI-assisted draft · You’re always in control</span><div class="lead-actions"><button class="button button--quiet" data-action="decline-lead">Decline</button><button class="button button--outline" data-action="ask-more">Ask client more</button><button class="button button--primary" data-action="accept-lead">Accept & prepare quote ${icon('arrow',14)}</button></div></div><div class="lead-expanders"><details><summary>Full requirement object <span>+</span></summary><div class="detail-body requirement-json"><code>{ "summary": "Warm, modern clinic site with online appointment requests",<br>"deliverables": ["6 pages", "appointment flow", "responsive UI"],<br>"assumptions": ["Client supplies approved copy and photos"],<br>"missing_info": ["Hosting owner", "Copywriting scope"],<br>"complexity": "Medium", "client_intent_score": 91 }</code></div></details><details><summary>Quotation & milestones <span>+</span></summary><div class="detail-body quote-detail"><p>Discovery & direction · 20% <b>₹43,500</b></p><p>Visual system & design · 40% <b>₹58,000</b></p><p>Development & handover · 30% <b>₹43,500</b></p><p class="quote-total"><span>Estimated total</span><b>₹${Number(state.quote).toLocaleString('en-IN')}</b></p></div></details><details><summary>Conversation history <span>+</span></summary><div class="detail-body conversation-detail"><p><span>PRIYA · CLIENT</span> We need a new website before our next clinic opens. It should feel less clinical and make booking easier.</p><p><span>COPILOT · DRAFT, NOT SENT</span> Do you already have approved copy and photography for the new site?</p></div></details></div><div class="lead-response" aria-live="polite"></div></article></div><aside class="copilot-side"><article class="panel rate-card"><div class="panel-heading"><div><p class="overline">YOUR RULES, YOUR RATES</p><h3>Rate card</h3></div><button class="text-button" data-route="settings">Edit ${icon('arrow',12)}</button></div><div class="rate-row"><span>Hourly floor</span><b>₹${Number(state.hourlyRate).toLocaleString('en-IN')}/hr</b></div><div class="rate-row"><span>Minimum project</span><b>₹40,000</b></div><div class="rate-row"><span>Revision rounds</span><b>2 included</b></div><div class="rate-row"><span>Preferred split</span><b>30 / 40 / 30</b></div><div class="rate-guardrail">${icon('lock',13)} Copilot never quotes below your floor.</div></article><article class="panel trust-card"><p class="overline">CLIENT PAYMENT RELIABILITY</p><h3>Signals before you say yes.</h3><div class="trust-score-row"><div class="trust-ring"><b>94</b><small>/100</small></div><div><span class="reliability reliability--high"><i></i> HIGH</span><p>Strong payment history<br>and verified method</p></div></div><div class="trust-signal"><span>Payment method</span><b>${icon('check',13)} VERIFIED</b></div><div class="trust-signal"><span>On-time approvals</span><b>9 / 10</b></div><div class="trust-signal"><span>Dispute rate</span><b>0%</b></div><small class="trust-disclaimer">Signals are informational. Always review the project terms.</small></article><article class="copilot-human-note">${icon('settings',15)} <span>Copilot drafts. <b>You decide.</b><br>No quote is sent without your approval.</span></article></aside></div></section>

      <section class="route-panel" data-panel="payments" aria-label="Payments"><div class="page-heading"><div><p class="overline">TRANSPARENT BY DESIGN</p><h1>Know where every rupee goes<span class="heading-period">.</span></h1><p class="page-subtitle">A clear record of what’s secured, released, and on its way.</p></div><button class="button button--outline" data-action="invoices">${icon('payments',15)} Invoices & receipts</button></div><div class="payments-summary"><article class="metric-card"><span class="field-label">AVAILABLE TO WITHDRAW</span><b>₹43,500</b><small>Last payout · Oct 22</small></article><article class="metric-card"><span class="field-label">HELD IN SHIELD</span><b>₹58,000</b><small>Funds secured with payment partners</small></article><article class="metric-card"><span class="field-label">PENDING REVIEW</span><b>₹58,000</b><small>Client review · 5-day window</small></article></div><article class="panel ledger-panel"><div class="panel-heading"><div><p class="overline">PROJECT LEDGER</p><h2>Recent payments</h2></div><button class="button button--quiet" data-action="invoices">Download statement ${icon('arrow',13)}</button></div><div class="ledger-table"><div class="ledger-head"><span>PROJECT / MILESTONE</span><span>DATE</span><span>AMOUNT</span><span>STATUS</span></div><div><b>Solace Health · Discovery</b><span>Oct 22, 2026</span><b>₹43,500</b><span class="status-pill status-pill--released">RELEASED</span></div><div><b>Solace Health · Visual design</b><span>Oct 29, 2026</span><b>₹58,000</b><span class="status-pill status-pill--progress">HELD SECURELY</span></div><div><b>Atelier No. 8 · Storefront polish</b><span>Nov 01, 2026</span><b>₹92,000</b><span class="status-pill status-pill--progress">HELD SECURELY</span></div><div><b>Northstar · Strategy</b><span>Awaiting client</span><b>₹72,000</b><span class="status-pill status-pill--waiting">NOT FUNDED</span></div></div></article><div class="payment-safety-note">${icon('shield',15)} <b>Vibora never holds your money.</b><span>Licensed payment partners process funds, releases, and payouts. This workspace displays demo data.</span></div></section>

      <section class="route-panel" data-panel="analytics" aria-label="Analytics"><div class="page-heading"><div><p class="overline">A THOUGHTFUL LOOK BACK</p><h1>Make space for better work<span class="heading-period">.</span></h1><p class="page-subtitle">Your freelance practice, at a glance.</p></div><button class="button button--outline" data-action="range">This month⌄</button></div><div class="analytics-grid"><article class="panel analytics-revenue"><div class="panel-heading"><div><p class="overline">REVENUE GENERATED</p><h2>₹8,42,000</h2></div><span class="metric-trend">↗ 12.8%</span></div><div class="chart-bars">${[36,48,41,60,50,72,64,82,67,91,76,100].map((v,i)=>`<div><i style="height:${v}%"></i><span>${['J','F','M','A','M','J','J','A','S','O','N','D'][i]}</span></div>`).join('')}</div></article><article class="panel analytics-leads"><p class="overline">LEAD HEALTH</p><h3>38% <span>conversion</span></h3><div class="lead-health-bar"><i></i></div><div class="health-legend"><span><i class="dot--rose"></i>Won · 7</span><span><i class="dot--mauve"></i>Open · 6</span><span><i class="dot--muted"></i>Cold · 5</span></div><p class="analytics-insight">${icon('copilot',13)} Your response time is down 18% this month.</p></article><article class="panel analytics-shield"><p class="overline">SHIELD PERFORMANCE</p><h3>100% <span>funded starts</span></h3><div class="shield-stats"><div><b>0</b><small>Unfunded starts</small></div><div><b>2.4d</b><small>Avg. release time</small></div><div><b>0</b><small>Open disputes</small></div></div><div class="analytics-insight">${icon('shield',13)} Every active project started with funds secured.</div></article><article class="panel weekly-digest"><div class="panel-heading"><div><p class="overline">COPILOT WEEKLY DIGEST</p><h3>This week, in focus</h3></div><span class="ai-label">AI-ASSISTED <i>DEMO</i></span></div><div class="digest-row"><b>2</b><span>New leads worth reviewing</span></div><div class="digest-row"><b>₹3.1L</b><span>Estimated pipeline revenue</span></div><div class="digest-row"><b>1</b><span>Quote to follow up on</span></div><button class="text-button" data-route="leads">Open your pipeline ${icon('arrow',13)}</button></article></div></section>

      <section class="route-panel" data-panel="settings" aria-label="Settings"><div class="page-heading"><div><p class="overline">SET YOUR GUARDRAILS</p><h1>Your business, your terms<span class="heading-period">.</span></h1><p class="page-subtitle">Give Copilot the rules it needs to quote with care.</p></div><button class="button button--primary" data-action="save-rates">Save changes ${icon('check',14)}</button></div><div class="settings-grid"><article class="panel settings-panel"><p class="overline">COPILOT · RATE CARD</p><h2>Pricing rules</h2><p class="settings-intro">Your Copilot uses these values as boundaries. It won’t invent rates or quote below your floor.</p><label class="settings-field"><span>Hourly floor rate <small>Your minimum working rate</small></span><span class="input-affix"><b>₹</b><input id="hourly-rate" type="number" value="${state.hourlyRate}" min="1"><small>/ hour</small></span></label><label class="settings-field"><span>Minimum project price <small>Lowest total project value you accept</small></span><span class="input-affix"><b>₹</b><input id="minimum-price" type="number" value="40000"><small>INR</small></span></label><label class="settings-field"><span>Rush fee <small>For timelines shorter than 2 weeks</small></span><span class="input-affix"><input type="number" value="20"><small>%</small></span></label><div class="settings-field"><span>Default payment split <small>Each upcoming milestone funds before work starts</small></span><span class="split-inputs"><b>30%</b><b>40%</b><b>30%</b></span></div><label class="settings-field"><span>Included revision rounds <small>Extra work becomes a funded change order</small></span><span class="input-affix"><input type="number" value="2"><small>rounds</small></span></label><label class="settings-field"><span>Quote validity <small>Time before a quote expires</small></span><span class="input-affix"><input type="number" value="7"><small>days</small></span></label></article><div class="settings-secondary"><article class="panel safety-settings"><div class="shield-emblem">${icon('shield',18)}</div><p class="overline">VIBORA SHIELD · DEFAULTS</p><h3>Protection that stays on.</h3><div class="toggle-setting"><span><b>Funding gate</b><small>Require next milestone before work</small></span><span class="toggle is-on"><i></i></span></div><div class="toggle-setting"><span><b>Deliverable lock</b><small>Release source files after payout</small></span><span class="toggle is-on"><i></i></span></div><div class="toggle-setting"><span><b>5-day auto-approval</b><small>Reminders on days 1, 3, and 4</small></span><span class="toggle is-on"><i></i></span></div><div class="settings-guardrail">${icon('lock',13)} These platform protections cannot be turned off per project.</div></article><article class="panel ai-settings"><p class="overline">COPILOT · HUMAN OVERRIDE</p><h3>Autopilot, on your terms.</h3><p>Let Copilot send routine follow-ups, while keeping all prices and project decisions yours to make.</p><div class="toggle-setting"><span><b>Draft follow-ups</b><small>Prepare messages for review</small></span><span class="toggle is-on"><i></i></span></div><div class="toggle-setting"><span><b>Auto-send quotes</b><small>Only for rules you approve</small></span><span class="toggle"><i></i></span></div></article></div></div><button class="button button--quiet reset-demo" data-action="reset-demo">Reset demo workspace</button></section>
    </main>
  </div>

  <nav class="mobile-nav" aria-label="Mobile navigation">${[['overview','Home'],['leads','Leads'],['projects','Projects'],['shield','Shield'],['copilot','Copilot']].map(([id,label])=>`<button data-route="${id}" class="${id==='overview'?'is-active':''}">${icon(id,18)}<span>${label}</span></button>`).join('')}</nav>
`;

  toastRegion = document.querySelector('.toast-region');
  modalLayer = document.querySelector('.modal-layer');
  document.querySelector('.workspace-today').textContent = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'short', day: '2-digit' }).format(new Date()).toUpperCase();
  document.querySelector('#global-search')?.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      const value = event.currentTarget.value.toLowerCase();
      const match = navItems.find(([id, label]) => `${id} ${label}`.toLowerCase().includes(value));
      if (match) setRoute(match[0]); else if (value.includes('solace') || value.includes('priya')) setRoute('leads');
      else showToast('No matches yet', 'Try leads, projects, Shield, Copilot, or payments.', 'info');
    }
  });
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
  modalLayer.innerHTML = `<div class="modal-backdrop" data-action="close-modal"><section class="modal ${wide ? 'modal--wide' : ''}" role="dialog" aria-modal="true" aria-label="${safeTitle}"><div class="modal__head"><div><p class="overline">VIBORA WORKSPACE</p><h2>${safeTitle}</h2></div><button class="icon-button modal-close" data-action="close-modal" aria-label="Close dialog">×</button></div>${content}</section></div>`;
  modalLayer.setAttribute('aria-hidden', 'false'); document.body.classList.add('modal-open');
  modalLayer.querySelector('.modal__input')?.focus();
}
function closeModal() { modalLayer.setAttribute('aria-hidden', 'true'); modalLayer.innerHTML = ''; document.body.classList.remove('modal-open'); }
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
  const accountSignout=event.target.closest('.user-menu,.mobile-avatar,.sidebar-user .user-avatar');if(accountSignout&&getRouteUrl().pathname==='/app'){void supabase?.auth.signOut();sessionStorage.removeItem('vibora:account');sessionStorage.removeItem('vibora:freelancerPreviewAuth');navigateTo('/login?role=freelancer');}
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
function renderLanding() {
  document.title = 'Vibora — Make independent work feel effortless';
  app.innerHTML = `<div class="public-site"><header class="public-nav">${wordmark}<nav aria-label="Main navigation"><a href="#platform">Platform</a><a href="#appledeck">AppleDeck</a><a href="#safety">Shield</a></nav><div class="public-nav__actions"><a class="public-login" href="/login">Sign in</a><a class="public-button public-button--small" href="/signup?role=client">Get started <span>↗</span></a></div></header>
    <main><section class="public-hero" id="platform"><div class="hero-grain"></div><div class="hero-copy"><span class="public-kicker"><i></i> THE WORKSPACE FOR INDEPENDENT WORK</span><h1>Make room<br>for <em>great work.</em></h1><p>Meet the right people. Make the scope clear. Keep every milestone protected from first hello to final handoff.</p><div class="hero-actions"><a class="public-button" href="/signup?role=client">Find your people <span>↗</span></a><a class="hero-text-link" href="/signup?role=freelancer">Build your freelance practice <span>→</span></a></div><div class="hero-proof"><div class="proof-avatars"><i>J</i><i>M</i><i>A</i><b>+</b></div><span><b>Independent by nature.</b><br>Better together by design.</span><span class="proof-separator"></span><span class="proof-secure">${icon('shield',15)} Work protected at every step</span></div></div>
    <div class="hero-product" aria-label="Vibora workspace product preview"><div class="orbit orbit--one"></div><div class="orbit orbit--two"></div><div class="product-window"><div class="product-top"><span class="product-brand">${wordmark}</span><span class="product-live"><i></i> YOUR STUDIO, IN FLOW</span><button aria-label="More options">···</button></div><div class="product-greeting"><div><span>MONDAY / YOUR WORKSPACE</span><h2>Good work<br>is in motion<span>.</span></h2></div><div class="greeting-stamp">V<span>✳</span></div></div><div class="product-stats"><div><small>PROJECT VALUE</small><b>₹8.4<span>L</span></b><i>↗ 12.8%</i></div><div><small>SHIELD PROTECTED</small><b>₹58<span>K</span></b><i class="stat-lock">${icon('lock',12)} SECURED</i></div></div><div class="product-lead"><div class="lead-topline"><span><i></i> NEW OPPORTUNITY</span><small>AI-ASSISTED · DEMO</small></div><div class="lead-person"><div class="person-avatar">P</div><div><b>Priya Mehta</b><small>Solace Health · Website refresh</small></div><span>HIGH FIT <i>91</i></span></div><div class="lead-quote-row"><span>6-page website · 4–5 weeks</span><b>₹1,45,000</b></div><div class="product-decision"><button>Review brief</button><span>${icon('shield',12)} HUMAN-LED. SHIELD-BACKED.</span></div></div><div class="product-bottom"><span>${icon('copilot',14)} COPILOT FOUND THE SIGNAL</span><span>01 — 04</span></div></div><div class="floating-note floating-note--top"><span>${icon('check',13)}</span><b>First milestone secured</b></div><div class="floating-note floating-note--bottom"><span class="pulse-ring"></span><div><b>Clear scope. Calm start.</b><small>Everyone knows what comes next.</small></div></div><div class="hero-orb"></div></div>
    <div class="hero-bottomline"><span>BUILT FOR THE PEOPLE WHO MAKE THINGS HAPPEN</span><span>INDEPENDENT TALENT <i>✳</i> THOUGHTFUL CLIENTS <i>✳</i> BETTER PROJECTS</span></div></section>
    <section class="public-intro" id="safety"><p class="public-kicker">A BETTER WAY TO WORK, TOGETHER</p><h2>Less chasing.<br><em>More making.</em></h2><p class="intro-aside">Vibora brings trust, clear agreements, and thoughtful tools into one workspace, so good work can start with confidence.</p><div class="intro-rule"></div><div class="value-grid"><article><span>01 / FIND YOUR FIT</span><div>${icon('projects',19)}</div><h3>Good people.<br>Right projects.</h3><p>A considered marketplace helps clients discover independent talent who match the work and the way they want to work.</p></article><article><span>02 / GET ON THE SAME PAGE</span><div>${icon('copilot',19)}</div><h3>Clarity before<br>the kickoff.</h3><p>Copilot shapes conversations into a useful brief, a grounded estimate, and the questions worth asking early.</p></article><article><span>03 / DO YOUR BEST WORK</span><div>${icon('shield',19)}</div><h3>Safe milestones.<br>Clear handoffs.</h3><p>Shield keeps the next milestone funded before work begins and makes approvals, delivery, and handoff easy to follow.</p></article></div></section>
    <section class="deck-section" id="appledeck"><div class="deck-kicker"><span>THE VIBORA TOOLKIT</span><span>PRODUCT STORY / 01—03</span></div><div class="deck-heading"><div><p class="public-kicker">MEET YOUR NEW WORKFLOW</p><h2>Smart tools.<br><em>Human choices.</em></h2></div><p>Everything helpful about a great studio manager, built right into the way you work.</p></div><div class="appledeck-stage"><button class="deck-arrow deck-arrow--prev" data-deck="prev" aria-label="Previous feature">←</button><div class="deck-cards"><article class="deck-feature deck-feature--active"><div class="deck-feature__meta"><span>01 / LISTEN CLOSELY</span><span>${icon('copilot',16)}</span></div><div class="deck-feature__art art--copilot"><div class="signal-ring signal-ring--a"></div><div class="signal-ring signal-ring--b"></div><div class="signal-core">${icon('copilot',26)}</div><span class="signal-tag signal-tag--one">THE REAL NEED</span><span class="signal-tag signal-tag--two">NEXT RIGHT STEP</span><span class="signal-tag signal-tag--three">YOUR CALL</span></div><div class="deck-feature__copy"><span>01 — COPILOT</span><h3>Find the signal<br>in every brief.</h3><p>From first conversation to considered quote, Copilot helps you get to the heart of a project.</p><a href="/signup?role=freelancer">See how it works ↗</a></div></article><article class="deck-feature"><div class="deck-feature__meta"><span>02 / PROTECT THE WORK</span><span>${icon('shield',16)}</span></div><div class="deck-feature__art art--shield"><div class="shield-halo"></div><div class="shield-crystal">${icon('lock',29)}</div><span class="shield-orbit-label shield-orbit-label--a">FUNDED</span><span class="shield-orbit-label shield-orbit-label--b">REVIEWED</span><span class="shield-orbit-label shield-orbit-label--c">RELEASED</span></div><div class="deck-feature__copy"><span>02 — SHIELD</span><h3>Security for<br>every milestone.</h3><p>Make the next step visible and funded before work moves ahead. Keep the finish line clear for everyone.</p><a href="/signup?role=freelancer">Discover Shield ↗</a></div></article><article class="deck-feature"><div class="deck-feature__meta"><span>03 / FIND YOUR PEOPLE</span><span>${icon('leads',16)}</span></div><div class="deck-feature__art art--market"><div class="market-tiles"><span>IDEAS</span><b>✳</b><span>PEOPLE</span><b>↗</b><span>PROJECTS</span><b>∞</b><span>IN MOTION</span></div><span class="market-caption">INDEPENDENT, TOGETHER</span></div><div class="deck-feature__copy"><span>03 — MARKETPLACE</span><h3>Good work<br>finds a way.</h3><p>Connect the people with the vision to the people with the craft. Make the first introduction count.</p><a href="/signup?role=client">Explore the marketplace ↗</a></div></article></div><button class="deck-arrow deck-arrow--next" data-deck="next" aria-label="Next feature">→</button><div class="deck-pagination"><div class="deck-dots"><button class="is-active" data-deck-index="0" aria-label="Feature 1"></button><button data-deck-index="1" aria-label="Feature 2"></button><button data-deck-index="2" aria-label="Feature 3"></button></div><span class="deck-count">01 <i>/</i> 03</span></div></div></section>
    <section class="closing-cta"><div class="closing-glow"></div><span class="public-kicker">YOUR NEXT CHAPTER STARTS HERE</span><h2>Make good work<br><em>feel good, too.</em></h2><p>A thoughtful workspace for the people who care about what they make.</p><div><a class="public-button" href="/signup?role=client">I’m looking to hire <span>↗</span></a><a class="public-button public-button--glass" href="/signup?role=freelancer">I’m an independent <span>↗</span></a></div></section></main>
    <footer class="public-footer">${wordmark}<span>INDEPENDENT WORK, HELD WITH CARE.</span><div><a href="/login">Sign in</a><a href="/signup?role=client">Create a client account</a></div><small>© 2026 VIBORA STUDIO</small></footer><div class="apple-dock" role="navigation" aria-label="AppleDeck quick navigation"><a href="#platform" aria-label="Home" title="Home">⌂</a><a href="#safety" aria-label="Platform" title="Platform">✳</a><a class="dock-apple" href="#appledeck" aria-label="AppleDeck" title="AppleDeck">◈</a><a href="/signup?role=freelancer" aria-label="Freelancer" title="Freelancers">↗</a><a href="/signup?role=client" aria-label="Client" title="Clients">◎</a></div></div>`;
  setupPublicInteractions();
}
let adminDirectoryStatus = 'idle';
let adminDirectoryAccounts = [];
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
      adminDirectoryStatus = 'live';
    } catch (error) {
      adminDirectoryError = error?.message || 'The live directory is unavailable.';
      adminDirectoryStatus = 'preview';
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
  const accounts = [
    { id:'maya-chen',name:'Maya Chen',photo:'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=160&h=160&q=80',rating:'4.98',studio:'Morrow Studio',email:'maya@morrow.studio',focus:'Brand identity · Digital design',projects:12,joined:'Aug 2025',avatar:'MC',tone:'rose',status:'Active',verified:true,earned:'₹18.4L',monthly:'₹2.4L',plan:'Studio · ₹1,499/mo' },
    { id:'arjun-mehta',name:'Arjun Mehta',photo:'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=160&h=160&q=80',rating:'4.96',studio:'A. Mehta Interactive',email:'arjun@amehta.design',focus:'Product design · Web apps',projects:8,joined:'Jan 2026',avatar:'AM',tone:'blue',status:'Active',verified:true,earned:'₹9.2L',monthly:'₹1.6L',plan:'Pro · ₹799/mo' },
    { id:'elena-rossi',name:'Elena Rossi',photo:'https://images.unsplash.com/photo-1531123897727-8f129e1688ce?auto=format&fit=crop&w=160&h=160&q=80',rating:'New',studio:'Rossi & Form',email:'elena@rossiandform.com',focus:'Art direction · Editorial',projects:4,joined:'Nov 2026',avatar:'ER',tone:'peach',status:'Review',verified:false,earned:'₹2.1L',monthly:'₹42K',plan:'Starter · Trial' },
    { id:'sam-okafor',name:'Sam Okafor',photo:'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=160&h=160&q=80',rating:'4.94',studio:'Good Measure',email:'sam@goodmeasure.work',focus:'Illustration · Motion',projects:6,joined:'Mar 2026',avatar:'SO',tone:'gold',status:'Paused',verified:true,earned:'₹4.6L',monthly:'₹68K',plan:'Pro · ₹799/mo' },
    { id:'noah-williams',name:'Noah Williams',photo:'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=160&h=160&q=80',rating:'4.97',studio:'N. Williams Studio',email:'noah@nwilliams.studio',focus:'Engineering · Creative code',projects:10,joined:'Dec 2025',avatar:'NW',tone:'lilac',status:'Active',verified:true,earned:'₹11.8L',monthly:'₹1.9L',plan:'Studio · ₹1,499/mo' },
    ...read('accounts',[]).filter(account=>account.role==='freelancer').map((account,index)=>({id:`member-${index}-${account.email.replace(/[^a-z0-9]/g,'-')}`,name:account.name,studio:account.workspace||`${account.name}'s Studio`,email:account.email,focus:'Independent freelancer',projects:0,joined:'New',avatar:account.name.split(/\s+/).map(part=>part[0]).join('').slice(0,2).toUpperCase(),tone:'rose',status:account.status||'Active',verified:false,earned:'₹0',monthly:'₹0',plan:'Starter · Trial'})),
  ];
  const saved=(()=>{try{return JSON.parse(localStorage.getItem('vibora:adminAccounts')||'{}')}catch{return {}}})();
  const getStatus=(account)=>saved[account.id]||account.status;
  const badge=(status)=>`<span class="admin-status admin-status--${status.toLowerCase()}"><i></i>${status==='Review'?'NEEDS REVIEW':status.toUpperCase()}</span>`;
  app.innerHTML=`<div class="admin-page"><aside class="admin-sidebar"><div class="admin-brandline">${wordmark}<span class="admin-workspace-chip">PLATFORM</span><button class="admin-sidebar-toggle" type="button" aria-label="Collapse sidebar" aria-expanded="true" title="Collapse sidebar">${icon('menu',15)}</button></div><div class="admin-profile"><div class="admin-profile-avatar">N</div><div><b>Narvex Admin</b><small>Master administrator</small></div><span class="admin-online"></span></div><div class="admin-nav-label">PLATFORM</div><nav class="admin-nav"><a class="is-current" data-admin-nav href="#overview" aria-current="page">${icon('overview',16)}<span>Overview</span><i>1</i></a><a data-admin-nav href="#directory">${icon('leads',16)}<span>Freelancers</span><b>48</b></a><a data-admin-nav href="#platform-pulse">${icon('shield',16)}<span>Trust & safety</span><b>03</b></a><a data-admin-nav href="#platform-pulse">${icon('payments',16)}<span>Transactions</span></a><a data-admin-nav href="#analytics">${icon('analytics',16)}<span>Platform analytics</span></a></nav><div class="admin-sidebar-bottom"><div class="admin-access-card"><span>${icon('lock',14)}</span><b>Master access</b><small>Full platform permissions</small></div><a class="admin-sidebar-link" href="/">${icon('chevron',15)} Back to Vibora site</a><a class="admin-sidebar-link" data-admin-signout href="/auth/master-admin/login">${icon('settings',15)} Sign out</a></div></aside><main class="admin-main"><header class="admin-topbar"><div><span class="admin-crumb">VIBORA PLATFORM</span><span class="admin-crumb-divider">/</span><b>Overview</b></div><div class="admin-topbar-right"><span class="admin-live-label"><i></i> SYSTEM OPERATIONAL</span><button class="admin-top-icon" aria-label="Notifications">${icon('bell',16)}<i></i></button><span class="admin-top-avatar">N</span></div></header><div class="admin-content"><div class="admin-page-title" id="overview"><div><span class="admin-kicker">MONDAY, DECEMBER 07, 2026 <i>·</i> MASTER CONTROL</span><h1>Good morning, Narvex<span>.</span></h1><p>A clear view of the people and projects moving Vibora forward.</p></div><button class="admin-date-button">${icon('clock',14)} Last 30 days <span>⌄</span></button></div>
    <div class="admin-sample-data-note"><span>PREVIEW DATA</span> Freelancer profiles, project counts, revenue, and account controls below are sample content. Only sign-in and sign-up totals connect to MongoDB.</div><div class="admin-metrics"><article><div class="admin-metric-label">TOTAL FREELANCERS<span class="admin-metric-icon">${icon('leads',15)}</span></div><div class="admin-metric-value">48 <small>↗ 6 this month</small></div><div class="admin-metric-note">Across 9 creative disciplines</div></article><article><div class="admin-metric-label">ACTIVE PROJECTS<span class="admin-metric-icon admin-metric-icon--green">${icon('projects',15)}</span></div><div class="admin-metric-value">124 <small>↗ 14%</small></div><div class="admin-metric-note">Projects in progress across Vibora</div></article><article><div class="admin-metric-label">TOTAL REVENUE<span class="admin-metric-icon admin-metric-icon--amber">${icon('payments',15)}</span></div><div class="admin-metric-value">₹52.6L <small>↗ 12.8%</small></div><div class="admin-metric-note">₹8.42L generated this month</div></article><article><div class="admin-metric-label">PENDING PAYMENTS<span class="admin-metric-icon admin-metric-icon--rose">${icon('clock',15)}</span></div><div class="admin-metric-value">₹3.8L <small>08 pending</small></div><div class="admin-metric-note">Awaiting review or milestone release</div></article></div>
    <section class="admin-analytics" id="analytics" aria-label="Advanced analytics"><div class="admin-analytics-heading"><div><span class="admin-section-kicker">THE PLATFORM, IN MOTION</span><h2>Advanced analytics</h2><p>Revenue, project health, and independent talent performance.</p></div><span class="admin-analytics-period">LAST 12 MONTHS <i>⌄</i></span></div><div class="admin-analytics-grid"><article class="admin-panel revenue-panel"><div class="admin-panel-head"><div><span class="admin-section-kicker">REVENUE OVER TIME</span><h3>Monthly revenue</h3></div><span class="analytics-trend">↗ 12.8% <small>vs last month</small></span></div><div class="revenue-total"><b>₹8.42L</b><span>October 2026</span></div><div class="revenue-chart-wrap"><svg class="revenue-chart" viewBox="0 0 720 210" role="img" aria-label="Monthly revenue graph from January to December"><defs><linearGradient id="revenue-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#a5506a" stop-opacity=".28"/><stop offset="1" stop-color="#a5506a" stop-opacity="0"/></linearGradient></defs><path class="chart-gridline" d="M44 30H700M44 75H700M44 120H700M44 165H700"/><path class="chart-area" d="M44 158 C82 145 84 153 104 141 S149 135 164 142 S209 124 224 116 S265 132 284 111 S327 91 344 102 S389 79 404 83 S451 62 464 75 S512 66 524 56 S571 68 584 51 S633 42 644 49 S679 24 700 29 L700 180 L44 180Z"/><path class="chart-line" d="M44 158 C82 145 84 153 104 141 S149 135 164 142 S209 124 224 116 S265 132 284 111 S327 91 344 102 S389 79 404 83 S451 62 464 75 S512 66 524 56 S571 68 584 51 S633 42 644 49 S679 24 700 29"/><circle class="chart-point" cx="700" cy="29" r="5"/><g class="chart-labels"><text x="44" y="202">JAN</text><text x="162" y="202">MAR</text><text x="282" y="202">MAY</text><text x="402" y="202">JUL</text><text x="522" y="202">SEP</text><text x="667" y="202">NOV</text></g></svg></div><div class="revenue-legend"><span><i></i> Marketplace project value</span><span>Peak month <b>₹8.42L</b></span></div></article><article class="admin-panel completion-panel"><div class="admin-panel-head"><div><span class="admin-section-kicker">PROJECT HEALTH</span><h3>Completion rate</h3></div><span class="analytics-trend">↗ 4.2%</span></div><div class="completion-content"><div class="completion-ring"><svg viewBox="0 0 120 120" aria-hidden="true"><circle class="ring-track" cx="60" cy="60" r="48"/><circle class="ring-value" cx="60" cy="60" r="48"/></svg><div><b>86%</b><small>COMPLETED</small></div></div><div class="completion-stats"><span><i class="completion-dot completion-dot--done"></i>Completed <b>318</b></span><span><i class="completion-dot completion-dot--active"></i>In progress <b>42</b></span><span><i class="completion-dot completion-dot--late"></i>Needs attention <b>9</b></span></div></div><div class="analytics-footnote">Across 369 platform projects this year</div></article><article class="admin-panel performance-panel"><div class="admin-panel-head"><div><span class="admin-section-kicker">TALENT SPOTLIGHT</span><h3>Freelancer performance</h3></div><a href="#directory" class="analytics-link">View directory ↗</a></div><div class="performance-list"><div class="performance-row"><span class="performance-rank">01</span><span class="performance-avatar"><img src="https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=160&h=160&q=80" alt="" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.style.display='grid'"><b>MC</b></span><span class="performance-person"><b>Maya Chen</b><small>12 projects · ★ 4.98</small></span><span class="performance-value"><b>₹2.4L</b><i><em style="width:92%"></em></i></span></div><div class="performance-row"><span class="performance-rank">02</span><span class="performance-avatar"><img src="https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=160&h=160&q=80" alt="" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.style.display='grid'"><b>AM</b></span><span class="performance-person"><b>Arjun Mehta</b><small>8 projects · ★ 4.96</small></span><span class="performance-value"><b>₹1.6L</b><i><em style="width:78%"></em></i></span></div><div class="performance-row"><span class="performance-rank">03</span><span class="performance-avatar"><img src="https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=160&h=160&q=80" alt="" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.style.display='grid'"><b>NW</b></span><span class="performance-person"><b>Noah Williams</b><small>10 projects · ★ 4.97</small></span><span class="performance-value"><b>₹1.9L</b><i><em style="width:66%"></em></i></span></div></div></article><article class="admin-panel growth-panel"><div class="admin-panel-head"><div><span class="admin-section-kicker">MONTH OVER MONTH</span><h3>Monthly growth</h3></div><span class="growth-badge">+18.6%</span></div><div class="growth-value">+18.6<small>%</small></div><p>Platform revenue growth compared with September.</p><div class="growth-bars" aria-label="Monthly growth chart"><i style="--bar:36%;--bar-index:0"></i><i style="--bar:46%;--bar-index:1"></i><i style="--bar:42%;--bar-index:2"></i><i style="--bar:53%;--bar-index:3"></i><i style="--bar:49%;--bar-index:4"></i><i style="--bar:62%;--bar-index:5"></i><i style="--bar:57%;--bar-index:6"></i><i style="--bar:72%;--bar-index:7"></i><i style="--bar:68%;--bar-index:8"></i><i style="--bar:77%;--bar-index:9"></i><i style="--bar:86%;--bar-index:10"></i><i style="--bar:100%;--bar-index:11"></i></div><div class="growth-months"><span>JAN</span><span>APR</span><span>JUL</span><span>OCT</span></div><div class="growth-foot"><span>Active freelancers</span><b>+12.4% <i>↗</i></b></div></article></div></section>
    <div class="admin-overview-grid"><section class="admin-panel freelancer-directory" id="directory"><div class="admin-panel-head"><div><span class="admin-section-kicker">THE PEOPLE BEHIND THE WORK</span><h2>Freelancer accounts <span>48</span></h2><p>Review, verify, and manage marketplace access.</p></div><button class="admin-export-button" data-admin-export>${icon('arrow',14)} Export list</button></div><div class="admin-directory-toolbar"><label class="admin-search">${icon('search',15)}<input type="search" id="freelancer-search" placeholder="Find a freelancer or studio…"></label><select id="freelancer-filter" aria-label="Filter account status"><option value="all">All accounts</option><option value="Active">Active</option><option value="Review">Needs review</option><option value="Paused">Paused</option></select></div><div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>FREELANCER</th><th>ACCOUNT STATUS</th><th>PROJECTS</th><th>VALUE COMPLETED</th><th>JOINED</th><th></th></tr></thead><tbody>${accounts.map((a)=>`<tr data-admin-row="${a.id}" data-name="${`${a.name} ${a.studio} ${a.focus}`.toLowerCase()}" data-status="${getStatus(a)}"><td><div class="directory-person"><span class="directory-avatar directory-avatar--${a.tone}">${a.avatar}</span><span><b>${a.name}${a.verified?'<i title="Identity verified">✓</i>':''}</b><small>${a.studio} <em>·</em> ${a.focus}</small></span></div></td><td class="admin-status-cell">${badge(getStatus(a))}</td><td><b class="table-project-count">${a.projects}</b></td><td><b class="table-money">${a.earned}</b></td><td class="table-date">${a.joined}</td><td><button class="admin-row-menu" data-admin-account="${a.id}" aria-label="Manage ${a.name}">···</button></td></tr><tr class="admin-detail-row" data-detail-row="${a.id}" hidden><td colspan="6"><div class="admin-account-detail"><span><b>${a.email}</b><small>Focus: ${a.focus} · ${a.projects} completed projects · ${a.joined}</small></span><div>${getStatus(a)==='Review'?`<button class="admin-action admin-action--approve" data-admin-action="approve" data-id="${a.id}">Approve account</button>`:''}${getStatus(a)==='Paused'?`<button class="admin-action" data-admin-action="restore" data-id="${a.id}">Restore access</button>`:getStatus(a)==='Active'?`<button class="admin-action admin-action--pause" data-admin-action="pause" data-id="${a.id}">Pause account</button>`:''}<button class="admin-action admin-action--close" data-admin-action="close" data-id="${a.id}">Close</button></div></div></td></tr>`).join('')}</tbody></table><div class="admin-no-results" hidden>No freelancers match those filters.</div></div><div class="admin-directory-foot"><span>Showing 5 sample accounts <i>·</i> 48 total freelancer workspaces</span><button data-admin-more>View all accounts <span>→</span></button></div></section>
    <aside class="admin-side-stack"><article class="admin-panel review-queue" id="platform-pulse"><div class="admin-panel-head"><div><span class="admin-section-kicker">YOUR ATTENTION</span><h2>Review queue <span class="review-queue-count">08</span></h2></div><button class="admin-more-button" aria-label="More review options">···</button></div><div class="review-queue-item"><span class="review-item-icon review-item-icon--peach">${icon('leads',15)}</span><span><b>New freelancer applications</b><small>8 profiles are ready for review</small></span><button data-queue-review>8 <i>→</i></button></div><div class="review-queue-item"><span class="review-item-icon review-item-icon--rose">${icon('shield',15)}</span><span><b>Trust & safety flags</b><small>2 conversations need a look</small></span><button data-queue-review>2 <i>→</i></button></div><div class="review-queue-item"><span class="review-item-icon review-item-icon--gold">${icon('payments',15)}</span><span><b>Disputes to resolve</b><small>1 response due in 24 hours</small></span><button data-queue-review>1 <i>→</i></button></div></article><article class="admin-panel platform-health"><div class="admin-panel-head"><div><span class="admin-section-kicker">AT A GLANCE</span><h2>Platform pulse</h2></div><span class="pulse-live"><i></i>LIVE</span></div><div class="pulse-chart-label"><b>Marketplace activity</b><span>Last 7 days <i>⌄</i></span></div><div class="pulse-chart">${[34,45,39,62,51,76,58,89,67,81,73,100,75,91].map((h,i)=>`<i style="height:${h}%;--i:${i}"></i>`).join('')}</div><div class="pulse-chart-days"><span>MON</span><span>WED</span><span>FRI</span><span>SUN</span></div><div class="pulse-health-bottom"><span>Projects started</span><b>124 <i>↗ 14%</i></b></div><div class="pulse-health-bottom"><span>Funded before kickoff</span><b>100% <i>Shield protected</i></b></div></article></aside></div><footer class="admin-footer"><span>VIBORA MASTER CONTROL <i>·</i> DEMO DATA</span><span>Account actions are saved in this browser only.</span></footer></div></main></div>`;
  const sidebar=app.querySelector('.admin-page');const sidebarToggle=app.querySelector('.admin-sidebar-toggle');const sidebarStorageKey='vibora:adminSidebarCollapsed';const setSidebarCollapsed=collapsed=>{sidebar.classList.toggle('admin-page--collapsed',collapsed);sidebarToggle?.setAttribute('aria-expanded',String(!collapsed));sidebarToggle?.setAttribute('aria-label',collapsed?'Expand sidebar':'Collapse sidebar');sidebarToggle?.setAttribute('title',collapsed?'Expand sidebar':'Collapse sidebar');};setSidebarCollapsed(localStorage.getItem(sidebarStorageKey)==='1');sidebarToggle?.addEventListener('click',()=>{const collapsed=!sidebar.classList.contains('admin-page--collapsed');setSidebarCollapsed(collapsed);localStorage.setItem(sidebarStorageKey,collapsed?'1':'0');});
  document.querySelectorAll('[data-admin-nav]').forEach(link=>link.addEventListener('click',()=>{document.querySelectorAll('[data-admin-nav]').forEach(item=>{item.classList.toggle('is-current',item===link);if(item===link)item.setAttribute('aria-current','page');else item.removeAttribute('aria-current');});}));
  const statusSelect=document.querySelector('#freelancer-filter');statusSelect?.insertAdjacentHTML('beforeend','<option value="Frozen">Frozen</option>');
  accounts.forEach(a=>{const detail=document.querySelector(`[data-detail-row="${a.id}"]`);const identity=detail?.querySelector('.admin-account-detail>span');const actions=detail?.querySelector('.admin-account-detail>div');const plan=read('adminPlans',{})[a.id]||a.plan;if(identity)identity.innerHTML=`<b>${a.email}</b><small>Focus: ${a.focus} · ${a.projects} completed projects · ${a.joined} · ★ ${a.rating||'New'}</small><small>Earnings: ${a.earned} lifetime · ${a.monthly} this month &nbsp;·&nbsp; Subscription: ${plan}</small><button class="admin-action" data-admin-profile data-id="${a.id}">View detailed profile ↗</button><button class="admin-action" data-admin-plan data-id="${a.id}">Change subscription plan ↻</button>`;if(actions){const status=getStatus(a);actions.innerHTML=status==='Review'?`<button class="admin-action admin-action--approve" data-admin-action="approve" data-id="${a.id}">Approve account</button><button class="admin-action admin-action--pause" data-admin-action="freeze" data-id="${a.id}">Freeze account</button>`:status==='Frozen'?`<button class="admin-action" data-admin-action="reactivate" data-id="${a.id}">Reactivate account</button>`:status==='Paused'?`<button class="admin-action" data-admin-action="restore" data-id="${a.id}">Reactivate account</button><button class="admin-action admin-action--pause" data-admin-action="freeze" data-id="${a.id}">Freeze account</button>`:`<button class="admin-action admin-action--pause" data-admin-action="pause" data-id="${a.id}">Pause account</button><button class="admin-action admin-action--pause" data-admin-action="freeze" data-id="${a.id}">Freeze account</button>`;}});
  accounts.forEach(a=>{const row=document.querySelector(`[data-admin-row="${a.id}"]`);const portrait=row?.querySelector('.directory-avatar');const text=row?.querySelector('.directory-person>span:last-child small');if(portrait){portrait.innerHTML=`${a.photo?`<img src="${a.photo}" alt="${a.name}" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.style.display='grid'"><b class="avatar-fallback">${a.avatar}</b>`:`<b class="avatar-fallback">${a.avatar}</b>`}`;}if(text)text.innerHTML=`${a.studio} <em>·</em> ${a.focus} <span class="directory-rating">★ ${a.rating||'New'}</span>`;});
  const renderRows=()=>{let shown=0;const q=document.querySelector('#freelancer-search').value.toLowerCase();const filter=document.querySelector('#freelancer-filter').value;accounts.forEach(a=>{const row=document.querySelector(`[data-admin-row="${a.id}"]`),detail=document.querySelector(`[data-detail-row="${a.id}"]`);const status=getStatus(a);row.dataset.status=status;row.querySelector('.admin-status-cell').innerHTML=badge(status);const match=(filter==='all'||status===filter)&&(row.dataset.name.includes(q)||a.email.toLowerCase().includes(q));row.hidden=!match;detail.hidden=true;if(match)shown++;});document.querySelector('.admin-no-results').hidden=shown!==0;};
  document.querySelector('#freelancer-search').addEventListener('input',renderRows);document.querySelector('#freelancer-filter').addEventListener('change',renderRows);
  document.querySelectorAll('[data-admin-account]').forEach((button)=>button.addEventListener('click',()=>{const id=button.dataset.adminAccount;document.querySelectorAll('.admin-detail-row').forEach(r=>r.hidden=true);const detail=document.querySelector(`[data-detail-row="${id}"]`);detail.hidden=false;}));
  document.querySelectorAll('[data-admin-profile]').forEach(button=>button.addEventListener('click',()=>{const person=accounts.find(account=>account.id===button.dataset.id);if(!person)return;const status=getStatus(person);openModal(`${person.name} · Freelancer profile`,`<div class="admin-profile-modal"><div class="admin-profile-photo">${person.photo?`<img src="${person.photo}" alt="${person.name}" onerror="this.style.display='none';this.nextElementSibling.style.display='grid'"><b>${person.avatar}</b>`:`<b>${person.avatar}</b>`}</div><div><span class="public-kicker">${person.verified?'VERIFIED FREELANCER':'FREELANCER PROFILE'}</span><h3>${person.name}</h3><p>${person.studio} · ${person.focus}</p><div class="profile-rating">★ <b>${person.rating||'New'}</b><span>· ${person.projects} completed projects</span></div><div class="profile-stat-grid"><span><small>LIFETIME EARNINGS</small><b>${person.earned}</b></span><span><small>THIS MONTH</small><b>${person.monthly}</b></span><span><small>ACCOUNT STATUS</small><b>${status}</b></span><span><small>SUBSCRIPTION</small><b>${read('adminPlans',{})[person.id]||person.plan}</b></span></div><p class="profile-email">${person.email}</p></div></div>`);}));
  document.querySelectorAll('[data-admin-action]').forEach(button=>button.addEventListener('click',()=>{const id=button.dataset.id;const action=button.dataset.adminAction;const next=action==='approve'||action==='restore'||action==='reactivate'?'Active':action==='pause'?'Paused':action==='freeze'?'Frozen':action==='unfreeze'?'Paused':null;if(next){saved[id]=next;const managedAccount=accounts.find(account=>account.id===id);if(managedAccount)saved[managedAccount.email]=next;localStorage.setItem('vibora:adminAccounts',JSON.stringify(saved));}renderAdminDashboard();}));
  document.querySelectorAll('[data-admin-plan]').forEach(button=>button.addEventListener('click',()=>{const id=button.dataset.id;const plans=read('adminPlans',{});const account=accounts.find(item=>item.id===id);if(!account)return;const sequence=['Starter · Trial','Pro · ₹799/mo','Studio · ₹1,499/mo'];const current=plans[id]||account.plan;plans[id]=sequence[(sequence.indexOf(current)+1+sequence.length)%sequence.length];persist('adminPlans',plans);renderAdminDashboard();document.querySelector(`[data-admin-account="${id}"]`)?.click();}));
  document.querySelector('[data-admin-signout]')?.addEventListener('click',event=>{event.preventDefault();void supabase?.auth.signOut();sessionStorage.removeItem('vibora:account');masterPreviewAuthenticated=false;navigateTo('/login');});
  document.querySelectorAll('[data-queue-review],[data-admin-more],[data-admin-export]').forEach(button=>button.addEventListener('click',()=>{const el=document.querySelector('.admin-inline-notice')||document.createElement('div');el.className='admin-inline-notice';el.textContent='This platform section is part of the admin interface preview. The directory above is interactive; remaining platform data is sample content.';if(!el.isConnected)document.querySelector('.admin-content').prepend(el);}));
  const isLiveDirectory = adminDirectoryStatus === 'live';
  setupAdminDashboardEnhancements(isLiveDirectory ? adminDirectoryAccounts : accounts, {
    live: isLiveDirectory,
    status: adminDirectoryStatus,
    error: adminDirectoryError,
  });
  if (adminDirectoryStatus === 'idle') void loadAdminFreelancers();
  loadMongoAnalyticsPanel();
}
function adminStatusLabel(status) {
  const value = ['Active', 'Review', 'Paused', 'Frozen'].includes(status) ? status : 'Active';
  const className = value.toLowerCase();
  const label = value === 'Review' ? 'NEEDS REVIEW' : value.toUpperCase();
  return `<span class="admin-status admin-status--${className}"><i></i>${label}</span>`;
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

function buildAdminProfileMarkup(account, status, live) {
  const safeName = escapeAdminHtml(account.name || 'Freelancer');
  const studio = escapeAdminHtml(account.studio || 'Independent studio');
  const focus = escapeAdminHtml(account.focus || 'Independent freelancer');
  const email = escapeAdminHtml(account.email || 'No email on file');
  const photo = /^https:\/\/[^\s"'<>]+$/i.test(account.photo || '') ? escapeAdminHtml(account.photo) : '';
  const initials = escapeAdminHtml(account.avatar || 'F');
  const planKey = adminPlanKey(account);
  const rating = account.rating && account.rating !== 'New' ? escapeAdminHtml(account.rating) : '—';
  const projects = account.projects !== null && account.projects !== undefined && Number.isFinite(Number(account.projects)) ? escapeAdminHtml(account.projects) : '—';
  const earned = account.earned ? escapeAdminHtml(account.earned) : 'Not connected';
  const monthly = account.monthly ? escapeAdminHtml(account.monthly) : 'Not connected';
  const profileType = live ? 'LIVE SUPABASE ACCOUNT' : 'PREVIEW PROFILE';
  const complaintNote = live
    ? 'Client reviews and complaints are not connected to a project feedback record yet.'
    : 'This preview does not contain client complaint records.';
  const actions = status === 'Frozen'
    ? '<button class="profile-control-button profile-control-button--primary" data-profile-action="reactivate">Reactivate account</button>'
    : status === 'Paused'
      ? '<button class="profile-control-button profile-control-button--primary" data-profile-action="reactivate">Reactivate account</button><button class="profile-control-button profile-control-button--danger" data-profile-action="freeze">Freeze account</button>'
      : status === 'Review'
        ? '<button class="profile-control-button profile-control-button--primary" data-profile-action="approve">Approve account</button><button class="profile-control-button profile-control-button--danger" data-profile-action="freeze">Freeze account</button>'
        : '<button class="profile-control-button" data-profile-action="pause">Pause account</button><button class="profile-control-button profile-control-button--danger" data-profile-action="freeze">Freeze account</button>';

  return `<div class="admin-profile-detail" data-profile-live="${live ? 'true' : 'false'}">
    <section class="admin-profile-showcase" data-profile-tilt>
      <div class="profile-showcase-orbit profile-showcase-orbit--one"></div><div class="profile-showcase-orbit profile-showcase-orbit--two"></div>
      <div class="profile-showcase-person"><div class="profile-showcase-photo">${photo ? `<img src="${photo}" alt="${safeName}" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.hidden=false">` : ''}<span ${photo ? 'hidden' : ''}>${initials}</span></div><div><span class="profile-live-state"><i></i>${profileType}</span><h3>${safeName}</h3><p>${studio} <i>·</i> ${focus}</p><div class="profile-contact-line">${email}</div></div></div>
      <div class="profile-showcase-badges">${adminStatusLabel(status)}${account.emailVerified ? '<span class="profile-email-badge">EMAIL CONFIRMED</span>' : account.verified ? '<span class="profile-email-badge">VERIFIED PREVIEW</span>' : ''}</div>
      <div class="profile-showcase-foot"><span>MEMBER SINCE <b>${escapeAdminHtml(account.joined || '—')}</b></span><span>ACCOUNT ID <b>${escapeAdminHtml(String(account.id || '').slice(0, 8).toUpperCase() || '—')}</b></span></div>
    </section>
    <nav class="admin-profile-tabs" role="tablist" aria-label="Freelancer profile sections"><button type="button" role="tab" aria-selected="true" class="is-active" data-profile-tab="overview">Overview</button><button type="button" role="tab" aria-selected="false" data-profile-tab="earnings">Earnings</button><button type="button" role="tab" aria-selected="false" data-profile-tab="trust">Ratings & concerns</button><button type="button" role="tab" aria-selected="false" data-profile-tab="controls">Account controls</button></nav>
    <section class="admin-profile-panel is-active" role="tabpanel" data-profile-panel="overview"><div class="profile-stat-grid profile-stat-grid--premium"><article><small>CLIENT RATING</small><b>${rating === '—' ? 'Not tracked' : `★ ${rating}`}</b><span>${live ? 'Feedback records pending' : 'Preview rating'}</span></article><article><small>COMPLETED PROJECTS</small><b>${projects}</b><span>${live ? 'Project data not connected' : 'Preview value'}</span></article><article><small>LIFETIME EARNINGS</small><b>${earned}</b><span>${live ? 'Payment data not connected' : 'Preview value'}</span></article><article><small>THIS MONTH</small><b>${monthly}</b><span>${live ? 'Payment data not connected' : 'Preview value'}</span></article></div><div class="profile-overview-note"><span class="profile-note-mark">✳</span><div><b>${live ? 'Profile connected to Supabase' : 'Sample workspace profile'}</b><p>${live ? 'Identity and account status are live. Project, payment, and client feedback records are not yet connected to this workspace.' : 'Preview figures are examples only. Connect the corresponding project, payout, and feedback records to show verified figures here.'}</p></div></div></section>
    <section class="admin-profile-panel" role="tabpanel" data-profile-panel="earnings" hidden><div class="profile-panel-heading"><div><span class="admin-section-kicker">PAYMENT HISTORY</span><h4>Earnings overview</h4></div><span class="profile-data-state">${live ? 'NOT CONNECTED' : 'PREVIEW DATA'}</span></div><div class="profile-earnings-grid"><article><small>LIFETIME PAID</small><b>${earned}</b></article><article><small>LAST 30 DAYS</small><b>${monthly}</b></article><article><small>PROJECTS COMPLETED</small><b>${projects}</b></article></div><div class="profile-data-empty"><span>↗</span><div><b>${live ? 'No payment ledger connected' : 'Preview figures only'}</b><p>${live ? 'Connect a payment provider and payout ledger before treating earnings as financial records.' : 'These example values are not connected to payments.'}</p></div></div></section>
    <section class="admin-profile-panel" role="tabpanel" data-profile-panel="trust" hidden><div class="profile-panel-heading"><div><span class="admin-section-kicker">CLIENT EXPERIENCE</span><h4>Ratings & concerns</h4></div><span class="profile-data-state">${live ? 'NOT CONNECTED' : 'PREVIEW DATA'}</span></div><div class="profile-trust-grid"><article><span>★</span><div><small>AVERAGE RATING</small><b>${rating === '—' ? 'Not tracked' : rating}</b></div></article><article><span>◎</span><div><small>CLIENT COMPLAINTS</small><b>${live ? 'Not connected' : 'Not in preview'}</b></div></article></div><div class="profile-data-empty"><span>✳</span><div><b>${live ? 'Feedback records are not connected' : 'Complaint history is not part of this sample'}</b><p>${escapeAdminHtml(complaintNote)} Vibora does not store this data yet, so no client rating or complaint is being claimed.</p></div></div></section>
    <section class="admin-profile-panel" role="tabpanel" data-profile-panel="controls" hidden><div class="profile-panel-heading"><div><span class="admin-section-kicker">PLATFORM PERMISSIONS</span><h4>Account controls</h4></div>${adminStatusLabel(status)}</div><div class="profile-account-controls"><div><b>Access status</b><p>Pause applies a temporary 30-day sign-in hold. Freeze blocks access until you reactivate the account.</p><div class="profile-control-actions">${actions}</div></div><div class="profile-plan-control"><label for="profile-plan-${escapeAdminHtml(account.id)}">Plan entitlement <span>Billing connection is not active</span></label><div><select id="profile-plan-${escapeAdminHtml(account.id)}" data-profile-plan>${[['starter','Starter · Trial'],['pro','Pro · ₹799/mo'],['studio','Studio · ₹1,499/mo']].map(([key,label])=>`<option value="${key}" ${key===planKey?'selected':''}>${label}</option>`).join('')}</select><button type="button" data-profile-plan-save>Save plan</button></div></div></div><p class="profile-security-note">Account changes are recorded in protected Supabase auth metadata and can only be performed by the master administrator.</p></section>
  </div>`;
}

function statusActionDescription(action) {
  if (action === 'freeze') return ['Freeze freelancer account?', 'Sign-in will be blocked until you reactivate this account.'];
  if (action === 'pause') return ['Pause freelancer account?', 'A temporary 30-day sign-in hold will be applied.'];
  if (action === 'approve') return ['Approve freelancer account?', 'This account will be marked active and any sign-in hold will be lifted.'];
  return ['Reactivate freelancer account?', 'This account will be marked active and can sign in again.'];
}

function showFreelancerActionConfirmation(account, action, live) {
  const [title, copy] = statusActionDescription(action);
  const safeId = escapeAdminHtml(account.id);
  openModal(title, `<div class="admin-action-confirm"><span class="admin-action-confirm-icon">${icon(action === 'freeze' ? 'lock' : 'shield',18)}</span><p>${copy}</p><div class="modal-actions"><button type="button" class="button button--quiet" data-action="close-modal">Cancel</button><button type="button" class="button ${action === 'freeze' ? 'button--danger' : 'button--primary'}" data-confirm-account-action="${action}" data-id="${safeId}" data-live="${live ? 'true' : 'false'}">${action === 'freeze' ? 'Freeze account' : action === 'pause' ? 'Pause for 30 days' : action === 'approve' ? 'Approve account' : 'Reactivate account'}</button></div></div>`);
  modalLayer.querySelector('[data-confirm-account-action]')?.addEventListener('click', () => {
    void commitFreelancerStatus(account, action, live);
  });
}

async function commitFreelancerStatus(account, action, live) {
  const nextStatus = action === 'freeze' ? 'Frozen' : action === 'pause' ? 'Paused' : 'Active';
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
      adminDirectoryAccounts = adminDirectoryAccounts.map((item) => item.id === account.id ? { ...item, status: result.account.status } : item);
      closeModal();
      renderAdminDashboard();
      showToast('Freelancer access updated', `${account.name} is now ${result.account.status.toLowerCase()}.`);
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

function setupAdminDashboardEnhancements(accounts, { live, status, error }) {
  const page = document.querySelector('.admin-page');
  const content = document.querySelector('.admin-content');
  if (!page || !content) return;

  const previewStatuses = (() => { try { return JSON.parse(localStorage.getItem('vibora:adminAccounts') || '{}'); } catch { return {}; } })();
  const displayedAccounts = accounts.map((account) => {
    const savedStatus = live ? '' : previewStatuses[account.id] || previewStatuses[account.email];
    const safeStatus = ['Active', 'Review', 'Paused', 'Frozen'].includes(savedStatus || account.status) ? (savedStatus || account.status) : 'Active';
    return { ...account, status: safeStatus };
  });
  const note = content.querySelector('.admin-sample-data-note');
  if (note) {
    note.innerHTML = live
      ? '<span>LIVE DIRECTORY</span> Freelancer names and account access are loaded from Supabase. Project earnings, client ratings, and complaints are not connected yet.'
      : status === 'loading'
        ? '<span>CONNECTING</span> Loading live freelancer workspaces. Preview rows are shown until the secure directory responds.'
        : `<span>PREVIEW DATA</span> ${error ? `Live directory unavailable: ${escapeAdminHtml(error)}` : 'Only the five preview profiles below are examples.'} Live project, earnings, ratings, and complaint records are not connected.`;
  }
  const count = content.querySelector('.admin-metrics article:first-child .admin-metric-value');
  if (count && live) count.innerHTML = `${displayedAccounts.length}<small>LIVE</small>`;
  const countNote = content.querySelector('.admin-metrics article:first-child .admin-metric-note');
  if (countNote && live) countNote.textContent = 'Freelancer-role accounts in Supabase';
  const directoryHeading = content.querySelector('.freelancer-directory h2');
  if (directoryHeading) {
    const badge = directoryHeading.querySelector('span');
    if (badge) badge.textContent = live ? String(displayedAccounts.length) : `${displayedAccounts.length} preview`;
  }
  const navCount = page.querySelector('.admin-nav a[href="#directory"] b');
  if (navCount) navCount.textContent = live ? String(displayedAccounts.length) : 'PREVIEW';
  const foot = content.querySelector('.admin-directory-foot > span');
  if (foot) foot.textContent = live
    ? `Showing ${displayedAccounts.length} live freelancer ${displayedAccounts.length === 1 ? 'account' : 'accounts'} from Supabase`
    : `Showing ${displayedAccounts.length} sample profiles · preview only`;
  const more = content.querySelector('[data-admin-more]');
  if (more) more.hidden = true;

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
      const earned = account.earned ? escapeAdminHtml(account.earned) : 'Not connected';
      const plan = escapeAdminHtml(account.plan || adminPlanLabel(adminPlanKey(account)));
      const actions = account.status === 'Review'
        ? `<button class="admin-action admin-action--approve" data-admin-action="approve" data-id="${id}">Approve account</button><button class="admin-action admin-action--pause" data-admin-action="freeze" data-id="${id}">Freeze</button>`
        : account.status === 'Frozen' || account.status === 'Paused'
          ? `<button class="admin-action admin-action--approve" data-admin-action="reactivate" data-id="${id}">Reactivate account</button>${account.status === 'Paused' ? `<button class="admin-action admin-action--pause" data-admin-action="freeze" data-id="${id}">Freeze account</button>` : ''}`
          : `<button class="admin-action admin-action--pause" data-admin-action="pause" data-id="${id}">Pause account</button><button class="admin-action admin-action--pause" data-admin-action="freeze" data-id="${id}">Freeze account</button>`;
      return `<tr data-admin-row="${id}" data-name="${escapeAdminHtml(`${account.name || ''} ${account.studio || ''} ${account.focus || ''}`.toLowerCase())}" data-status="${escapeAdminHtml(account.status)}" tabindex="0" aria-label="Open ${name}'s freelancer profile"><td><button type="button" class="directory-profile-trigger" data-admin-profile data-id="${id}" aria-label="Open ${name}'s profile"><span class="directory-avatar directory-avatar--${tone}">${photo ? `<img src="${photo}" alt="" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.hidden=false"><b class="avatar-fallback" hidden>${avatar}</b>` : `<b class="avatar-fallback">${avatar}</b>`}</span><span class="directory-person-copy"><b>${name}${verified}</b><small>${studio} <em>·</em> ${focus} ${rating}</small></span></button></td><td class="admin-status-cell">${statusBadge}</td><td><b class="table-project-count">${projects}</b></td><td><b class="table-money">${earned}</b></td><td class="table-date">${joined}</td><td><button class="admin-row-menu" data-admin-account="${id}" aria-label="Manage ${name}">···</button></td></tr><tr class="admin-detail-row" data-detail-row="${id}" hidden><td colspan="6"><div class="admin-account-detail"><span><b>${email}</b><small>${focus} · ${projects} completed projects · ${joined}</small><small>Account plan: ${plan} · billing connection not active</small></span><div><button class="admin-action" data-admin-profile data-id="${id}">Open full profile ↗</button><button class="admin-action" data-admin-plan data-id="${id}">Change plan</button>${actions}</div></div></td></tr>`;
    }).join('');
    tableBody.innerHTML = rowMarkup;
  }

  const statusFilter = content.querySelector('#freelancer-filter');
  if (statusFilter && !statusFilter.querySelector('option[value="Frozen"]')) statusFilter.insertAdjacentHTML('beforeend', '<option value="Frozen">Frozen</option>');
  const noResults = content.querySelector('.admin-no-results');
  if (noResults) noResults.textContent = live && !displayedAccounts.length ? 'No freelancer accounts are registered yet.' : 'No freelancers match those filters.';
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
    currentDate.innerHTML = `${date} <i>·</i> MASTER CONTROL`;
  }
  setupAdminScrollExperience();
}

function openAdminPasswordModal() {
  openModal('Change master password', `<form id="admin-password-form" class="admin-password-form"><p class="admin-password-intro">Update the password for your master administrator sign-in. The new password is sent directly to Supabase and is never saved in Vibora.</p><label>Current password<input name="currentPassword" type="password" autocomplete="current-password" required class="modal__input" placeholder="Confirm your current password"></label><label>New password<input name="newPassword" type="password" autocomplete="new-password" minlength="8" required class="modal__input" placeholder="At least 8 characters"></label><label>Confirm new password<input name="confirmPassword" type="password" autocomplete="new-password" minlength="8" required class="modal__input" placeholder="Enter it once more"></label><div class="admin-password-feedback" aria-live="polite" hidden></div><button class="button button--primary admin-password-submit" type="submit">Update password <span>↗</span></button><p class="admin-password-foot">Only the signed-in master account can change its own password. Freelancer passwords are never visible to admins.</p></form>`);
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
  if (newPassword.length < 8) return showError('Choose a password with at least 8 characters.');
  if (newPassword !== confirmPassword) return showError('The new passwords do not match.');

  submit.disabled = true;
  submit.textContent = 'Updating securely…';
  try {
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

async function loadMongoAnalyticsPanel() {
  const content = document.querySelector('.admin-content');
  if (!content || !supabase) return;
  const notice = document.createElement('div');
  notice.className = 'admin-inline-notice';
  notice.setAttribute('role', 'status');
  notice.textContent = 'Loading private MongoDB sign-in analytics…';
  if (!notice.isConnected) content.prepend(notice);
  try {
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw new Error('Sign in again to view analytics.');
    const response = await fetch('/api/analytics', { headers: { Authorization: `Bearer ${data.session.access_token}` } });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Analytics is not configured.');
    const totals = { clientSignups: 0, freelancerSignups: 0, signins: 0 };
    for (const row of result.metrics || []) {
      if (row._id.event === 'signup_completed' && row._id.role === 'client') totals.clientSignups += row.total;
      if (row._id.event === 'signup_completed' && row._id.role === 'freelancer') totals.freelancerSignups += row.total;
      if (row._id.event === 'login_completed') totals.signins += row.total;
    }
    notice.textContent = `Live MongoDB analytics · last 30 days: ${totals.clientSignups} client sign-ups, ${totals.freelancerSignups} freelancer sign-ups, ${totals.signins} sign-ins. No email addresses are stored.`;
  } catch {
    notice.textContent = 'Live analytics are not connected yet. Check Supabase and MongoDB environment variables in Vercel.';
  }
}
function renderCustomerMarketplace() {
  document.title='Discover independent talent — Vibora';
  const people=[
    {initials:'MC',tone:'rose',name:'Maya Chen',studio:'Morrow Studio',category:'Design',tags:'Brand identity · Digital design · Art direction',about:'Warm, unmistakable visual identities for ambitious people building something useful.',rating:'4.98',jobs:'28 projects',rate:'From ₹8,000 / day',verified:true},
    {initials:'AM',tone:'blue',name:'Arjun Mehta',studio:'A. Mehta Interactive',category:'Development',tags:'Product design · Web apps · React',about:'Thoughtful digital products, from first user flow through a polished launch.',rating:'4.96',jobs:'19 projects',rate:'From ₹10,000 / day',verified:true},
    {initials:'ER',tone:'peach',name:'Elena Rossi',studio:'Rossi & Form',category:'Branding',tags:'Art direction · Editorial · Packaging',about:'A good idea, shaped into a brand language with detail, feeling, and clarity.',rating:'New',jobs:'New to Vibora',rate:'Projects from ₹45,000',verified:false},
    {initials:'SO',tone:'gold',name:'Sam Okafor',studio:'Good Measure',category:'Motion',tags:'Illustration · Motion · Campaigns',about:'Characterful illustrations and small moving worlds for brands with a story.',rating:'4.94',jobs:'14 projects',rate:'From ₹7,500 / day',verified:true},
  ];
  app.innerHTML=`<main class="marketplace-page"><header class="marketplace-nav">${wordmark}<div class="marketplace-nav__links"><a href="#talent-grid">Find talent</a><a href="#how-it-works">How it works</a></div><div class="marketplace-nav__right"><span>CLIENT SPACE <i>· DEMO</i></span><a href="/login?role=client" data-role-signout>Sign out</a><button class="public-button public-button--small" data-client-brief>Share a project brief <span>↗</span></button></div></header><section class="marketplace-hero"><span class="public-kicker"><i></i> A GOOD PROJECT STARTS WITH THE RIGHT PEOPLE</span><h1>Find your people.<br>Make <em>something matter.</em></h1><p>Independent talent, considered craft, and a clear way to bring your next idea to life.</p><div class="marketplace-search"><span>${icon('search',17)}</span><input id="talent-search" type="search" placeholder="Try “brand identity”, “website” or “illustration”…" aria-label="Search talent"><select id="talent-category" aria-label="Filter by discipline"><option value="all">All disciplines</option><option>Design</option><option>Development</option><option>Branding</option><option>Motion</option></select><button data-client-brief>Find my match ${icon('arrow',14)}</button></div><div class="marketplace-trust"><span>${icon('check',13)} Thoughtful independent talent</span><span>${icon('shield',13)} Milestone protection with Shield</span><span>${icon('copilot',13)} A clearer brief with Copilot</span></div></section><section class="talent-section" id="talent-grid"><div class="talent-section-head"><div><span class="public-kicker">A FEW GOOD PEOPLE TO MEET</span><h2>Considered work.<br><em>Independent minds.</em></h2></div><span class="sample-talent-note">${icon('sparkle',13)} Sample profiles · demo preview</span></div><div class="talent-chips"><button class="is-active" data-talent-chip="all">All talent <span>04</span></button><button data-talent-chip="Design">Design</button><button data-talent-chip="Development">Development</button><button data-talent-chip="Branding">Branding</button><button data-talent-chip="Motion">Motion</button></div><div class="talent-grid">${people.map(p=>`<article class="talent-card" data-category="${p.category}" data-search="${`${p.name} ${p.studio} ${p.tags} ${p.about}`.toLowerCase()}"><div class="talent-card__top"><span class="talent-avatar talent-avatar--${p.tone}">${p.initials}</span><button class="talent-save" aria-label="Save ${p.name}" data-save-talent>♡</button></div><div class="talent-card__identity"><h3>${p.name}${p.verified?'<i title="Verified freelancer">✓</i>':''}</h3><span>${p.studio}</span></div><div class="talent-card__tags">${p.tags.split(' · ').map(t=>`<span>${t}</span>`).join('')}</div><p class="talent-card__about">${p.about}</p><div class="talent-card__proof"><span>★ <b>${p.rating}</b> <i>·</i> ${p.jobs}</span><span>${p.rate}</span></div><div class="talent-card__actions"><button class="talent-profile-button" data-profile="${p.name}">View profile</button><button class="talent-contact-button" data-client-brief aria-label="Start a project with ${p.name}">${icon('arrow',14)}</button></div></article>`).join('')}</div><div class="talent-empty" hidden>No profiles match that search yet. Try another skill or discipline.</div></section><section class="marketplace-how" id="how-it-works"><div><span class="public-kicker">LESS GUESSWORK. BETTER WORK.</span><h2>Start with a conversation.<br><em>Get to a clear plan.</em></h2></div><div class="marketplace-how__steps"><article><span>01</span><b>Tell us what you need</b><p>Share your goal, timeline, and budget. A few simple prompts help shape a useful brief.</p></article><article><span>02</span><b>Meet a good-fit freelancer</b><p>Look through the skills, examples, and approach of independent professionals.</p></article><article><span>03</span><b>Move forward with clarity</b><p>Agree the scope and fund milestones through a licensed payment partner.</p></article></div></section><footer class="marketplace-footer">${wordmark}<span>DEMO TALENT DIRECTORY · NO REAL PROFILES CONNECTED YET</span><a href="/">Back to Vibora ↗</a></footer></main>`;
  document.querySelector('[data-role-signout]')?.addEventListener('click',event=>{event.preventDefault();void supabase?.auth.signOut();sessionStorage.removeItem('vibora:account');navigateTo('/login?role=client');});
  const filterTalent=()=>{const query=document.querySelector('#talent-search').value.toLowerCase();const category=document.querySelector('#talent-category').value;let count=0;document.querySelectorAll('.talent-card').forEach(card=>{const match=(category==='all'||card.dataset.category===category)&&card.dataset.search.includes(query);card.hidden=!match;if(match)count++;});document.querySelector('.talent-empty').hidden=count>0;};
  document.querySelector('#talent-search').addEventListener('input',filterTalent);document.querySelector('#talent-category').addEventListener('change',filterTalent);
  document.querySelectorAll('[data-talent-chip]').forEach(button=>button.addEventListener('click',()=>{document.querySelectorAll('[data-talent-chip]').forEach(b=>b.classList.toggle('is-active',b===button));document.querySelector('#talent-category').value=button.dataset.talentChip;filterTalent();}));
  document.querySelectorAll('[data-client-brief]').forEach(button=>button.addEventListener('click',()=>openIntake()));
  document.querySelectorAll('[data-save-talent]').forEach(button=>button.addEventListener('click',()=>{button.classList.toggle('is-saved');button.textContent=button.classList.contains('is-saved')?'♥':'♡';}));
  document.querySelectorAll('[data-profile]').forEach(button=>button.addEventListener('click',()=>{const person=people.find(p=>p.name===button.dataset.profile);openModal(`${person.name} · ${person.studio}`,`<div class="talent-profile-modal"><span class="talent-avatar talent-avatar--${person.tone}">${person.initials}</span><p>${person.about}</p><b>${person.tags}</b><small>${person.rating} · ${person.jobs} · ${person.rate}</small><button class="button button--primary" data-action="close-modal">Sounds like a fit ${icon('arrow',14)}</button><span class="demo-ai-note">${icon('sparkle',13)} Demo profile · Real freelancer connections will appear here.</span></div>`);}));
}
function renderAuthPage() {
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
  const field=(label,name,type='text',placeholder='')=>`<label class="auth-field"><span>${label}</span><input name="${name}" type="${type}" placeholder="${placeholder}" required autocomplete="${name==='email'?'email':name==='password'?(isSignup?'new-password':'current-password'):name==='name'?'name':'organization'}"></label>`;
  app.innerHTML=`<main class="auth-page"><section class="auth-visual"><div class="auth-visual__wash"></div><header>${wordmark}<a href="/" class="back-home">${icon('chevron',14)} <span>Back to Vibora</span></a></header><div class="auth-story"><span class="public-kicker"><i></i> ONE VIBORA ACCOUNT · THE RIGHT ACCESS</span><div class="auth-symbol">✳<span>V</span></div><h1>Work moves<br>better <em>together.</em></h1><p>One account for clients and independent talent, with a workspace shaped around your role.</p><div class="auth-story__quote"><span>“</span><p>Good work deserves a place that takes it seriously.</p><small>THE VIBORA PRINCIPLE</small></div></div><div class="auth-visual__foot"><span>01 — PEOPLE FIRST</span><span>VIBORA WORKSPACE · 2026</span></div></section><section class="auth-panel"><div class="auth-panel__top"><span>✳ &nbsp; ${isSignup?'Create a Vibora account':'Vibora account'}</span><a href="${isSignup?'/login':'/signup'}">${isSignup?'Already have an account?':'New to Vibora?'} <b>${isSignup?'Sign in':'Create account'}</b></a></div><div class="auth-form-wrap"><div class="auth-form-heading"><span class="public-kicker">${isSignup?'YOUR NEXT CHAPTER':'ONE ACCOUNT · DIFFERENT WORKSPACES'}</span><h2>${isSignup?'Create your account':'Welcome back'}<i>.</i></h2><p>${isSignup?'Choose how you’ll use Vibora. You can explore a different workspace after signing in.':'Sign in once. Your role determines which workspace and tools you can access.'}</p></div><div class="auth-role-picker" role="group" aria-label="Choose account type" ${isMasterLogin?'hidden':''}><button type="button" data-account-role="client" class="${role==='client'?'is-active':''}">I’m hiring</button><button type="button" data-account-role="freelancer" class="${role==='freelancer'?'is-active':''}">I’m a freelancer</button></div><form class="auth-form" id="auth-form" data-role="${role}" data-mode="${isSignup?'signup':'login'}">${isSignup?field('Your name','name','text','e.g. Alex Morgan'):''}${isSignup&&role==='freelancer'?field('Studio or workspace name','workspace','text','e.g. North Studio'):''}${field(isMasterLogin?'Admin email':'Email address','email','email',isMasterLogin?'admin@example.com':'you@example.com')}${field('Password','password','password',isSignup?'At least 8 characters':'Enter your password')}<div class="auth-options"><label><input type="checkbox"><span>Keep me signed in</span></label>${isSignup?'<span>One account, role-based access</span>':'<a href="#forgot">Forgot password?</a>'}</div><button class="public-button auth-submit" type="submit">${isSignup?'Create account':`Continue to ${roleTitle}`} <span>↗</span></button><div class="auth-feedback" aria-live="polite" hidden></div></form><div class="auth-divider"><span>OR CONTINUE WITH</span></div><button type="button" class="social-signin" data-social-demo>${icon('arrow',15)} Continue with Google</button><p class="auth-demo-note">${icon('lock',12)} Client and freelancer workspaces share this account entry.</p><div class="auth-switch-role"><span>Workspace access follows your account role.</span><div><span>${roleDescription}</span></div></div></div><footer class="auth-panel__foot"><span>SECURE BY DESIGN <i>·</i> HUMAN BY DEFAULT</span><span>© VIBORA 2026</span></footer></section></main>`;
  document.querySelectorAll('[data-account-role]').forEach(button=>button.addEventListener('click',()=>{
    const selected=button.dataset.accountRole;
    const params=new URLSearchParams(search); params.set('role',selected);
    navigateTo(`${pathname}?${params.toString()}`, true);
  }));
  setupPublicInteractions();
}
function setupPublicInteractions() {
  let activeCard=0; const updateDeck = (next) => { const cards=[...document.querySelectorAll('.deck-feature')]; if(!cards.length)return; activeCard=(next+cards.length)%cards.length; cards.forEach((card,index)=>card.classList.toggle('deck-feature--active',index===activeCard)); document.querySelectorAll('[data-deck-index]').forEach((dot,index)=>dot.classList.toggle('is-active',index===activeCard)); const count=document.querySelector('.deck-count'); if(count)count.innerHTML=`0${activeCard+1} <i>/</i> 03`; };
  document.querySelectorAll('[data-deck]').forEach((button)=>button.addEventListener('click',()=>updateDeck(activeCard+(button.dataset.deck==='next'?1:-1))));
  document.querySelectorAll('[data-deck-index]').forEach((button)=>button.addEventListener('click',()=>updateDeck(Number(button.dataset.deckIndex))));
  const cardStage=document.querySelector('.deck-cards'); let startX=0; cardStage?.addEventListener('touchstart',(e)=>startX=e.touches[0].clientX,{passive:true}); cardStage?.addEventListener('touchend',(e)=>{const dx=e.changedTouches[0].clientX-startX;if(Math.abs(dx)>45)updateDeck(activeCard+(dx<0?1:-1));},{passive:true});
  document.querySelectorAll('[data-social-demo]').forEach((button)=>button.addEventListener('click',()=>{const feedback=document.querySelector('.auth-feedback');feedback.hidden=false;feedback.textContent='Google sign-in is not enabled yet. Use email, or enable the Google provider in Supabase.';}));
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

    if (!supabaseConfigured || !supabase) {
      showFeedback('Account sign-in is not configured yet. Please try again after Vibora authentication is connected.', true);
      return;
    }

    submit.disabled = true;
    try {
      if (form.dataset.mode === 'signup') {
        const { data: result, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              role,
              display_name: String(data.get('name') || email.split('@')[0]).trim(),
              workspace_name: String(data.get('workspace') || '').trim(),
            },
            emailRedirectTo: new URL('/login?role=' + role, window.location.origin).toString(),
          },
        });
        if (error) throw error;
        if (!result.session) {
          showFeedback('Check your email to confirm your Vibora account, then sign in.');
          return;
        }
        const profile = await getWorkspaceProfile(result.user);
        if (!profile || profile.role !== role) throw new Error('Your profile is still being prepared. Please confirm your email, then sign in.');
        sessionStorage.setItem('vibora:account', JSON.stringify({ name: profile.display_name, workspace: profile.workspace_name, email, role: profile.role }));
        recordAuthEvent('signup_completed', role, result.session.access_token);
        if (role === 'freelancer') sessionStorage.setItem('vibora:freelancerPreviewAuth', '1');
        navigateTo(role === 'client' ? '/marketplace' : '/app');
        return;
      }

      const { data: result, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      let user = result.user;
      if (role === 'master-admin') {
        try {
          user = await bootstrapMasterAdmin(result.session);
        } catch (bootstrapError) {
          await supabase.auth.signOut();
          showFeedback(bootstrapError?.message || 'This account does not have master administrator access.', true);
          return;
        }
        masterPreviewAuthenticated = true;
        sessionStorage.setItem('vibora:account', JSON.stringify({ name: user.user_metadata?.display_name || 'Vibora admin', email: user.email || email, role }));
        showAdminLoading();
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
      navigateTo(role === 'client' ? '/marketplace' : '/app');
    } catch (error) {
      showFeedback(error?.message || 'We could not sign you in. Please try again.', true);
    } finally {
      if (submit.isConnected) submit.disabled = false;
    }
  });
  const observer = new IntersectionObserver((entries)=>entries.forEach((entry)=>{if(entry.isIntersecting){entry.target.classList.add('is-revealed');observer.unobserve(entry.target);}}),{threshold:.02}); document.querySelectorAll('.public-intro,.deck-section,.closing-cta').forEach((el)=>observer.observe(el));
}
let masterPreviewAuthenticated = false;
const configuredMasterAdminEmail = String(import.meta.env.VITE_MASTER_ADMIN_EMAIL || '').trim().toLowerCase();
function matchesConfiguredMasterEmail(user) {
  return Boolean(configuredMasterAdminEmail && user?.email?.trim().toLowerCase() === configuredMasterAdminEmail);
}
async function bootstrapMasterAdmin(session) {
  if (!supabase || !session?.access_token) {
    throw new Error('Supabase sign-in is not ready. Check the VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY deployment variables.');
  }
  if (!configuredMasterAdminEmail) {
    throw new Error('VITE_MASTER_ADMIN_EMAIL is missing. Add it to Vercel for Production and redeploy.');
  }
  if (!matchesConfiguredMasterEmail(session.user)) {
    throw new Error('This email is not the configured master administrator.');
  }
  const response = await fetch('/api/admin-bootstrap', {
    method: 'POST',
    headers: { Authorization: `Bearer ${session.access_token}` },
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.authorized) {
    throw new Error(result.error || 'Master admin access is not configured yet.');
  }
  const { data, error } = await supabase.auth.refreshSession();
  const refreshedUser = data.session?.user;
  if (error || !refreshedUser || refreshedUser.app_metadata?.role !== 'master_admin' || !matchesConfiguredMasterEmail(refreshedUser)) {
    throw new Error('Admin access could not be refreshed. Sign in again.');
  }
  return refreshedUser;
}
function showAdminLoading() {
  document.title = 'Opening your platform desk — Vibora';
  app.innerHTML = `<main class="admin-loader"><div class="loader-sky"><i></i><i></i><i></i><i></i><i></i></div><div class="loader-card"><div class="loader-mascot"><span class="mascot-ear mascot-ear--left"></span><span class="mascot-ear mascot-ear--right"></span><span class="mascot-face">☺</span><i class="mascot-blush mascot-blush--left"></i><i class="mascot-blush mascot-blush--right"></i><span class="mascot-heart">♥</span><span class="mascot-sparkle">✦</span></div><div class="loader-wordmark">${wordmark}</div><span class="loader-kicker">MASTER ADMIN · VERIFIED</span><h1>Your little corner<br>of <em>Vibora</em> is opening</h1><p>Waking up your workspace and gathering the good stuff…</p><div class="loader-progress"><i></i></div><div class="loader-status"><span><i></i> Preparing your platform desk</span><b class="loader-dots"><i></i><i></i><i></i></b></div></div><p class="loader-footer">A little patience. A lot of good work. <span>✿</span></p></main>`;
  window.setTimeout(()=>{masterPreviewAuthenticated=true;navigateTo('/admin');},1750);
}
function getRouteUrl() {
  if (location.protocol === 'file:') {
    const raw = location.hash.startsWith('#/') ? location.hash.slice(1) : '/';
    return new URL(raw, 'http://vibora.local');
  }
  return new URL(location.href);
}
function navigateTo(target, replace = false) {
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
function renderCurrentRoute() {
  const { pathname } = getRouteUrl();
  if (pathname.startsWith('/auth/')) renderAuthPage();
  else if (pathname === '/admin') {
    if (masterPreviewAuthenticated) renderAdminDashboard();
    else navigateTo('/login?role=master-admin', true);
  }
  else if (pathname === '/login' || pathname === '/signup') renderAuthPage();
  else if (pathname === '/marketplace') {
    const account = (() => { try { return JSON.parse(sessionStorage.getItem('vibora:account') || 'null'); } catch { return null; } })();
    if (account?.role === 'client') renderCustomerMarketplace();
    else navigateTo('/login?role=client', true);
  } else if (pathname === '/' || pathname === '/index.html') renderLanding();
  else if (pathname === '/app') {
    const authed = (() => { try { return sessionStorage.getItem('vibora:freelancerPreviewAuth') === '1'; } catch { return false; } })();
    if (authed) renderFreelancerWorkspace();
    else navigateTo('/auth/freelancer-admin/login', true);
  } else renderLanding();
}
window.addEventListener('popstate', renderCurrentRoute);
window.addEventListener('hashchange', () => { if (location.protocol === 'file:') renderCurrentRoute(); });
async function hydrateSupabaseSession() {
  if (!supabaseConfigured || !supabase) return;
  const { data } = await supabase.auth.getSession();
  const user = data.session?.user;
  if (!user) return;
  const profile = await getWorkspaceProfile(user);
  if (profile) {
    sessionStorage.setItem('vibora:account', JSON.stringify({ name: profile.display_name, workspace: profile.workspace_name, email: user.email, role: profile.role }));
    if (profile.role === 'freelancer') sessionStorage.setItem('vibora:freelancerPreviewAuth', '1');
  }
  masterPreviewAuthenticated = matchesConfiguredMasterEmail(user) && user.app_metadata?.role === 'master_admin';
}

async function bootVibora() {
  try { await hydrateSupabaseSession(); }
  catch (error) { console.warn('Vibora session could not be restored:', error.message); }
  renderCurrentRoute();
}
void bootVibora();
