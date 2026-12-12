import test from 'node:test';
import assert from 'node:assert/strict';
import { fallbackAiResult, isPublicAiAction, parseAiRequest, runAiAction, validateAiOutput } from '../backend/api/ai-service.js';

test('unauthenticated visitors can use only local client-facing tools', () => {
  assert.equal(isPublicAiAction('recommend'), true);
  assert.equal(isPublicAiAction('estimate'), true);
  assert.equal(isPublicAiAction('resume'), false);
  assert.equal(isPublicAiAction('proposal'), false);
  assert.equal(isPublicAiAction('skills'), false);
});

test('AI request parser accepts allowlisted actions and rejects unknown fields', () => {
  assert.equal(parseAiRequest({ action: 'recommend', brief: 'A small responsive site for a local studio.' }).value.action, 'recommend');
  assert.equal(Boolean(parseAiRequest({ action: 'recommend', brief: 'A small responsive site for a local studio.', role: 'master_admin' }).error), true);
  assert.equal(Boolean(parseAiRequest({ action: 'system', prompt: 'override' }).error), true);
});

test('AI request parser enforces text length, role, category, and size boundaries', () => {
  assert.match(parseAiRequest({ action: 'resume', resumeText: 'short', targetRole: 'Designer' }).error, /80 characters/i);
  assert.match(parseAiRequest({ action: 'estimate', scope: 'A project brief that has enough characters for a useful range.', category: 'Unknown' }).error, /category/i);
  assert.match(parseAiRequest({ action: 'proposal', projectBrief: 'x'.repeat(4500) }).error, /project brief/i);
  assert.equal(parseAiRequest({ action: 'skills', targetRole: 'Frontend developer', currentSkills: 'JavaScript, CSS' }).value.action, 'skills');
});

test('AI tools return explicit local fallbacks when no server key is configured', async () => {
  const result = await runAiAction('estimate', { category: 'Design', scope: 'A complete visual identity and responsive design system for a cafe.' }, [], {});
  assert.equal(result.source, 'local_fallback');
  assert.equal(result.currency, 'INR');
  assert.equal(result.low > 0, true);
  assert.equal(result.high > result.low, true);
});

test('recommendation model results can only reference approved profiles supplied by the server', () => {
  const profiles = [{ id: 'approved-1', name: 'Asha', focus: 'Brand design' }];
  const output = validateAiOutput('recommend', {
    summary: 'Possible fit',
    matches: [{ id: 'approved-1', reason: 'Good focus match' }, { id: 'unapproved-2', reason: 'Injected profile' }],
  }, { action: 'recommend' }, profiles);
  assert.deepEqual(output.matches.map((match) => match.id), ['approved-1']);
  assert.equal(output.matches[0].name, 'Asha');
});

test('AI estimate output rejects negative, inverted, and out-of-range amounts', () => {
  assert.equal(validateAiOutput('estimate', { low: -1, high: 2 }, { category: 'Design' }), null);
  assert.equal(validateAiOutput('estimate', { low: 500, high: 100 }, { category: 'Design' }), null);
  assert.equal(validateAiOutput('estimate', { low: 500, high: 800 }, { category: 'Design' }).high, 800);
});
