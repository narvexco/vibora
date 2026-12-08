# Vibora security notes

This document describes the controls implemented in this repository and the deployment work still required. It is a practical threat model and hardening guide, not a claim that Vibora has been independently audited or fully conforms to OWASP ASVS.

## 1. Threat model

### Assets

- The single master administrator identity, password, TOTP factor, and active session.
- Freelancer and client account identifiers, profile details, and account status.
- Service-role, Supabase, and MongoDB credentials.
- Admin operations: account approval, pause, freeze, removal, plan metadata, and permanent deletion.
- Marketplace-visible freelancer profile fields and the integrity of analytics events.

### Roles and likely threat actors

- **Visitor:** can view the public site and the approved freelancer directory.
- **Client:** can access only the client workspace associated with their Supabase identity.
- **Freelancer:** can read and update their own profile; public discovery requires email confirmation and master-admin approval.
- **Master administrator:** one configured email plus a server-assigned `app_metadata.role` and a verified second factor.
- Threat actors include an unauthenticated visitor, a normal account attempting privilege escalation, an attacker with stolen credentials, a malicious profile author, a compromised dependency, and someone with access to Vercel or Supabase project settings.

### Entry points and trust boundaries

- Entry points: `/`, `/login`, `/signup`, `/reset-password`, `/marketplace`, `/app`, `/admin`, and the `/api/*` Vercel functions.
- Browser to Vercel static app and serverless functions.
- Browser to Supabase Auth and Postgres APIs.
- Vercel functions to Supabase Auth/Postgres using server-only credentials.
- Vercel analytics function to MongoDB.
- Freelancer-authored profile text to the public directory and administrator profile viewer.

### STRIDE threats and controls

| # | STRIDE area | Realistic threat | Current control and remaining exposure |
|---|---|---|---|
| 1 | Spoofing | Attacker signs in as the master administrator. | The email must match `MASTER_ADMIN_EMAIL`, the server-side app metadata role must be `master_admin`, and the API requires a verified `aal2` claim. Master sign-in completes a TOTP challenge. Protect the owner mailbox and Supabase/Vercel accounts with MFA too. |
| 2 | Elevation of privilege | A client edits browser state or submits a forged role. | Admin rights are checked in serverless functions against Supabase Auth, configured owner email, protected app metadata, and AAL2. Client-supplied role fields are not accepted by account-management mutations. |
| 3 | Information disclosure / IDOR | A user requests another account’s profile or changes its status. | Freelancer mutation targets must be UUIDs that resolve to a `profiles` row with role `freelancer`; the operations require master authorization. The profile table’s RLS policies limit normal account access to the owner row. |
| 4 | Tampering / injection | An attacker adds role, status, or arbitrary metadata fields to an admin request. | Mutations accept only a small field allowlist, known action names, known plan values, and JSON bodies capped at 4 KiB. User text is rendered as text or HTML-escaped. There is no raw SQL built from request data. |
| 5 | Cross-site request forgery | A third-party page causes an admin mutation. | Admin functions use explicit bearer tokens, not ambient cookie authentication; cookie-only requests are rejected. The site does not enable credentialed cross-origin API access. |
| 6 | Cross-site scripting | A profile name, bio, or avatar URL executes code or targets an internal service. | Dynamic text is escaped, executable inline event attributes were removed, script CSP is limited to same-origin, and admin avatar hosts are allowlisted. Profile HTML is never accepted. CSS inline styling remains allowed for existing dynamic layout effects; see trade-offs. |
| 7 | Denial of service / credential guessing | Repeated password guesses or oversized mutation requests. | Supabase Auth handles password authentication and recovery. Bounded process-local rate buckets cover the public directory, admin functions, and analytics; admin JSON mutation bodies are capped. Serverless cold starts can reset in-memory counters, so configure Supabase Auth limits and Vercel WAF/rate controls for shared enforcement before broad promotion. |
| 8 | Information disclosure | A service-role key is exposed in browser code, a log, or Git history. | The service-role key is read only from server environment variables. `.env*` files are ignored and `.env.example` contains empty placeholders. Never use a `VITE_` prefix for a secret. Rotate any key that has been pasted into chat or committed. |
| 9 | Tampering / repudiation | A freelancer is shown publicly before review, or an admin action cannot be traced. | The public directory returns only email-confirmed freelancer profiles whose server-owned status is `Active`. Review, pause, freeze, and delete actions emit structured server logs without email addresses. Vercel log retention is provider-managed, so this is not a durable audit ledger. |
| 10 | Supply-chain / configuration | A compromised package, permissive CSP, or misconfigured RLS undermines the app. | Direct dependency versions are pinned and `pnpm-lock.yaml` records the dependency tree. A GitHub Actions workflow runs Semgrep, Gitleaks, `pnpm audit`, tests, and a production build; Dependabot proposes package/action updates. A scheduled/manual ZAP baseline is configured. Review scanner findings and prove restore procedures operationally. |

## 2. Implemented controls

- **One owner:** `/api/admin-bootstrap` can assign the master role only to the configured owner email. The service role never reaches the browser bundle.
- **Server-side authorization:** admin APIs validate the Supabase user, configured email, app metadata role, and signed JWT `aal2` claim on each request.
- **TOTP for the admin:** the master login enrolls an authenticator at first use and challenges it on subsequent logins. The API also checks AAL2, so hiding the dashboard in the browser is not the authorization control.
- **Mobile session lock:** Supabase browser storage is tab-scoped. Hiding the page signs out the master session; a 15-minute idle limit and 8-hour absolute limit also apply.
- **Password handling:** the browser signup and password reset/change flows require 12 characters and check the Have I Been Pwned Pwned Passwords range API using SHA-1 k-anonymity plus response padding. The full password and complete hash are not sent to that service. A user can bypass browser-only checks by calling Supabase Auth directly, so configure Supabase Auth’s minimum-length and leaked-password protections as the actual enforcement layer. Supabase stores password hashes; this application does not store passwords.
- **Account mutations:** `api/security-policy.js` centralizes the owner check, AAL2 requirement, bearer-token extraction, mutation allowlist, and request size rule. Permanent deletion requires typing `DELETE` in the admin confirmation dialog.
- **Profile data:** the public directory omits email and account IDs, and includes only confirmed, approved freelancer profiles. Avatar URLs shown only in the admin view are restricted to an allowlist of HTTPS hosts.
- **Database:** `supabase/schema.sql` enables RLS and limits profile reads/updates to the signed-in owner. The browser cannot change the role column.
- **HTTP headers:** Vercel configuration sets HSTS, anti-framing, content-type, referrer, permissions, COOP/CORP, and CSP policies.
- **Logging:** successful admin account changes and admin permission denials are structured Vercel function logs. They omit emails, credentials, tokens, and profile text.
- **Security checks:** run `pnpm test:security` for authorization policy, AAL2, bearer-only auth, input allowlist, public directory eligibility, and request-size cases.

## 3. ASVS alignment and trade-offs

Vibora uses hosted Supabase Auth and a static Vite browser client. This keeps the first deployment small and usable on phones, but it does not provide every control in the pasted ASVS target:

- **Password hash algorithm:** Supabase Auth controls password hashing. Hosted Supabase currently uses bcrypt for new password accounts; this app cannot select Argon2id without replacing or operating the auth service. Password policy and HIBP checks are enforced at the app boundary as additional controls.
- **HttpOnly session cookies:** the current Supabase browser SDK stores its session in `sessionStorage`, not an HttpOnly cookie. Tab-scoped storage and sign-out on page hide make accidental device reuse less likely, but JavaScript running after an XSS could still access a bearer token. A server-rendered/backend-for-frontend auth design is needed for HttpOnly cookies and server-side session invalidation.
- **MFA recovery and passkeys:** TOTP is enforced. Supabase recovery-code APIs are currently marked experimental/hidden for projects in the installed SDK, and this app does not yet enroll WebAuthn/passkeys as an admin second factor. Keep the authenticator account backed up securely; add recovery/passkey flows only when the selected Supabase project supports them as stable features.
- **Strict nonce CSP:** scripts are same-origin only and `unsafe-eval` is not allowed. `style-src 'unsafe-inline'` remains because existing Vite UI code uses runtime style properties for progress, motion, and pointer effects. Removing it requires migrating those dynamic styles to classes/CSS variables delivered through a nonce-aware server.
- **Rate limiting:** Supabase Auth provides provider-side limits for login, signup, and reset. Vercel functions have bounded process-local per-user/per-route limits, which slow bursts but do not provide globally shared counters across cold/serverless instances. Use Vercel WAF/Firewall or a shared rate-limit store for stronger enforcement before scaling.
- **Audit durability:** admin actions are written to Vercel function logs, not a tamper-evident audit table. Use a dedicated append-only audit store before regulated or financial workflows.
- **Payments and financial records:** the app does not currently have a payment ledger or project transaction schema. Earnings, client ratings, complaints, and payouts are intentionally not fabricated or inferred from profile metadata.
- **Uploads:** direct file uploads are not implemented. Do not add uploads without private object storage, server-side size/type checks, random object names, and malware scanning.

These limits mean the code is not represented as ASVS Level 2/3 certified. They are explicit platform decisions that must be revisited before payments, sensitive client records, or a larger admin team are introduced.

## 4. Deployment hardening checklist

### Supabase

- [ ] Enable email confirmation and set a minimum password length of 12 in Auth settings.
- [ ] Enable Supabase leaked-password protection for the project’s plan and confirm it rejects a known breached password independently of the browser UI.
- [ ] Enable TOTP MFA; test enrollment and challenge using the production master account.
- [ ] Require MFA/AAL2 for privileged database policies or functions, not only for this UI.
- [ ] Keep the master email exactly equal to the single owner email configured in Vercel. Do not promote other accounts.
- [ ] Review `supabase/schema.sql` in SQL Editor; confirm RLS is enabled and owner-only policies are active.
- [ ] Confirm the signup email template uses a single-use, expiring recovery link and the allowed redirect URL includes `/reset-password` on the production domain.
- [ ] Configure a production SMTP provider and test signup confirmation and password recovery delivery.
- [ ] Review Auth rate limits and email sending limits. Keep the service-role key server-only and rotate it if exposed.

### Vercel

- [ ] Set browser-safe `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
- [ ] Set server-only `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and `MASTER_ADMIN_EMAIL`. Keep the owner email out of browser `VITE_` variables. Keep `MONGODB_URI` and `MONGODB_DATABASE` server-only if analytics are enabled.
- [ ] Apply variables to Production (and Preview only when needed), then redeploy.
- [ ] Confirm the deployment response includes the security headers in `vercel.json` and that `/api/*` requests still reach functions.
- [ ] Enable Vercel Firewall/WAF rate controls for Auth-adjacent and mutation routes. Review function logs for structured denial/action events.
- [ ] Attach the custom domain only after Supabase Auth Site URL, redirect allowlist, and passkey relying-party settings (if later enabled) are updated to that domain.

### GitHub and operations

- [ ] Keep the repository public only if source and commit history contain no secrets. Use secret scanning and rotate credentials instead of trying to hide them in public source.
- [ ] Run `pnpm install --frozen-lockfile`, `pnpm test:security`, and `pnpm build` before merging.
- [x] CI runs Semgrep OWASP/security rules, Gitleaks across Git history, `pnpm audit`, the local security-policy suite, and a production build. The scheduled/manual ZAP baseline targets the Vercel deployment and does not write issues.
- [x] Dependabot updates npm/pnpm dependencies and GitHub Actions.
- [ ] Enable automated Supabase backups and document a restore test. Keep Mongo analytics retention separate from account/profile records.
- [ ] Before adding payments or client complaints, add schema migrations, server authorization tests, idempotency controls, durable audit storage, and a tested recovery procedure.

## 5. Security tests

The current Node test suite covers local security policy helpers. It does not replace deployed integration tests for Supabase JWTs, RLS, MFA configuration, Supabase rate limits, Vercel routing, Mongo access, or an OWASP ZAP scan.

```powershell
pnpm test:security
pnpm build
```
