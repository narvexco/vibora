# Configure signup confirmation email delivery

Vibora creates email/password accounts through Supabase Auth. The application requests a confirmation email and redirects it to `/auth/callback`; Vercel does not send the message. For public users, Supabase requires a custom SMTP provider. Its built-in mailer is only for limited testing and may block addresses outside the Supabase organization.

## Configure Resend as Supabase SMTP

1. Create a Resend account for the app owner. If account age rules or billing require it, have a parent/guardian handle that provider account.
2. In Resend, add a domain that you control. A dedicated subdomain such as `auth.your-domain.example` keeps authentication mail separate from the website. Add the DNS records Resend gives you at your domain's DNS host and wait until Resend verifies them. Do not remove or replace the website's existing DNS records.
3. In Resend, create an API key with sending access for the verified domain. Keep it private; do not paste it into chat, GitHub, Vercel, or a `VITE_` variable.
4. Open the Supabase project `csdpupktziqccjiuiujc` → **Authentication** → **SMTP Settings** (the dashboard may show this under **Authentication → Emails**). Enable custom SMTP and enter:

   | Field | Value |
   | --- | --- |
   | Sender name | `Vibora` |
   | Sender email | `no-reply@auth.your-domain.example` (replace with an address on the verified domain) |
   | Host | `smtp.resend.com` |
   | Port | `465` |
   | Username | `resend` |
   | Password | Your Resend API key |

5. Save the settings. Keep **Confirm email** enabled under **Authentication → Sign In / Providers → Email**.
6. Under **Authentication → URL Configuration**, set the Site URL to `https://vibora-psi.vercel.app` and allow `https://vibora-psi.vercel.app/auth/callback`. Keep any local development callback only if you use it.
7. Test with a new client email and a new freelancer email. Check Inbox, Spam, and Promotions. If either message does not arrive, inspect Supabase **Auth Logs** and Resend **Emails/Logs**; Supabase should report an SMTP handoff and Resend should show accepted/delivered or a concrete rejection reason.

SMTP credentials belong only in Supabase Auth SMTP settings. No Vercel environment variable or redeploy is needed for this mail configuration. The signup screen now reports common SMTP, redirect URL, and rate-limit failures and includes a resend action. A successful signup response means Supabase accepted the request; it cannot guarantee inbox delivery, so verify the provider logs.
