import { useEffect } from 'react';
import { usePathname, useRouter } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useAppState } from '../contexts/AppStateContext';
import { resolveAndroidRoute } from '../helpers/mobileRoutes.mjs';

export default function MobileRouteGuard({ children }) {
  const router = useRouter();
  const pathname = usePathname();
  const { hydrated, onboarding } = useAppState();
  const destination = resolveAndroidRoute({
    hydrated,
    onboardingCompleted: onboarding.completed,
    pathname,
  });

  useEffect(() => {
    if (destination && destination !== pathname) router.replace(destination);
  }, [destination, pathname, router]);

  useEffect(() => {
    if (!destination || destination !== pathname || pathname === '/wisdom') return undefined;
    const frame = requestAnimationFrame(() => SplashScreen.hideAsync());
    return () => cancelAnimationFrame(frame);
  }, [destination, pathname]);

  if (!destination || destination !== pathname) return null;
  return children;
}
