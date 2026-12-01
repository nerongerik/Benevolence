import { getApiOrigin } from '../constants/api.mjs';
import { RequestTimeoutError, withRequestTimeout } from './requestTimeout.mjs';

export const AUTHOR_SEARCH_TIMEOUT_MS = 30_000;
export const SUBMISSION_TIMEOUT_MS = 45_000;

const guid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const SubmissionErrorCode = Object.freeze({
  CONFIGURATION: 'configuration',
  NETWORK: 'network',
  INVALID: 'invalid',
  RATE_LIMITED: 'rate-limited',
  SERVER: 'server',
  TIMEOUT: 'timeout',
});

export class SubmissionError extends Error {
  constructor(code) {
    super(code);
    this.name = 'SubmissionError';
    this.code = code;
  }
}

const send = async (path, options, fetchImpl, origin, timeoutMs, timing) => {
  const apiOrigin = getApiOrigin(origin);
  if (!apiOrigin) throw new SubmissionError(SubmissionErrorCode.CONFIGURATION);
  try {
    return await withRequestTimeout(async signal => {
      let response;
      try {
        response = await fetchImpl(`${apiOrigin}${path}`, { ...options, signal });
      } catch (error) {
        if (error?.name === 'AbortError') throw error;
        throw new SubmissionError(SubmissionErrorCode.NETWORK);
      }
      if (response.status === 400) throw new SubmissionError(SubmissionErrorCode.INVALID);
      if (response.status === 429) throw new SubmissionError(SubmissionErrorCode.RATE_LIMITED);
      if (!response.ok) throw new SubmissionError(SubmissionErrorCode.SERVER);
      try {
        return await response.json();
      } catch (error) {
        if (error?.name === 'AbortError') throw error;
        throw new SubmissionError(SubmissionErrorCode.SERVER);
      }
    }, { signal: options.signal, timeoutMs, ...timing });
  } catch (error) {
    if (error instanceof RequestTimeoutError) throw new SubmissionError(SubmissionErrorCode.TIMEOUT);
    if (error?.name === 'AbortError') throw error;
    if (error instanceof SubmissionError) throw error;
    throw new SubmissionError(SubmissionErrorCode.NETWORK);
  }
};

export const searchSubmissionAuthors = async (
  search, {
    page = 1, pageSize = 10, signal, fetchImpl = fetch, origin,
    timeoutMs = AUTHOR_SEARCH_TIMEOUT_MS, timing,
  } = {}) => {
  const query = new URLSearchParams({ search, page: String(page), pageSize: String(pageSize) });
  const value = await send(`/api/authors/autocomplete?${query}`, { signal }, fetchImpl, origin, timeoutMs, timing);
  if (!value || value.page !== page || value.pageSize !== pageSize || !Number.isInteger(value.totalCount) ||
    !Array.isArray(value.items) || !value.items.every(item => guid.test(item?.id) &&
      Array.isArray(item.name) && item.name.length === 2 && item.name.every(name => typeof name === 'string'))) {
    throw new SubmissionError(SubmissionErrorCode.SERVER);
  }
  return value;
};

export const createSubmission = async (submission, {
  signal, fetchImpl = fetch, origin, timeoutMs = SUBMISSION_TIMEOUT_MS, timing,
} = {}) => {
  const value = await send('/api/submissions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(submission),
    signal,
  }, fetchImpl, origin, timeoutMs, timing);
  if (!guid.test(value?.id) || typeof value.submittedAtUtc !== 'string' || Number.isNaN(Date.parse(value.submittedAtUtc))) {
    throw new SubmissionError(SubmissionErrorCode.SERVER);
  }
  return value;
};
