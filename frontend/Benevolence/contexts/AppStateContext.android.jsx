import AsyncStorage from '@react-native-async-storage/async-storage';
import { randomUUID } from 'expo-crypto';
import { AppState } from 'react-native';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ApiErrorCode, fetchDailyWisdom } from '../helpers/api.mjs';
import {
  ConsumerApiErrorCode,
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

const syncFailure = error => Object.values(ConsumerApiErrorCode).includes(error?.code) ? error.code : 'network';

export const AppStateProvider = ({ children }) => {
  const [hydrated, setHydrated] = useState(false);
  const [installation, setInstallation] = useState({ id: null, persisted: false, storageAvailable: true });
  const [preferences, setPreferences] = useState(defaultPreferences);
  const [onboarding, setOnboarding] = useState(defaultOnboarding);
  const [storageAvailable, setStorageAvailable] = useState(true);
  const [notificationState, setNotificationState] = useState({ permission: 'unknown', status: 'idle', error: null });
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
  const invalidCacheDayRef = useRef(null);

  const submitConsumerMutation = useCallback(async command => {
    const mutationVersion = await consumerMutationWriterRef.current?.();
    if (!mutationVersion) {
      return { status: 'failed', error: { code: 'storage' } };
    }
    return consumerCoordinatorRef.current.submit({
      ...command,
      consumer: { ...command.consumer, mutationVersion },
    });
  }, []);

  if (!notificationReconcilerRef.current) {
    notificationReconcilerRef.current = createNotificationReconciler({
      getInstallation: () => installationRef.current,
      getPreferences: () => preferencesRef.current,
      isStorageReady: () => consumerStorageReadyRef.current,
      getPermission: getNotificationPermission,
      getToken: getNativeFcmToken,
      getTimeZone: getDeviceTimeZone,
      submit: submitConsumerMutation,
      onState: setNotificationState,
    });
  }
  const reconcileConsumer = useCallback(
    options => notificationReconcilerRef.current.reconcile(options),
    [],
  );

  const loadWisdom = useCallback(async ({ force = false, startup = false } = {}) => {
    abortRef.current?.abort();
    abortRef.current = null;
    const token = requestGateRef.current.begin();
    const audience = preferencesRef.current.wisdomPreference || 'universal';
    const now = new Date();
    const today = utcDay(now);
    const previousReveal = revealRef.current.entries[audience];
    const accessedToday = previousReveal && utcDay(previousReveal.lastEnteredAtUtc) === today;
    const cached = !force && (!startup || accessedToday) ? selectCachedWisdomEntry(cacheRef.current, audience, now) : null;
    invalidCacheDayRef.current = null;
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
    if (!force && startup && accessedToday) {
      invalidCacheDayRef.current = today;
      setWisdomState({ ...loadingWisdom, status: 'error', error: ApiErrorCode.INVALID });
      return;
    }

    const abortController = new AbortController();
    abortRef.current = abortController;
    setWisdomState(loadingWisdom);

    try {
      const wisdom = await fetchDailyWisdom({ type: audience, signal: abortController.signal });
      if (!requestGateRef.current.isCurrent(token) || preferencesRef.current.wisdomPreference !== audience) return;

      const entry = { audience, fetchedUtcDay: utcDay(), wisdom, displayedImageUrl: null };
      cacheRef.current = { version: 2, entries: { ...cacheRef.current.entries, [audience]: entry } };
      setReveal(revealRef.current.entries[audience] ?? null);
      setWisdomState({ status: 'ready', wisdom, error: null, fetchedUtcDay: entry.fetchedUtcDay, displayedImageUrl: null });
      void cacheWriterRef.current(cacheRef.current);
    } catch (error) {
      if (abortController.signal.aborted || !requestGateRef.current.isCurrent(token)) return;
      setWisdomState({
        ...loadingWisdom,
        status: 'error',
        error: Object.values(ApiErrorCode).includes(error?.code) ? error.code : ApiErrorCode.NETWORK,
      });
    } finally {
      if (abortRef.current === abortController) abortRef.current = null;
    }
  }, []);

  const syncWisdomPreference = useCallback(async () => {
    const currentInstallation = installationRef.current;
    if (!currentInstallation.persisted || !currentInstallation.id || !consumerStorageReadyRef.current) {
      return { status: 'failed' };
    }
    return submitConsumerMutation({
      kind: 'wisdomPreference',
      consumer: {
        installationId: currentInstallation.id,
        preference: preferencesRef.current.wisdomPreference,
      },
    });
  }, [submitConsumerMutation]);

  useEffect(() => {
    let active = true;
    preferenceWriterRef.current = createSerializedWriter(AsyncStorage, storageKeys.PREFERENCES);
    onboardingWriterRef.current = createSerializedWriter(AsyncStorage, storageKeys.ONBOARDING);
    cacheWriterRef.current = createSerializedWriter(AsyncStorage, storageKeys.WISDOM_CACHE);
    revealWriterRef.current = createSerializedWriter(AsyncStorage, storageKeys.REVEAL);
    hydrateDurableState(AsyncStorage, randomUUID).then(state => {
      if (!active) return;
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
      syncWisdomPreference().finally(reconcileConsumer);
    });

    return () => {
      active = false;
      abortRef.current?.abort();
      requestGateRef.current.invalidate();
      notificationReconcilerRef.current.stop();
      consumerCoordinatorRef.current.stop();
    };
  }, [loadWisdom, reconcileConsumer, syncWisdomPreference]);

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

    const subscription = AppState.addEventListener('change', nextState => {
      if (nextState !== 'active') return;
      if (!abortRef.current && invalidCacheDayRef.current !== utcDay() &&
        !selectCachedWisdomEntry(cacheRef.current, preferencesRef.current.wisdomPreference)) loadWisdom();
      syncWisdomPreference().finally(reconcileConsumer);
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
      subscription.remove();
      tokenSubscription?.remove();
    };
  }, [hydrated, loadWisdom, reconcileConsumer, syncWisdomPreference]);

  const updatePreferences = useCallback(async patch => {
    const next = { ...preferencesRef.current, ...patch };
    preferencesRef.current = next;
    setPreferences(next);
    const persisted = await preferenceWriterRef.current(next);
    if (persisted && installationRef.current.persisted) {
      consumerStorageReadyRef.current = true;
      reconcileConsumer();
    } else {
      setStorageAvailable(false);
    }
    return persisted;
  }, [reconcileConsumer]);

  const setLanguage = useCallback(language => updatePreferences({ language }), [updatePreferences]);
  const setReminderMinutes = useCallback(reminderMinutes => updatePreferences({ reminderMinutes }), [updatePreferences]);

  const setWisdomPreference = useCallback(async wisdomPreference => {
    const next = { ...preferencesRef.current, wisdomPreference };
    preferencesRef.current = next;
    setPreferences(next);
    void loadWisdom();
    const persisted = await preferenceWriterRef.current(next);
    if (!persisted) {
      setStorageAvailable(false);
      return { status: 'failed' };
    }
    consumerStorageReadyRef.current = installationRef.current.persisted;
    syncWisdomPreference();
    return { status: 'saved' };
  }, [loadWisdom, syncWisdomPreference]);

  const enableNotifications = useCallback(async () => {
    const next = { ...preferencesRef.current, notificationPreference: NotificationPreference.ENABLED };
    preferencesRef.current = next;
    setPreferences(next);
    const persistence = preferenceWriterRef.current(next);
    notificationReconcilerRef.current.invalidate();
    consumerCoordinatorRef.current.invalidate();
    const permission = await requestNotificationPermission();
    const persisted = await persistence;
    let result = { permission: 'unknown', status: 'identity-unavailable' };
    if (persisted && installationRef.current.persisted) {
      consumerStorageReadyRef.current = true;
      result = await reconcileConsumer();
    } else {
      setStorageAvailable(false);
      setNotificationState({ permission, status: 'identity-unavailable', error: 'storage' });
    }
    return { permission, result, persisted };
  }, [reconcileConsumer]);

  const disableNotifications = useCallback(async () => {
    const next = { ...preferencesRef.current, notificationPreference: NotificationPreference.DISABLED };
    preferencesRef.current = next;
    setPreferences(next);
    notificationReconcilerRef.current.invalidate();
    const persistence = preferenceWriterRef.current(next);
    const currentInstallation = installationRef.current;
    setNotificationState({ permission: 'unknown', status: 'syncing', error: null });
    const result = currentInstallation.persisted
      ? await submitConsumerMutation({ kind: 'optOut', consumer: { installationId: currentInstallation.id } })
      : { status: 'failed', error: { code: 'storage' } };
    const persisted = await persistence;
    if (persisted && installationRef.current.persisted) consumerStorageReadyRef.current = true;
    else setStorageAvailable(false);
    if (preferencesRef.current.notificationPreference !== NotificationPreference.DISABLED || result.status === 'stale') {
      return { persisted, synchronized: false };
    }
    setNotificationState(result.status === 'succeeded'
      ? { permission: 'unknown', status: 'opted-out', error: null }
      : { permission: 'unknown', status: 'opt-out-pending', error: syncFailure(result.error) });
    return { persisted, synchronized: result.status === 'succeeded' };
  }, [submitConsumerMutation]);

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
      notificationState,
      setLanguage,
      setReminderMinutes,
      setWisdomPreference,
      enableNotifications,
      disableNotifications,
      reconcileConsumer,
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
