const validFreelancerActions = new Set(['approve', 'reactivate', 'pause', 'freeze', 'remove', 'delete', 'set_plan']);
const validPlans = new Set(['starter', 'pro', 'studio']);
const validUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const requestBuckets = new Map();

export function getSupabaseSecretKey(env = process.env) {
  // Prefer Supabase's current server-only secret key. Keep the legacy service_role
  // variable as a fallback for projects that have not migrated yet.
  const secretKey = typeof env?.SUPABASE_SECRET_KEY === 'string' ? env.SUPABASE_SECRET_KEY.trim() : '';
  const serviceRoleKey = typeof env?.SUPABASE_SERVICE_ROLE_KEY === 'string' ? env.SUPABASE_SERVICE_ROLE_KEY.trim() : '';
  return secretKey || serviceRoleKey;
}

export function extractBearerToken(authorization) {
  if (typeof authorization !== 'string') return '';
  const match = authorization.match(/^Bearer\s+([^\s]+)$/i);
  return match?.[1] || '';
}

export function isConfiguredMasterAdmin(user, configuredEmail) {
  const owner = typeof configuredEmail === 'string' ? configuredEmail.trim().toLowerCase() : '';
  const email = typeof user?.email === 'string' ? user.email.trim().toLowerCase() : '';
  return Boolean(owner && email === owner && user?.app_metadata?.role === 'master_admin');
}

export function getClientAddress(headers) {
  const forwardedFor = typeof headers?.['x-forwarded-for'] === 'string' ? headers['x-forwarded-for'] : '';
  const realIp = typeof headers?.['x-real-ip'] === 'string' ? headers['x-real-ip'] : '';
  return (forwardedFor.split(',')[0].trim() || realIp.trim() || 'unknown').slice(0, 64);
}

export function isApprovedPublicFreelancer(profile, user) {
  return profile?.role === 'freelancer'
    && Boolean(user?.email_confirmed_at)
    && user?.app_metadata?.vibora_account_status === 'Active';
}

export function parseWorkspaceRole(value) {
  return value === 'client' || value === 'freelancer' ? value : '';
}

export function parseFreelancerMutation(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'Choose a supported account change.' };
  if (Object.keys(body).some((key) => !['id', 'action', 'plan'].includes(key))) return { error: 'Choose a supported account change.' };
  if (typeof body.id !== 'string' || !validUuid.test(body.id)) return { error: 'Choose a valid freelancer account.' };
  if (!validFreelancerActions.has(body.action)) return { error: 'Choose a supported account action.' };
  if (body.action === 'set_plan') {
    if (!validPlans.has(body.plan)) return { error: 'Choose a supported account plan.' };
    return { value: { id: body.id, action: body.action, plan: body.plan } };
  }
  if (Object.hasOwn(body, 'plan')) return { error: 'Plan changes require a supported plan action.' };
  return { value: { id: body.id, action: body.action } };
}

export function parseReportStatusMutation(body) {
  const allowed = new Set(['open', 'triaged', 'resolved', 'dismissed']);
  if (!body || typeof body !== 'object' || Array.isArray(body)
    || Object.keys(body).some((key) => !['id', 'status'].includes(key))
    || typeof body.id !== 'string' || !validUuid.test(body.id)
    || !allowed.has(body.status)) return { error: 'Choose a valid report and status.' };
  return { value: { id: body.id, status: body.status } };
}

export function requestIsWithinLimit(contentLength, maximum = 4096) {
  if (contentLength === undefined || contentLength === null || contentLength === '') return true;
  const length = Number(contentLength);
  return Number.isSafeInteger(length) && length >= 0 && length <= maximum;
}

export function requestBodyIsWithinLimit(contentLength, body, maximum = 4096) {
  if (!requestIsWithinLimit(contentLength, maximum) || body === undefined) return false;
  try {
    return Buffer.byteLength(JSON.stringify(body), 'utf8') <= maximum;
  } catch {
    return false;
  }
}

export function consumeRequestRateLimit(bucketKey, maximum = 30, windowMs = 60_000, now = Date.now()) {
  if (typeof bucketKey !== 'string' || !bucketKey || !Number.isInteger(maximum) || maximum < 1 || !Number.isInteger(windowMs) || windowMs < 1) return false;
  const key = bucketKey.slice(0, 160);
  let bucket = requestBuckets.get(key);
  if (!bucket || now - bucket.startedAt >= windowMs || now < bucket.startedAt) {
    if (!bucket && requestBuckets.size >= 2048) {
      for (const [existingKey, existingBucket] of requestBuckets) {
        if (now - existingBucket.startedAt >= windowMs || now < existingBucket.startedAt) requestBuckets.delete(existingKey);
        if (requestBuckets.size < 2048) break;
      }
      if (requestBuckets.size >= 2048) requestBuckets.delete(requestBuckets.keys().next().value);
    }
    bucket = { startedAt: now, count: 0 };
    requestBuckets.set(key, bucket);
  }
  bucket.count += 1;
  return bucket.count <= maximum;
}
