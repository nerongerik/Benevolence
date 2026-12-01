const guardedAndroidRoutes = new Set([
  '/', '/contact', '/contributing', '/dashboard', '/login', '/onboarding', '/preferences', '/privacy', '/settings', '/submissions', '/wisdom',
]);

export const resolveAndroidRoute = ({ hydrated, onboardingCompleted, pathname }) => {
  if (!hydrated) return null;
  if (!onboardingCompleted) return pathname === '/onboarding' ? pathname : '/onboarding';
  if (pathname === '/' || pathname === '/onboarding' || !guardedAndroidRoutes.has(pathname)) return '/wisdom';
  return pathname;
};
