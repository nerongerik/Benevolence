export class RequestTimeoutError extends Error {
  constructor() {
    super('Request timed out.');
    this.name = 'RequestTimeoutError';
  }
}

const abortError = signal => {
  if (signal?.reason instanceof Error) return signal.reason;
  const error = new Error('Request aborted.');
  error.name = 'AbortError';
  return error;
};

export const withRequestTimeout = async (
  task,
  { signal, timeoutMs, setTimer = setTimeout, clearTimer = clearTimeout } = {},
) => {
  if (signal?.aborted) throw abortError(signal);
  const controller = new AbortController();
  let rejectDeadline;
  const deadline = new Promise((_, reject) => { rejectDeadline = reject; });
  const cancel = () => {
    rejectDeadline(abortError(signal));
    controller.abort();
  };
  signal?.addEventListener('abort', cancel, { once: true });
  if (signal?.aborted) cancel();
  const timer = setTimer(() => {
    rejectDeadline(new RequestTimeoutError());
    controller.abort();
  }, timeoutMs);

  try {
    return await Promise.race([Promise.resolve().then(() => task(controller.signal)), deadline]);
  } finally {
    clearTimer(timer);
    signal?.removeEventListener('abort', cancel);
  }
};
