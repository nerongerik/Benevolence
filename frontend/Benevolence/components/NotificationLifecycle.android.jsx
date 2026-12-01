import { useEffect, useRef } from 'react';
import { useRootNavigationState, useRouter } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { useAppState } from '../contexts/AppStateContext';

const handledIds = new Set();

const responseId = response => response?.notification?.request?.identifier;

const isWisdomResponse = response => {
  const data = response?.notification?.request?.content?.data;
  return response?.actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER &&
    data && typeof data === 'object' && !Array.isArray(data) && data.route === 'wisdom';
};

export default function NotificationLifecycle() {
  const router = useRouter();
  const rootState = useRootNavigationState();
  const { beginWisdomEntry, hydrated, onboarding } = useAppState();
  const readyRef = useRef(false);
  const pendingRef = useRef([]);

  useEffect(() => {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        // The channel is silent; true lets Android apply its vibration and heads-up behavior.
        shouldPlaySound: true,
        shouldSetBadge: false,
        shouldShowBanner: true,
        shouldShowList: true,
      }),
    });

    const subscription = Notifications.addNotificationResponseReceivedListener(response => {
      if (!readyRef.current) {
        pendingRef.current.push(response);
        return;
      }
      const id = responseId(response);
      if (!id || handledIds.has(id) || !isWisdomResponse(response)) return;
      handledIds.add(id);
      beginWisdomEntry();
      router.replace('/wisdom');
    });

    return () => {
      subscription.remove();
      Notifications.setNotificationHandler(null);
    };
  }, [beginWisdomEntry, router]);

  useEffect(() => {
    if (!rootState?.key || !hydrated || !onboarding.completed || readyRef.current) return;
    readyRef.current = true;

    const handle = response => {
      const id = responseId(response);
      if (!id || handledIds.has(id) || !isWisdomResponse(response)) return;
      handledIds.add(id);
      beginWisdomEntry();
      router.replace('/wisdom');
    };
    pendingRef.current.splice(0).forEach(handle);

    let active = true;
    Notifications.getLastNotificationResponseAsync().then(response => {
      if (active && response) handle(response);
    }).catch(() => {});
    return () => { active = false; };
  }, [beginWisdomEntry, hydrated, onboarding.completed, rootState?.key, router]);

  return null;
}
