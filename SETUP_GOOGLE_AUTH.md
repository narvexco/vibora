# Google sign-in setup for Vibora

Google OAuth must be enabled in the Supabase project before the app can start Google sign-in. The app already uses one shared Google OAuth action on sign-in and sign-up and returns through `/auth/callback`.

## Google Cloud Console

1. Open **APIs & Services → OAuth consent screen**. Set the app name to **Vibora**, add a support email, and configure the logo and contact details.
2. Publish the consent screen for external users when you are ready for people outside the test-user list to sign in. While it is in Testing, add each tester under **Test users**.
3. Open **APIs & Services → Credentials → Create Credentials → OAuth client ID**.
4. Choose **Web application**.
5. Add these **Authorized JavaScript origins**:
   - `https://vibora-psi.vercel.app`
   - `http://localhost:5173` (local Vite development)
6. Add this **Authorized redirect URI** exactly:
   - `https://csdpupktziqccjiuiujc.supabase.co/auth/v1/callback`
7. Copy the generated client ID and client secret. Treat the client secret as confidential.

## Supabase

1. Open **Authentication → Sign In / Providers → Google** for project `csdpupktziqccjiuiujc`.
2. Enable Google, paste the Google client ID and client secret, then save.
3. Open **Authentication → URL Configuration**.
4. Keep the Site URL set to `https://vibora-psi.vercel.app`.
5. Confirm the allowed redirect list includes:
   - `https://vibora-psi.vercel.app/auth/callback`
   - `https://vibora-psi.vercel.app/**`
   - `http://localhost:5173/**`

## Vercel

1. Open the Vibora project’s **Settings → Environment Variables**.
2. Set `VITE_PUBLIC_APP_URL` to `https://vibora-psi.vercel.app` in Production and Preview, then redeploy those environments. If it is unset, the app already falls back to this canonical production origin.
3. Do not use `vibora.in` as an OAuth origin or callback until that domain points to the Vibora Vercel project; it currently serves a different site.

## Quick check

1. Open `https://vibora-psi.vercel.app/login` or `/signup`.
2. Choose a role and click **Continue with Google**. The account chooser should appear.
3. Approve the OAuth consent. The browser should return to the Vibora callback and open the matching workspace.
4. If Supabase reports `Unsupported provider`, the Google provider is still disabled or its settings were not saved. If Google reports `redirect_uri_mismatch`, compare the redirect URI character-for-character with the URI above.
