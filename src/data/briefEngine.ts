export type FieldStatus = 'EVIDENCED' | 'ASSUMED' | 'MISSING';

export interface BriefField {
  name: string;
  value: string;
  status: FieldStatus;
  quote?: string | null;
  position?: [number, number] | null;
}

export interface AmbiguityItem {
  text: string;
  why: string;
  options: string[];
  position?: [number, number];
}

export interface DeliverableItem {
  id: string;
  label: string;
  estimate: string;
  checked: boolean;
}

export interface BriefAnalysis {
  score: number;
  fields: BriefField[];
  questions: string[];
  ambiguities: AmbiguityItem[];
  deliverables: DeliverableItem[];
  effortRange: string;
  agreedClause: string;
}

export interface ScopeResult {
  classification: 'SCOPE_CHANGE' | 'CLARIFICATION' | 'IN_SCOPE';
  headline: string;
  relatedClause: string;
  draft: string;
  effortRange: string | null;
}

export interface ScenarioPreset {
  id: string;
  label: string;
  tag: string;
  text: string;
  defaultScopeAsk: string;
  analysis: BriefAnalysis;
  phonePrompt: {
    question: string;
    step: string;
    choices: string[];
    clarifiedLabel: string;
  };
}

export const CLINIC_SAMPLE = `[10:03] Priya: Need a website for our clinic, something modern like that Apple site.
[10:04] Dev: What pages should it include?
[10:05] Priya: Home, about us, doctors, and patients should be able to book appointments.
[10:06] Priya: Need it fast, maybe before our opening next month.
[10:07] Dev: Do you have brand assets and copy ready?
[10:08] Priya: Logo is ready. Content we can figure out later.
[10:09] Priya: Also should work great on mobile. Budget kam hai so keep it simple.
[10:10] Dev: For appointments, should patients pay online or just request a slot?
[10:11] Priya: Just request for now. We will call them back.
[10:12] Priya: Please add our location and clinic timings too.`;

export const BAKERY_SAMPLE = `[14:12] Kabir: Hey! We want an app like Swiggy but just for our artisan bakery.
[14:13] Dev: Are you looking for iOS, Android, or mobile web ordering?
[14:14] Kabir: Something clean and super fast on phones.
[14:15] Kabir: Customers should browse pastries, customize cakes, and pay via UPI.
[14:16] Dev: Who handles delivery and live rider tracking?
[14:18] Kabir: Maybe our own riders later, or Dunzo. Budget thoda tight hai right now.
[14:19] Kabir: Can we launch before Diwali weekend?`;

export const SAAS_SAMPLE = `[09:41] Elena: Need a B2B analytics dashboard that really pops for our enterprise pitch.
[09:42] Dev: Which data sources and user roles should be supported at launch?
[09:44] Elena: CSV upload plus Stripe metrics. Multi-team permissions maybe in phase 2.
[09:45] Elena: Make it look premium like Linear + Apple. Need a working demo ASAP.
[09:47] Dev: What is the target budget and who owns the branding/copy?
[09:48] Elena: Branding is half done. Let's keep it affordable for v1.`;

export const SCENARIO_PRESETS: ScenarioPreset[] = [
  {
    id: 'clinic',
    label: 'Clinic Site (Hinglish)',
    tag: 'Seeded Demo',
    text: CLINIC_SAMPLE,
    defaultScopeAsk: 'Also add a patient login portal and online payment gateway.',
    phonePrompt: {
      question: 'When should the clinic website be ready?',
      step: 'QUICK QUESTION 02 / 05',
      choices: ['Before our opening next month', 'Within 2 weeks (rush)', 'Exact date TBD — confirm Friday'],
      clarifiedLabel: 'Launch deadline clarified',
    },
    analysis: {
      score: 31,
      fields: [
        { name: 'Project', value: 'Website for a clinic', status: 'EVIDENCED', quote: 'Need a website for our clinic' },
        { name: 'Visual direction', value: 'Modern; reference: Apple website', status: 'EVIDENCED', quote: 'something modern like that Apple site' },
        { name: 'Pages', value: 'Home, about, doctors', status: 'EVIDENCED', quote: 'Home, about us, doctors' },
        { name: 'Appointment flow', value: 'Request appointment; clinic calls back', status: 'EVIDENCED', quote: 'Just request for now. We will call them back.' },
        { name: 'Deadline', value: 'Before opening next month', status: 'ASSUMED', quote: 'maybe before our opening next month' },
        { name: 'Budget', value: 'Amount not specified', status: 'MISSING', quote: null },
        { name: 'Content', value: 'Copy not ready; timing to confirm', status: 'ASSUMED', quote: 'Content we can figure out later' },
        { name: 'Location & hours', value: 'Required; exact details missing', status: 'MISSING', quote: null },
      ],
      questions: [
        'What is the exact launch date and opening date?',
        'What budget range should the project fit?',
        'Who will provide page copy, and by when?',
        'What are the clinic address and opening hours?',
        'Should appointment requests include a preferred doctor?',
      ],
      ambiguities: [
        {
          text: 'modern like that Apple site',
          why: '“Modern” is subjective; the visual reference does not define layout, motion, or photography budget.',
          options: ['Minimal typography and whitespace', 'Apple-like product storytelling', 'Bright, editorial clinic aesthetic'],
        },
        {
          text: 'Need it fast',
          why: 'No concrete calendar date is agreed.',
          options: ['Before the clinic opens', 'Within 2 weeks', 'Within 4 weeks'],
        },
        {
          text: 'Budget kam hai',
          why: 'Relative budget cannot lock feature scope.',
          options: ['Under ₹25,000', '₹25,000–₹50,000', '₹50,000+'],
        },
      ],
      deliverables: [
        { id: 'd1', label: 'Responsive clinic website (Home, About, Doctors)', estimate: '4–6d', checked: true },
        { id: 'd2', label: 'Appointment request form + confirmation', estimate: '2–3d', checked: true },
        { id: 'd3', label: 'Clinic location and hours section', estimate: '1d', checked: false },
        { id: 'd4', label: 'Visual design system and responsive states', estimate: '2–3d', checked: false },
        { id: 'd5', label: 'Content handoff / copywriting (scope TBD)', estimate: '1–2d', checked: false },
      ],
      effortRange: '8–14 working days',
      agreedClause: 'Appointment requests only; clinic will call patients back.',
    },
  },
  {
    id: 'bakery',
    label: 'Bakery ("Like Swiggy")',
    tag: 'Scope Trap',
    text: BAKERY_SAMPLE,
    defaultScopeAsk: 'Can we also add live GPS rider tracking and multi-branch inventory?',
    phonePrompt: {
      question: 'How should delivery work for v1 launch?',
      step: 'QUICK QUESTION 01 / 04',
      choices: ['Store pickup + phone dispatch only', 'Third-party courier integration', 'Custom rider app (Phase 2)'],
      clarifiedLabel: 'Fulfillment model locked',
    },
    analysis: {
      score: 44,
      fields: [
        { name: 'Project', value: 'Bakery ordering web/mobile app', status: 'EVIDENCED', quote: 'an app like Swiggy but just for our artisan bakery' },
        { name: 'Catalog & cart', value: 'Pastries + custom cake builder', status: 'EVIDENCED', quote: 'browse pastries, customize cakes' },
        { name: 'Payments', value: 'UPI checkout at launch', status: 'EVIDENCED', quote: 'pay via UPI' },
        { name: 'Platform target', value: 'Mobile web vs native iOS/Android', status: 'ASSUMED', quote: 'super fast on phones' },
        { name: 'Delivery logistics', value: 'Own riders vs Dunzo undecided', status: 'ASSUMED', quote: 'Maybe our own riders later, or Dunzo' },
        { name: 'Budget', value: 'Tight budget; numeric cap missing', status: 'MISSING', quote: null },
      ],
      questions: [
        'Is v1 a mobile-first web app (PWA) or native iOS/Android?',
        'Should v1 support store pickup only, or live delivery dispatch?',
        'What exact date is the Diwali launch freeze?',
        'Which UPI payment gateway (Razorpay / Cashfree) is preferred?',
      ],
      ambiguities: [
        {
          text: 'app like Swiggy',
          why: 'Marketplace references imply rider apps, live maps, and payouts unless explicitly scoped to single-store ordering.',
          options: ['Single-store PWA menu + cart', 'Storefront + Dunzo webhook', 'Full native rider + customer apps'],
        },
        {
          text: 'Budget thoda tight hai',
          why: 'Live delivery & custom cake builders vary 4× in effort.',
          options: ['₹40,000–₹75,000 (PWA)', '₹75,000–₹1.5L', 'Phase 1 pickup MVP first'],
        },
      ],
      deliverables: [
        { id: 'b1', label: 'Mobile-first storefront & pastry catalog', estimate: '4–5d', checked: true },
        { id: 'b2', label: 'Custom cake options & UPI checkout', estimate: '3–4d', checked: true },
        { id: 'b3', label: 'Order status notifications (WhatsApp/SMS)', estimate: '2d', checked: false },
        { id: 'b4', label: 'Rider dispatch & live tracking (Phase 2?)', estimate: '6–10d', checked: false },
      ],
      effortRange: '9–15 working days (v1 PWA)',
      agreedClause: 'Single-store mobile ordering with UPI checkout; rider tracking deferred.',
    },
  },
  {
    id: 'saas',
    label: 'SaaS Pitch ("Make it pop")',
    tag: 'B2B Demo',
    text: SAAS_SAMPLE,
    defaultScopeAsk: 'Add SOC2 audit logs and role-based SSO before the investor demo.',
    phonePrompt: {
      question: 'Which launch goal matters most for v1?',
      step: 'QUICK QUESTION 01 / 04',
      choices: ['Interactive investor demo (seeded data)', 'Live Stripe + CSV ingestion MVP', 'Full multi-tenant production app'],
      clarifiedLabel: 'v1 milestone confirmed',
    },
    analysis: {
      score: 48,
      fields: [
        { name: 'Project', value: 'B2B analytics dashboard for pitch', status: 'EVIDENCED', quote: 'B2B analytics dashboard that really pops' },
        { name: 'Data sources', value: 'CSV upload + Stripe metrics', status: 'EVIDENCED', quote: 'CSV upload plus Stripe metrics' },
        { name: 'Visual benchmark', value: 'Linear + Apple polish', status: 'ASSUMED', quote: 'look premium like Linear + Apple' },
        { name: 'Permissions', value: 'Multi-team roles deferred?', status: 'ASSUMED', quote: 'Multi-team permissions maybe in phase 2' },
        { name: 'Deadline', value: 'ASAP — no exact pitch date', status: 'MISSING', quote: null },
        { name: 'Budget', value: 'Affordable v1; range unspecified', status: 'MISSING', quote: null },
      ],
      questions: [
        'What is the exact investor pitch date?',
        'Can v1 use single-workspace auth while multi-team RBAC waits for Phase 2?',
        'What budget band fits v1?',
        'Who is completing the remaining 50% of brand assets?',
      ],
      ambiguities: [
        {
          text: 'really pops / Linear + Apple',
          why: 'High-craft motion and custom charts require dedicated UI engineering time.',
          options: ['Clean bento KPI cards + smooth motion', 'Interactive 3D hero + custom charts', 'Standard component kit first'],
        },
        {
          text: 'Need a working demo ASAP',
          why: 'Unclear whether live backend ingestion or interactive pitch prototype is needed.',
          options: ['1-week interactive pitch prototype', '3-week live Stripe + CSV MVP', 'Confirm exact pitch date'],
        },
      ],
      deliverables: [
        { id: 's1', label: 'Analytics KPI overview & bento charts', estimate: '4d', checked: true },
        { id: 's2', label: 'CSV parser & Stripe revenue sync', estimate: '3–4d', checked: true },
        { id: 's3', label: 'Single-tenant auth & onboarding', estimate: '2d', checked: false },
        { id: 's4', label: 'Multi-team RBAC permissions', estimate: '4–6d', checked: false },
      ],
      effortRange: '9–14 working days',
      agreedClause: 'Single-workspace v1 analytics with CSV + Stripe; multi-team RBAC in Phase 2.',
    },
  },
];

const AMB_RULES: Array<[RegExp, string, string[]]> = [
  [/\b(modern|clean|premium|like that Apple site|make it pop|pops|Linear)\b/i, 'Visual direction is subjective without layout and motion benchmarks.', ['Minimal typography and whitespace', 'Apple-like product storytelling', 'Bright editorial polish']],
  [/\b(fast|ASAP|jaldi|soon|Diwali)\b/i, 'Delivery urgency is mentioned without a locked calendar date.', ['Within 2 weeks', 'Before target event/opening', 'Within 4 weeks']],
  [/\b(budget kam|tight budget|thoda tight|affordable|cheap)\b/i, 'Relative budget phrasing cannot determine feature scope.', ['Under ₹35,000', '₹35,000–₹75,000', '₹75,000+']],
  [/\b(simple|easy|user friendly|later|maybe)\b/i, 'Deferred or simplified flows need an explicit v1 boundary.', ['v1 essential flow only', 'Guided multi-step flow', 'Defer to Phase 2']],
];

export function extractBriefOffline(text: string): BriefAnalysis {
  const trimmed = text.trim();
  const matchedPreset = SCENARIO_PRESETS.find((p) => p.text.trim() === trimmed);
  if (matchedPreset) {
    return matchedPreset.analysis;
  }

  const clean = text.slice(0, 15000);
  const fields: BriefField[] = [];

  const add = (name: string, pattern: RegExp, value: string, assumed = false) => {
    const m = clean.match(pattern);
    if (m && m[0]) {
      fields.push({
        name,
        value,
        status: assumed ? 'ASSUMED' : 'EVIDENCED',
        quote: m[0].trim().slice(0, 90),
      });
    } else {
      fields.push({
        name,
        value: 'Not specified in transcript',
        status: 'MISSING',
        quote: null,
      });
    }
  };

  add('Project', /(?:website|site|app|dashboard|store|platform|portal)\s+(?:for|about|like)\s+[^,.\n]+/i, 'Core product scope identified');
  add('Visual direction', /(?:modern|clean|premium|like[^.\n]*Apple|make it pop|minimal)[^,.\n]*/i, 'Visual benchmark needs sign-off', true);
  add('Pages / features', /(?:home|about us|doctors|booking|appointment|checkout|dashboard|upload|catalog|payment|login)[^\n.]*/i, 'Primary screens & features noted');
  add('User flow', /(?:just request[^.]*|book appointments?[^.]*|pay via[^.]*|upload[^.]*|browse[^.]*)[^.\n]*/i, 'Core interaction flow extracted');
  add('Deadline', /(?:before[^.\n]*(?:opening|launch|date|diwali)[^.\n]*|by\s+\w+\s+\d{1,2}|asap|next month|fast)/i, 'Target timeline needs exact date', true);
  add('Budget', /(?:₹\s?[\d,]+|\$\s?[\d,]+|inr\s?[\d,]+|budget[^.\n]*|affordable)/i, 'Budget band needs numeric range', true);
  add('Content / assets', /(?:logo|content|copy|brand assets|branding)[^.\n]*/i, 'Asset ownership needs confirmation', true);
  add('Location / integrations', /(?:location|address|timings|stripe|upi|dunzo|csv|whatsapp)[^.\n]*/i, 'External details or integrations', true);

  const ambiguities: AmbiguityItem[] = [];
  for (const [pat, why, options] of AMB_RULES) {
    const m = clean.match(pat);
    if (m && m[0]) {
      ambiguities.push({ text: m[0], why, options });
    }
  }

  const missingCount = fields.filter((f) => f.status === 'MISSING').length;
  const assumedCount = fields.filter((f) => f.status === 'ASSUMED').length;
  const score = Math.max(
    12,
    Math.min(100, Math.round(100 - 5 * missingCount - 3 * assumedCount - 3 * ambiguities.length))
  );

  const dynamicQuestions = [
    ...fields
      .filter((f) => f.status !== 'EVIDENCED')
      .map((f) => `Can you confirm the exact details for ${f.name.toLowerCase()}?`),
    'Who holds final sign-off for v1 launch deliverables?',
  ].slice(0, 5);

  return {
    score,
    fields,
    questions: dynamicQuestions,
    ambiguities:
      ambiguities.length > 0
        ? ambiguities
        : [
            {
              text: 'Unstated edge cases',
              why: 'No major buzzwords flagged, but edge states (empty, error, mobile) should be confirmed.',
              options: ['Standard responsive states', 'Custom motion + empty states', 'Desktop-first v1'],
            },
          ],
    deliverables: [
      { id: 'c1', label: 'Core responsive UI & primary user flow', estimate: '4–6d', checked: true },
      { id: 'c2', label: 'Form / data intake & confirmation state', estimate: '2–3d', checked: true },
      { id: 'c3', label: 'Design tokens & mobile polish', estimate: '2d', checked: false },
      { id: 'c4', label: 'Content & asset integration', estimate: '1–2d', checked: false },
    ],
    effortRange: '9–13 working days',
    agreedClause: 'Core v1 flow only; extra integrations require updated estimate.',
  };
}

export function checkScopeOffline(message: string, agreedClause: string): ScopeResult {
  const lower = message.toLowerCase();
  const isScopeChange = [
    'login',
    'payment',
    'checkout',
    'subscription',
    'user account',
    'dashboard',
    'gps',
    'tracking',
    'soc2',
    'sso',
    'multi-branch',
    'multi-language',
    'portal',
  ].some((k) => lower.includes(k));

  if (isScopeChange) {
    return {
      classification: 'SCOPE_CHANGE',
      headline: 'New deliverable detected outside signed v1 scope.',
      relatedClause: agreedClause,
      draft:
        'Happy to include this! Adding authentication, payments, or new modules adds an estimated 5–8 working days. I will send an updated milestone estimate for your approval before we start.',
      effortRange: '5–8 working days',
    };
  }

  const isClarification = ['maybe', 'could', 'perhaps', 'might', 'color', 'font', 'later'].some((k) =>
    lower.includes(k)
  );

  if (isClarification) {
    return {
      classification: 'CLARIFICATION',
      headline: 'Looks like a minor refinement or open preference.',
      relatedClause: agreedClause,
      draft:
        'Thanks for flagging this! It fits close to our agreed visual polish window — let us lock the exact choice in the v1.1 checklist before development wraps.',
      effortRange: '0.5–1 working day',
    };
  }

  return {
    classification: 'IN_SCOPE',
    headline: 'Aligns cleanly with the agreed brief boundaries.',
    relatedClause: agreedClause,
    draft:
      'Great — this fits inside our signed v1 brief. We will include it in the current sprint without altering the timeline.',
    effortRange: 'Included in v1',
  };
}

export function computeQuickHash(input: string): string {
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(12, '0');
}
