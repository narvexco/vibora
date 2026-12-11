export function getPostAuthDestination(next, role) {
  if (next === '/ai-tools') return next;
  if (role === 'client') return '/projects';
  if (role === 'freelancer') return '/app';
  return '/';
}
