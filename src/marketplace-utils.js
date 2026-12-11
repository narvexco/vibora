const allowedCategories = new Set(['Design', 'Development', 'Writing', 'Marketing', 'Video', 'Other']);
const allowedCurrencies = new Set(['INR', 'USD', 'EUR', 'GBP']);

export function validateProjectDraft(draft) {
  const title = String(draft.title ?? '').trim();
  const description = String(draft.description ?? '').trim();
  const category = String(draft.category ?? '');
  const currency = String(draft.currency ?? 'INR');
  const budgetMin = Number(draft.budget_min);
  const budgetMax = Number(draft.budget_max);
  if (title.length < 5 || title.length > 120) return { error: 'Project titles must be between 5 and 120 characters.' };
  if (description.length < 30 || description.length > 5000) return { error: 'Please add a project description between 30 and 5,000 characters.' };
  if (!allowedCategories.has(category)) return { error: 'Choose a project category from the list.' };
  if (!allowedCurrencies.has(currency)) return { error: 'Choose a supported project currency.' };
  if (!Number.isFinite(budgetMin) || budgetMin < 0 || !Number.isFinite(budgetMax) || budgetMax <= 0 || budgetMax < budgetMin) {
    return { error: 'Add a valid budget range. The maximum must be at least the minimum.' };
  }
  return { value: {
    title,
    description,
    category,
    currency,
    budget_min: budgetMin,
    budget_max: budgetMax,
    deadline: draft.deadline ? String(draft.deadline) : null,
  } };
}

export function rankFreelancers(requirements, people, limit = 3) {
  const tokens = String(requirements ?? '').toLocaleLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || [];
  if (!tokens.length || !Array.isArray(people)) return [];
  return people.map((person, index) => {
    const skills = Array.isArray(person.skills) ? person.skills.join(' ') : String(person.skills || '');
    const details = `${person.focus || ''} ${person.about || ''} ${person.studio || ''} ${skills}`.toLocaleLowerCase();
    const score = tokens.reduce((total, token) => total + (details.includes(token) ? 1 : 0), 0);
    return { person, score, index };
  }).filter((result) => result.score > 0)
    .sort((left, right) => right.score - left.score || left.index - right.index)
    .slice(0, Math.max(0, Math.min(10, Number(limit) || 3)))
    .map(({ person }) => person);
}
