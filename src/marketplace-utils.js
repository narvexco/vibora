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
  const stopWords = new Set(['the', 'and', 'for', 'with', 'from', 'need', 'want', 'looking', 'find', 'show', 'suggest', 'suggestion', 'freelancer', 'freelancers', 'please', 'help', 'someone', 'person', 'related', 'releated', 'work', 'project', 'make', 'create', 'that', 'this', 'their', 'them', 'you', 'your', 'kya', 'kaise', 'mujhe', 'chahiye', 'karo', 'karke', 'ke', 'liye', 'hai', 'hain', 'ek', 'ko', 'se', 'aur', 'bata', 'dikhao']);
  const normalize = (value) => String(value || '').toLocaleLowerCase().replace(/[^\p{L}\p{N}+#.-]+/gu, ' ').trim();
  const tokens = [...new Set((normalize(requirements).match(/[\p{L}\p{N}+#.-]{2,}/gu) || []).filter((token) => token.length > 2 && !stopWords.has(token)))];
  if (!tokens.length || !Array.isArray(people)) return [];
  return people.map((person, index) => {
    const skills = (Array.isArray(person.skills) ? person.skills : String(person.skills || '').split(','))
      .map(normalize).filter(Boolean);
    const focus = normalize(person.focus || '');
    const about = normalize(person.about || '');
    const score = tokens.reduce((total, token) => {
      if (skills.some((skill) => skill.split(' ').includes(token) || skill.replaceAll(' ', '').includes(token))) return total + 4;
      if (focus.split(' ').includes(token) || focus.replaceAll(' ', '').includes(token)) return total + 2;
      if (about.split(' ').includes(token)) return total + 1;
      return total;
    }, 0);
    return { person, score, index };
  }).filter((result) => result.score > 0)
    .sort((left, right) => right.score - left.score || left.index - right.index)
    .slice(0, Math.max(0, Math.min(10, Number(limit) || 3)))
    .map(({ person }) => person);
}
