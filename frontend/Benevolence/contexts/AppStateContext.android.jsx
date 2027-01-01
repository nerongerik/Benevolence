import AsyncStorage from '@react-native-async-storage/async-storage';
import { randomUUID } from 'expo-crypto';
import * as Device from 'expo-device';
import { AppState } from 'react-native';
import * as Network from 'expo-network';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ApiErrorCode, fetchDailyWisdom } from '../helpers/api.mjs';
import {
  createConsumerMutationCoordinator,
  getDeviceTimeZone,
} from '../helpers/consumer.mjs';
import { createNotificationReconciler } from '../helpers/notificationSync.mjs';
import {
  createLatestRequestGate,
  createMutationVersionWriter,
  createSerializedWriter,
  completeWisdomReveal,
  defaultOnboarding,
  defaultPreferences,
  hydrateDurableState,
  isCurrentDailyWisdom,
  millisecondsUntilNextUtcDay,
  recordWisdomEntry,
  NotificationPreference,
  sameWisdomIdentity,
  selectCachedWisdomEntry,
  storageKeys,
  utcDay,
  wisdomIdentity,
} from '../helpers/durableState.mjs';
import {
  addNativeFcmTokenListener,
  getNativeFcmToken,
  getNotificationPermission,
  requestNotificationPermission,
} from '../helpers/pushToken.android';

const AppStateContext = createContext(null);
const loadingWisdom = { status: 'loading', wisdom: null, error: null, fetchedUtcDay: null, displayedImageUrl: null };

export const AppStateProvider = ({ children }) => {
  const [hydrated, setHydrated] = useState(false);
  const [installation, setInstallation] = useState({ id: null, persisted: false, storageAvailable: true });
  const [preferences, setPreferences] = useState(defaultPreferences);
  const [onboarding, setOnboarding] = useState(defaultOnboarding);
  const [storageAvailable, setStorageAvailable] = useState(true);
  const [wisdomState, setWisdomState] = useState(loadingWisdom);
  const [reveal, setReveal] = useState(null);
  const installationRef = useRef(installation);
  const preferencesRef = useRef(preferences);
  const consumerStorageReadyRef = useRef(false);
  const preferenceWriterRef = useRef(null);
  const onboardingWriterRef = useRef(null);
  const consumerCoordinatorRef = useRef(createConsumerMutationCoordinator());
  const consumerMutationWriterRef = useRef(null);
  const notificationReconcilerRef = useRef(null);
  const cacheRef = useRef({ version: 2, entries: {} });
  const revealRef = useRef({ version: 3, entries: {} });
  const requestGateRef = useRef(createLatestRequestGate());
  const abortRef = useRef(null);
  const cacheWriterRef = useRef(null);
  const revealWriterRef = useRef(null);

  const submitConsumerMutation = useCallback(async (command, minimumVersion = 0) => {
    const mutationVersion = await consumerMutationWriterRef.current?.(minimumVersion);
    if (!mutationVersion) {
      return { status: 'failed', error: { code: 'storage' } };
    }
    return consumerCoordinatorRef.current.submit({
      ...command,
      consumer: { ...command.consumer, mutationVersion },
    });
  }, []);

  const disableForPermission = useCallback(async () => {
    if (preferencesRef.current.notificationPreference === NotificationPreference.DISABLED) return;
    const next = { ...preferencesRef.current, notificationPreference: NotificationPreference.DISABLED };
    preferencesRef.current = next;
    setPreferences(next);
    consumerCoordinatorRef.current.invalidate();
    const persisted = await preferenceWriterRef.current(next);
    if (persisted && installationRef.current.persisted) consumerStorageReadyRef.current = true;
    else setStorageAvailable(false);
    notificationReconcilerRef.current?.wake();
  }, []);

  const ensureConsumerStorage = useCallback(async () => {
    if (!installationRef.current.persisted) {
      const recovered = await hydrateDurableState(AsyncStorage, randomUUID);
      installationRef.current = recovered.installation;
      setInstallation(recovered.installation);
    }
    if (!installationRef.current.persisted) return false;
    const snapshot = preferencesRef.current;
    const saved = await preferenceWriterRef.current(snapshot);
    consumerStorageReadyRef.current = saved && snapshot === preferencesRef.current;
    if (!saved) setStorageAvailable(false);
    return consumerStorageReadyRef.current;
  }, []);

  if (!notificationReconcilerRef.current) {
    notificationReconcilerRef.current = createNotificationReconciler({
      getInstallation: () => installationRef.current,
      getPreferences: () => preferencesRef.current,
      ensureStorageReady: ensureConsumerStorage,
      getPermission: getNotificationPermission,
      isPhysicalDevice: () => Device.isDevice,
      getToken: getNativeFcmToken,
      getTimeZone: getDeviceTimeZone,
      submit: submitConsumerMutation,
      disableForPermission,
    });
  }

  const loadWisdom = useCallback(async ({ force = false, startup = false } = {}) => {
    abortRef.current?.abort();
    abortRef.current = null;
    const token = requestGateRef.current.begin();
    const audience = preferencesRef.current.wisdomPreference || 'universal';
    const now = new Date();
    const previousReveal = revealRef.current.entries[audience];
    const accessedToday = previousReveal && utcDay(previousReveal.lastEnteredAtUtc) === utcDay(now);
    const cached = !force && (!startup || accessedToday) ? selectCachedWisdomEntry(cacheRef.current, audience, now) : null;
    if (cached) {
      setWisdomState({
        status: 'ready',
        wisdom: cached.wisdom,
        error: null,
        fetchedUtcDay: cached.fetchedUtcDay,
        displayedImageUrl: cached.displayedImageUrl,
      });
      setReveal(previousReveal ?? null);
      return;
    }
    const abortController = new AbortController();
    abortRef.current = abortController;
    setWisdomState(state => state.status === 'ready' && state.wisdom?.audience === audience
      ? state : loadingWisdom);

    try {
      const wisdom = await fetchDailyWisdom({ type: audience, signal: abortController.signal });
      if (!requestGateRef.current.isCurrent(token) || preferencesRef.current.wisdomPreference !== audience) return;

      if (!isCurrentDailyWisdom(wisdom)) {
        const previous = cacheRef.current.entries[audience];
        if (previous?.wisdom?.audience === audience && previous.fetchedUtcDay === utcDay(previous.wisdom.selection.selectedAtUtc)) {
          setReveal(revealRef.current.entries[audience] ?? null);
          setWisdomState(state => state.status === 'ready' && state.wisdom?.audience === audience ? state : {
            status: 'ready', wisdom: previous.wisdom, error: null,
            fetchedUtcDay: previous.fetchedUtcDay, displayedImageUrl: previous.displayedImageUrl,
          });
        } else {
          setWisdomState(state => state.status === 'ready' && state.wisdom?.audience === audience ? state : {
            ...loadingWisdom, status: 'error', error: 'todaysWisdomPending',
          });
        }
        return;
      }

      const entry = { audience, fetchedUtcDay: utcDay(wisdom.selection.selectedAtUtc), wisdom, displayedImageUrl: null };
      cacheRef.current = { version: 2, entries: { ...cacheRef.current.entries, [audience]: entry } };
      setReveal(revealRef.current.entries[audience] ?? null);
      setWisdomState({ status: 'ready', wisdom, error: null, fetchedUtcDay: entry.fetchedUtcDay, displayedImageUrl: null });
      void cacheWriterRef.current(cacheRef.current);
    } catch (error) {
      if (abortController.signal.aborted || !requestGateRef.current.isCurrent(token)) return;
      setWisdomState(state => state.status === 'ready' && state.wisdom?.audience === audience ? state : {
        ...loadingWisdom,
        status: 'error',
        error: Object.values(ApiErrorCode).includes(error?.code) ? error.code : ApiErrorCode.NETWORK,
      });
    } finally {
      if (abortRef.current === abortController) abortRef.current = null;
    }
  }, []);

  useEffect(() => {
    let active = true;
    let hydrationRetry;
    preferenceWriterRef.current = createSerializedWriter(AsyncStorage, storageKeys.PREFERENCES);
    onboardingWriterRef.current = createSerializedWriter(AsyncStorage, storageKeys.ONBOARDING);
    cacheWriterRef.current = createSerializedWriter(AsyncStorage, storageKeys.WISDOM_CACHE);
    revealWriterRef.current = createSerializedWriter(AsyncStorage, storageKeys.REVEAL);
    const loadStoredState = () => hydrateDurableState(AsyncStorage, randomUUID).then(state => {
      if (!active) return;
      if (!state.storageAvailable || !state.installation.persisted) {
        hydrationRetry = setTimeout(loadStoredState, 2000);
        return;
      }
      installationRef.current = state.installation;
      preferencesRef.current = state.preferences;
      consumerStorageReadyRef.current = state.consumerStorageReady;
      consumerMutationWriterRef.current = createMutationVersionWriter(
        AsyncStorage, storageKeys.CONSUMER_MUTATION, state.consumerMutationVersion);
      setInstallation(state.installation);
      setPreferences(state.preferences);
      setOnboarding(state.onboarding);
      setStorageAvailable(state.storageAvailable && state.installation.persisted);
      cacheRef.current = state.wisdomCache;
      revealRef.current = state.reveal;
      setHydrated(true);
      void loadWisdom({ startup: true });
      notificationReconcilerRef.current.setForeground(AppState.currentState !== 'background');
    }).catch(() => {
      if (active) hydrationRetry = setTimeout(loadStoredState, 2000);
    });
    void loadStoredState();

    return () => {
      active = false;
      clearTimeout(hydrationRetry);
      abortRef.current?.abort();
      requestGateRef.current.invalidate();
      notificationReconcilerRef.current.stop();
      consumerCoordinatorRef.current.stop();
    };
  }, [loadWisdom]);

  useEffect(() => {
    if (!hydrated) return undefined;
    let timer;
    const scheduleRollover = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        loadWisdom();
        scheduleRollover();
      }, millisecondsUntilNextUtcDay() + 1000);
    };
    scheduleRollover();
    const retryTimer = setInterval(() => {
      if (AppState.currentState === 'active' && !abortRef.current &&
        !selectCachedWisdomEntry(cacheRef.current, preferencesRef.current.wisdomPreference)) {
        void loadWisdom({ force: true });
      }
    }, 60_000);

    const subscription = AppState.addEventListener('change', nextState => {
      notificationReconcilerRef.current.setForeground(nextState === 'active');
      if (nextState !== 'active') return;
      if (!abortRef.current &&
        !selectCachedWisdomEntry(cacheRef.current, preferencesRef.current.wisdomPreference)) loadWisdom();
    });
    const networkSubscription = Network.addNetworkStateListener(state => {
      if (state.isConnected && state.isInternetReachable !== false) notificationReconcilerRef.current.wake();
    });
    let tokenSubscription;
    try {
      tokenSubscription = addNativeFcmTokenListener(token => {
        notificationReconcilerRef.current.handleToken(token);
      });
    } catch {
    }

    return () => {
      clearTimeout(timer);
      clearInterval(retryTimer);
      subscription.remove();
      networkSubscription.remove();
      tokenSubscription?.remove();
    };
  }, [hydrated, loadWisdom]);

  const updatePreferences = useCallback(async patch => {
    const next = { ...preferencesRef.current, ...patch };
    preferencesRef.current = next;
    setPreferences(next);
    const persisted = await preferenceWriterRef.current(next);
    if (persisted && installationRef.current.persisted) consumerStorageReadyRef.current = true;
    else setStorageAvailable(false);
    notificationReconcilerRef.current.wake();
    return persisted;
  }, []);

  const setLanguage = useCallback(language => updatePreferences({ language }), [updatePreferences]);
  const setReminderMinutes = useCallback(reminderMinutes => updatePreferences({ reminderMinutes }), [updatePreferences]);

  const setWisdomPreference = useCallback(async wisdomPreference => {
    if (preferencesRef.current.wisdomPreference === wisdomPreference) return { status: 'saved' };
    const next = { ...preferencesRef.current, wisdomPreference };
    preferencesRef.current = next;
    setPreferences(next);
    cacheRef.current = { version: 2, entries: {} };
    void cacheWriterRef.current(cacheRef.current).then(saved => { if (!saved) setStorageAvailable(false); });
    void loadWisdom();
    const persisted = await preferenceWriterRef.current(next);
    if (!persisted) {
      setStorageAvailable(false);
      notificationReconcilerRef.current.wake();
      return { status: 'failed' };
    }
    consumerStorageReadyRef.current = installationRef.current.persisted;
    notificationReconcilerRef.current.wake();
    return { status: 'saved' };
  }, [loadWisdom]);

  const enableNotifications = useCallback(async () => {
    const currentPermission = await getNotificationPermission();
    const permission = currentPermission === 'prompt'
      ? await requestNotificationPermission() : currentPermission;
    if (permission !== 'granted') {
      return { permission, persisted: false, settingsRequired: currentPermission === 'denied' };
    }
    const next = { ...preferencesRef.current, notificationPreference: NotificationPreference.ENABLED };
    preferencesRef.current = next;
    setPreferences(next);
    consumerCoordinatorRef.current.invalidate();
    const persisted = await preferenceWriterRef.current(next);
    if (persisted && installationRef.current.persisted) consumerStorageReadyRef.current = true;
    else setStorageAvailable(false);
    notificationReconcilerRef.current.wake();
    return { permission, persisted };
  }, []);

  const disableNotifications = useCallback(async () => {
    const next = { ...preferencesRef.current, notificationPreference: NotificationPreference.DISABLED };
    preferencesRef.current = next;
    setPreferences(next);
    consumerCoordinatorRef.current.invalidate();
    const persisted = await preferenceWriterRef.current(next);
    if (persisted && installationRef.current.persisted) consumerStorageReadyRef.current = true;
    else setStorageAvailable(false);
    notificationReconcilerRef.current.wake();
    return { persisted };
  }, []);

  const setOnboardingStep = useCallback(async step => {
    const next = { step, completed: false };
    setOnboarding(next);
    const persisted = await onboardingWriterRef.current(next);
    if (!persisted) setStorageAvailable(false);
    return persisted;
  }, []);

  const completeOnboarding = useCallback(async () => {
    const next = { step: 3, completed: true };
    const persisted = await onboardingWriterRef.current(next);
    if (!persisted) {
      setStorageAvailable(false);
      return false;
    }
    setOnboarding(next);
    return true;
  }, []);

  const persistReveal = useCallback(next => {
    if (!next?.audience) return Promise.resolve(false);
    const store = { version: 3, entries: { ...revealRef.current.entries, [next.audience]: next } };
    revealRef.current = store;
    if (preferencesRef.current.wisdomPreference === next.audience) setReveal(next);
    return revealWriterRef.current(store);
  }, []);

  const recordWisdomEntryState = useCallback(identity => {
    if (!identity) return Promise.resolve(false);
    return persistReveal(recordWisdomEntry(revealRef.current.entries[identity.audience], identity));
  }, [persistReveal]);

  const completeWisdomRevealState = useCallback(identity => {
    const entry = cacheRef.current.entries[identity?.audience];
    const current = wisdomIdentity(entry?.wisdom, entry?.fetchedUtcDay, identity?.audience);
    if (!sameWisdomIdentity(identity, current)) return Promise.resolve(false);
    return persistReveal(completeWisdomReveal(revealRef.current.entries[identity.audience], identity));
  }, [persistReveal]);

  const rememberWisdomImage = useCallback((identity, imageUrl) => {
    const entry = cacheRef.current.entries[identity?.audience];
    const current = wisdomIdentity(entry?.wisdom, entry?.fetchedUtcDay, identity?.audience);
    if (!sameWisdomIdentity(identity, current) || !entry.wisdom.authorImageUrls.includes(imageUrl) ||
      entry.displayedImageUrl === imageUrl) {
      return Promise.resolve(false);
    }
    const next = { ...entry, displayedImageUrl: imageUrl };
    cacheRef.current = { version: 2, entries: { ...cacheRef.current.entries, [identity.audience]: next } };
    setWisdomState(state => state.wisdom === entry.wisdom && state.fetchedUtcDay === entry.fetchedUtcDay
      ? { ...state, displayedImageUrl: imageUrl }
      : state);
    return cacheWriterRef.current(cacheRef.current);
  }, []);

  return (
    <AppStateContext.Provider value={{
      hydrated,
      installation,
      language: preferences.language,
      preferences,
      onboarding,
      storageAvailable,
      setLanguage,
      setReminderMinutes,
      setWisdomPreference,
      enableNotifications,
      disableNotifications,
      setOnboardingStep,
      completeOnboarding,
      wisdomState,
      retryWisdom: () => loadWisdom({ force: true }),
      recordWisdomEntry: recordWisdomEntryState,
      completeWisdomReveal: completeWisdomRevealState,
      rememberWisdomImage,
      reveal,
    }}>
      {children}
    </AppStateContext.Provider>
  );
};

export const useAppState = () => {
  const value = useContext(AppStateContext);
  if (!value) throw new Error('useAppState must be used inside AppStateProvider.');
  return value;
};
