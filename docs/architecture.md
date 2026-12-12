# Vibora architecture

## Current application

The deployed application is a Vite single-page app written in JavaScript and SCSS. Vercel serves the built `dist` assets and runs 11 serverless function entrypoints under `api/`; shared handler logic lives under `backend/api/` so it is not deployed as a separate function. Rewrites preserve the existing `/api/public-config`, `/api/analytics`, `/api/payment-order`, and `/api/payment-verify` URLs while dispatching through two consolidated handlers. Supabase Auth is the identity provider; Supabase Postgres is the source of truth for account profiles and marketplace records. The browser uses only a publishable Supabase key and user session. Service-role credentials remain on Vercel server functions.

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
- WhatsApp is opt-in for both sides. `/api/freelancers` never returns phone numbers. `/api/freelancer-contact` returns a freelancer's number only to the confirmed client who owns the project after selecting that freelancer's proposal; it rechecks ownership, selection state, freelancer approval, and contact consent on the server for every request. `/api/project-contact` returns a client's number only to a confirmed, approved freelancer invited to or working on that client's project. Neither endpoint includes email or other private profile data.
- Freelancers can opt in to share a WhatsApp number. Clients can browse profiles without contact details and only receive the freelancer's number after selecting their proposal. A client starts the prefilled WhatsApp conversation themselves; Vibora does not send automatic messages.

## Phase 1 data model

`profiles` is defined in `supabase/schema.sql`. Existing private freelancer workspace tables are defined in `supabase/freelancer-workspace.sql`. `supabase/marketplace.sql` adds:

- `projects`: client owner, short brief, category, budget range, currency, optional target date, and workflow status.
- `proposals`: project/freelancer pair, cover note, offered amount, currency, delivery estimate, and status. A freelancer can submit only one proposal per project.
- `project_messages`: bounded plain-text messages available only to a project's client and selected freelancer. The table is added to Supabase Realtime when that publication is available.
- `project_reviews`, `project_reports`, and `notifications` are added by `supabase/marketplace-operations.sql`. Reviews are one-per-member/project after completion; reports are private to the reporter and master admin; notification rows are private to their recipient.
- Security-definer helpers used by RLS to check approved freelancer and selected-project access without recursive policy lookups.
- `accept_vibora_proposal`: an atomic, owner-checked transaction that accepts one proposal, declines the other submitted proposals, and marks the project in progress.

`supabase/vibora-pay.sql` adds `freelancer_payout_preferences`, which contains only an optional UPI VPA. RLS permits the active freelancer to read, add, update, or remove only their own row. Bank-account numbers, UPI PINs, OTPs, and payment-provider credentials are deliberately not collected by the browser. The current value is a payout preference only; it does not trigger or prove settlement.

Indexes cover open-project ordering, client project history, proposal lists by project, and a freelancer's own proposal history. Amount and text limits are checked in both browser validation and database constraints. Database constraints are authoritative.

## API and trust boundaries

Project and proposal browser requests use Supabase PostgREST with the signed-in user's access token. RLS protects every row; the browser never supplies an admin credential. The acceptance action is a Postgres RPC because several related rows must change together. Public directory data is served by `/api/freelancers`, which uses a server-only secret and emits only confirmed, approved public profiles.

The `/api/ai` handler validates a strict action-specific input shape. Visitors can use only local recommendations and broad scope estimates; they cannot trigger model-provider calls. Signed-in requests are checked against the Supabase bearer session and `profiles.role`, and resume review, proposal drafting, and skill-gap analysis are limited to freelancer accounts. Recommendation candidates are fetched with a server-only key and filtered to email-confirmed, admin-approved profiles; only public profile fields are used, and model results can reference only IDs from that approved server list. Results are validated, bounded, and returned with `Cache-Control: no-store`; request text is not written to application logs or the Vibora database. Resume email addresses and phone numbers are redacted before an external model request.

`/activity` uses the current member's bearer session and RLS for notifications, completed-project reviews, and project reports. Database triggers notify project members when a proposal arrives or changes state, a chat message is sent, or the client completes a project. A project completion RPC verifies client ownership and current status. The master-only `/api/admin-reports` endpoint is the only path that lists report details or changes their status. A public ratings RPC returns only per-freelancer average and count; it does not expose reviewer identity or comment text.

Phase 3 payment wiring is locked to Razorpay Test Mode. `/api/payment-order` authenticates the confirmed client, reloads the project and accepted proposal from Postgres, and derives the amount from that trusted proposal. Client-supplied amounts are never used. `/api/payment-verify` validates the Checkout HMAC and then fetches the payment from Razorpay before recording a captured state. `/api/payment-webhook` reads the raw request bytes, verifies `X-Razorpay-Signature` with constant-time comparison, hashes the body, and applies `payment.captured` / `payment.failed` through a service-role-only SQL function. The provider event ID is unique, making delivery retries idempotent. The transaction table is readable only to its project participants and the server-side master-admin endpoint. All payment endpoints reject live keys. Test records do not represent revenue, escrow, or freelancer payouts. `freelancer_payout_preferences.upi_vpa` is private metadata and is not wired to a live disbursement API. Real UPI collection and freelancer bank settlement require provider-approved marketplace onboarding, KYC, live credentials, hosted account linking, and production webhook validation.

The AI adapter uses an OpenAI-compatible HTTPS endpoint configured with server-only `AI_API_KEY`, `AI_BASE_URL`, and `AI_MODEL`. It uses a fixed system instruction, bounded prompt/output sizes, a short timeout, and structured JSON output. On missing provider configuration or provider failure, it returns a visibly labeled local fallback. The INR estimate is an approximate planning range, never a quote. With `supabase/ai-usage-limits.sql` applied, Vercel enforces shared IP-minute and per-user daily limits using HMAC-hashed bucket keys; the database never stores raw IPs in its quota table. Local in-memory limits remain a second layer. If the provider key is configured but the quota RPC is unavailable, model-powered requests fail closed. Automatic WhatsApp delivery remains future work and requires a WhatsApp Business provider, credentials, any required approved templates, and recipient opt-in.

## Current implementation versus roadmap

| Capability | Current state |
|---|---|
| Public freelancer discovery | Existing public directory, approved profiles only |
| Role-based signup and login | Existing Supabase Auth flow for client/freelancer |
| Freelancer profile/portfolio | Existing private profile and public work controls |
| Client project posting | Added, backed by Postgres |
| Freelancer proposal submission | Added, limited to approved freelancers |
| Proposal review and selection | Added, atomic database function; does not move money |
| Project collaboration chat | Added for selected projects; row-level membership checks and Supabase Realtime |
| Client WhatsApp contact | Freelancer opt-in; only the client who selected that freelancer's proposal can request the contact number. The WhatsApp draft includes the project brief, proposal note, price, delivery time, and Vibora links. Automatic messages are not sent. |
| Freelancer-to-client WhatsApp | Client opts in when posting a brief; only approved freelancers can request that client's number for an open or active project. |
| AI assistant | Public local recommendations and estimates at `/ai-tools`; signed-in model responses when configured; freelancer-only resume, proposal, and skill-gap tools; durable hashed IP/user quotas when the migration is applied |
| Payments | Razorpay sandbox wiring and an idempotent test ledger; live collection, escrow, split settlement, and payouts are not enabled |
| Reviews and project reports | Implemented in `/activity`; report details are available to the master admin under Trust reports |
| Notifications | In-app and realtime database notifications for proposal, chat, and project-complete events; email delivery is not configured |
| Realtime updates, advanced search, report/help center | Future implementation |

## Phase 4: production readiness

The first Phase 4 hardening slice adds durable AI request quotas. Apply `supabase/ai-usage-limits.sql` in the production Supabase SQL Editor before enabling `AI_API_KEY`; without the quota RPC, model-powered requests return a setup error rather than running without a shared cap. Provider-backed email notifications, bounce handling/preferences, end-to-end sandbox payment exercises, and backup/restore drills remain next.

## Next architecture phases

1. Configure a trusted transactional email sender and test delivery, bounces, and user notification preferences.
2. Add provider spend alerts and integration tests with a mock AI server.
3. Configure test credentials and the payment webhook; exercise success, failure, duplicate delivery, and mismatch cases. Live payments, split settlement, escrow, and payouts require separate provider approval, legal/compliance review, and further implementation.
4. Migrate high-change frontend areas to TypeScript incrementally, add stronger end-to-end coverage, operational monitoring, and tested backup/restore procedures.
