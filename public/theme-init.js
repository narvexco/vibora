(() => {
  try {
    const saved = localStorage.getItem('vibora:theme');
    const preference = saved === 'light' || saved === 'dark'
      ? saved
      : matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    document.documentElement.dataset.theme = preference;
  } catch {
    document.documentElement.dataset.theme = 'dark';
  }
})();
