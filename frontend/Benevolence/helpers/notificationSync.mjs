import { ConsumerApiErrorCode } from './consumer.mjs';
import { NotificationPreference } from './durableState.mjs';

const REFRESH_MS = 30 * 60 * 1000;
const MAX_RETRY_MS = 5 * 60 * 1000;

export const createNotificationReconciler = ({
  getInstallation,
  getPreferences,
  ensureStorageReady,
  getPermission,
  isPhysicalDevice = () => true,
  getToken,
  getTimeZone,
  submit,
  disableForPermission,
}) => {
  let foreground = false;
  let stopped = false;
  let running = false;
  let pending = false;
  let revision = 0;
  let failures = 0;
  let minimumVersion = 0;
  let staleResponses = 0;
  let rejectedSnapshot = null;
  let timer = null;

  const schedule = delay => {
    clearTimeout(timer);
    if (foreground && !stopped) timer = setTimeout(wake, delay);
  };

  const reconcile = async ticket => {
    if (!await ensureStorageReady()) return 'retry';
    if (ticket !== revision) return 'superseded';
    const installation = getInstallation();
    const preferences = getPreferences();
    if (!installation.persisted || !installation.id) return 'retry';

    if (preferences.notificationPreference === NotificationPreference.DISABLED) {
      const consumer = {
        installationId: installation.id,
        fcmToken: null,
        language: preferences.language,
        wisdomPreference: preferences.wisdomPreference,
        reminderMinutes: preferences.reminderMinutes,
        timeZoneId: 'Etc/UTC',
        isActive: false,
      };
      const snapshot = JSON.stringify(consumer);
      if (snapshot === rejectedSnapshot) return 'permanent';
      const result = await submit({ kind: 'save', consumer }, minimumVersion);
      if (ticket !== revision) return 'superseded';
      return classify(result, snapshot);
    }

    const permission = await getPermission();
    if (ticket !== revision) return 'superseded';
    if (!isPhysicalDevice()) {
      await disableForPermission();
      return 'superseded';
    }
    if (permission === 'prompt' || permission === 'denied') {
      await disableForPermission();
      return 'superseded';
    }
    if (permission !== 'granted') return 'retry';

    const timeZoneId = getTimeZone();
    if (!timeZoneId) return 'retry';
    const token = await getToken();
    if (ticket !== revision) return 'superseded';
    if (token.status !== 'ready') return 'retry';

    const consumer = {
        installationId: installation.id,
        fcmToken: token.token,
        language: preferences.language,
        wisdomPreference: preferences.wisdomPreference,
        reminderMinutes: preferences.reminderMinutes,
        timeZoneId,
        isActive: true,
    };
    const snapshot = JSON.stringify(consumer);
    if (snapshot === rejectedSnapshot) return 'permanent';
    const result = await submit({ kind: 'save', consumer }, minimumVersion);
    if (ticket !== revision) return 'superseded';
    return classify(result, snapshot);
  };

  const classify = (result, snapshot) => {
    if (result.status === 'succeeded') {
      rejectedSnapshot = null;
      staleResponses = 0;
      return 'success';
    }
    if (result.status === 'stale') return 'retry';
    if (result.error?.code === ConsumerApiErrorCode.STALE) {
      if (result.error.currentVersion >= Number.MAX_SAFE_INTEGER - 1) return 'permanent';
      minimumVersion = Math.max(minimumVersion, result.error.currentVersion);
      staleResponses += 1;
      return staleResponses <= 3 ? 'retry-now' : 'retry';
    }
    if (result.error?.code === ConsumerApiErrorCode.INVALID) rejectedSnapshot = snapshot;
    if (result.error?.code === ConsumerApiErrorCode.INVALID ||
        result.error?.code === ConsumerApiErrorCode.CONFIGURATION) return 'permanent';
    return 'retry';
  };

  const drain = async () => {
    if (running || !foreground || stopped) return;
    running = true;
    try {
      while (pending && foreground && !stopped) {
        pending = false;
        const ticket = revision;
        const outcome = await reconcile(ticket);
        if (pending || ticket !== revision) continue;
        if (outcome === 'superseded') continue;
        if (outcome === 'retry-now') {
          pending = true;
          continue;
        }
        if (outcome === 'success') {
          failures = 0;
          schedule(REFRESH_MS);
        } else if (outcome === 'permanent') {
          // A new local change or app resume can still supply valid data.
          failures = 0;
        } else {
          failures += 1;
          const backoff = Math.min(MAX_RETRY_MS, 2000 * 2 ** Math.min(failures - 1, 8));
          schedule(backoff * (0.75 + Math.random() * 0.5));
        }
      }
    } finally {
      running = false;
    }
  };

  const wake = () => {
    if (stopped) return;
    revision += 1;
    pending = true;
    clearTimeout(timer);
    if (foreground) void drain();
  };

  return {
    wake,
    handleToken: wake,
    setForeground: value => {
      foreground = value;
      if (value) wake();
      else clearTimeout(timer);
    },
    stop: () => {
      stopped = true;
      clearTimeout(timer);
    },
  };
};

export const isNotificationChannelEnabled = channel => channel?.importance !== 2;
