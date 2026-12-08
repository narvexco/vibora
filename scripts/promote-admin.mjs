import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const email = process.argv[2]?.trim().toLowerCase();

if (!url || !serviceKey || !email) {
  console.error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in your local environment, then pass the admin email as the argument.');
  process.exit(1);
}

const admin = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const { data, error } = await admin.auth.admin.listUsers();
if (error) throw error;
const user = data.users.find((candidate) => candidate.email?.toLowerCase() === email);
if (!user) {
  console.error('No Supabase Auth user found for that email. Create and confirm the user first.');
  process.exit(1);
}

const { error: updateError } = await admin.auth.admin.updateUserById(user.id, {
  app_metadata: { ...user.app_metadata, role: 'master_admin' },
});
if (updateError) throw updateError;
console.log(`Master admin access granted to ${email}.`);
