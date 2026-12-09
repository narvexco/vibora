# Vibora

Vibora is a responsive early-access marketplace and freelancer workspace. It is opening with no sample accounts, fabricated reviews, projects, or earnings. The public directory only displays real freelancer profiles after email confirmation and master-admin approval.

## Run locally

Requires Node.js 22.12 or newer and pnpm 10.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open `http://localhost:5173`. Build the Vercel output with `pnpm build`; Vercel serves the generated `dist` directory and rewrites app routes such as `/admin` to the SPA entry point.

## Configure Supabase and Vercel

1. Create a Supabase project and run [`supabase/schema.sql`](supabase/schema.sql) in its SQL Editor. It creates an owner-only profile table with row-level security.
2. In Vercel, set browser-safe `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` for Production. The public key is expected to be the Supabase publishable/anon key.
3. Set server-only `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and `MASTER_ADMIN_EMAIL`. Never add the service-role key or owner email to a `VITE_` variable, GitHub, or the browser bundle.
4. Add `MONGODB_URI` and `MONGODB_DATABASE` only if you want aggregate sign-in/sign-up event counts. MongoDB is optional; without it the analytics API returns an empty activity set, while authentication and freelancer management continue to work.
5. In Supabase Auth, configure the production Site URL and allowed redirect URLs, enable email confirmation, set minimum password length to 12, and enable leaked-password protection if available on your plan. Configure SMTP for real signup and recovery email delivery. Master admin sign-in uses email and password only.
6. Add the same environment variables to the required Vercel environments and redeploy. Keep the service-role key server-only and rotate any credential that has been exposed.
7. To enable Google sign-in, create a Google OAuth web client in Google Cloud. Set its authorized redirect URI to `https://<project-ref>.supabase.co/auth/v1/callback` (use the callback shown in Supabase), and add your deployed site origin plus `http://localhost:5173` to authorized JavaScript origins. In Supabase Authentication → Sign In / Providers → Google, enable the provider and enter the Google client ID and client secret. In Supabase URL Configuration, allow `https://www.vibora.in/auth/callback`, `https://vibora-psi.vercel.app/auth/callback`, and `http://localhost:5173/auth/callback`. Keep the Google client secret in Supabase only, never in Vercel frontend variables or GitHub.

The sign-in screen starts Google OAuth and returns through `/auth/callback` when the Google provider is configured in Supabase. Workspace selection is limited to client or freelancer; the master-admin role is never offered through public signup or Google sign-in.

For local UI work, copy `.env.example` to `.env.local` and fill only the public `VITE_` values. Server-only credentials should stay in Vercel settings.

## Accounts and administration

- Clients and freelancers use the same sign-in/sign-up flow with role-specific workspaces.
- `/admin` is the only master-admin route. It requires the configured owner email and a server-assigned Supabase `app_metadata` role. New freelancers enter review and do not appear publicly until approved.
- The master directory supports viewing profiles, approving, pausing, freezing, removing, reactivating, changing plan metadata, and permanently deleting freelancer accounts. Destructive deletion requires confirmation.
- Master sessions use tab-scoped session state, lock on page hide/exit, and expire after 15 minutes idle or 8 hours absolute. The master admin can change their own password from the dashboard after re-authentication.
- Project activity, payouts, revenue, client ratings, and complaints are not connected to a production ledger yet. The admin UI says so and does not fabricate these records.

## Security and checks

Read [`SECURITY.md`](SECURITY.md) for the STRIDE threat model, implemented controls, limitations, and deployment hardening checklist. The GitHub Actions workflows run the security-policy tests, dependency audit, build, Semgrep, Gitleaks, and a scheduled/manual passive ZAP scan. Dependabot checks npm packages and GitHub Actions.

```sh
pnpm test:security
pnpm build
```

The app uses hosted Supabase Auth and browser-held bearer sessions, so this repository does not claim ASVS certification. In particular, password hashing, global rate limits, durable audit history, passkeys/recovery codes, and payment authorization require platform configuration or further backend work. Do not treat the app as a payment or escrow service.
