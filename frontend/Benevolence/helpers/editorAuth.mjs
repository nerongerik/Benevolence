import { getApiOrigin } from '../constants/api.mjs';

export const editorSessionKey = '@benevolence/editor-session:v1';

export const AuthErrorCode = Object.freeze({
  CONFIGURATION: 'configuration',
  INVALID_CREDENTIALS: 'invalid-credentials',
  NETWORK: 'network',
  RATE_LIMITED: 'rate-limited',
  REJECTED: 'rejected',
  SERVER: 'server',
  STALE: 'stale',
});

export class AuthError extends Error {
  constructor(code) {
    super(code);
    this.name = 'AuthError';
    this.code = code;
  }
}

const browserStorage = () => {
  try {
    return globalThis.window?.localStorage ?? null;
  } catch {
    return null;
  }
};

const validSession = value => Boolean(
  value &&
  typeof value === 'object' &&
  typeof value.accessToken === 'string' && value.accessToken.length > 0 &&
  typeof value.refreshToken === 'string' && value.refreshToken.length > 0 &&
  typeof value.accessTokenExpiresAtUtc === 'string' && !Number.isNaN(Date.parse(value.accessTokenExpiresAtUtc)) &&
  typeof value.revision === 'string' && value.revision.length > 0
);

const tokenExpiry = token => {
  try {
    const part = token.split('.')[1];
    if (!part) return 0;
    const normalized = part.replaceAll('-', '+').replaceAll('_', '/');
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
    return JSON.parse(atob(padded)).exp * 1000 || 0;
  } catch {
    return 0;
  }
};

export const isAccessUsable = (session, now = Date.now()) =>
  validSession(session) &&
  tokenExpiry(session.accessToken) > now + 30_000 &&
  Date.parse(session.accessTokenExpiresAtUtc) > now + 30_000;

const parseTokenResponse = value => {
  const session = {
    accessToken: value?.accessToken,
    refreshToken: value?.refreshToken,
    accessTokenExpiresAtUtc: value?.accessTokenExpiresAtUtc,
    revision: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`,
  };
  if (!validSession(session)) throw new AuthError(AuthErrorCode.SERVER);
  return session;
};

const parseEditor = value => value && typeof value.id === 'string' &&
  typeof value.username === 'string' && typeof value.email === 'string' &&
  (value.language === 0 || value.language === 1) ? value : null;

const readJson = async response => {
  try {
    return await response.json();
  } catch {
    throw new AuthError(AuthErrorCode.SERVER);
  }
};

export const createEditorAuthClient = ({
  fetchImpl = globalThis.fetch,
  locks = globalThis.navigator?.locks,
  now = () => Date.now(),
  origin,
  storage,
} = {}) => {
  storage ??= browserStorage();
  let epoch = 0;
  let memorySession = null;
  let persistent = Boolean(storage);
  let refreshPromise = null;
  let loginSequence = 0;
  let restoreSequence = 0;

  const apiOrigin = () => {
    const value = getApiOrigin(origin);
    if (!value) throw new AuthError(AuthErrorCode.CONFIGURATION);
    return value;
  };

  const read = () => {
    if (!storage || !persistent) return memorySession;
    let raw;
    try {
      raw = storage.getItem(editorSessionKey);
    } catch {
      persistent = false;
      return memorySession;
    }
    if (raw === null) return memorySession = null;
    try {
      const value = JSON.parse(raw);
      if (!validSession(value)) {
        storage.removeItem(editorSessionKey);
        return memorySession = null;
      }
      return memorySession = value;
    } catch {
      try {
        storage.removeItem(editorSessionKey);
      } catch {
        persistent = false;
      }
      return memorySession = null;
    }
  };

  const write = session => {
    memorySession = session;
    if (!storage || !persistent) return;
    try {
      if (session) storage.setItem(editorSessionKey, JSON.stringify(session));
      else storage.removeItem(editorSessionKey);
    } catch {
      persistent = false;
    }
  };

  const fetchResponse = async (path, options) => {
    try {
      return await fetchImpl(`${apiOrigin()}${path}`, options);
    } catch (error) {
      if (error instanceof AuthError) throw error;
      throw new AuthError(AuthErrorCode.NETWORK);
    }
  };

  const clearIfCurrent = snapshot => {
    const current = read();
    if (current?.revision === snapshot?.revision && current?.refreshToken === snapshot?.refreshToken) {
      epoch += 1;
      write(null);
    }
  };

  const doRefresh = async ({ force = false, snapshot = read() } = {}) => {
    if (!snapshot) throw new AuthError(AuthErrorCode.REJECTED);
    const run = async () => {
        const current = read();
        if (!current) throw new AuthError(AuthErrorCode.REJECTED);
        if (current.revision !== snapshot.revision || current.refreshToken !== snapshot.refreshToken) {
          if (isAccessUsable(current, now())) return current;
          snapshot = current;
        } else if (!force && isAccessUsable(current, now())) {
          return current;
        }

        const operationEpoch = epoch;
        const response = await fetchResponse('/api/auth/refresh', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken: snapshot.refreshToken }),
        });
        if (response.status === 401) {
          clearIfCurrent(snapshot);
          throw new AuthError(AuthErrorCode.REJECTED);
        }
        if (!response.ok) throw new AuthError(response.status === 429 ? AuthErrorCode.RATE_LIMITED : AuthErrorCode.SERVER);

        const next = parseTokenResponse(await readJson(response));
        const latest = read();
        if (epoch !== operationEpoch || latest?.revision !== snapshot.revision || latest?.refreshToken !== snapshot.refreshToken) {
          throw new AuthError(AuthErrorCode.STALE);
        }
        write(next);
        return next;
      };
    return locks?.request
      ? locks.request('benevolence-editor-refresh', { mode: 'exclusive' }, run)
      : run();
  };

  const refresh = options => {
    if (!refreshPromise) {
      refreshPromise = doRefresh(options).finally(() => { refreshPromise = null; });
    }
    return refreshPromise;
  };

  const authenticatedFetch = async (path, options = {}) => {
    let session = read();
    if (!session) throw new AuthError(AuthErrorCode.REJECTED);
    if (!isAccessUsable(session, now())) session = await refresh({ snapshot: session });

    const send = accessToken => fetchResponse(path, {
      ...options,
      headers: { ...options.headers, Authorization: `Bearer ${accessToken}` },
    });
    let response = await send(session.accessToken);
    if (response.status === 401) {
      session = await refresh({ force: true, snapshot: session });
      response = await send(session.accessToken);
      if (response.status === 401) clearIfCurrent(session);
    }
    return response;
  };

  const currentEditor = async () => {
    const response = await authenticatedFetch('/api/auth/session');
    if (response.status === 401) throw new AuthError(AuthErrorCode.REJECTED);
    if (!response.ok) throw new AuthError(AuthErrorCode.SERVER);
    const editor = parseEditor(await readJson(response));
    if (!editor) throw new AuthError(AuthErrorCode.SERVER);
    return editor;
  };

  const restore = async () => {
    const sequence = ++restoreSequence;
    const operationEpoch = epoch;
    if (!read()) return { status: 'anonymous', editor: null, persistent };
    try {
      const editor = await currentEditor();
      if (sequence !== restoreSequence || operationEpoch !== epoch || !read()) {
        throw new AuthError(AuthErrorCode.STALE);
      }
      return { status: 'authenticated', editor, persistent };
    } catch (error) {
      if (error?.code === AuthErrorCode.STALE) throw error;
      if (error?.code === AuthErrorCode.REJECTED) return { status: 'anonymous', editor: null, persistent };
      return { status: 'recoverable', editor: null, error: error?.code ?? AuthErrorCode.NETWORK, persistent };
    }
  };

  const login = async (usernameOrEmail, password) => {
    const sequence = ++loginSequence;
    const operationEpoch = epoch;
    const response = await fetchResponse('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ usernameOrEmail, password }),
    });
    if (response.status === 401) throw new AuthError(AuthErrorCode.INVALID_CREDENTIALS);
    if (!response.ok) throw new AuthError(response.status === 429 ? AuthErrorCode.RATE_LIMITED : AuthErrorCode.SERVER);
    const session = parseTokenResponse(await readJson(response));
    if (epoch !== operationEpoch || sequence !== loginSequence) throw new AuthError(AuthErrorCode.STALE);
    epoch += 1;
    write(session);
    return restore();
  };

  const logout = async () => {
    const session = read();
    epoch += 1;
    loginSequence += 1;
    restoreSequence += 1;
    write(null);
    if (!session) return true;
    try {
      const response = await fetchResponse('/api/auth/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: session.refreshToken }),
      });
      return response.ok;
    } catch {
      return false;
    }
  };

  const externalChange = () => {
    epoch += 1;
    loginSequence += 1;
    restoreSequence += 1;
    read();
  };

  const subscribe = listener => {
    if (!globalThis.window?.addEventListener) return () => {};
    const handleStorage = event => {
      if (event.key !== editorSessionKey) return;
      externalChange();
      listener();
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  };

  return { authenticatedFetch, externalChange, getSession: read, login, logout, refresh, restore, subscribe };
};

export const editorAuth = createEditorAuthClient();
