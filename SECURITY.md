# Vibora security notes

This document describes the controls implemented in this repository and the deployment work still required. It is a practical threat model and hardening guide, not a claim that Vibora has been independently audited or fully conforms to OWASP ASVS.

## 1. Threat model

### Assets

- The single master administrator identity, password, and active session.
- Freelancer and client account identifiers, profile details, and account status.
- Service-role, Supabase, and MongoDB credentials.
- Admin operations: account approval, pause, freeze, removal, plan metadata, and permanent deletion.
- Test-mode project payment orders, provider event IDs, payment status, and the Razorpay sandbox credentials.
- Marketplace-visible freelancer profile fields and the integrity of analytics events.

### Roles and likely threat actors

- **Visitor:** can view the public site and the approved freelancer directory.
- **Client:** can access only the client workspace associated with their Supabase identity.
- **Freelancer:** can read and update their own profile; public discovery requires email confirmation and master-admin approval.
- **Master administrator:** one configured email plus a server-assigned `app_metadata.role`; password-only sign-in is used by product choice.
- Threat actors include an unauthenticated visitor, a normal account attempting privilege escalation, an attacker with stolen credentials, a malicious profile author, a compromised dependency, and someone with access to Vercel or Supabase project settings.

### Entry points and trust boundaries

- Entry points: `/`, `/login`, `/signup`, `/reset-password`, `/marketplace`, `/app`, `/admin`, `/api/payment-order`, `/api/payment-verify`, `/api/payment-webhook`, and other `/api/*` Vercel functions.
- Browser to Vercel static app and serverless functions.
- Browser to Supabase Auth and Postgres APIs.
- Vercel functions to Supabase Auth/Postgres using server-only credentials.
- Vercel analytics function to MongoDB.
- Freelancer-authored profile text to the public directory and administrator profile viewer.

### STRIDE threats and controls

| # | STRIDE area | Realistic threat | Current control and remaining exposure |
|---|---|---|---|
| 1 | Spoofing | Attacker signs in as the master administrator. | The account must authenticate with Supabase and match `MASTER_ADMIN_EMAIL`; server-side app metadata must be `master_admin`. The product intentionally uses password-only admin sign-in, so account takeover resistance depends on a strong unique password and protection of the owner mailbox. |
| 2 | Elevation of privilege | A client edits browser state or submits a forged role. | Admin rights are checked in serverless functions against Supabase Auth, the configured owner email, and protected app metadata. Client-supplied role fields are not accepted by account-management mutations. |
| 3 | Information disclosure / IDOR | A user requests another account’s profile or changes its status. | Freelancer mutation targets must be UUIDs that resolve to a `profiles` row with role `freelancer`; the operations require master authorization. The profile table’s RLS policies limit normal account access to the owner row. |
| 4 | Tampering / injection | An attacker adds role, status, or arbitrary metadata fields to an admin request. | Mutations accept only a small field allowlist, known action names, known plan values, and JSON bodies capped at 4 KiB. User text is rendered as text or HTML-escaped. There is no raw SQL built from request data. |
| 5 | Cross-site request forgery | A third-party page causes an admin mutation. | Admin functions use explicit bearer tokens, not ambient cookie authentication; cookie-only requests are rejected. The site does not enable credentialed cross-origin API access. |
| 6 | Cross-site scripting | A profile name, bio, or avatar URL executes code or targets an internal service. | Dynamic text is escaped, executable inline event attributes were removed, script CSP is limited to same-origin, and admin avatar hosts are allowlisted. Profile HTML is never accepted. CSS inline styling remains allowed for existing dynamic layout effects; see trade-offs. |
| 7 | Denial of service / credential guessing | Repeated password guesses or oversized mutation requests. | Supabase Auth handles password authentication and recovery. Bounded process-local rate buckets cover the public directory, admin functions, and analytics; admin JSON mutation bodies are capped. Serverless cold starts can reset in-memory counters, so configure Supabase Auth limits and Vercel WAF/rate controls for shared enforcement before broad promotion. |
| 8 | Information disclosure | A service-role key is exposed in browser code, a log, or Git history. | The service-role key is read only from server environment variables. `.env*` files are ignored and `.env.example` contains empty placeholders. Never use a `VITE_` prefix for a secret. Rotate any key that has been pasted into chat or committed. |
| 9 | Tampering / repudiation | A freelancer is shown publicly before review, or an admin action cannot be traced. | The public directory returns only email-confirmed freelancer profiles whose server-owned status is `Active`. Review, pause, freeze, and delete actions emit structured server logs without email addresses. Vercel log retention is provider-managed, so this is not a durable audit ledger. |
| 10 | Supply-chain / configuration | A compromised package, permissive CSP, or misconfigured RLS undermines the app. | Direct dependency versions are pinned and `pnpm-lock.yaml` records the dependency tree. A GitHub Actions workflow runs Semgrep, Gitleaks, `pnpm audit`, tests, and a production build; Dependabot proposes package/action updates. A scheduled/manual ZAP baseline is configured. Review scanner findings and prove restore procedures operationally. |
| 11 | Payment tampering / replay | A client changes the amount or forges/replays a checkout result or webhook. | Order totals come from the accepted Postgres proposal; checkout callbacks are HMAC checked and confirmed against Razorpay; webhooks verify raw bytes and use a unique provider event ID in a SQL transaction. Only test-mode keys are accepted. Provider credentials and live settlement are not configured. |

## 2. Implemented controls

- **One owner:** `/api/admin-bootstrap` can assign the master role only to the configured owner email. The service role never reaches the browser bundle.
- **Server-side authorization:** admin APIs validate the Supabase user, configured email, and app metadata role on each request. The API does not rely on hidden browser routes for authorization.
- **Password-only master access:** the application signs the configured owner in with email and password. This is simpler to use on phones but has less protection if the admin password is stolen.
- **Mobile session lock:** regular client/freelancer Supabase sessions use same-origin local storage so login works across tabs. Master access still requires a separate tab-scoped gate; hiding/exiting the admin page signs out the local Supabase session, and a 15-minute idle limit plus 8-hour absolute limit also apply.
- **Password handling:** the browser signup and password reset/change flows require 12 characters and check the Have I Been Pwned Pwned Passwords range API using SHA-1 k-anonymity plus response padding. The full password and complete hash are not sent to that service. A user can bypass browser-only checks by calling Supabase Auth directly, so configure Supabase Auth’s minimum-length and leaked-password protections as the actual enforcement layer. Supabase stores password hashes; this application does not store passwords.
- **Account mutations:** `backend/api/security-policy.js` centralizes the owner check, bearer-token extraction, mutation allowlist, and request size rule. It is outside Vercel's function directory. Permanent deletion requires typing `DELETE` in the admin confirmation dialog.
- **Profile data:** the public directory omits email and account IDs, and includes only confirmed, approved freelancer profiles. Avatar URLs shown only in the admin view are restricted to an allowlist of HTTPS hosts.
- **Database:** `supabase/schema.sql` enables RLS and limits profile reads/updates to the signed-in owner. The browser cannot change the role column.
- **HTTP headers:** Vercel configuration sets HSTS, anti-framing, content-type, referrer, permissions, COOP/CORP, and CSP policies.
- **Sandbox payments:** Razorpay order creation is server-side and amount-derived from an accepted proposal. Checkout signatures are verified and the provider payment is fetched before marking captured. Raw webhook signatures use HMAC-SHA256, event IDs are deduplicated atomically, and RLS limits transaction reads to project participants. The app rejects live key IDs; these controls are not a live funds or escrow implementation.
- **Logging:** successful admin account changes and admin permission denials are structured Vercel function logs. They omit emails, credentials, tokens, and profile text.
- **Security checks:** run `pnpm test:security` for authorization policy, bearer-only auth, input allowlist, public directory eligibility, and request-size cases.

## 3. ASVS alignment and trade-offs

Vibora uses hosted Supabase Auth and a static Vite browser client. This keeps the first deployment small and usable on phones, but it does not provide every control in the pasted ASVS target:

- **Password hash algorithm:** Supabase Auth controls password hashing. Hosted Supabase currently uses bcrypt for new password accounts; this app cannot select Argon2id without replacing or operating the auth service. Password policy and HIBP checks are enforced at the app boundary as additional controls.
- **HttpOnly session cookies:** the current Supabase browser SDK stores regular user sessions in `localStorage`, not an HttpOnly cookie. This supports same-origin tab navigation but means JavaScript running after an XSS could access a bearer token. The master admin route adds a tab-scoped gate and clears the local Supabase session when it locks, but a server-rendered/backend-for-frontend auth design is still needed for HttpOnly cookies and server-side session invalidation.
- **Admin authentication trade-off:** the owner-only server checks and short tab-scoped sessions remain, but password-only sign-in has less resistance to a stolen password. Use a long, unique password and protect the owner email account. Do not treat the UI’s owner-email check as a substitute for the server-side role check.
- **Strict nonce CSP:** scripts are same-origin only and `unsafe-eval` is not allowed. `style-src 'unsafe-inline'` remains because existing Vite UI code uses runtime style properties for progress, motion, and pointer effects. Removing it requires migrating those dynamic styles to classes/CSS variables delivered through a nonce-aware server.
- **Rate limiting:** Supabase Auth provides provider-side limits for login, signup, and reset. AI model calls additionally use a Supabase-backed shared limit table with HMAC-hashed IP/user buckets when `supabase/ai-usage-limits.sql` is installed; the raw IP is not written to that table. Local process limits remain as a second layer. Other Vercel routes still use bounded process-local limits, which do not provide globally shared counters across cold/serverless instances. Use Vercel WAF/Firewall or a shared limiter for stronger platform-wide enforcement before scaling.
- **Audit durability:** admin actions are written to Vercel function logs, not a tamper-evident audit table. Use a dedicated append-only audit store before regulated or financial workflows.
- **Payments and financial records:** this release only supports Razorpay sandbox orders and test records. It has no escrow, split settlement, freelancer payouts, refunds, dispute workflow, or real revenue figures. Webhook delivery, payment success/failure, duplicates, and recovery still need deployment-level test runs.
- **Uploads:** direct file uploads are not implemented. Do not add uploads without private object storage, server-side size/type checks, random object names, and malware scanning.

These limits mean the code is not represented as ASVS Level 2/3 certified. They are explicit platform decisions that must be revisited before live payments, sensitive client records, or a larger admin team are introduced.

## 4. Deployment hardening checklist

### Supabase

- [ ] Enable email confirmation and set a minimum password length of 12 in Auth settings.
- [ ] Enable Supabase leaked-password protection for the project’s plan and confirm it rejects a known breached password independently of the browser UI.
- [ ] Keep the master email exactly equal to the single owner email configured in Vercel. Do not promote other accounts.
- [ ] Review `supabase/schema.sql` in SQL Editor; confirm RLS is enabled and owner-only policies are active.
- [ ] Confirm the signup email template uses a single-use, expiring recovery link and the allowed redirect URL includes `/reset-password` on the production domain.
- [ ] Configure a production SMTP provider and test signup confirmation and password recovery delivery.
- [ ] Review Auth rate limits and email sending limits. Keep the service-role key server-only and rotate it if exposed.

### Vercel

- [ ] Set browser-safe `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
- [ ] Set server-only `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and `MASTER_ADMIN_EMAIL`. Keep the owner email out of browser `VITE_` variables. Keep `MONGODB_URI` and `MONGODB_DATABASE` server-only if analytics are enabled.
- [ ] Apply variables to Production (and Preview only when needed), then redeploy.
- [ ] For sandbox payment testing only, set server-only `RAZORPAY_MODE=test`, `RAZORPAY_KEY_ID` beginning `rzp_test_`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET`. Configure the Test Mode webhook at `/api/payment-webhook`; never add these as `VITE_` variables.
- [ ] Confirm the deployment response includes the security headers in `vercel.json` and that `/api/*` requests still reach functions.
- [ ] Enable Vercel Firewall/WAF rate controls for Auth-adjacent and mutation routes. Review function logs for structured denial/action events.
- [ ] Attach the custom domain only after Supabase Auth Site URL and redirect allowlist are updated to that domain.

### GitHub and operations

- [ ] Keep the repository public only if source and commit history contain no secrets. Use secret scanning and rotate credentials instead of trying to hide them in public source.
- [ ] Run `pnpm install --frozen-lockfile`, `pnpm test:security`, and `pnpm build` before merging.
- [x] CI runs Semgrep OWASP/security rules, Gitleaks across Git history, `pnpm audit`, the local security-policy suite, and a production build. The scheduled/manual ZAP baseline targets the Vercel deployment and does not write issues.
- [x] Dependabot updates npm/pnpm dependencies and GitHub Actions.
- [ ] Enable automated Supabase backups and document a restore test. Keep Mongo analytics retention separate from account/profile records.
- [ ] Before enabling live settlement, complete provider approval and legal review, add durable financial audit storage and refund/dispute/recovery procedures, then test against the production provider requirements.

## 5. Security tests

The current Node test suite covers local security policy helpers. It does not replace deployed integration tests for Supabase JWTs, RLS, Supabase rate limits, Vercel routing, Mongo access, or an OWASP ZAP scan.

```powershell
pnpm test:security
pnpm build
```
