import { editorAuth } from './editorAuth.mjs';

const guid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const localized = value => Array.isArray(value) && value.length === 2 && value.every(item => typeof item === 'string' && item.trim());
const optionalLocalized = value => value === null || localized(value);
const singleLine = value => typeof value === 'string' && !/[\r\n]/.test(value);
const reading = value => value && (typeof value.english === 'string' || value.english === null) &&
  (typeof value.serbian === 'string' || value.serbian === null) &&
  (value.english === null || singleLine(value.english)) &&
  (value.serbian === null || singleLine(value.serbian)) &&
  (value.english?.trim() || value.serbian?.trim());
const wisdomSummary = item => guid.test(item?.id) && guid.test(item.authorId) &&
  localized(item.authorName) && localized(item.quote) &&
  wisdomCategories.some(category => category.value === item.category) &&
  (typeof item.contributorName === 'string' || item.contributorName === null) &&
  typeof item.isCurrent === 'boolean' &&
  Array.isArray(item.currentCategories) &&
  item.currentCategories.every(type => wisdomCategories.some(category => category.value === type)) &&
  item.isCurrent === (item.currentCategories.length > 0) &&
  Array.isArray(item.furtherReading) && item.furtherReading.every(reading);

export const furtherReadingSuggestions = (items, language, prefix) => {
  const normalize = value => value.toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const search = normalize(prefix);
  const seen = new Set();
  return items.map(item => item[language]).filter(value => {
    if (!value || !normalize(value).startsWith(search) || seen.has(value)) return false;
    seen.add(value);
    return true;
  }).sort((left, right) => left.localeCompare(right, language === 'serbian' ? 'sr' : 'en'));
};
export const wisdomCategories = Object.freeze([
  { value: 'religious', labels: { en: 'Religious', sr: 'Религијска' } },
  { value: 'everyday', labels: { en: 'Secular', sr: 'Световна' } },
  { value: 'universal', labels: { en: 'Universal', sr: 'Свеопшта' } },
]);

export const wisdomCategoryLabel = (value, language = 'en') =>
  wisdomCategories.find(category => category.value === value)?.labels[language === 'sr' || language === 1 ? 'sr' : 'en'] ?? value;

export const createWisdomId = (now = Date.now(), crypto = globalThis.crypto) => {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  let timestamp = BigInt(now);
  for (let index = 5; index >= 0; index -= 1) {
    bytes[index] = Number(timestamp & 255n);
    timestamp >>= 8n;
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x70;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map(value => value.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};

export const WisdomErrorCode = Object.freeze({
  INVALID: 'invalid',
  MISSING: 'missing',
  CONFLICT: 'conflict',
  RECENT: 'recent',
  SESSION: 'session',
  SERVER: 'server',
});

export class WisdomError extends Error {
  constructor(code) {
    super(code);
    this.name = 'WisdomError';
    this.code = code;
  }
}

const wisdomErrors = {
  en: {
    [WisdomErrorCode.INVALID]: 'Check both languages, category, author, and further reading.',
    [WisdomErrorCode.MISSING]: 'The wisdom or author no longer exists.',
    [WisdomErrorCode.CONFLICT]: 'This change conflicts with current editorial data. Replace the current wisdom before deleting it.',
    fallback: 'Wisdoms could not be loaded or saved. Try again.',
  },
  sr: {
    [WisdomErrorCode.INVALID]: 'Проверите оба језика, категорију, аутора и додатно штиво.',
    [WisdomErrorCode.MISSING]: 'Мудрост или аутор више не постоји.',
    [WisdomErrorCode.CONFLICT]: 'Ова измена је у сукобу са уредничким подацима. Пре брисања замените тренутну мудрост.',
    fallback: 'Мудрости нису учитане или сачуване. Покушајте поново.',
  },
};

export const wisdomErrorText = (error, language = 'en') => {
  const messages = wisdomErrors[language === 'sr' || language === 1 ? 'sr' : 'en'];
  return messages[error?.code] ?? messages.fallback;
};

export const isWisdomEditorStepValid = (form, step) => {
  if (step === 0) return guid.test(form?.authorId ?? '');
  if (step === 1) return Boolean(form?.quote?.[0]?.trim());
  if (step === 2) return Boolean(form?.quote?.[1]?.trim());
  if (step === 3) return true;
  if (step === 4) {
    const values = form?.elaboration ?? [];
    return values.length === 2 && (values.every(value => !value.trim()) || values.every(value => value.trim()));
  }
  if (step === 5) return Array.isArray(form?.furtherReading) && form.furtherReading.every(item =>
    singleLine(item.english) && singleLine(item.serbian) && (item.english.trim() || item.serbian.trim()));
  if (step === 6) return wisdomCategories.some(category => category.value === form?.category);
  return false;
};

export const isWisdomDetail = value => Boolean(value && guid.test(value.id) && guid.test(value.authorId) &&
  localized(value.authorName) && localized(value.quote) && optionalLocalized(value.elaboration) &&
  Array.isArray(value.furtherReading) && value.furtherReading.every(reading) &&
  wisdomCategories.some(category => category.value === value.category) &&
  (typeof value.contributorName === 'string' || value.contributorName === null) && typeof value.isCurrent === 'boolean');

const problem = async response => {
  try { return await response.json(); } catch { return null; }
};

const checked = async response => {
  if (response.status === 400) throw new WisdomError(WisdomErrorCode.INVALID);
  if (response.status === 401) throw new WisdomError(WisdomErrorCode.SESSION);
  if (response.status === 404) throw new WisdomError(WisdomErrorCode.MISSING);
  if (response.status === 409) {
    const value = await problem(response);
    throw new WisdomError(value?.title === 'Recent wisdom confirmation required' ? WisdomErrorCode.RECENT : WisdomErrorCode.CONFLICT);
  }
  if (!response.ok) throw new WisdomError(WisdomErrorCode.SERVER);
  return response;
};

const contentPayload = request => ({
  authorId: request.authorId,
  quote: request.quote,
  elaboration: request.elaboration,
  furtherReading: request.furtherReading,
  category: request.category,
});

export const createWisdomPayload = request => ({ id: request.id, ...contentPayload(request) });
export const updateWisdomPayload = contentPayload;
export const acceptSubmissionPayload = request => ({ wisdomId: request.wisdomId, ...contentPayload(request) });

export const submissionAuthorSelection = submission => ({
  authorId: submission.authorId ?? null,
  proposedAuthorName: submission.proposedAuthorName?.trim() || null,
});

export const populateSubmissionContent = (form, submission, targetLanguage) => {
  const index = targetLanguage === 'sr' || targetLanguage === 1 ? 1 : 0;
  const quote = ['', ''];
  quote[index] = submission.quote;
  const elaboration = ['', ''];
  if (submission.elaboration) elaboration[index] = submission.elaboration;
  return { ...form, quote, elaboration };
};

export const submissionTranslationPlaceholder = (submission, targetLanguage, field, index) => {
  const submittedIndex = targetLanguage === 'sr' || targetLanguage === 1 ? 1 : 0;
  if (!submission || index === submittedIndex) return '';
  return field === 'quote' ? submission.quote : submission.elaboration ?? '';
};

export const createWisdomClient = (auth = editorAuth) => {
  let readingCache;
  const json = (path, method, body) => auth.authenticatedFetch(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return {
    listAll: async signal => {
      const value = await (await checked(await auth.authenticatedFetch('/api/wisdom/all', { signal }))).json();
      if (!Array.isArray(value) || !value.every(wisdomSummary)) throw new WisdomError(WisdomErrorCode.INVALID);
      return value;
    },
    furtherReading: () => readingCache ??= (async () => {
      const value = await (await checked(await auth.authenticatedFetch('/api/wisdom/further-reading'))).json();
      if (!Array.isArray(value) || !value.every(item => item &&
        (item.english === null || singleLine(item.english)) &&
        (item.serbian === null || singleLine(item.serbian)))) throw new WisdomError(WisdomErrorCode.INVALID);
      return value;
    })().catch(error => { readingCache = undefined; throw error; }),
    list: async ({ search = '', authorId, category = 'all', sort = 'quoteEnglish', direction = 'asc', page = 1, pageSize = 20, signal } = {}) => {
      const query = new URLSearchParams({ search, category, sort, direction, page: String(page), pageSize: String(pageSize) });
      if (authorId) query.set('authorId', authorId);
      const response = await checked(await auth.authenticatedFetch(`/api/wisdom?${query}`, { signal }));
      const value = await response.json();
      if (!value || !Array.isArray(value.items) || value.page !== page || value.pageSize !== pageSize ||
        !Number.isInteger(value.totalCount) || value.totalCount < 0 || !value.items.every(wisdomSummary)) {
        throw new WisdomError(WisdomErrorCode.INVALID);
      }
      return value;
    },
    get: async (id, signal) => {
      const value = await (await checked(await auth.authenticatedFetch(`/api/wisdom/${id}`, { signal }))).json();
      if (!isWisdomDetail(value)) throw new WisdomError(WisdomErrorCode.INVALID);
      return value;
    },
    create: async request => {
      const value = await (await checked(await json('/api/wisdom', 'POST', createWisdomPayload(request)))).json();
      if (!isWisdomDetail(value)) throw new WisdomError(WisdomErrorCode.INVALID);
      readingCache = undefined;
      return value;
    },
    accept: async (submissionId, request) => {
      const value = await (await checked(await json(`/api/wisdom/submissions/${submissionId}/accept`, 'POST', acceptSubmissionPayload(request)))).json();
      if (!isWisdomDetail(value)) throw new WisdomError(WisdomErrorCode.INVALID);
      readingCache = undefined;
      return value;
    },
    update: async (id, request) => {
      const value = await (await checked(await json(`/api/wisdom/${id}`, 'PUT', updateWisdomPayload(request)))).json();
      if (!isWisdomDetail(value)) throw new WisdomError(WisdomErrorCode.INVALID);
      readingCache = undefined;
      return value;
    },
    delete: async id => {
      const response = await checked(await auth.authenticatedFetch(`/api/wisdom/${id}`, { method: 'DELETE' }));
      readingCache = undefined;
      return response;
    },
    forceToday: async (wisdomId, confirmed = false) => {
      const value = await (await checked(await json('/api/wisdom/force-today', 'POST', { wisdomId, confirmed }))).json();
      if (value?.wisdomId !== wisdomId || Number.isNaN(Date.parse(value.selectedAtUtc))) throw new WisdomError(WisdomErrorCode.INVALID);
      return value;
    },
  };
};

export const wisdomClient = createWisdomClient();
