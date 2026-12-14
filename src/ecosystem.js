import './ecosystem.scss';
import { fastSignOut } from './lib/supabase.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatInr(amount) {
  return `₹${Math.round(Number(amount) || 0).toLocaleString('en-IN')}`;
}

export function svgSparkline(points, stroke = '#a855f7') {
  const max = Math.max(...points, 1);
  const min = Math.min(...points, 0);
  const span = Math.max(max - min, 1);
  const coords = points.map((v, i) => {
    const x = Math.round((i / Math.max(points.length - 1, 1)) * 72);
    const y = Math.round(24 - ((v - min) / span) * 18);
    return `${x},${y}`;
  }).join(' ');
  return `<svg width="76" height="28" viewBox="0 0 76 28" fill="none" aria-hidden="true"><polyline points="${coords}" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

export function svgRadialRing(percent, color = '#7c3aed', label = '', size = 76) {
  const pct = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)));
  const r = 28;
  const c = 2 * Math.PI * r;
  const offset = c - (pct / 100) * c;
  return `<svg width="${size}" height="${size}" viewBox="0 0 72 72" aria-label="${escapeHtml(label)} ${pct}%">
    <circle cx="36" cy="36" r="${r}" stroke="#e2e8f0" stroke-width="6.5" fill="none"/>
    <circle cx="36" cy="36" r="${r}" stroke="${color}" stroke-width="6.5" fill="none" stroke-linecap="round"
      stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}" transform="rotate(-90 36 36)"/>
    <text x="36" y="40" text-anchor="middle" font-size="14" font-weight="700" fill="currentColor">${pct}%</text>
  </svg>`;
}

function svgEarningsAreaChart(series, labels) {
  const max = Math.max(...series, 1000);
  const w = 520;
  const h = 175;
  const padX = 22;
  const padY = 18;
  const pts = series.map((v, i) => {
    const x = padX + (i / Math.max(series.length - 1, 1)) * (w - padX * 2);
    const y = h - padY - (v / max) * (h - padY * 2);
    return [Math.round(x), Math.round(y)];
  });
  const line = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x} ${y}`).join(' ');
  const area = `${line} L${pts[pts.length - 1][0]} ${h - padY} L${pts[0][0]} ${h - padY} Z`;
  const dots = pts.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4" fill="#c4b5fd" stroke="#7c3aed" stroke-width="2"/>`).join('');
  const xLabels = labels.map((lbl, i) => {
    const x = padX + (i / Math.max(labels.length - 1, 1)) * (w - padX * 2);
    return `<text x="${Math.round(x)}" y="${h - 2}" text-anchor="middle" fill="#8b7fb0" font-size="10">${escapeHtml(lbl)}</text>`;
  }).join('');

  return `<svg viewBox="0 0 ${w} ${h}" width="100%" height="185" role="img" aria-label="Earnings Overview Chart">
    <defs>
      <linearGradient id="ecoAreaGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#8b5cf6" stop-opacity="0.45"/>
        <stop offset="100%" stop-color="#8b5cf6" stop-opacity="0.0"/>
      </linearGradient>
    </defs>
    <line x1="${padX}" y1="${padY}" x2="${w - padX}" y2="${padY}" stroke="rgba(167,139,250,0.1)"/>
    <line x1="${padX}" y1="${Math.round(h / 2)}" x2="${w - padX}" y2="${Math.round(h / 2)}" stroke="rgba(167,139,250,0.1)"/>
    <path d="${area}" fill="url(#ecoAreaGrad)"/>
    <path d="${line}" fill="none" stroke="#a855f7" stroke-width="2.8" stroke-linecap="round"/>
    ${dots}
    ${xLabels}
  </svg>`;
}

function svgNrrCohortChart(nrrPercent) {
  const quarters = ['Q1 25', 'Q2 25', 'Q3 25', 'Q4 25', 'Q1 26', 'Q2 26', 'Q3 26'];
  const base = Math.min(120, Math.max(85, Number(nrrPercent) || 104));
  const bars = quarters.map((q, idx) => {
    const isForecast = idx >= 4;
    const ret = Math.min(96, Math.max(78, Math.round(base - 8 + (idx % 3) * 2)));
    const churn = 100 - ret;
    const x = 22 + idx * 52;
    const retH = Math.round(ret * 1.15);
    const churnH = Math.round(churn * 1.15);
    const yRet = 138 - retH;
    const yChurn = yRet - churnH;
    return `
      <g opacity="${isForecast ? '0.68' : '1'}">
        <rect x="${x}" y="${yChurn}" width="26" height="${churnH}" rx="4" fill="#ef4444"/>
        <rect x="${x}" y="${yRet}" width="26" height="${retH}" rx="4" fill="#10b981"/>
        <text x="${x + 13}" y="${yChurn - 6}" text-anchor="middle" font-size="9" fill="#334155" font-weight="600">${base}%</text>
        <text x="${x + 13}" y="156" text-anchor="middle" font-size="9" fill="#64748b">${q}</text>
      </g>`;
  }).join('');
  return `<svg viewBox="0 0 395 166" width="100%" height="170" role="img" aria-label="NRR Cohort Analysis">${bars}</svg>`;
}

function svgUpsellChart(forecastAmount) {
  const pts = [30, 48, 44, 72, 66, 98];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'];
  const coords = pts.map((v, i) => [20 + i * 44, 108 - v]);
  const line = coords.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x} ${y}`).join(' ');
  const area = `${line} L${coords[coords.length - 1][0]} 110 L${coords[0][0]} 110 Z`;
  const labels = months.map((m, i) => `<text x="${20 + i * 44}" y="126" text-anchor="middle" font-size="9" fill="#64748b">${m}</text>`).join('');
  return `<svg viewBox="0 0 265 134" width="100%" height="136" role="img" aria-label="Upsell Forecast">
    <defs><linearGradient id="upsellGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#10b981" stop-opacity="0.35"/><stop offset="100%" stop-color="#10b981" stop-opacity="0"/></linearGradient></defs>
    <path d="${area}" fill="url(#upsellGrad)"/>
    <path d="${line}" fill="none" stroke="#10b981" stroke-width="2.5"/>
    ${coords.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.5" fill="#fff" stroke="#10b981" stroke-width="2"/>`).join('')}
    <rect x="132" y="4" width="118" height="22" rx="6" fill="#0f172a"/>
    <text x="191" y="18" text-anchor="middle" font-size="9" fill="#6ee7b7" font-weight="600">${formatInr(forecastAmount)} proj.</text>
    ${labels}
  </svg>`;
}

export function renderTransparencyAnalyticsHtml(data) {
  const kpis = data?.kpis || {};
  const projects = data?.projects || [];
  const overallPct = kpis.avgProgressPercent ?? 0;
  const milestoneDonePct = kpis.totalMilestones ? Math.round((kpis.approvedMilestones / kpis.totalMilestones) * 100) : overallPct;
  const pacePct = Math.min(100, Math.max(55, overallPct + 12));
  const budgetPct = kpis.totalEarningsInr > 0 ? Math.min(100, Math.round((kpis.totalEarningsInr / (kpis.totalEarningsInr + Math.max(kpis.pendingPaymentsInr, 5000))) * 100)) : 40;

  const velocityPts1 = [40, 62, 58, 86, 74, 92, 68, 96, 84, 72];
  const velocityPts2 = [25, 44, 38, 60, 52, 71, 48, 76, 63, 55];
  const toPath = (arr) => arr.map((v, i) => `${i === 0 ? 'M' : 'L'}${18 + i * 42} ${128 - v}`).join(' ');
  const bars = Array.from({ length: 14 }, (_, i) => {
    const h = 28 + ((i * 19 + overallPct) % 62);
    return `<g><rect x="${12 + i * 24}" y="14" width="10" height="86" rx="5" fill="#e2e8f0"/><rect x="${12 + i * 24}" y="${100 - h}" width="10" height="${h}" rx="5" fill="#0d9488"/><text x="${17 + i * 24}" y="114" text-anchor="middle" font-size="8" fill="#64748b">${String(i + 1).padStart(2, '0')}</text></g>`;
  }).join('');

  return `
    <div class="eco-progress-board">
      <div class="eco-card-head" style="margin-bottom:14px">
        <div>
          <h3 style="margin:0;font-size:17px">Client & Freelancer Progress Transparency</h3>
          <small class="eco-muted-light">Live weighted milestone completion %, escrow alignment, and delivery velocity visible to both parties.</small>
        </div>
        <span style="padding:5px 10px;border-radius:999px;background:#f5f3ff;color:#6d28d9;font-size:11px;font-weight:700">${overallPct}% Overall Complete</span>
      </div>

      <div class="eco-ring-row">
        <div class="eco-ring-card">${svgRadialRing(overallPct, '#ec4899', 'Overall Work')}<b style="font-size:12px;margin-top:6px">Overall Work</b><small class="eco-muted-light">Weighted %</small></div>
        <div class="eco-ring-card">${svgRadialRing(milestoneDonePct, '#3b82f6', 'Milestones')}<b style="font-size:12px;margin-top:6px">Milestones</b><small class="eco-muted-light">${kpis.approvedMilestones || 0}/${kpis.totalMilestones || 0} approved</small></div>
        <div class="eco-ring-card">${svgRadialRing(pacePct, '#7c3aed', 'Sprint Pace')}<b style="font-size:12px;margin-top:6px">Sprint Pace</b><small class="eco-muted-light">On-time cadence</small></div>
        <div class="eco-ring-card">${svgRadialRing(budgetPct, '#f59e0b', 'Escrow Release')}<b style="font-size:12px;margin-top:6px">Escrow Release</b><small class="eco-muted-light">${formatInr(kpis.totalEarningsInr)}</small></div>
      </div>

      <div class="eco-progress-split">
        <div class="eco-light-card">
          <h4 style="font-size:14px">Work Breakdown</h4>
          <svg viewBox="0 0 180 140" width="100%" height="135" aria-label="Work Breakdown Donut">
            <circle cx="90" cy="70" r="46" stroke="#e2e8f0" stroke-width="18" fill="none"/>
            <circle cx="90" cy="70" r="46" stroke="#ec4899" stroke-width="18" fill="none" stroke-dasharray="110 290" stroke-dashoffset="0"/>
            <circle cx="90" cy="70" r="46" stroke="#7c3aed" stroke-width="18" fill="none" stroke-dasharray="95 290" stroke-dashoffset="-110"/>
            <circle cx="90" cy="70" r="46" stroke="#06b6d4" stroke-width="18" fill="none" stroke-dasharray="85 290" stroke-dashoffset="-205"/>
            <text x="90" y="74" text-anchor="middle" font-size="13" font-weight="700" fill="#0f172a">${overallPct}%</text>
          </svg>
          <div style="display:grid;gap:6px;font-size:11px">
            <div style="display:flex;justify-content:space-between"><span>● Core Build</span><b>${Math.min(100, overallPct + 10)}%</b></div>
            <div style="display:flex;justify-content:space-between"><span>● QA & Review</span><b>${milestoneDonePct}%</b></div>
            <div style="display:flex;justify-content:space-between"><span>● Delivery & Handoff</span><b>${projects.length ? overallPct : 0}%</b></div>
          </div>
        </div>

        <div class="eco-light-card">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
            <h4 style="font-size:14px;margin:0">Milestone Velocity & Completion</h4>
            <b style="font-size:14px;color:#6d28d9">${formatInr(kpis.totalEarningsInr)}</b>
          </div>
          <svg viewBox="0 0 415 138" width="100%" height="145" aria-label="Milestone Velocity Area Chart">
            <path d="${toPath(velocityPts1)} L396 128 L18 128 Z" fill="rgba(124,58,237,0.22)"/>
            <path d="${toPath(velocityPts1)}" fill="none" stroke="#7c3aed" stroke-width="2.5"/>
            <path d="${toPath(velocityPts2)} L396 128 L18 128 Z" fill="rgba(168,85,247,0.35)"/>
            <path d="${toPath(velocityPts2)}" fill="none" stroke="#a855f7" stroke-width="2"/>
            ${velocityPts1.map((v, i) => `<circle cx="${18 + i * 42}" cy="${128 - v}" r="3.5" fill="#fff" stroke="#7c3aed" stroke-width="2"/>`).join('')}
          </svg>
          <div style="display:grid;grid-template-columns:1fr auto;gap:12px;align-items:center;margin-top:8px">
            <svg viewBox="0 0 360 122" width="100%" height="105" aria-label="Sprint Cadence Bars">${bars}</svg>
            <div>
              <small class="eco-muted-light" style="display:block;margin-bottom:4px">Phase Gates</small>
              <div class="eco-step-pills">
                ${[1, 2, 3, 4, 5].map((n) => `<span class="eco-step-pill ${n * 20 <= overallPct ? 'is-done' : n * 20 - 20 <= overallPct ? 'is-active' : ''}">0${n}</span>`).join('')}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>`;
}

export async function renderEcosystemPage(app, { supabase, navigateTo, getAccount }) {
  const account = getAccount();
  if (!account) {
    navigateTo('/login?role=freelancer', true);
    return;
  }

  let activeTab = 'os';
  let timeframe = '3M';
  let ecoData = null;
  let aiStatus = '';
  let resumeTemplate = 'modern';
  let retentionResult = null;
  let atsResult = null;
  let roadmapResult = null;

  const state = {
    resume: {
      fullName: account.name || 'Vibora Member',
      headline: account.role === 'freelancer' ? 'Full-Stack & Product Specialist' : 'Product & Operations Lead',
      email: account.email || '',
      phone: '+91 98765 43210',
      location: 'Bengaluru, India',
      linkedinUrl: 'linkedin.com/in/vibora-member',
      summary: 'Independent specialist delivering scalable digital products, milestone-driven architecture, and measurable client ROI.',
      skills: ['TypeScript', 'React', 'Node.js', 'PostgreSQL', 'AI Workflows', 'UI/UX'],
      experience: [
        { role: 'Senior Independent Consultant', company: 'Vibora Verified Studio', period: '2024 – Present', detail: 'Delivered end-to-end client platforms with 100% on-time milestone approval.' },
      ],
      education: [{ degree: 'B.Tech in Computer Science', school: 'Verified University · 2022' }],
    },
  };

  async function getToken() {
    const res = await supabase?.auth?.getSession();
    return res?.data?.session?.access_token || '';
  }

  async function loadEcosystem() {
    const token = await getToken();
    if (!token) return;
    try {
      const resp = await fetch('/api/ecosystem', { headers: { Authorization: `Bearer ${token}` } });
      if (resp.ok) {
        ecoData = await resp.json();
        if (ecoData?.resume) {
          state.resume = {
            fullName: ecoData.resume.full_name || state.resume.fullName,
            headline: ecoData.resume.headline || state.resume.headline,
            email: ecoData.resume.email || state.resume.email,
            phone: ecoData.resume.phone || state.resume.phone,
            location: ecoData.resume.location || state.resume.location,
            linkedinUrl: ecoData.resume.linkedin_url || state.resume.linkedinUrl,
            summary: ecoData.resume.summary || state.resume.summary,
            skills: ecoData.resume.skills?.length ? ecoData.resume.skills : state.resume.skills,
            experience: ecoData.resume.experience?.length ? ecoData.resume.experience : state.resume.experience,
            education: ecoData.resume.education?.length ? ecoData.resume.education : state.resume.education,
          };
          resumeTemplate = ecoData.resume.template_id || 'modern';
          if (ecoData.resume.ats_score) {
            atsResult = {
              atsScore: ecoData.resume.ats_score,
              breakdown: ecoData.resume.score_breakdown || { contentQuality: 90, atsKeywords: 88, format: 94, relevance: 89 },
              recommendedKeywords: ecoData.resume.recommended_keywords || ['Architecture', 'Delivery', 'Optimization'],
            };
          }
        }
      }
    } catch { /* fallback to empty state */ }
    render();
  }

  async function callAi(payload) {
    const token = await getToken();
    const resp = await fetch('/api/ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(payload),
    });
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(json.error || 'AI request failed.');
    return json;
  }

  function renderOsTab() {
    const kpis = ecoData?.kpis || {};
    const projects = ecoData?.projects || [];
    const recommended = ecoData?.recommendedProjects || [];
    const activity = ecoData?.recentActivity || [];
    const baseEarn = Math.max(kpis.totalEarningsInr || 0, 12000);
    const seriesByTf = {
      '7D': [baseEarn * 0.62, baseEarn * 0.71, baseEarn * 0.68, baseEarn * 0.85, baseEarn * 0.91, baseEarn * 0.88, baseEarn],
      '30D': [baseEarn * 0.5, baseEarn * 0.64, baseEarn * 0.59, baseEarn * 0.78, baseEarn * 0.86, baseEarn],
      '3M': [baseEarn * 0.45, baseEarn * 0.62, baseEarn * 0.58, baseEarn * 0.84, baseEarn * 0.76, baseEarn],
      '1Y': [baseEarn * 0.3, baseEarn * 0.42, baseEarn * 0.55, baseEarn * 0.71, baseEarn * 0.85, baseEarn],
    };
    const labelsByTf = {
      '7D': ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
      '30D': ['W1', 'W2', 'W3', 'W4', 'W5', 'Now'],
      '3M': ['Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Now'],
      '1Y': ['Q1', 'Q2', 'Q3', 'Q4', 'YTD', 'Now'],
    };

    return `
      <div class="eco-hero-banner">
        <div>
          <span style="color:#c4b5fd;font-size:12px">Welcome back, ${escapeHtml(ecoData?.profile?.name || account.name)}</span>
          <h1>Independent work, <span>protected.</span></h1>
          <p>Find verified projects, track live milestone %, and release escrow payments securely with Vibora AI.</p>
          <div style="display:flex;gap:10px;flex-wrap:wrap">
            <a class="eco-btn-violet" href="/projects">Explore projects →</a>
            <button type="button" class="eco-pill-link" data-switch-tab="transparency">View % Progress Board</button>
          </div>
        </div>
        <div class="eco-hero-shield" aria-hidden="true">
          <svg width="46" height="46" viewBox="0 0 24 24" fill="none" stroke="#e9d5ff" stroke-width="1.8">
            <path d="M12 2l8 4v6c0 5.2-3.4 9.7-8 11-4.6-1.3-8-5.8-8-11V6l8-4z"/>
            <path d="M9 12l2 2 4-4"/>
          </svg>
        </div>
      </div>

      <div class="eco-kpi-grid">
        <div class="eco-kpi-card"><div><small>Active Projects</small><b>${kpis.activeProjects ?? 0}</b><span class="eco-kpi-delta">Live</span></div>${svgSparkline([1, 2, 2, 3, Math.max(1, kpis.activeProjects || 2)], '#a855f7')}</div>
        <div class="eco-kpi-card"><div><small>Total Earnings / Escrow</small><b>${formatInr(kpis.totalEarningsInr)}</b><span class="eco-kpi-delta">+12%</span></div>${svgSparkline([10, 14, 13, 19, 24], '#34d399')}</div>
        <div class="eco-kpi-card"><div><small>Completion Rate</small><b>${kpis.avgProgressPercent ?? 0}%</b><span class="eco-kpi-delta">Verified</span></div>${svgSparkline([40, 55, 62, 78, kpis.avgProgressPercent || 70], '#fbbf24')}</div>
        <div class="eco-kpi-card"><div><small>Pending Escrow</small><b>${formatInr(kpis.pendingPaymentsInr)}</b></div><a href="/projects" class="eco-pill-link">→</a></div>
      </div>

      <div class="eco-grid-2-1">
        <div class="eco-card">
          <div class="eco-card-head">
            <div>
              <h3>Earnings Overview</h3>
              <b style="font-size:24px">${formatInr(kpis.totalEarningsInr)}</b>
              <span class="eco-kpi-delta">vs previous ${timeframe}</span>
            </div>
            <div class="eco-seg-tabs">
              ${['7D', '30D', '3M', '1Y'].map((tf) => `<button type="button" class="${timeframe === tf ? 'is-active' : ''}" data-tf="${tf}">${tf}</button>`).join('')}
            </div>
          </div>
          ${svgEarningsAreaChart(seriesByTf[timeframe], labelsByTf[timeframe])}
        </div>

        <div style="display:grid;gap:14px">
          <div class="eco-card" style="background:radial-gradient(circle at bottom right,rgba(124,58,237,0.3),rgba(19,14,36,0.95))">
            <div class="eco-card-head"><h3>Protected Payments</h3><span>🔒</span></div>
            <p style="margin:0 0 10px;color:#b8add6;font-size:12px">Milestone-based escrow for safe & fair work between clients and freelancers.</p>
            <ul style="margin:0 0 12px;padding-left:18px;color:#d8cff5;font-size:12px;line-height:1.7">
              <li>HMAC-verified Razorpay Sandbox Escrow</li>
              <li>Release on Client Milestone Approval</li>
              <li>Real-time Progress % Transparency</li>
            </ul>
            <a class="eco-btn-violet" href="/projects">Open Escrow Desk →</a>
          </div>
          <div class="eco-card">
            <div class="eco-card-head"><h3>Recent Activity</h3></div>
            ${activity.length
              ? activity.map((item) => `<div style="padding:7px 0;border-bottom:1px solid rgba(167,139,250,0.08);font-size:12px"><div>${escapeHtml(item.title)}</div><small style="color:#8f83b5">${new Date(item.at).toLocaleDateString()}</small></div>`).join('')
              : '<p style="margin:0;color:#8f83b5;font-size:12px">Create a project or milestone to see live activity updates.</p>'}
          </div>
        </div>
      </div>

      <div class="eco-grid-2-1">
        <div class="eco-card">
          <div class="eco-card-head"><h3>My Projects & Live Progress</h3><a href="/projects" class="eco-pill-link">View All →</a></div>
          <table class="eco-table">
            <thead><tr><th>Project</th><th>Status</th><th>Progress</th><th>Budget</th></tr></thead>
            <tbody>
              ${projects.length ? projects.slice(0, 5).map((p) => {
                const pill = p.status === 'completed' ? 'done' : p.status === 'in_progress' ? 'progress' : 'review';
                return `<tr>
                  <td><b>${escapeHtml(p.title)}</b><br><small style="color:#8f83b5">${escapeHtml(p.category)}</small></td>
                  <td><span class="eco-status-pill eco-status-pill--${pill}">${escapeHtml(p.status.replace('_', ' '))}</span></td>
                  <td><b>${p.overallPercent}%</b></td>
                  <td>${formatInr(p.budget_max || p.budget_min)}</td>
                </tr>`;
              }).join('') : '<tr><td colspan="4" style="color:#8f83b5">No projects yet. Post or apply on /projects.</td></tr>'}
            </tbody>
          </table>
        </div>

        <div class="eco-card">
          <div class="eco-card-head"><h3>Recommended Projects</h3><a href="/projects" class="eco-pill-link">Browse →</a></div>
          ${recommended.length ? recommended.slice(0, 4).map((p) => `
            <div style="display:flex;justify-content:space-between;align-items:center;padding:9px 0;border-bottom:1px solid rgba(167,139,250,0.08)">
              <div><b style="font-size:12px">${escapeHtml(p.title)}</b><br><small style="color:#8f83b5">${escapeHtml(p.category)}</small></div>
              <span class="eco-status-pill eco-status-pill--progress">${formatInr(p.budget_max)}</span>
            </div>`).join('') : '<p style="margin:0;color:#8f83b5;font-size:12px">Open marketplace projects will appear here.</p>'}
        </div>
      </div>`;
  }

  function renderRetentionTab() {
    const kpis = ecoData?.kpis || {};
    const clients = ecoData?.clients || [];
    const nrr = retentionResult?.nrrPercent ?? 108;
    const churn = retentionResult?.churnRiskPercent ?? 14;
    const upsell = retentionResult?.upsellForecastAmount ?? Math.max(45000, Math.round((kpis.totalEarningsInr || 35000) * 1.35));
    const insights = retentionResult?.expansionInsights || [
      'Convert completed builds into monthly maintenance & AI optimization retainers.',
      'Proactively schedule QBR reviews for clients with >60 days since last milestone.',
    ];
    const actions = retentionResult?.suggestedActions || [
      'Send automated milestone ROI summary to active clients.',
      'Offer a Phase-2 analytics & growth sprint bundle.',
    ];

    return `
      <div class="eco-light-board">
        <div class="eco-card-head" style="margin-bottom:16px">
          <div>
            <h2 style="margin:0;font-size:20px">Smart Business & Client Retention Engine</h2>
            <small class="eco-muted-light">Net Revenue Retention (NRR), Churn Risk Forecast, and AI Expansion Opportunities.</small>
          </div>
          <button type="button" class="eco-btn-violet" data-run-retention>✨ Analyze Retention with AI</button>
        </div>

        <div class="eco-light-grid-3">
          <div class="eco-light-card">
            <h4>Churn Risk Forecast</h4>
            <div style="display:flex;justify-content:center;margin:12px 0">${svgRadialRing(churn, '#ef4444', 'Churn Risk', 110)}</div>
            <p class="eco-muted-light" style="text-align:center">Predicted 90-day churn risk across active client accounts.</p>
            <hr style="border:0;border-top:1px solid #e2e8f0;margin:12px 0">
            <b style="font-size:12px">Active Client Accounts (${clients.length})</b>
            ${clients.length ? clients.slice(0, 3).map((c) => `<div style="margin-top:8px;font-size:12px">• ${escapeHtml(c.client_name)} <small class="eco-muted-light">(${escapeHtml(c.status || 'active')})</small></div>`).join('') : '<p class="eco-muted-light">Clients added via accepted proposals appear here.</p>'}
          </div>

          <div class="eco-light-card">
            <div class="eco-card-head">
              <div><h4 style="margin:0">NRR Cohort Analysis</h4><small class="eco-muted-light">Quarterly Retention vs Churn Forecast</small></div>
              <span class="eco-status-pill eco-status-pill--done">${nrr}% NRR</span>
            </div>
            ${svgNrrCohortChart(nrr)}
            <div style="margin-top:14px;padding:12px;border-radius:10px;background:#ecfdf5;border:1px solid #a7f3d0">
              <b style="font-size:12px;color:#065f46">AI Insights: Expansion Opportunities</b>
              ${insights.map((txt) => `<div style="font-size:12px;color:#047857;margin-top:6px">✓ ${escapeHtml(txt)}</div>`).join('')}
            </div>
          </div>

          <div class="eco-light-card">
            <h4>Upsell Forecast</h4>
            ${svgUpsellChart(upsell)}
            <div style="display:grid;gap:8px;margin-top:12px">
              <div style="padding:10px;border-radius:9px;background:#f8fafc;border:1px solid #e2e8f0;font-size:12px">
                <b>✨ AI-generated revenue</b><br><span class="eco-muted-light">Projected next quarter: ${formatInr(upsell)}</span>
              </div>
              <div style="padding:10px;border-radius:9px;background:#f8fafc;border:1px solid #e2e8f0;font-size:12px">
                <b>Suggested actions</b>
                ${actions.map((a) => `<div class="eco-muted-light" style="margin-top:4px">• ${escapeHtml(a)}</div>`).join('')}
              </div>
            </div>
          </div>
        </div>
      </div>`;
  }

  function renderResumeTab() {
    const r = state.resume;
    const score = atsResult?.atsScore ?? 92;
    const bd = atsResult?.breakdown || { contentQuality: 92, atsKeywords: 90, format: 95, relevance: 89 };
    const keywords = atsResult?.recommendedKeywords || ['Architecture', 'TypeScript', 'PostgreSQL', 'AI Workflows', 'Analytics', 'Delivery'];

    return `
      <div class="eco-light-board">
        <div class="eco-card-head" style="margin-bottom:16px">
          <div>
            <h2 style="margin:0;font-size:20px">AI Resume & Portfolio Studio</h2>
            <small class="eco-muted-light">Create ATS-ready, client-winning profiles with live keyword optimization.</small>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="eco-btn-violet" data-run-ats>✨ Optimize ATS Score</button>
            <button type="button" class="eco-pill-link" style="color:#0f172a;border-color:#cbd5e1" data-save-resume>Save Profile</button>
            <button type="button" class="eco-pill-link" style="color:#0f172a;border-color:#cbd5e1" data-print-resume>Download PDF →</button>
          </div>
        </div>

        <div class="eco-resume-layout">
          <div class="eco-resume-steps">
            <b style="font-size:13px;margin-bottom:4px">Studio Steps</b>
            <button type="button" class="is-active">1. Build Profile & Info</button>
            <button type="button" data-run-ats>2. AI Enhance & Score</button>
            <button type="button" data-save-resume>3. Save to Vibora</button>
            <button type="button" data-print-resume>4. Export & Share</button>
            <div style="margin-top:12px;padding:12px;border-radius:10px;background:rgba(255,255,255,0.06)">
              <small style="color:#c4b5fd;display:block;margin-bottom:6px">AI Writing Assistant</small>
              <div class="eco-score-bar" style="background:rgba(255,255,255,0.15)"><i style="width:${score}%;background:#a855f7"></i></div>
              <small style="color:#94a3b8;display:block;margin-top:6px">${score}% ATS Readiness</small>
            </div>
          </div>

          <div class="eco-resume-paper eco-resume-paper--${resumeTemplate}">
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:14px">
              <input class="modal__input" style="color:#0f172a;background:#f8fafc;border-color:#cbd5e1" data-resume-field="fullName" value="${escapeHtml(r.fullName)}" placeholder="Full Name">
              <input class="modal__input" style="color:#0f172a;background:#f8fafc;border-color:#cbd5e1" data-resume-field="headline" value="${escapeHtml(r.headline)}" placeholder="Role / Headline">
              <input class="modal__input" style="color:#0f172a;background:#f8fafc;border-color:#cbd5e1" data-resume-field="email" value="${escapeHtml(r.email)}" placeholder="Email">
              <input class="modal__input" style="color:#0f172a;background:#f8fafc;border-color:#cbd5e1" data-resume-field="location" value="${escapeHtml(r.location)}" placeholder="Location">
            </div>
            <h4 style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#6d28d9;margin:10px 0 6px">Professional Summary</h4>
            <textarea class="modal__input" rows="3" style="width:100%;color:#0f172a;background:#f8fafc;border-color:#cbd5e1" data-resume-field="summary">${escapeHtml(r.summary)}</textarea>
            <h4 style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#6d28d9;margin:14px 0 6px">Experience</h4>
            ${r.experience.map((exp) => `<div style="margin-bottom:8px;font-size:12px"><b>${escapeHtml(exp.role)}</b> · ${escapeHtml(exp.company)} <span style="opacity:.7">(${escapeHtml(exp.period)})</span><div>${escapeHtml(exp.detail)}</div></div>`).join('')}
            <h4 style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#6d28d9;margin:14px 0 6px">Skills</h4>
            <div>${r.skills.map((s) => `<span class="eco-kw-chip">${escapeHtml(s)}</span>`).join('')}</div>
          </div>

          <div class="eco-light-card">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <h4 style="margin:0">ATS Score</h4>
              <span class="eco-status-pill eco-status-pill--done">${score >= 85 ? 'Excellent' : 'Good'}</span>
            </div>
            <div style="display:flex;justify-content:center;margin:12px 0">${svgRadialRing(score, '#6d28d9', 'ATS Score', 94)}</div>
            <div style="display:grid;gap:9px;font-size:12px;margin-bottom:14px">
              ${[
                ['Content Quality', bd.contentQuality, '#10b981'],
                ['ATS Keywords', bd.atsKeywords, '#06b6d4'],
                ['Format', bd.format, '#7c3aed'],
                ['Relevance', bd.relevance, '#f59e0b'],
              ].map(([lbl, val, col]) => `<div><div style="display:flex;justify-content:space-between;margin-bottom:3px"><span>${lbl}</span><b>${val}%</b></div><div class="eco-score-bar"><i style="width:${val}%;background:${col}"></i></div></div>`).join('')}
            </div>
            <h4 style="font-size:12px;margin-bottom:6px">Recommended Keywords (click to add)</h4>
            <div style="margin-bottom:14px">${keywords.map((kw) => `<button type="button" class="eco-kw-chip" data-add-kw="${escapeHtml(kw)}">+ ${escapeHtml(kw)}</button>`).join('')}</div>
            <h4 style="font-size:12px;margin-bottom:6px">Choose Template</h4>
            <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px">
              ${['modern', 'editorial', 'obsidian'].map((tpl) => `<button type="button" class="eco-pill-link" style="color:#0f172a;border-color:${resumeTemplate === tpl ? '#7c3aed' : '#cbd5e1'};background:${resumeTemplate === tpl ? '#f5f3ff' : '#fff'}" data-tpl="${tpl}">${tpl}</button>`).join('')}
            </div>
          </div>
        </div>
      </div>`;
  }

  function renderTransparencyTab() {
    const projects = ecoData?.projects || [];
    return `
      ${renderTransparencyAnalyticsHtml(ecoData)}
      <div class="eco-card" style="margin-top:16px">
        <div class="eco-card-head">
          <div><h3>AI Autonomous Project Manager & Milestone Planner</h3><small style="color:#a99ec9">Generate structured milestones & risk alerts, or update live % on /projects.</small></div>
          <button type="button" class="eco-btn-violet" data-run-roadmap>✨ Generate AI Roadmap</button>
        </div>
        ${roadmapResult ? `
          <div style="display:grid;gap:8px;margin-top:10px">
            ${(roadmapResult.milestones || []).map((m) => `<div style="display:flex;justify-content:space-between;padding:10px;border-radius:10px;background:rgba(255,255,255,0.04)"><b>${escapeHtml(m.title)}</b><span>${m.weightPercent}% weight · ${m.days}d</span></div>`).join('')}
            <small style="color:#fcd34d">Next action: ${escapeHtml(roadmapResult.nextAction || '')}</small>
          </div>` : ''}
        <div style="margin-top:14px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
          <span style="color:#b7acd6;font-size:12px">${projects.length} active/tracked project(s) synced with your Client/Freelancer workspace.</span>
          <a href="/projects" class="eco-btn-violet">Update Live Milestone % in Projects →</a>
        </div>
      </div>`;
  }

  function render() {
    const initials = (ecoData?.profile?.name || account.name || 'V').slice(0, 2).toUpperCase();
    app.innerHTML = `
      <div class="eco-shell">
        <div class="eco-frame">
          <aside class="eco-sidebar">
            <div class="eco-brand">
              <span class="eco-brand-mark">V</span>
              <div class="eco-brand-copy"><b>Vibora</b><small>Independent work, protected.</small></div>
            </div>
            <nav class="eco-nav" aria-label="Ecosystem Navigation">
              <button type="button" class="${activeTab === 'os' ? 'is-active' : ''}" data-tab="os">🏠 Dashboard</button>
              <button type="button" class="${activeTab === 'transparency' ? 'is-active' : ''}" data-tab="transparency">📊 Progress & %</button>
              <button type="button" class="${activeTab === 'retention' ? 'is-active' : ''}" data-tab="retention">📈 Retention & NRR</button>
              <button type="button" class="${activeTab === 'resume' ? 'is-active' : ''}" data-tab="resume">✨ AI Resume Studio</button>
              <button type="button" data-go="/projects">📁 My Projects <span class="eco-nav-badge">${ecoData?.kpis?.activeProjects ?? 0}</span></button>
              <button type="button" data-go="/marketplace">🔍 Find Work</button>
              <button type="button" data-go="/ai-tools">🤖 AI Toolkit</button>
            </nav>
            <div class="eco-pro-card">
              <b>Vibora AI Ecosystem</b>
              <p>7 integrated systems for escrow, milestone transparency, and retention growth.</p>
              <a class="eco-btn-violet" href="/projects" style="width:100%">Open Workspace →</a>
            </div>
          </aside>

          <div class="eco-main">
            <header class="eco-topbar">
              <label class="eco-search">
                <span aria-hidden="true">🔍</span>
                <input type="search" placeholder="Search projects, milestones, skills…" data-eco-search>
              </label>
              <div class="eco-top-actions">
                <a class="eco-pill-link" href="/projects">Projects</a>
                <a class="eco-pill-link" href="/">Home</a>
                <button type="button" class="eco-pill-link" data-eco-signout style="cursor:pointer">Sign out</button>
                <div class="eco-user-chip">
                  <span class="eco-avatar">${escapeHtml(initials)}</span>
                  <div><b>${escapeHtml(ecoData?.profile?.name || account.name)}</b><small>${escapeHtml(account.role)} · verified</small></div>
                </div>
              </div>
            </header>

            <main class="eco-content">
              ${aiStatus ? `<div style="margin-bottom:12px;padding:10px 14px;border-radius:10px;background:rgba(124,58,237,0.18);border:1px solid rgba(167,139,250,0.3);font-size:12px">${escapeHtml(aiStatus)}</div>` : ''}
              ${activeTab === 'os' ? renderOsTab() : activeTab === 'retention' ? renderRetentionTab() : activeTab === 'resume' ? renderResumeTab() : renderTransparencyTab()}
            </main>
          </div>
        </div>
      </div>`;

    app.querySelectorAll('[data-tab]').forEach((btn) => btn.addEventListener('click', () => {
      activeTab = btn.dataset.tab;
      aiStatus = '';
      render();
    }));
    app.querySelectorAll('[data-switch-tab]').forEach((btn) => btn.addEventListener('click', () => {
      activeTab = btn.dataset.switchTab;
      render();
    }));
    app.querySelectorAll('[data-go]').forEach((btn) => btn.addEventListener('click', () => navigateTo(btn.dataset.go)));
    app.querySelector('[data-eco-signout]')?.addEventListener('click', () => fastSignOut('/login'));
    app.querySelectorAll('[data-tf]').forEach((btn) => btn.addEventListener('click', () => {
      timeframe = btn.dataset.tf;
      render();
    }));
    app.querySelectorAll('[data-tpl]').forEach((btn) => btn.addEventListener('click', () => {
      resumeTemplate = btn.dataset.tpl;
      render();
    }));
    app.querySelectorAll('[data-resume-field]').forEach((el) => el.addEventListener('input', () => {
      state.resume[el.dataset.resumeField] = el.value;
    }));
    app.querySelectorAll('[data-add-kw]').forEach((btn) => btn.addEventListener('click', () => {
      const kw = btn.dataset.addKw;
      if (kw && !state.resume.skills.includes(kw)) {
        state.resume.skills.push(kw);
        render();
      }
    }));
    app.querySelector('[data-run-retention]')?.addEventListener('click', async () => {
      aiStatus = 'Running AI Retention & NRR analysis…';
      render();
      try {
        retentionResult = await callAi({
          action: 'retention',
          activeClients: ecoData?.kpis?.clientCount || 1,
          completedProjects: ecoData?.kpis?.completedProjects || 1,
          monthlyRevenue: ecoData?.kpis?.totalEarningsInr || 35000,
        });
        aiStatus = 'AI Retention & Upsell forecast updated.';
      } catch (e) { aiStatus = e.message; }
      render();
    });
    app.querySelector('[data-run-ats]')?.addEventListener('click', async () => {
      aiStatus = 'Scoring resume against ATS benchmarks…';
      render();
      try {
        const text = `${state.resume.fullName}\n${state.resume.headline}\n${state.resume.summary}\nSkills: ${state.resume.skills.join(', ')}`;
        atsResult = await callAi({ action: 'ats_optimize', resumeText: text, targetRole: state.resume.headline });
        aiStatus = `ATS Score updated: ${atsResult.atsScore}/100.`;
      } catch (e) { aiStatus = e.message; }
      render();
    });
    app.querySelector('[data-save-resume]')?.addEventListener('click', async () => {
      const token = await getToken();
      if (!token) return;
      aiStatus = 'Saving resume to your Vibora profile…';
      render();
      try {
        const resp = await fetch('/api/ecosystem', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            action: 'save_resume',
            ...state.resume,
            templateId: resumeTemplate,
            atsScore: atsResult?.atsScore || 92,
            scoreBreakdown: atsResult?.breakdown || {},
            recommendedKeywords: atsResult?.recommendedKeywords || [],
          }),
        });
        const j = await resp.json().catch(() => ({}));
        aiStatus = resp.ok ? 'Resume saved to Vibora!' : (j.error || 'Could not save resume.');
      } catch { aiStatus = 'Could not save resume.'; }
      render();
    });
    app.querySelector('[data-print-resume]')?.addEventListener('click', () => window.print());
    app.querySelector('[data-run-roadmap]')?.addEventListener('click', async () => {
      aiStatus = 'Generating AI milestone roadmap…';
      render();
      try {
        const firstProj = ecoData?.projects?.[0];
        roadmapResult = await callAi({
          action: 'roadmap',
          brief: firstProj?.title ? `${firstProj.title} (${firstProj.category})` : 'Full-stack web platform with milestone escrow and analytics',
          category: firstProj?.category || 'Development',
        });
        aiStatus = 'AI Project Manager roadmap ready.';
      } catch (e) { aiStatus = e.message; }
      render();
    });
  }

  render();
  await loadEcosystem();
}
