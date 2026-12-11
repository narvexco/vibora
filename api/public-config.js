function validSupabaseUrl(value) {
  if (typeof value !== 'string') return '';
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'https:' && parsed.hostname.endsWith('.supabase.co') ? parsed.origin : '';
  } catch {
    return '';
  }
}

export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  // A Supabase anon/publishable key is intended for browser use. Never include
  // SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY in this response.
  // Accept either server-side names or the public Vite names. Some Vercel
  // projects already have the latter configured; both values are public by
  // design (unlike the secret/service-role key).
  const supabaseUrl = validSupabaseUrl(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL);
  const supabaseAnonKey = String(
    process.env.SUPABASE_ANON_KEY
      || process.env.SUPABASE_PUBLISHABLE_KEY
      || process.env.VITE_SUPABASE_ANON_KEY
      || process.env.VITE_SUPABASE_PUBLISHABLE_KEY
      || '',
  ).trim();
  if (!supabaseUrl || !supabaseAnonKey) {
    return res.status(503).json({ error: 'Public Supabase configuration is missing.' });
  }
  return res.status(200).json({ supabaseUrl, supabaseAnonKey, aiConfigured: Boolean(String(process.env.AI_API_KEY || '').trim()) });
}
