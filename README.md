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

1. Create a Supabase project and run [`supabase/schema.sql`](supabase/schema.sql) in its SQL Editor. It creates owner-only account profiles and the signup provisioning trigger.
2. In Vercel, set browser-safe `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_PUBLIC_APP_URL=https://vibora-psi.vercel.app` for Production. The public URL must be an origin only (no path or trailing slash). The build uses it to generate canonical tags, JSON-LD URLs, `robots.txt`, `sitemap.xml`, and `llms.txt`. The public key is expected to be the Supabase publishable/anon key.
3. Set server-only `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and `MASTER_ADMIN_EMAIL`. Never add the service-role key or owner email to a `VITE_` variable, GitHub, or the browser bundle.
4. Add `MONGODB_URI` and `MONGODB_DATABASE` only if you want aggregate sign-in/sign-up event counts. MongoDB is optional; without it the analytics API returns an empty activity set, while authentication and freelancer management continue to work.
5. In Supabase Auth → URL Configuration, set the Site URL to `https://vibora-psi.vercel.app` and allow `https://vibora-psi.vercel.app/auth/callback`, `https://vibora-psi.vercel.app/reset-password`, and `http://localhost:5173/auth/callback`. The app sends email-confirmation and password-reset links to the Vercel URL. `vibora.in` currently serves a different website; do not use it for Vibora auth until its DNS/domain assignment points to this Vercel project.
6. Keep email confirmation enabled and configure a custom SMTP provider in Supabase Authentication → SMTP Settings for public delivery. Supabase's built-in sender is restricted to project-team email addresses and has a low project-wide limit. Put the SMTP password/API key only in Supabase, never in Vercel frontend variables. See [`docs/EMAIL_SETUP.md`](docs/EMAIL_SETUP.md) for a Resend setup walkthrough. The confirmation callback provisions a private freelancer studio in Review status; the freelancer can complete their profile while waiting. Only after master-admin approval do private client, work, and charge records unlock.
7. Run [`supabase/freelancer-workspace.sql`](supabase/freelancer-workspace.sql) in Supabase SQL Editor to add owner-scoped freelancer client, work, and charge records. Freelancer workspace policies require the signed-in freelancer's ID and Active approval status. The master-admin service receives column-scoped access to work statuses and charge totals, not freelancer client notes. Charges are tracking records only; Vibora does not collect or transfer funds.
   Run [`supabase/freelancer-profile-photos.sql`](supabase/freelancer-profile-photos.sql) to create the public freelancer-avatar bucket with a 2 MB image limit and owner-scoped upload/delete policies. Freelancer profile edits save automatically; country calling codes come from the full international phone metadata package.
   Then run [`supabase/vibora-pay.sql`](supabase/vibora-pay.sql) to let signed-in clients and approved freelancers save or remove a private UPI ID preference from their workspace. Row Level Security limits each row to its owner and role. The client wallet is a payment-preference display, not stored cash or a bank connection. It does not collect money or initiate a payout; direct bank linking must happen in a payment provider's hosted KYC flow, never in a Vibora form.
8. Run [`supabase/marketplace.sql`](supabase/marketplace.sql) to enable client project posting, approved-freelancer proposals, private proposal review, and atomic proposal selection. Clients can create a brief at `/projects`; approved freelancers can find open work at the same route. Choosing a proposal marks the project in progress and declines other submitted proposals; it does not collect or hold payment. Then run [`supabase/marketplace-agreement.sql`](supabase/marketplace-agreement.sql) after `freelancer-workspace.sql`; it creates the freelancer's linked workspace record when a proposal is accepted and removes that derived record when its source project is deleted.
9. Run [`supabase/marketplace-operations.sql`](supabase/marketplace-operations.sql) to enable project closeout, participant reviews, private project reports, public rating aggregates, and in-app notifications. It also adds realtime notification inserts. Clients can complete an in-progress project from `/activity`; both members can then review one another.
   Then run [`supabase/marketplace-project-delete.sql`](supabase/marketplace-project-delete.sql) and [`supabase/project-delete-repair.sql`](supabase/project-delete-repair.sql) in Supabase SQL Editor. Pushing these files to GitHub does not apply the database migration. Client removal archives an inactive brief from the client/public board while preserving it for admin review. Master admins can permanently delete projects without payment history; projects tied to payment records are removed from live workspaces while the financial audit record remains. The database function performs this atomically and is callable only through `service_role` execution permission. Re-run both `marketplace-agreement.sql` and `project-delete-repair.sql` when applying the linked-work deletion update.
   If the master dashboard reports `client_projects_query (42501)` or `client_proposals_query (42501)`, or earnings/project totals show unavailable, run [`supabase/admin-marketplace-read.sql`](supabase/admin-marketplace-read.sql) in Supabase SQL Editor after `freelancer-workspace.sql`. It grants server-only project reads and only the required work/charge columns; browser roles receive none of these grants.
10. Add the same environment variables to the required Vercel environments and redeploy. Keep the service-role key server-only and rotate any credential that has been exposed.
11. To enable Google sign-in, create a Google OAuth web client in Google Cloud. Set its authorized redirect URI to `https://<project-ref>.supabase.co/auth/v1/callback` (use the callback shown in Supabase), and add `https://vibora-psi.vercel.app` plus `http://localhost:5173` to authorized JavaScript origins. In Supabase Authentication → Sign In / Providers → Google, enable the provider and enter the Google client ID and client secret. Keep the Google client secret in Supabase only, never in Vercel frontend variables or GitHub.
12. Optional: run [`supabase/ai-usage-limits.sql`](supabase/ai-usage-limits.sql) before adding server-only `AI_API_KEY` to Vercel Production and Preview. This enables durable hashed IP-minute and per-user daily quotas across serverless instances. `AI_BASE_URL` and `AI_MODEL` are optional; defaults are the OpenAI-compatible API URL and `gpt-4o-mini`. Never prefix these variables with `VITE_`. Without a provider key, the assistant remains usable with clearly labeled local guidance and keyword matches. Redeploy after changing environment variables.
13. Phase 3 sandbox payments: apply [`supabase/payments.sql`](supabase/payments.sql) after the marketplace migrations, then set server-only `RAZORPAY_MODE=test`, `RAZORPAY_KEY_ID` (`rzp_test_…`), `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` in Vercel. In Razorpay Test Mode, configure `/api/payment-webhook` for `payment.captured` and `payment.failed`. The app rejects live keys and only permits checkout for an accepted INR project. Redeploy after setting these values. To accept real client money and pay freelancers, first get the provider's marketplace/route product approved, complete business and freelancer KYC, then implement provider-hosted bank onboarding and live webhooks; Vibora currently does not support live settlement or escrow. If `payments.sql` is applied after the marketplace migrations, run `project-delete-repair.sql` again so the atomic deletion function accounts for the payment ledger.

## Public search and launch checklist

- The public pages intended for search are `/`, `/marketplace`, and `/ai-tools`; account, admin, and project-workspace routes are excluded from the sitemap. The build validates the sitemap and applies `VITE_PUBLIC_APP_URL` consistently across public SEO files.
- After the production deployment is Ready, add and verify the site in Google Search Console, then submit `sitemap.xml` (full URL: `https://vibora-psi.vercel.app/sitemap.xml` while using the Vercel domain). Google Search Console account access is required; deployment does not submit it automatically.
- Social link previews use `public/og-image.png` at 1200×630. The editable vector source is `public/og-image.svg`; regenerate the PNG on Windows with `powershell -ExecutionPolicy Bypass -File scripts/generate-og-image.ps1` after changing the design.
- To attach a custom domain, first assign it to this Vercel project and finish DNS/HTTPS verification. Then set Production `VITE_PUBLIC_APP_URL` to the new HTTPS origin and redeploy. The build regenerates all public SEO URLs. Also change Supabase Auth Site URL/allowed redirects and the Google OAuth authorized JavaScript origin; keep the Supabase callback URI configured as Google’s OAuth redirect.
- `vibora.in` is not currently the verified production domain for this project; it has previously served another site. Keep `https://vibora-psi.vercel.app` as canonical until the custom-domain assignment is confirmed.

Email confirmation and Google OAuth both return through `/auth/callback`; the callback creates or repairs the user's profile row, then opens the selected private workspace. Workspace selection is limited to client or freelancer; the master-admin role is never offered through public signup or Google sign-in.

For local UI work, copy `.env.example` to `.env.local` and fill only the public `VITE_` values. Server-only credentials should stay in Vercel settings.

## Project workflow

Clients and approved freelancers open `/projects` after signing in. Clients can publish a project brief with category, budget range, and optional target date, then review proposal notes, price, and delivery estimate. Posting a brief requires the client to provide a WhatsApp number and consent to share it with approved freelancers who can view that brief. Freelancers must add a WhatsApp number and consent to share it with clients before their profile appears in the directory. Their number is never included in public directory responses; only the owning client can retrieve it after selecting that freelancer’s proposal. That action opens a detailed, prefilled WhatsApp draft with the brief, proposal, price, timeline, project room, and freelancer profile. Approved freelancers can filter open briefs, submit one proposal per project, and see their application status. Selecting a proposal moves the project into invitation status; after the freelancer confirms, it moves into progress and unlocks a project-scoped realtime chat for those two accounts. Phase 3 adds Razorpay test checkout and a server-verified test ledger. Client and freelancer UPI IDs are private payment preferences only; they are not used to transfer funds. Vibora does not hold or transfer funds, provide escrow, or enable live payments. Transactional email is still disconnected.

Anyone can open `/ai-tools` to get local keyword-based freelancer suggestions from approved public profiles and a broad INR scope estimate. Sign-in unlocks model-generated help when `AI_API_KEY` is configured; freelancers also get resume feedback, proposal drafts, and skill-gap suggestions. Visitor requests always use local guidance and cannot trigger provider charges. These estimates are not quotes. Signed-in requests go through the Vercel server; resume email addresses and phone numbers are redacted before any model request. Vibora does not save submitted assistant text. Model requests require the Supabase-backed durable rate-limit migration plus a local per-instance limit.

Signed-in clients and freelancers can visit `/activity` for project notifications, project closeout, reviews, and private reports. Database triggers create in-app updates for new proposals, proposal decisions, project messages, and completion. Supabase Realtime refreshes notifications. Email delivery is not connected. After a client marks an in-progress project complete, both members may submit one review. The public directory receives only the rating average and count, not reviewer identity or review comments. Master admins can triage reports under **Trust reports** in `/admin`.

For implementation details, data ownership, and the roadmap, read [`docs/architecture.md`](docs/architecture.md).

### Two-sided proposal agreement

For the current project flow, apply [`supabase/marketplace-agreement.sql`](supabase/marketplace-agreement.sql) after `schema.sql`, `freelancer-workspace.sql`, `marketplace.sql`, and `marketplace-operations.sql`. A client's choice sends an invitation; work starts only after the freelancer confirms. Confirmation creates private client and project records in that freelancer's studio. Either side may decline before mutual acceptance. No automatic 24-hour charge is enabled. Razorpay test records are not revenue, do not transfer funds to freelancers, and are not escrow. The admin client directory shows client-declined proposal counts as a prompt for human review, not as proof of fraud. Automatic competing-proposal declines are excluded from that count.

## Accounts and administration

- Clients and freelancers use the same sign-in/sign-up flow with role-specific workspaces.
- `/admin` is the only master-admin route. It requires the configured owner email and a server-assigned Supabase `app_metadata` role. New freelancers enter review and do not appear publicly until approved.
- The master directory supports viewing profiles, approving, pausing, freezing, removing, reactivating, changing plan metadata, and permanently deleting freelancer accounts. Destructive deletion requires confirmation.
- Master sessions use tab-scoped session state, lock on page hide/exit, and expire after 15 minutes idle or 8 hours absolute. The master admin can change their own password from the dashboard after re-authentication.
- The admin transaction ledger reports sandbox-only payment events. Live revenue, payouts, and escrow are not enabled; it does not treat test transactions as earnings.

## Security and checks

Read [`SECURITY.md`](SECURITY.md) for the STRIDE threat model, implemented controls, limitations, and deployment hardening checklist. The GitHub Actions workflows run the security-policy tests, dependency audit, build, Semgrep, Gitleaks, and a scheduled/manual passive ZAP scan. Dependabot checks npm packages and GitHub Actions.

```sh
pnpm test:security
pnpm build
```

The app uses hosted Supabase Auth and browser-held bearer sessions, so this repository does not claim ASVS certification. In particular, password hashing, global rate limits, durable audit history, passkeys/recovery codes, and payment authorization require platform configuration or further backend work. Do not treat the app as a payment or escrow service.
