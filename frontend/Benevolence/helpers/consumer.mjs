import { getApiOrigin } from '../constants/api.mjs';
import { Language } from '../constants/languages.mjs';
import { WisdomPreference } from './durableState.mjs';

export const reminderMinutes = Object.freeze(Array.from({ length: 48 }, (_, index) => index * 30));

export const isReminderMinutes = value => Number.isInteger(value) && value >= 0 && value <= 1410 && value % 30 === 0;

export const formatReminderTime = (minutes, language) => {
  if (!isReminderMinutes(minutes)) throw new RangeError('Reminder minutes must be a half-hour value.');
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  if (language === Language.SERBIAN) return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  const suffix = hour < 12 ? 'AM' : 'PM';
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${suffix}`;
};

export const reminderWheelValue = (values, index) => {
  if (!values.length) throw new RangeError('Reminder wheel requires at least one value.');
  return values[((index % values.length) + values.length) % values.length];
};

export const getDeviceTimeZone = () => {
  try {
    const value = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return typeof value === 'string' && value.trim() ? value : null;
  } catch {
    return null;
  }
};

export const planConsumerSync = ({ notificationPreference, permission, tokenStatus }) => {
  if (notificationPreference === 'disabled') return { kind: 'optOut', status: 'opted-out' };
  if (notificationPreference !== 'enabled') return { kind: 'inactive', status: 'inactive' };
  if (permission === 'unavailable' || permission === 'unknown') return { kind: 'none', status: 'permission-unavailable' };
  if (permission !== 'granted') return { kind: 'inactive', status: 'permission-denied' };
  if (!tokenStatus) return { kind: 'acquire-token', status: 'syncing' };
  return tokenStatus === 'ready'
    ? { kind: 'active', status: 'active' }
    : { kind: 'none', status: 'token-failed' };
};

export const ConsumerApiErrorCode = Object.freeze({
  CONFIGURATION: 'configuration',
  NETWORK: 'network',
  CONFLICT: 'conflict',
  SERVER: 'server',
  INVALID: 'invalid',
});

export class ConsumerApiError extends Error {
  constructor(code) {
    super(code);
    this.name = 'ConsumerApiError';
    this.code = code;
  }
}

const request = async (path, options, fetchImpl, origin, parseResponse) => {
  const apiOrigin = getApiOrigin(origin);
  if (!apiOrigin) throw new ConsumerApiError(ConsumerApiErrorCode.CONFIGURATION);
  let response;
  try {
    response = await fetchImpl(`${apiOrigin}${path}`, options);
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new ConsumerApiError(ConsumerApiErrorCode.NETWORK);
  }
  if (response.status === 409) throw new ConsumerApiError(ConsumerApiErrorCode.CONFLICT);
  if (!response.ok) throw new ConsumerApiError(response.status === 400 ? ConsumerApiErrorCode.INVALID : ConsumerApiErrorCode.SERVER);
  try {
    const payload = await response.json();
    return parseResponse(payload);
  } catch {
    throw new ConsumerApiError(ConsumerApiErrorCode.INVALID);
  }
};

export const saveConsumer = async (consumer, { signal, fetchImpl = fetch, origin } = {}) =>
  request(`/api/consumers/${consumer.installationId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(consumer),
    signal,
  }, fetchImpl, origin, payload => {
    if (typeof payload?.isActive !== 'boolean') throw new Error();
    return payload;
  });

export const optOutConsumer = async (consumer, { signal, fetchImpl = fetch, origin } = {}) =>
  request(`/api/consumers/${consumer.installationId}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ installationId: consumer.installationId, mutationVersion: consumer.mutationVersion }),
    signal,
  }, fetchImpl, origin, payload => {
    if (typeof payload?.isActive !== 'boolean') throw new Error();
    return payload;
  });

export const saveWisdomPreference = async (consumer, { signal, fetchImpl = fetch, origin } = {}) =>
  request(`/api/consumers/${consumer.installationId}/wisdom-preference`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(consumer),
    signal,
  }, fetchImpl, origin, payload => {
    if (!Object.values(WisdomPreference).includes(payload?.preference)) throw new Error();
    return payload;
  });

export const createConsumerMutationCoordinator = ({
  save = saveConsumer,
  savePreference = saveWisdomPreference,
  optOut = optOutConsumer,
  timeoutMs = 10000,
} = {}) => {
  let generation = 0;
  let queue = Promise.resolve();
  let currentAbort = null;
  let stopped = false;

  const submit = command => {
    const ticket = ++generation;
    let settle;
    const result = new Promise(resolve => { settle = resolve; });
    const run = async () => {
      if (stopped || ticket !== generation) {
        settle({ status: 'stale' });
        return;
      }
      currentAbort = new AbortController();
      let timeout;
      const operation = Promise.resolve().then(() => command.kind === 'optOut'
        ? optOut(command.consumer, { signal: currentAbort.signal })
        : command.kind === 'wisdomPreference'
          ? savePreference(command.consumer, { signal: currentAbort.signal })
          : save(command.consumer, { signal: currentAbort.signal }))
        .then(value => ({ kind: 'succeeded', value }), error => ({ kind: 'failed', error }));
      const outcome = await Promise.race([
        operation,
        new Promise(resolve => { timeout = setTimeout(() => resolve({ kind: 'timed-out' }), timeoutMs); }),
      ]);
      clearTimeout(timeout);
      if (outcome.kind === 'timed-out') {
        currentAbort.abort();
        settle(stopped || ticket !== generation ? { status: 'stale' } : {
          status: 'failed', error: new ConsumerApiError(ConsumerApiErrorCode.NETWORK), uncertain: true,
        });
      } else if (outcome.kind === 'succeeded') {
        settle(stopped || ticket !== generation ? { status: 'stale' } : { status: 'succeeded', value: outcome.value });
      } else {
        const uncertain = outcome.error?.name === 'AbortError' || outcome.error?.code === ConsumerApiErrorCode.NETWORK;
        settle(stopped || ticket !== generation ? { status: 'stale' } : {
          status: 'failed', error: outcome.error, ...(uncertain && { uncertain: true }),
        });
      }
      currentAbort = null;
    };
    queue = queue.then(run, run);
    return result;
  };

  return {
    submit,
    invalidate: () => {
      generation += 1;
    },
    stop: () => {
      stopped = true;
      generation += 1;
      currentAbort?.abort();
    },
  };
};
