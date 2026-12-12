import { createHmac } from 'node:crypto';

export function hashAiLimitBucket(scope, subject, secret) {
  if (!['ip-minute', 'user-day'].includes(scope) || !subject || !secret) return '';
  return createHmac('sha256', secret).update(`${scope}:${subject}`).digest('hex');
}

export async function consumeDurableAiLimit(admin, bucketKey, maximum, windowSeconds) {
  if (!admin || !/^[a-f0-9]{64}$/.test(bucketKey || '')
    || !Number.isInteger(maximum) || maximum < 1 || maximum > 100
    || !Number.isInteger(windowSeconds) || windowSeconds < 60 || windowSeconds > 86_400) {
    return { allowed: false, unavailable: true };
  }
  const { data, error } = await admin.rpc('consume_vibora_ai_limit', {
    p_bucket_key: bucketKey,
    p_maximum: maximum,
    p_window_seconds: windowSeconds,
  });
  if (error || typeof data !== 'boolean') return { allowed: false, unavailable: true };
  return { allowed: data, unavailable: false };
}
