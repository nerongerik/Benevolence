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
  clearDailyWisdomStorage,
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

const syncFailure = error => Object.values(ConsumerApiErrorCode).includes(error?.code) ? error.code : 'network';

export const AppStateProvider = ({ children }) => {
  const [hydrated, setHydrated] = useState(false);
  const [installation, setInstallation] = useState({ id: null, persisted: false, storageAvailable: true });
  const [preferences, setPreferences] = useState(defaultPreferences);
  const [onboarding, setOnboarding] = useState(defaultOnboarding);
  const [storageAvailable, setStorageAvailable] = useState(true);
  const [notificationState, setNotificationState] = useState({ permission: 'unknown', status: 'idle', error: null });
  const [wisdomState, setWisdomState] = useState({ status: 'loading', wisdom: null, error: null, fetchedUtcDay: null, displayedImageUrl: null });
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
  const cacheWriteRef = useRef(Promise.resolve());
  const updateCacheClearedRef = useRef(false);
  const revealWriteRef = useRef(Promise.resolve());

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

  const loadWisdom = useCallback(async ({ force = false } = {}) => {
    if (updateCacheClearedRef.current) return;
    const audience = preferencesRef.current.wisdomPreference || 'universal';
    const cached = !force ? selectCachedWisdomEntry(cacheRef.current, audience) : null;
    if (cached) {
      setWisdomState({
        status: 'ready',
        wisdom: cached.wisdom,
        error: null,
        fetchedUtcDay: cached.fetchedUtcDay,
        displayedImageUrl: cached.displayedImageUrl,
      });
      setReveal(revealRef.current.entries[audience] ?? null);
      return;
    }

    abortRef.current?.abort();
    const abortController = new AbortController();
    abortRef.current = abortController;
    const token = requestGateRef.current.begin();
    setWisdomState({ status: 'loading', wisdom: null, error: null, fetchedUtcDay: null, displayedImageUrl: null });

    try {
      const wisdom = await fetchDailyWisdom({ type: audience, signal: abortController.signal });
      if (!requestGateRef.current.isCurrent(token) || preferencesRef.current.wisdomPreference !== audience) return;

      const entry = { audience, fetchedUtcDay: utcDay(), wisdom, displayedImageUrl: null };
      cacheWriteRef.current = cacheWriteRef.current.then(async () => {
        if (updateCacheClearedRef.current || !requestGateRef.current.isCurrent(token) || preferencesRef.current.wisdomPreference !== audience) return;
        cacheRef.current = { version: 2, entries: { ...cacheRef.current.entries, [audience]: entry } };
        try {
          await AsyncStorage.setItem(storageKeys.WISDOM_CACHE, JSON.stringify(cacheRef.current));
        } catch {
        }
      });
      await cacheWriteRef.current;
      if (!updateCacheClearedRef.current && requestGateRef.current.isCurrent(token) && preferencesRef.current.wisdomPreference === audience) {
        setReveal(revealRef.current.entries[audience] ?? null);
        setWisdomState({ status: 'ready', wisdom, error: null, fetchedUtcDay: entry.fetchedUtcDay, displayedImageUrl: null });
      }
    } catch (error) {
      if (updateCacheClearedRef.current || error?.name === 'AbortError' || !requestGateRef.current.isCurrent(token)) return;
      setWisdomState({
        status: 'error',
        wisdom: null,
        error: Object.values(ApiErrorCode).includes(error?.code) ? error.code : ApiErrorCode.NETWORK,
        fetchedUtcDay: null,
        displayedImageUrl: null,
      });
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
      setReveal(state.reveal.entries[state.preferences.wisdomPreference] ?? null);
      if (Object.keys(state.reveal.entries).length) {
        revealWriteRef.current = AsyncStorage.setItem(storageKeys.REVEAL, JSON.stringify(state.reveal)).catch(() => false);
      }
      const cached = selectCachedWisdomEntry(state.wisdomCache, state.preferences.wisdomPreference);
      if (cached) setWisdomState({
        status: 'ready',
        wisdom: cached.wisdom,
        error: null,
        fetchedUtcDay: cached.fetchedUtcDay,
        displayedImageUrl: cached.displayedImageUrl,
      });
      setHydrated(true);
      if (!cached) loadWisdom();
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
      if (!selectCachedWisdomEntry(cacheRef.current, preferencesRef.current.wisdomPreference)) loadWisdom();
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
    requestGateRef.current.invalidate();
    abortRef.current?.abort();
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
    if (updateCacheClearedRef.current || !next?.audience) return Promise.resolve(false);
    const store = { version: 3, entries: { ...revealRef.current.entries, [next.audience]: next } };
    revealRef.current = store;
    if (preferencesRef.current.wisdomPreference === next.audience) setReveal(next);
    const write = async () => {
      try {
        await AsyncStorage.setItem(storageKeys.REVEAL, JSON.stringify(store));
        return true;
      } catch {
        return false;
      }
    };
    revealWriteRef.current = revealWriteRef.current.then(write, write);
    return revealWriteRef.current;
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
    if (updateCacheClearedRef.current) return Promise.resolve(false);
    const entry = cacheRef.current.entries[identity?.audience];
    const current = wisdomIdentity(entry?.wisdom, entry?.fetchedUtcDay, identity?.audience);
    if (!sameWisdomIdentity(identity, current) || !entry.wisdom.authorImageUrls.includes(imageUrl)) {
      return Promise.resolve(false);
    }
    const next = { ...entry, displayedImageUrl: imageUrl };
    cacheRef.current = { version: 2, entries: { ...cacheRef.current.entries, [identity.audience]: next } };
    setWisdomState(state => state.status === 'ready' ? { ...state, displayedImageUrl: imageUrl } : state);
    const write = async () => {
      const latestEntry = cacheRef.current.entries[identity.audience];
      const latest = wisdomIdentity(latestEntry?.wisdom, latestEntry?.fetchedUtcDay, identity.audience);
      if (updateCacheClearedRef.current || !sameWisdomIdentity(identity, latest) || latestEntry.displayedImageUrl !== imageUrl) return false;
      try {
        await AsyncStorage.setItem(storageKeys.WISDOM_CACHE, JSON.stringify(cacheRef.current));
        return true;
      } catch {
        return false;
      }
    };
    cacheWriteRef.current = cacheWriteRef.current.then(write, write);
    return cacheWriteRef.current;
  }, []);

  const clearSavedWisdom = useCallback(async () => {
    updateCacheClearedRef.current = true;
    requestGateRef.current.invalidate();
    abortRef.current?.abort();
    setWisdomState({ status: 'loading', wisdom: null, error: null, fetchedUtcDay: null, displayedImageUrl: null });
    setReveal(null);
    await Promise.all([cacheWriteRef.current, revealWriteRef.current]);
    cacheRef.current = { version: 2, entries: {} };
    revealRef.current = { version: 3, entries: {} };
    await clearDailyWisdomStorage(AsyncStorage);
  }, []);

  const resumeWisdomAfterUpdate = useCallback(() => {
    updateCacheClearedRef.current = false;
    void loadWisdom({ force: true });
  }, [loadWisdom]);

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
      clearSavedWisdom,
      resumeWisdomAfterUpdate,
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
