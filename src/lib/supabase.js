import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL?.trim();
const key = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();

export const supabaseConfigured = Boolean(url && key);
export const supabase = supabaseConfigured
  ? createClient(url, key, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
        // Keep browser sessions scoped to the tab. Closing the tab clears the
        // refresh token and prevents a later visit from reopening the admin.
        storage: window.sessionStorage,
      },
    })
  : null;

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
