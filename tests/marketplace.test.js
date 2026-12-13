import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { rankFreelancers, validateProjectDraft } from '../src/marketplace-utils.js';

const sampleDraft = {
  title: 'Brand system for a cafe',
  description: 'Create a flexible brand system for a neighborhood cafe opening this summer.',
  category: 'Design',
  currency: 'INR',
  budget_min: '15000',
  budget_max: '45000',
  deadline: '',
};

test('project draft validation trims values and normalizes budget numbers', () => {
  const result = validateProjectDraft({ ...sampleDraft, title: ` ${sampleDraft.title} ` });
  assert.equal(result.error, undefined);
  assert.equal(result.value.title, sampleDraft.title);
  assert.equal(result.value.budget_min, 15000);
  assert.equal(result.value.budget_max, 45000);
  assert.equal(result.value.deadline, null);
});

test('project draft rejects short descriptions, invalid categories, and reversed budgets', () => {
  assert.match(validateProjectDraft({ ...sampleDraft, description: 'Too short' }).error, /description/i);
  assert.match(validateProjectDraft({ ...sampleDraft, category: 'Admin' }).error, /category/i);
  assert.match(validateProjectDraft({ ...sampleDraft, budget_min: '50000', budget_max: '100' }).error, /budget/i);
  assert.match(validateProjectDraft({ ...sampleDraft, currency: 'SECRET' }).error, /currency/i);
});

test('freelancer matching ranks relevant public profiles and returns no fabricated matches', () => {
  const people = [
    { name: 'Ada', focus: 'Brand identity and visual design', skills: ['Illustrator'] },
    { name: 'Ben', focus: 'Web development', skills: ['React'] },
    { name: 'Cy', focus: 'Cafe brand design', skills: ['Typography'] },
  ];
  assert.deepEqual(rankFreelancers('I need a cafe brand design', people).map((person) => person.name), ['Cy', 'Ada']);
  assert.deepEqual(rankFreelancers('wedding photography', people), []);
  assert.deepEqual(rankFreelancers('', people), []);
});

test('client project workspace offers problem posting, talent matching, and WhatsApp profile sharing', async () => {
  const projects = await readFile(new URL('../src/projects.js', import.meta.url), 'utf8');
  const main = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(projects, /What are you trying to solve\?/);
  assert.match(projects, /href="\/ai-tools">Match freelancers to my need/);
  assert.match(projects, /href="\/marketplace">Browse all freelancers/);
  assert.match(projects, /Open detailed WhatsApp draft/);
  assert.match(main, /data-profile-id=/);
  assert.match(main, /marketplace\?profile=/);
});

test('marketplace SQL keeps projects and proposals owner-scoped with atomic proposal selection', async () => {
  const sql = await readFile(new URL('../supabase/marketplace.sql', import.meta.url), 'utf8');
  assert.match(sql, /alter table public\.projects enable row level security/i);
  assert.match(sql, /alter table public\.proposals enable row level security/i);
  assert.match(sql, /alter table public\.project_messages enable row level security/i);
  assert.match(sql, /client_id = \(select auth\.uid\(\)\)/i);
  assert.match(sql, /freelancer_id = \(select auth\.uid\(\)\)/i);
  assert.match(sql, /vibora_is_approved_freelancer/);
  assert.match(sql, /accept_vibora_proposal[\s\S]*?project_owner_id <> \(select auth\.uid\(\)\)/i);
  assert.match(sql, /grant update \(status\) on public\.proposals to authenticated/i);
  assert.match(sql, /project_messages[\s\S]*?sender_id = \(select auth\.uid\(\)\)/i);
  assert.match(sql, /alter publication supabase_realtime add table public\.project_messages/i);
  assert.doesNotMatch(sql, /grant all on public\.(projects|proposals)/i);
});

test('operations SQL protects reviews and reports, and emits private activity notifications', async () => {
  const sql = await readFile(new URL('../supabase/marketplace-operations.sql', import.meta.url), 'utf8');
  assert.match(sql, /alter table public\.project_reviews enable row level security/i);
  assert.match(sql, /alter table public\.project_reports enable row level security/i);
  assert.match(sql, /alter table public\.notifications enable row level security/i);
  assert.match(sql, /grant select, update on public\.project_reports to service_role/i);
  assert.match(sql, /unique \(project_id, reviewer_id\)/i);
  assert.match(sql, /project_status.*completed|j\.status = 'completed'/i);
  assert.match(sql, /target_user_id = \(select public\.vibora_project_other_member\(project_id\)\)/i);
  assert.match(sql, /complete_vibora_project[\s\S]*?j\.client_id = \(select auth\.uid\(\)\)/i);
  assert.match(sql, /vibora_public_freelancer_ratings/);
  assert.match(sql, /vibora_notify_message_event/);
  assert.match(sql, /alter publication supabase_realtime add table public\.notifications/i);
});

test('mutual proposal agreement starts work only after freelancer confirmation and syncs private records', async () => {
  const sql = await readFile(new URL('../supabase/marketplace-agreement.sql', import.meta.url), 'utf8');
  const projects = await readFile(new URL('../src/projects.js', import.meta.url), 'utf8');
  assert.match(sql, /awaiting_freelancer/);
  assert.match(sql, /client_selected/);
  assert.match(sql, /vibora_marketplace_agreement_ready/);
  assert.match(sql, /create or replace function public\.confirm_vibora_proposal[\s\S]*?status = 'in_progress'/i);
  assert.match(sql, /insert into public\.freelancer_clients/);
  assert.match(sql, /insert into public\.freelancer_work[\s\S]*?is_public, amount, currency, source_project_id/i);
  assert.match(sql, /unique index if not exists freelancer_work_source_project_unique/i);
  assert.match(sql, /declined_by = 'client'/i);
  assert.match(sql, /create or replace function public\.decline_vibora_proposal/i);
  assert.match(projects, /Accept proposal/);
  assert.match(projects, /data-freelancer-confirm/);
  assert.match(projects, /confirm_vibora_proposal/);
  assert.match(projects, /vibora_marketplace_agreement_ready/);
});

test('public freelancer profiles open as direct pages and modal back closes without rerendering the route', async () => {
  const main = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(main, /const renderFullProfile = \(person\) =>/);
  assert.match(main, /window\.history\.pushState\(null, '', profilePath\);\s*renderFullProfile\(person\);/);
  assert.match(main, /if \(modalHistoryOpen\) \{ closeModal\(\{ fromHistory: true \}\); return; \}/);
});
