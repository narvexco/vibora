import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fallbackAiResult, parseAiRequest } from '../backend/api/ai-service.js';
import { computeWeightedProgress } from '../backend/api/ecosystem.js';

test('weighted milestone progress computes exact percentage across milestones', () => {
  assert.equal(computeWeightedProgress([]), 0);
  assert.equal(computeWeightedProgress([
    { weight_percent: 50, progress_percent: 100, status: 'approved' },
    { weight_percent: 50, progress_percent: 50, status: 'in_progress' },
  ]), 75);
});

test('ecosystem AI actions parse and return structured fallbacks', () => {
  const roadmap = parseAiRequest({ action: 'roadmap', brief: 'Build a SaaS marketplace with milestone escrow', category: 'Development' });
  assert.equal(roadmap.error, undefined);
  assert.ok(fallbackAiResult('roadmap', roadmap.value).milestones.length >= 3);

  const pricing = parseAiRequest({ action: 'pricing', scope: 'Full brand identity and web design system', category: 'Design' });
  assert.equal(pricing.error, undefined);
  assert.ok(fallbackAiResult('pricing', pricing.value).recommended > fallbackAiResult('pricing', pricing.value).starter);

  const ats = parseAiRequest({ action: 'ats_optimize', resumeText: 'Senior React and Node.js engineer building scalable SaaS platforms.', targetRole: 'Full Stack Developer' });
  assert.equal(ats.error, undefined);
  assert.ok(fallbackAiResult('ats_optimize', ats.value).atsScore >= 50);

  const retention = parseAiRequest({ action: 'retention', activeClients: 3, completedProjects: 5, monthlyRevenue: 85000 });
  assert.equal(retention.error, undefined);
  assert.ok(fallbackAiResult('retention', retention.value).nrrPercent >= 90);
});

test('ecosystem SQL enables RLS and realtime for project_milestones', async () => {
  const sql = await readFile(new URL('../supabase/ecosystem.sql', import.meta.url), 'utf8');
  assert.match(sql, /alter table public\.project_milestones enable row level security/i);
  assert.match(sql, /alter table public\.freelancer_resumes enable row level security/i);
  assert.match(sql, /alter publication supabase_realtime add table public\.project_milestones/i);
});
