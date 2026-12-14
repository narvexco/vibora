import { createClient } from '@supabase/supabase-js';

let url = import.meta.env.VITE_SUPABASE_URL?.trim() || '';
let key = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() || '';
export let supabaseConfigured = false;
export let supabase = null;
let initialization;

function configureClient(projectUrl, publicKey) {
  const candidate = String(projectUrl || '').trim();
  const token = String(publicKey || '').trim();
  let parsed;
  try { parsed = new URL(candidate); } catch { return false; }
  if (parsed.protocol !== 'https:' || !parsed.hostname.endsWith('.supabase.co') || !token) return false;
  url = candidate.replace(/\/$/, '');
  key = token;
  supabase = createClient(url, key, {
    auth: {
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: true,
      // Share regular client/freelancer sign-in across same-origin tabs. Master-admin
      // access has a separate tab-scoped gate and explicitly signs out when locked.
      storage: window.localStorage,
    },
  });
  supabaseConfigured = true;
  return true;
}

if (url && key) configureClient(url, key);

export async function initializeSupabase() {
  if (supabaseConfigured) return true;
  if (!initialization) {
    initialization = (async () => {
      try {
        const response = await fetch('/api/public-config', { headers: { Accept: 'application/json' }, cache: 'no-store' });
        if (!response.ok) {
          initialization = undefined;
          return false;
        }
        const config = await response.json();
        const ready = configureClient(config.supabaseUrl, config.supabaseAnonKey);
        if (!ready) initialization = undefined;
        return ready;
      } catch {
        initialization = undefined;
        return false;
      }
    })();
  }
  return initialization;
}

// Supabase redirects directly to its authorize endpoint for OAuth. Preflight
// that endpoint without following the redirect so provider/configuration errors
// stay inside the app instead of leaving users on a raw Supabase JSON page.
export async function checkGoogleOAuthProvider(redirectTo = `${window.location.origin}/auth/callback`) {
  if (!supabaseConfigured || !url || !key) throw new Error('Account sign-in is not configured.');
  const target = new URL('/auth/v1/authorize', url);
  target.searchParams.set('provider', 'google');
  target.searchParams.set('redirect_to', redirectTo);
  let response;
  try {
    response = await fetch(target, {
      method: 'GET',
      headers: { apikey: key },
      redirect: 'manual',
      cache: 'no-store',
    });
  } catch {
    // If browser/CORS policy blocks the preflight fetch, let signInWithOAuth
    // perform the top-level navigation directly.
    return true;
  }
  if (response.status === 0 || response.type === 'opaqueredirect' || response.status === 302) return true;
  if (response.ok) return true;
  const detail = await response.json().catch(() => ({}));
  if (String(detail.msg || detail.message || '').toLowerCase().includes('provider is not enabled')
    || String(detail.msg || '').toLowerCase().includes('unsupported provider')) {
    throw new Error('Google sign-in is disabled for this Supabase project. Enable Google in Authentication → Sign In / Providers, then save and try again.');
  }
  throw new Error('Google sign-in could not be verified. Check the Supabase Google provider and redirect URL settings.');
}

export async function getWorkspaceProfile(user) {
  if (!supabase || !user) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('role, display_name, workspace_name')
    .eq('id', user.id)
    .maybeSingle();
  if (error) console.warn('Vibora profile could not be loaded:', error.message);
  return data || null;
}

export function fastSignOut(redirectTo = '/login') {
  try {
    sessionStorage.removeItem('vibora:account');
    sessionStorage.removeItem('vibora:freelancerPreviewAuth');
    for (let i = localStorage.length - 1; i >= 0; i -= 1) {
      const k = localStorage.key(i);
      if (k && k.startsWith('sb-') && k.endsWith('-auth-token')) {
        localStorage.removeItem(k);
      }
    }
  } catch { /* ignore storage errors */ }
  if (supabase) void supabase.auth.signOut({ scope: 'local' }).catch(() => {});
  if (redirectTo) {
    window.history.replaceState(null, '', redirectTo);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }
}

export function recordAuthEvent(event, role, accessToken) {
  if (!accessToken) return;
  void fetch('/api/analytics', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ event, role }),
  }).catch(() => {});
}
