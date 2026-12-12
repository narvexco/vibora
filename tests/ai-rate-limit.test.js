import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { consumeDurableAiLimit, hashAiLimitBucket } from '../backend/api/ai-rate-limit.js';

test('AI quota buckets are deterministic, opaque, and separated by scope and subject', () => {
  const ipA = hashAiLimitBucket('ip-minute', '203.0.113.8', 'server-secret');
  assert.match(ipA, /^[a-f0-9]{64}$/);
  assert.equal(hashAiLimitBucket('ip-minute', '203.0.113.8', 'server-secret'), ipA);
  assert.notEqual(hashAiLimitBucket('ip-minute', '203.0.113.9', 'server-secret'), ipA);
  assert.notEqual(hashAiLimitBucket('user-day', '203.0.113.8', 'server-secret'), ipA);
  assert.equal(hashAiLimitBucket('ip-minute', '203.0.113.8', ''), '');
});

test('durable AI limiter returns allowed, denied, and unavailable outcomes safely', async () => {
  const key = hashAiLimitBucket('user-day', 'user-id:2026-12-12', 'server-secret');
  assert.deepEqual(await consumeDurableAiLimit({ rpc: async () => ({ data: true, error: null }) }, key, 20, 86400), { allowed: true, unavailable: false });
  assert.deepEqual(await consumeDurableAiLimit({ rpc: async () => ({ data: false, error: null }) }, key, 20, 86400), { allowed: false, unavailable: false });
  assert.deepEqual(await consumeDurableAiLimit({ rpc: async () => ({ data: null, error: { code: '42883' } }) }, key, 20, 86400), { allowed: false, unavailable: true });
  assert.deepEqual(await consumeDurableAiLimit(null, key, 20, 86400), { allowed: false, unavailable: true });
  assert.deepEqual(await consumeDurableAiLimit({ rpc: async () => ({ data: true, error: null }) }, 'bad', 20, 86400), { allowed: false, unavailable: true });
});

test('AI quota migration keeps raw IPs out of the database and exposes only a service-role RPC', async () => {
  const sql = await readFile(new URL('../supabase/ai-usage-limits.sql', import.meta.url), 'utf8');
  assert.match(sql, /bucket_key text primary key check \(bucket_key ~ '\^\[a-f0-9\]\{64\}\$'\)/i);
  assert.match(sql, /auth\.role\(\).*service_role/s);
  assert.match(sql, /revoke all on public\.ai_usage_limits from public, anon, authenticated/i);
  assert.match(sql, /grant execute on function public\.consume_vibora_ai_limit\(text, integer, integer\) to service_role/i);
});
