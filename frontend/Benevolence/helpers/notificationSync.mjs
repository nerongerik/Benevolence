import { ConsumerApiErrorCode, planConsumerSync } from './consumer.mjs';
import { NotificationPreference } from './durableState.mjs';

const syncFailure = error => Object.values(ConsumerApiErrorCode).includes(error?.code) ? error.code : 'network';

export const createNotificationReconciler = ({
  getInstallation,
  getPreferences,
  isStorageReady,
  getPermission,
  getToken,
  getTimeZone,
  submit,
  onState,
}) => {
  let generation = 0;
  let stopped = false;
  let handledEventToken = null;
  const current = ticket => !stopped && ticket === generation;

  const reconcile = async ({ nativeToken } = {}) => {
    const ticket = ++generation;
    const installation = getInstallation();
    const preferences = getPreferences();
    if (!installation.persisted || !installation.id || !isStorageReady()) {
      const next = { permission: 'unknown', status: 'identity-unavailable', error: 'storage' };
      if (current(ticket)) onState(next);
      return next;
    }

    if (preferences.notificationPreference === NotificationPreference.DISABLED) {
      onState({ permission: 'unknown', status: 'syncing', error: null });
      const result = await submit({ kind: 'optOut', consumer: { installationId: installation.id } });
      if (!current(ticket) || result.status === 'stale') return { status: 'stale' };
      const next = result.status === 'succeeded'
        ? { permission: 'unknown', status: 'opted-out', error: null }
        : { permission: 'unknown', status: 'opt-out-pending', error: syncFailure(result.error) };
      onState(next);
      return next;
    }

    const permission = await getPermission();
    if (!current(ticket)) return { status: 'stale' };
    const permissionPlan = planConsumerSync({
      notificationPreference: preferences.notificationPreference,
      permission,
    });
    if (permissionPlan.kind === 'none') {
      const next = { permission, status: permissionPlan.status, error: 'permission-unavailable' };
      onState(next);
      return next;
    }

    const timeZoneId = getTimeZone();
    if (!timeZoneId) {
      const next = { permission, status: 'sync-failed', error: 'timezone' };
      onState(next);
      return next;
    }
    if (permissionPlan.kind === 'inactive') {
      const result = await submit({
        kind: 'save',
        consumer: {
          installationId: installation.id,
          fcmToken: null,
          language: preferences.language,
          reminderMinutes: preferences.reminderMinutes,
          timeZoneId,
          isActive: false,
        },
      });
      if (!current(ticket) || result.status === 'stale') return { status: 'stale' };
      const next = result.status === 'succeeded'
        ? { permission, status: permissionPlan.status, error: null }
        : { permission, status: 'sync-failed', error: syncFailure(result.error) };
      onState(next);
      return next;
    }

    const tokenResult = nativeToken
      ? { status: 'ready', token: nativeToken }
      : await getToken();
    if (!current(ticket)) return { status: 'stale' };
    const tokenPlan = planConsumerSync({
      notificationPreference: preferences.notificationPreference,
      permission,
      tokenStatus: tokenResult.status,
    });
    if (tokenPlan.kind !== 'active') {
      const next = { permission, status: tokenPlan.status, error: tokenResult.reason ?? tokenResult.status };
      onState(next);
      return next;
    }

    onState({ permission, status: 'syncing', error: null });
    const result = await submit({
      kind: 'save',
      consumer: {
        installationId: installation.id,
        fcmToken: tokenResult.token,
        language: preferences.language,
        reminderMinutes: preferences.reminderMinutes,
        timeZoneId,
        isActive: true,
      },
    });
    if (!current(ticket) || result.status === 'stale') return { status: 'stale' };
    const next = result.status === 'succeeded'
      ? { permission, status: 'active', error: null }
      : { permission, status: 'sync-failed', error: syncFailure(result.error) };
    onState(next);
    return next;
  };

  const handleToken = async token => {
    if (stopped || getPreferences().notificationPreference !== NotificationPreference.ENABLED) {
      return { status: 'ignored' };
    }
    if (token === handledEventToken) return { status: 'ignored' };
    handledEventToken = token;
    const result = await reconcile({ nativeToken: token });
    if (result.status !== 'active' && handledEventToken === token) handledEventToken = null;
    return result;
  };

  return {
    reconcile,
    handleToken,
    invalidate: () => { generation += 1; },
    stop: () => {
      stopped = true;
      generation += 1;
    },
  };
};

export const notificationPresentation = (notificationPreference, state) => {
  if (notificationPreference !== NotificationPreference.ENABLED) {
    return { kind: 'disabled', action: 'enable', showReminder: false };
  }
  if (state.status === 'active' && state.permission === 'granted') {
    return { kind: 'active', action: null, showReminder: true };
  }
  if (state.status === 'syncing') {
    return { kind: 'pending', action: null, showReminder: true };
  }
  if (state.status === 'permission-denied') {
    return {
      kind: state.permission === 'prompt' ? 'permission-request' : 'permission-denied',
      action: state.permission === 'prompt' ? 'enable' : 'settings',
      showReminder: false,
    };
  }
  if (state.status === 'permission-unavailable') {
    return { kind: 'permission-unavailable', action: 'retry', showReminder: false };
  }
  if (state.status === 'token-failed') {
    return { kind: 'token-failed', action: 'retry', showReminder: false };
  }
  if (state.status === 'sync-failed' || state.status === 'identity-unavailable') {
    return { kind: 'sync-failed', action: 'retry', showReminder: false };
  }
  return { kind: 'pending', action: null, showReminder: false };
};

export const isNotificationChannelEnabled = channel => !channel || channel.importance !== 2;
