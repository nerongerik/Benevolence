import { withRequestTimeout } from './requestTimeout.mjs';

export const VERSION_CHECK_TIMEOUT_MS = 10_000;
export const VERSION_CHECK_RETRIES = 3;
export const VERSION_CHECK_RETRY_DELAY_MS = 1_000;

const isOutdated = (installed, target) => {
  const a = installed.split('.').map(Number);
  const b = target.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if ((a[i] ?? 0) < (b[i] ?? 0)) return true;
    if ((a[i] ?? 0) > (b[i] ?? 0)) return false;
  }
  return false;
};

export const updateStatus = (installed, { minimumVersion, currentVersion }) => {
  if (isOutdated(installed, minimumVersion)) return 'required';
  if (isOutdated(installed, currentVersion)) return 'available';
  return null;
};

export const checkAndroidVersion = async ({
  installed, url, signal, fetchImpl = fetch,
  timeoutMs = VERSION_CHECK_TIMEOUT_MS,
  retries = VERSION_CHECK_RETRIES,
  retryDelayMs = VERSION_CHECK_RETRY_DELAY_MS,
} = {}) => {
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await withRequestTimeout(async requestSignal => {
        const response = await fetchImpl(url, { cache: 'no-store', signal: requestSignal });
        if (!response.ok) throw new Error(`Version check returned ${response.status}`);
        const { android } = await response.json();
        if (!/^\d+(\.\d+){0,2}$/.test(android?.minimumVersion) ||
          !/^\d+(\.\d+){0,2}$/.test(android?.currentVersion)) {
          throw new Error('Invalid Android version response');
        }
        return updateStatus(installed, android);
      }, { signal, timeoutMs });
    } catch (error) {
      if (signal?.aborted || attempt === retries) throw error;
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, retryDelayMs);
        const onAbort = () => { clearTimeout(timer); reject(signal.reason ?? new Error('Version check aborted')); };
        signal?.addEventListener('abort', onAbort, { once: true });
        if (signal?.aborted) onAbort();
      });
    }
  }
};
