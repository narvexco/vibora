import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  extractBearerToken,
  consumeRequestRateLimit,
  getClientAddress,
  getSupabaseSecretKey,
  isApprovedPublicFreelancer,
  parseWorkspaceRole,
  isConfiguredMasterAdmin,
  parseFreelancerMutation,
  parseReportStatusMutation,
  requestBodyIsWithinLimit,
  requestIsWithinLimit,
} from '../backend/api/security-policy.js';

test('server key selection prefers the service_role JWT for Supabase Auth Admin compatibility', () => {
  assert.equal(getSupabaseSecretKey({ SUPABASE_SECRET_KEY: 'sb_secret_value', SUPABASE_SERVICE_ROLE_KEY: 'legacy_value' }), 'legacy_value');
  assert.equal(getSupabaseSecretKey({ SUPABASE_SECRET_KEY: 'sb_secret_value' }), 'sb_secret_value');
  assert.equal(getSupabaseSecretKey({ SUPABASE_SERVICE_ROLE_KEY: 'legacy_value' }), 'legacy_value');
  assert.equal(getSupabaseSecretKey({}), '');
});

test('master freelancer directory reports client accounts separately from freelancer reviews', async () => {
  const source = await readFile(new URL('../api/admin-freelancers.js', import.meta.url), 'utf8');
  assert.match(source, /\.eq\('role', 'freelancer'\)/);
  assert.match(source, /\.eq\('role', 'client'\)/);
  assert.match(source, /clientCount/);
  assert.match(source, /clientProposalDeclines/);
  assert.match(source, /proposal\.declined_by === 'client'/);
  assert.match(source, /whatsapp_public === true/);
});

test('admin marketplace permission error points to the narrow server-only migration', async () => {
  const source = await readFile(new URL('../api/admin-freelancers.js', import.meta.url), 'utf8');
  const migration = await readFile(new URL('../supabase/admin-marketplace-read.sql', import.meta.url), 'utf8');
  assert.match(source, /client_projects_query', 'client_proposals_query/);
  assert.match(source, /admin-marketplace-read\.sql/);
  assert.match(migration, /grant select on table public\.projects, public\.proposals to service_role/i);
  assert.doesNotMatch(migration.replace(/^\s*--.*$/gm, ''), /to anon|to authenticated/i);
});

test('admin profile exposes real rating and report readiness, with no stale disconnected claim', async () => {
  const api = await readFile(new URL('../api/admin-freelancers.js', import.meta.url), 'utf8');
  const ui = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
  const workspaceSql = await readFile(new URL('../supabase/freelancer-workspace.sql', import.meta.url), 'utf8');
  const grantsSql = await readFile(new URL('../supabase/admin-marketplace-read.sql', import.meta.url), 'utf8');
  assert.match(api, /reviewCount: ratingsReady/);
  assert.match(api, /complaintsTotal: reportsReady/);
  assert.match(api, /workspaceReady \? money\(charges\.earned\) : null/);
  assert.match(ui, /LIVE DIRECTORY.*recorded earnings, client ratings, and complaint counts/s);
  assert.doesNotMatch(ui, /Project earnings, client ratings, and complaints are not connected yet/);
  assert.match(workspaceSql, /grant select \(freelancer_id, amount, status, created_at, currency\) on public\.freelancer_charges to service_role/i);
  assert.match(grantsSql, /grant select \(freelancer_id, status\) on public\.freelancer_work to service_role/i);
});

const owner = { email: 'owner@example.com', app_metadata: { role: 'master_admin' } };
const uuid = 'bbd8d04c-1771-4f20-a618-cf3e1a155d9d';

test('master authorization requires the configured email and protected app metadata role', () => {
  assert.equal(isConfiguredMasterAdmin(owner, 'OWNER@example.com'), true);
  assert.equal(isConfiguredMasterAdmin({ ...owner, user_metadata: { role: 'master_admin' }, app_metadata: {} }, owner.email), false);
  assert.equal(isConfiguredMasterAdmin({ ...owner, email: 'attacker@example.com' }, owner.email), false);
  assert.equal(isConfiguredMasterAdmin(owner, ''), false);
});

test('admin routes accept bearer tokens and ignore cookie-only credentials', () => {
  assert.equal(extractBearerToken('Bearer signed-token'), 'signed-token');
  assert.equal(extractBearerToken('bearer signed-token'), 'signed-token');
  assert.equal(extractBearerToken('Cookie: access_token=signed-token'), '');
  assert.equal(extractBearerToken('Bearer signed-token extra'), '');
});

test('client address extraction uses bounded forwarded address data', () => {
  assert.equal(getClientAddress({ 'x-forwarded-for': '203.0.113.9, 10.0.0.2' }), '203.0.113.9');
  assert.equal(getClientAddress({ 'x-real-ip': '203.0.113.10' }), '203.0.113.10');
  assert.equal(getClientAddress({}), 'unknown');
});

test('freelancer actions allow only known fields, IDs, actions, and plan values', () => {
  assert.deepEqual(parseFreelancerMutation({ id: uuid, action: 'pause' }), { value: { id: uuid, action: 'pause' } });
  assert.deepEqual(parseFreelancerMutation({ id: uuid, action: 'set_plan', plan: 'pro' }), { value: { id: uuid, action: 'set_plan', plan: 'pro' } });
  assert.equal(Boolean(parseFreelancerMutation({ id: uuid, action: 'pause', app_metadata: { role: 'master_admin' } }).error), true);
  assert.equal(Boolean(parseFreelancerMutation({ id: 'not-a-uuid', action: 'delete' }).error), true);
  assert.equal(Boolean(parseFreelancerMutation({ id: uuid, action: 'delete-all' }).error), true);
  assert.equal(Boolean(parseFreelancerMutation({ id: uuid, action: 'set_plan', plan: 'enterprise' }).error), true);
  assert.equal(Boolean(parseFreelancerMutation({ id: uuid, action: 'pause', plan: 'pro' }).error), true);
});

test('admin report updates accept only a valid report ID and a supported status', () => {
  assert.deepEqual(parseReportStatusMutation({ id: uuid, status: 'resolved' }), { value: { id: uuid, status: 'resolved' } });
  assert.equal(Boolean(parseReportStatusMutation({ id: uuid, status: 'deleted' }).error), true);
  assert.equal(Boolean(parseReportStatusMutation({ id: uuid, status: 'resolved', reporter_id: uuid }).error), true);
});

test('only confirmed, approved freelancer profiles are exposed publicly', () => {
  const profile = { role: 'freelancer' };
  const confirmedAndApproved = { email_confirmed_at: '2026-12-08T00:00:00.000Z', app_metadata: { vibora_account_status: 'Active' } };
  assert.equal(isApprovedPublicFreelancer(profile, confirmedAndApproved), true);
  assert.equal(isApprovedPublicFreelancer({ role: 'client' }, confirmedAndApproved), false);
  assert.equal(isApprovedPublicFreelancer(profile, { ...confirmedAndApproved, email_confirmed_at: null }), false);
  assert.equal(isApprovedPublicFreelancer(profile, { ...confirmedAndApproved, app_metadata: { vibora_account_status: 'Review' } }), false);
});

test('OAuth workspace selection only accepts client and freelancer roles', () => {
  assert.equal(parseWorkspaceRole('client'), 'client');
  assert.equal(parseWorkspaceRole('freelancer'), 'freelancer');
  assert.equal(parseWorkspaceRole('master_admin'), '');
  assert.equal(parseWorkspaceRole({ role: 'freelancer' }), '');
});

test('account mutation payload size is capped', () => {
  assert.equal(requestIsWithinLimit('4096'), true);
  assert.equal(requestIsWithinLimit('4097'), false);
  assert.equal(requestIsWithinLimit('-1'), false);
  assert.equal(requestIsWithinLimit('not-a-size'), false);
  assert.equal(requestIsWithinLimit(undefined), true);
  assert.equal(requestBodyIsWithinLimit(undefined, { id: uuid, action: 'pause' }), true);
  assert.equal(requestBodyIsWithinLimit(undefined, { note: 'x'.repeat(5000) }), false);
  assert.equal(requestBodyIsWithinLimit(undefined, undefined), false);
  assert.equal(requestBodyIsWithinLimit('10', { note: 'x'.repeat(5000) }), false);
});

test('request rate limits are isolated by user and endpoint, then expire', () => {
  const key = 'test-rate-limit:user-a:PATCH';
  assert.equal(consumeRequestRateLimit(key, 2, 1000, 10000), true);
  assert.equal(consumeRequestRateLimit(key, 2, 1000, 10001), true);
  assert.equal(consumeRequestRateLimit(key, 2, 1000, 10002), false);
  assert.equal(consumeRequestRateLimit('test-rate-limit:user-a:GET', 2, 1000, 10002), true);
  assert.equal(consumeRequestRateLimit(key, 2, 1000, 11000), true);
});
