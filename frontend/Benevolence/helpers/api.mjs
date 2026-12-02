import { getApiOrigin } from '../constants/api.mjs';
import { RequestTimeoutError, withRequestTimeout } from './requestTimeout.mjs';

export const DAILY_WISDOM_TIMEOUT_MS = 30_000;

const GUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const nonblank = (value) => typeof value === 'string' && value.trim().length > 0;
const singleLine = (value) => typeof value === 'string' && !/[\r\n]/.test(value);
const localized = (value) => Array.isArray(value) && value.length === 2 && value.every(nonblank);
const optionalText = (value) => value === null || singleLine(value);
const audiences = ['religious', 'universal', 'everyday'];

export const ApiErrorCode = Object.freeze({
  CONFIGURATION: 'configuration',
  MISSING: 'missing',
  NETWORK: 'network',
  SERVER: 'server',
  INVALID: 'invalid',
  TIMEOUT: 'timeout',
});

export class ApiError extends Error {
  constructor(code) {
    super(code);
    this.name = 'ApiError';
    this.code = code;
  }
}

export const isDailyWisdom = (value) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (!audiences.includes(value.audience)) return false;
  if (!GUID_PATTERN.test(value.id) || !GUID_PATTERN.test(value.authorId)) return false;
  if (!localized(value.quote) || !localized(value.authorName)) return false;
  if (value.elaboration !== null && !localized(value.elaboration)) return false;
  if (!['religious', 'everyday', 'universal'].includes(value.category) || !Array.isArray(value.authorImageUrls) || value.authorImageUrls.length === 0) return false;
  if (!value.authorImageUrls.every(url => {
    try {
      return nonblank(url) && ['http:', 'https:'].includes(new URL(url).protocol);
    } catch {
      return false;
    }
  })) return false;
  if (!Array.isArray(value.furtherReading) || !value.furtherReading.every(item => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
    return optionalText(item.english) && optionalText(item.serbian) && (nonblank(item.english) || nonblank(item.serbian));
  })) return false;
  if (value.contributor !== null && (!value.contributor || !nonblank(value.contributor.signingName))) return false;
  return value.selection && nonblank(value.selection.selectedAtUtc) && value.selection.selectedAtUtc.endsWith('Z') && !Number.isNaN(Date.parse(value.selection.selectedAtUtc));
};

export const fetchDailyWisdom = async ({
  type = 'universal', signal, fetchImpl = fetch, origin, timeoutMs = DAILY_WISDOM_TIMEOUT_MS, timing,
} = {}) => {
  const apiOrigin = getApiOrigin(origin);
  if (!apiOrigin) throw new ApiError(ApiErrorCode.CONFIGURATION);
  if (!audiences.includes(type)) throw new ApiError(ApiErrorCode.INVALID);
  try {
    return await withRequestTimeout(async requestSignal => {
      let response;
      try {
        response = await fetchImpl(`${apiOrigin}/api/wisdom/daily?type=${encodeURIComponent(type)}`, { signal: requestSignal });
      } catch (error) {
        if (error?.name === 'AbortError') throw error;
        throw new ApiError(ApiErrorCode.NETWORK);
      }

      if (response.status === 404) throw new ApiError(ApiErrorCode.MISSING);
      if (!response.ok) throw new ApiError(ApiErrorCode.SERVER);

      let payload;
      try {
        payload = await response.json();
      } catch (error) {
        if (error?.name === 'AbortError') throw error;
        throw new ApiError(ApiErrorCode.INVALID);
      }
      if (!isDailyWisdom(payload) || payload.audience !== type) throw new ApiError(ApiErrorCode.INVALID);
      return payload;
    }, { signal, timeoutMs, ...timing });
  } catch (error) {
    if (error instanceof RequestTimeoutError) throw new ApiError(ApiErrorCode.TIMEOUT);
    if (error?.name === 'AbortError') throw error;
    if (error instanceof ApiError) throw error;
    throw new ApiError(ApiErrorCode.NETWORK);
  }
};
