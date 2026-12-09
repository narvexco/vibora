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
      storage: window.sessionStorage,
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
