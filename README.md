# Vibora Workspace

Responsive marketplace and freelancer-management workspace prototype for Vibora Shield and Vibora Copilot.

## Run locally

Requires Node.js 20+.

```sh
pnpm install
pnpm dev
```

Open [http://localhost:5173](http://localhost:5173). Build the static UI with `pnpm build`.

## Vercel, Supabase, and MongoDB setup

1. Create a Supabase project and run [`supabase/schema.sql`](supabase/schema.sql) in its SQL Editor.
2. Set `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_MASTER_ADMIN_EMAIL` for the Vite build. Set the matching server variables `SUPABASE_URL` and `SUPABASE_ANON_KEY` for the Vercel Functions.
3. Add `MONGODB_URI` and `MONGODB_DATABASE` as server-only Vercel environment variables. The analytics function stores only successful sign-up/sign-in event counts, workspace role, and timestamp; it never stores email addresses or passwords.
4. Set server-only `MASTER_ADMIN_EMAIL` and `SUPABASE_SERVICE_ROLE_KEY` in Vercel. Use the legacy `service_role` key for the admin bootstrap function if your project returns `Invalid API key` with a new `sb_secret_` key. Never add this key to Vite variables, GitHub, or a public `.env` file.
5. Import `narvexco/vibora` into Vercel, use the repository root, `pnpm build`, and `dist`. Add the variables above in Vercel for Production and Preview. Set the Supabase Auth Site URL and allowed redirect URLs to the deployed Vercel domain.

For local setup, copy `.env.example` to `.env.local` and add only the two `VITE_` Supabase values. Server-only credentials belong in the Vercel project settings. Vercel’s Vite SPA rewrite is configured in [`vercel.json`](vercel.json).

## Master admin access

Open the deployed site at `/admin` (for example, `https://vibora-psi.vercel.app/admin`). When signed out, this route opens the master-admin sign-in form. Only the email in `MASTER_ADMIN_EMAIL` can be bootstrapped into `app_metadata.role = master_admin` after signing in; regular client and freelancer accounts cannot self-grant admin access. After changing the app or Vercel environment variables, wait for the new production deployment to finish before opening the route.

## Included in this prototype

- Responsive freelancer dashboard, lead inbox, project milestones, Shield overview, Copilot review, payment ledger, analytics, and rate-card settings.
- Lead actions draft accept, counter, follow-up, and decline responses. The freelancer must review all generated drafts.
- The project workspace demonstrates a funded milestone allowing work to start and an unfunded project staying locked.
- Client intake advances one question at a time and creates an editable demo requirement summary.
- Chat input flags likely contact details and direct-payment language with a safety reminder.
- Demo decisions and rate-card edits persist in this browser's local storage. Use **Reset demo workspace** in Settings to clear them.

## Product boundary

This repo contains a Vite front end and a separate legacy BriefReady FastAPI demo. Supabase Auth and row-level security cover account sign-in and private profile rows; MongoDB covers aggregate authentication events only. Project workspaces, freelancer directory records, and some admin controls still use sample data or browser-local state. No real payment is created, held, released, or refunded. The app is not yet connected to a licensed escrow/split-payment provider, Claude, or a production project ledger. The legacy `backend/` directory is not wired to these Vibora screens.

Supabase provides real email/password authentication once configured. User profiles are private under row-level security. MongoDB analytics is server-side and requires a Vercel Function environment. The freelancer directory, project workspace, admin account controls, and financial figures still contain sample data or browser-local prototype state; they are not a complete multi-user SaaS backend. Do not treat demo project values as live business records, and do not enable real payments until server-side authorization, payment-provider webhooks, idempotency, ledger constraints, audit events, dispute handling, and privacy controls have been implemented.
