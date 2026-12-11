# Vibora architecture

## Current application

The deployed application is a Vite single-page app written in JavaScript and SCSS. Vercel serves the built `dist` assets and runs the `api/` serverless handlers. Supabase Auth is the identity provider; Supabase Postgres is the source of truth for account profiles and marketplace records. The browser uses only a publishable Supabase key and user session. Service-role credentials remain on Vercel server functions.

```text
Browser (Vite SPA)
  ├─ Supabase Auth / Postgres (publishable key + user's access token)
  ├─ /api/freelancers (server-only public-profile projection)
  └─ Vercel API handlers (admin, OAuth onboarding, analytics, AI assistant)
Supabase
  ├─ Auth: identity, email confirmation, sessions, protected app metadata
  ├─ Postgres: profiles, projects, proposals, private freelancer records
  └─ RLS: row ownership and approved-freelancer access
```

The initial Phase 1 implementation keeps this deployment working and adds typed-by-contract input validation, isolated project-page code, Postgres-backed client briefs, freelancer proposals, and protected proposal selection. It does not yet migrate the app to Next.js or TypeScript.

## Identity and access model

- Public roles are `client` and `freelancer`. The role saved to `profiles` at signup is read-only to the account owner.
- Admin access is assigned through protected Supabase `app_metadata`; public signup cannot request it.
- A freelancer can read open briefs and submit proposals only when their protected `vibora_account_status` is `Active`.
- Clients can read and edit only their own project records and can read proposals belonging to those projects.
- Freelancers can read only their own proposals, open briefs, and a project they were selected for.
- Profile preview and directory responses include only approved public profile fields. Email and private account data are excluded.

## Phase 1 data model

`profiles` is defined in `supabase/schema.sql`. Existing private freelancer workspace tables are defined in `supabase/freelancer-workspace.sql`. `supabase/marketplace.sql` adds:

- `projects`: client owner, short brief, category, budget range, currency, optional target date, and workflow status.
- `proposals`: project/freelancer pair, cover note, offered amount, currency, delivery estimate, and status. A freelancer can submit only one proposal per project.
- `project_messages`: bounded plain-text messages available only to a project's client and selected freelancer. The table is added to Supabase Realtime when that publication is available.
- Security-definer helpers used by RLS to check approved freelancer and selected-project access without recursive policy lookups.
- `accept_vibora_proposal`: an atomic, owner-checked transaction that accepts one proposal, declines the other submitted proposals, and marks the project in progress.

Indexes cover open-project ordering, client project history, proposal lists by project, and a freelancer's own proposal history. Amount and text limits are checked in both browser validation and database constraints. Database constraints are authoritative.

## API and trust boundaries

Project and proposal browser requests use Supabase PostgREST with the signed-in user's access token. RLS protects every row; the browser never supplies an admin credential. The acceptance action is a Postgres RPC because several related rows must change together. Public directory data is served by `/api/freelancers`, which uses a server-only secret and emits only confirmed, approved public profiles.

The `/api/ai` handler validates a strict action-specific input shape. Visitors can use only local recommendations and broad scope estimates; they cannot trigger model-provider calls. Signed-in requests are checked against the Supabase bearer session and `profiles.role`, and resume review, proposal drafting, and skill-gap analysis are limited to freelancer accounts. Recommendation candidates are fetched with a server-only key and filtered to email-confirmed, admin-approved profiles; only public profile fields are used, and model results can reference only IDs from that approved server list. Results are validated, bounded, and returned with `Cache-Control: no-store`; request text is not written to application logs or the Vibora database. Resume email addresses and phone numbers are redacted before an external model request.

The AI adapter uses an OpenAI-compatible HTTPS endpoint configured with server-only `AI_API_KEY`, `AI_BASE_URL`, and `AI_MODEL`. It uses a fixed system instruction, bounded prompt/output sizes, a short timeout, and structured JSON output. On missing configuration or provider failure, it returns a visibly labeled local fallback. The INR estimate is an approximate planning range, never a quote. The current per-instance request buckets are best-effort only: serverless instances do not share durable counters, so production-wide usage quotas still require a shared rate-limit store. `/api/payments/*` and a payment ledger remain future work.

## Current implementation versus roadmap

| Capability | Phase 1 state |
|---|---|
| Public freelancer discovery | Existing public directory, approved profiles only |
| Role-based signup and login | Existing Supabase Auth flow for client/freelancer |
| Freelancer profile/portfolio | Existing private profile and public work controls |
| Client project posting | Added, backed by Postgres |
| Freelancer proposal submission | Added, limited to approved freelancers |
| Proposal review and selection | Added, atomic database function; does not move money |
| Project collaboration chat | Added for selected projects; row-level membership checks and Supabase Realtime |
| AI assistant | Public local recommendations and estimates at `/ai-tools`; signed-in model responses when configured; freelancer-only resume, proposal, and skill-gap tools |
| Payments, payouts, escrow | Not connected; no payment is collected or held |
| Reviews, complaint workflow, email notifications | Existing UI concepts are not a complete production workflow |
| Realtime updates, advanced search, report/help center | Future implementation |

## Next architecture phases

1. Complete collaboration operations: email/in-app notifications, reviews, complaint handling, message pagination, and moderation tools.
2. Add durable cross-instance AI usage limits, provider spend alerts, and integration tests with a mock AI server.
3. Add a payment provider sandbox and idempotent verified webhook ledger; validate marketplace payment support for each region before launch.
4. Migrate high-change frontend areas to TypeScript incrementally, add stronger end-to-end coverage, operational monitoring, and tested backup/restore procedures.
