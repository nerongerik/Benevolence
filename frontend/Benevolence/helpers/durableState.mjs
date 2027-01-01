import { isDailyWisdom } from './api.mjs';
import { isLanguage, Language } from '../constants/languages.mjs';
export { createLatestRequestGate } from './latestRequest.mjs';

export const storageKeys = Object.freeze({
  INSTALLATION: '@benevolence/installation:v1',
  CONSUMER_MUTATION: '@benevolence/consumer-mutation:v1',
  PREFERENCES: '@benevolence/preferences:v1',
  ONBOARDING: '@benevolence/onboarding:v1',
  WISDOM_CACHE: '@benevolence/wisdom-cache:v1',
  REVEAL: '@benevolence/reveal:v1',
});

export const NotificationPreference = Object.freeze({
  ENABLED: 'enabled',
  DISABLED: 'disabled',
});

export const WisdomPreference = Object.freeze({
  RELIGIOUS: 'religious',
  UNIVERSAL: 'universal',
  EVERYDAY: 'everyday',
});

export const defaultPreferences = Object.freeze({
  language: Language.ENGLISH,
  reminderMinutes: 540,
  notificationPreference: NotificationPreference.DISABLED,
  wisdomPreference: WisdomPreference.UNIVERSAL,
});

export const defaultOnboarding = Object.freeze({ step: 0, completed: false });

const GUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const parse = (raw) => {
  if (typeof raw !== 'string') return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

const validInstant = (value) => typeof value === 'string' && !Number.isNaN(Date.parse(value));
const validDay = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
const parseMutationVersion = raw => {
  const value = Number(raw);
  return Number.isSafeInteger(value) && value >= 0 ? value : 0;
};

export const utcDay = (value = new Date()) => {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.valueOf())) throw new TypeError('A valid instant is required.');
  return date.toISOString().slice(0, 10);
};

export const millisecondsUntilNextUtcDay = (now = new Date()) =>
  Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1) - now.valueOf();

export const parsePreferences = (raw) => {
  const value = parse(raw);
  return {
    language: isLanguage(value?.language) ? value.language : defaultPreferences.language,
    reminderMinutes: Number.isInteger(value?.reminderMinutes) && value.reminderMinutes >= 0 &&
      value.reminderMinutes <= 1410 && value.reminderMinutes % 30 === 0
      ? value.reminderMinutes
      : defaultPreferences.reminderMinutes,
    notificationPreference: value?.notificationPreference === NotificationPreference.ENABLED
      ? NotificationPreference.ENABLED : NotificationPreference.DISABLED,
    wisdomPreference: Object.values(WisdomPreference).includes(value?.wisdomPreference)
      ? value.wisdomPreference
      : defaultPreferences.wisdomPreference,
  };
};

export const parseOnboarding = (raw) => {
  const value = parse(raw);
  const completed = value?.completed === true;
  return {
    step: completed ? 3 : Number.isInteger(value?.step) && value.step >= 0 && value.step <= 3 ? value.step : 0,
    completed,
  };
};

export const parseWisdomCache = (raw) => {
  const value = parse(raw);
  if (value?.version !== 2 || !value.entries || typeof value.entries !== 'object' || Array.isArray(value.entries)) return { version: 2, entries: {} };
  const entries = {};
  for (const audience of Object.values(WisdomPreference)) {
    const entry = value.entries[audience];
    if (!validDay(entry?.fetchedUtcDay) || !isDailyWisdom(entry?.wisdom) || entry.wisdom.audience !== audience) continue;
    entries[audience] = {
      audience,
      fetchedUtcDay: entry.fetchedUtcDay,
      wisdom: entry.wisdom,
      displayedImageUrl: entry.wisdom.authorImageUrls.includes(entry.displayedImageUrl) ? entry.displayedImageUrl : null,
    };
  }
  return { version: 2, entries };
};

export const parseReveal = (raw) => {
  const value = parse(raw);
  if (value?.version !== 3 || !value.entries || typeof value.entries !== 'object' || Array.isArray(value.entries)) {
    return { version: 3, entries: {} };
  }
  const entries = {};
  for (const audience of Object.values(WisdomPreference)) {
    const entry = value.entries[audience];
    if (entry?.audience !== audience || !validDay(entry.fetchedUtcDay) || typeof entry.wisdomId !== 'string' ||
      !validInstant(entry.selectedAtUtc) || !validInstant(entry.firstEnteredAtUtc) ||
      !validInstant(entry.lastEnteredAtUtc) || (entry.completedAtUtc !== null && !validInstant(entry.completedAtUtc))) continue;
    entries[audience] = entry;
  }
  return { version: 3, entries };
};

export const wisdomIdentity = (wisdom, fetchedUtcDay, audience = wisdom?.audience) => wisdom && validDay(fetchedUtcDay) &&
  Object.values(WisdomPreference).includes(audience) && wisdom.audience === audience ? {
  audience,
  fetchedUtcDay,
  wisdomId: wisdom.id,
  selectedAtUtc: wisdom.selection.selectedAtUtc,
} : null;

export const sameWisdomIdentity = (left, right) => Boolean(left && right &&
  left.audience === right.audience &&
  left.fetchedUtcDay === right.fetchedUtcDay &&
  left.wisdomId === right.wisdomId &&
  left.selectedAtUtc === right.selectedAtUtc);

export const migrateReveal = (reveal, cache) => {
  if (reveal?.version === 3) return reveal;
  return { version: 3, entries: {} };
};

const safeRead = async (storage, key) => {
  try {
    return { available: true, value: await storage.getItem(key) };
  } catch {
    return { available: false, value: null };
  }
};

export const hydrateDurableState = async (storage, createInstallationId) => {
  const [installationRead, mutationVersion, preferences, onboarding, wisdomCache, reveal] = await Promise.all([
    safeRead(storage, storageKeys.INSTALLATION),
    safeRead(storage, storageKeys.CONSUMER_MUTATION),
    safeRead(storage, storageKeys.PREFERENCES),
    safeRead(storage, storageKeys.ONBOARDING),
    safeRead(storage, storageKeys.WISDOM_CACHE),
    safeRead(storage, storageKeys.REVEAL),
  ]);

  let installationId = GUID_PATTERN.test(installationRead.value ?? '')
    ? installationRead.value.toLowerCase()
    : null;
  let installationPersisted = Boolean(installationId);
  if (!installationId && installationRead.available && createInstallationId) {
    let candidate = null;
    try {
      candidate = createInstallationId();
    } catch {
    }
    if (GUID_PATTERN.test(candidate ?? '')) {
      installationId = candidate.toLowerCase();
      try {
        await storage.setItem(storageKeys.INSTALLATION, installationId);
        installationPersisted = true;
      } catch {
        installationPersisted = false;
      }
    }
  }

  const parsedWisdomCache = parseWisdomCache(wisdomCache.value);
  const parsedPreferences = parsePreferences(preferences.value);
  if (preferences.value !== null &&
      parse(preferences.value)?.notificationPreference !== parsedPreferences.notificationPreference) {
    try {
      await storage.setItem(storageKeys.PREFERENCES, JSON.stringify(parsedPreferences));
    } catch {
      preferences.available = false;
    }
  }
  return {
    installation: {
      id: installationId,
      persisted: installationPersisted,
      storageAvailable: installationRead.available,
    },
    preferences: parsedPreferences,
    onboarding: parseOnboarding(onboarding.value),
    wisdomCache: parsedWisdomCache,
    reveal: migrateReveal(parseReveal(reveal.value), parsedWisdomCache),
    storageAvailable: installationRead.available && preferences.available && onboarding.available,
    consumerStorageReady: installationRead.available && preferences.available && installationPersisted,
    consumerMutationVersion: parseMutationVersion(mutationVersion.value),
  };
};

export const createMutationVersionWriter = (storage, key, initialValue = 0) => {
  let current = initialValue;
  let queue = Promise.resolve();
  return (minimumVersion = 0) => {
    const write = async () => {
      //a restored app backup can retain the installation ID but an older mutation counter.
      const next = Math.max(current + 1, minimumVersion + 1, Date.now());
      if (!Number.isSafeInteger(next)) return null;
      try {
        await storage.setItem(key, String(next));
        current = next;
        return next;
      } catch {
        return null;
      }
    };
    queue = queue.then(write, write);
    return queue;
  };
};

export const createSerializedWriter = (storage, key) => {
  let queue = Promise.resolve();
  return value => {
    const write = async () => {
      try {
        await storage.setItem(key, JSON.stringify(value));
        return true;
      } catch {
        return false;
      }
    };
    queue = queue.then(write, write);
    return queue;
  };
};

export const selectCachedWisdomEntry = (cache, audience, now = new Date()) => {
  const entry = cache?.entries?.[audience];
  return entry?.audience === audience && entry.fetchedUtcDay === utcDay(now) &&
    isCurrentDailyWisdom(entry.wisdom, now) && entry.wisdom.audience === audience ? entry : null;
};

export const isCurrentDailyWisdom = (wisdom, now = new Date()) =>
  isDailyWisdom(wisdom) && utcDay(wisdom.selection.selectedAtUtc) === utcDay(now);

export const selectCachedWisdom = (cache, audience = WisdomPreference.UNIVERSAL, now = new Date()) =>
  selectCachedWisdomEntry(cache, audience, now)?.wisdom ?? null;

export const recordWisdomEntry = (previous, identity, now = new Date()) => {
  const instant = now.toISOString();
  const same = sameWisdomIdentity(previous, identity);
  return {
    ...identity,
    firstEnteredAtUtc: same && validInstant(previous.firstEnteredAtUtc) ? previous.firstEnteredAtUtc : instant,
    lastEnteredAtUtc: instant,
    completedAtUtc: same && validInstant(previous.completedAtUtc) ? previous.completedAtUtc : null,
  };
};

export const completeWisdomReveal = (previous, identity, now = new Date()) => {
  const entered = sameWisdomIdentity(previous, identity)
    ? previous
    : recordWisdomEntry(previous, identity, now);
  return { ...entered, completedAtUtc: now.toISOString() };
};

export const isWisdomRevealComplete = (reveal, identity) =>
  sameWisdomIdentity(reveal, identity) && validInstant(reveal.completedAtUtc);
