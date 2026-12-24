import { editorAuth } from './editorAuth.mjs';

const guid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const localizedName = value => Array.isArray(value) && value.length === 2 && value.every(item => typeof item === 'string' && item.trim());
const imageUrl = value => {
  try {
    return typeof value === 'string' && ['http:', 'https:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
};
const uploadTicket = value => Number.isSafeInteger(value?.number) && value.number > 0 &&
  imageUrl(value.uploadUrl) && typeof value.expiresAtUtc === 'string' && !Number.isNaN(Date.parse(value.expiresAtUtc));
const authorListItem = item => guid.test(item?.id) && localizedName(item.name) &&
  Array.isArray(item.imageUrls) && item.imageUrls.every(imageUrl) &&
  Number.isInteger(item.wisdomCount) && item.wisdomCount >= 0;

export const AuthorErrorCode = Object.freeze({
  INVALID: 'invalid',
  MISSING: 'missing',
  CONFLICT: 'conflict',
  UPLOADS: 'uploads',
  SESSION: 'session',
  SERVER: 'server',
});

export class AuthorError extends Error {
  constructor(code, detail) {
    super(detail ?? code);
    this.name = 'AuthorError';
    this.code = code;
  }
}

const authorErrors = {
  en: {
    [AuthorErrorCode.MISSING]: 'The author no longer exists.',
    [AuthorErrorCode.INVALID]: 'Check the author names and PNG files.',
    [AuthorErrorCode.CONFLICT]: 'The author is still in use, or at least one image must remain.',
    [AuthorErrorCode.UPLOADS]: 'The images must be uploaded again. Your names and files are still here.',
    createConflict: 'This author save could not be completed safely. Retry the same save or check the Authors list.',
    fallback: 'Authors could not be loaded or saved. Try again.',
  },
  sr: {
    [AuthorErrorCode.MISSING]: 'Аутор више не постоји.',
    [AuthorErrorCode.INVALID]: 'Проверите имена аутора и PNG датотеке.',
    [AuthorErrorCode.CONFLICT]: 'Аутор је и даље у употреби или мора остати најмање једна слика.',
    [AuthorErrorCode.UPLOADS]: 'Слике се морају поново отпремити. Имена и датотеке су сачувани.',
    createConflict: 'Чување аутора није безбедно завршено. Покушајте исто чување или проверите списак аутора.',
    fallback: 'Аутори нису учитани или сачувани. Покушајте поново.',
  },
};

const errorLanguage = language => language === 'sr' || language === 1 ? 'sr' : 'en';

export const authorErrorText = (error, language = 'en') => {
  const messages = authorErrors[errorLanguage(language)];
  return messages[error?.code] ?? messages.fallback;
};

export const authorCreateErrorText = (error, language = 'en') => {
  const messages = authorErrors[errorLanguage(language)];
  if (error?.code === AuthorErrorCode.CONFLICT) return messages.createConflict;
  return messages[error?.code] ?? messages.fallback;
};

export const isAuthorDetail = value => Boolean(
  value && guid.test(value.id) && localizedName(value.name) && Array.isArray(value.images) && value.images.length > 0 &&
  value.images.every(image => Number.isSafeInteger(image?.number) && image.number > 0 && imageUrl(image.url))
);

export const isAuthorSelectionComplete = value => guid.test(value?.authorId ?? '');

const detail = async response => {
  try {
    const value = await response.json();
    return typeof value?.detail === 'string' ? value.detail : null;
  } catch {
    return null;
  }
};

const checked = async response => {
  if (response.status === 400) throw new AuthorError(AuthorErrorCode.INVALID, await detail(response));
  if (response.status === 401) throw new AuthorError(AuthorErrorCode.SESSION);
  if (response.status === 404) throw new AuthorError(AuthorErrorCode.MISSING);
  if (response.status === 409) {
    const message = await detail(response);
    throw new AuthorError(message?.includes('uploaded images were removed') ? AuthorErrorCode.UPLOADS : AuthorErrorCode.CONFLICT, message);
  }
  if (response.status === 503) throw new AuthorError(AuthorErrorCode.UPLOADS, await detail(response));
  if (!response.ok) throw new AuthorError(AuthorErrorCode.SERVER, await detail(response));
  return response;
};

export const preparedAfterCreateFailure = (prepared, error) =>
  [AuthorErrorCode.INVALID, AuthorErrorCode.UPLOADS].includes(error?.code) ? null : prepared;

const cancelPrepared = async (auth, prepared) => {
  try {
    await auth.authenticatedFetch('/api/authors/image-uploads/cancel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        authorId: prepared.authorId,
        numbers: prepared.numbers,
        binding: prepared.binding,
      }),
    });
  } catch {}
};

export const createAuthorClient = (auth = editorAuth, uploadFetch = globalThis.fetch) => ({
  listAll: async signal => {
    const value = await (await checked(await auth.authenticatedFetch('/api/authors/all', { signal }))).json();
    if (!Array.isArray(value) || !value.every(authorListItem)) throw new AuthorError(AuthorErrorCode.INVALID);
    return value;
  },
  list: async ({ search = '', usage = 'all', sort = 'nameEnglish', direction = 'asc', page = 1, pageSize = 20, signal } = {}) => {
    const query = new URLSearchParams({ search, usage, sort, direction, page: String(page), pageSize: String(pageSize) });
    const response = await checked(await auth.authenticatedFetch(`/api/authors?${query}`, { signal }));
    const value = await response.json();
    if (!value || !Array.isArray(value.items) || !Number.isInteger(value.totalCount) || value.totalCount < 0 ||
      value.page !== page || value.pageSize !== pageSize || !value.items.every(authorListItem)) {
      throw new AuthorError(AuthorErrorCode.INVALID);
    }
    return value;
  },
  get: async (id, signal) => {
    const value = await (await checked(await auth.authenticatedFetch(`/api/authors/${id}`, { signal }))).json();
    if (!isAuthorDetail(value)) throw new AuthorError(AuthorErrorCode.INVALID);
    return value;
  },
  prepareCreate: async (name, files, onProgress = () => {}) => {
    if (!localizedName(name) || !Array.isArray(files) || files.length < 1 || files.length > 5 ||
      files.some(file => !Number.isSafeInteger(file?.size) || file.size < 1 || file.size > 10 * 1024 * 1024) ||
      files.reduce((total, file) => total + file.size, 0) > 25 * 1024 * 1024) {
      throw new AuthorError(AuthorErrorCode.INVALID);
    }
    const response = await checked(await auth.authenticatedFetch('/api/authors/image-uploads', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, lengths: files.map(file => file.size) }),
    }));
    const value = await response.json();
    if (!guid.test(value?.authorId) || typeof value.binding !== 'string' || !value.binding ||
      !Array.isArray(value.uploads) || value.uploads.length !== files.length ||
      !value.uploads.every((item, index) => uploadTicket(item) && item.number === index + 1)) {
      throw new AuthorError(AuthorErrorCode.INVALID);
    }
    const prepared = Object.freeze({
      authorId: value.authorId,
      name: Object.freeze([...name]),
      numbers: Object.freeze(value.uploads.map(item => item.number)),
      binding: value.binding,
    });
    let completed = 0;
    const uploads = await Promise.allSettled(value.uploads.map(async (item, index) => {
      const upload = await uploadFetch(item.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': 'image/png', 'If-None-Match': '*' },
        body: files[index],
      });
      if (!upload.ok) throw new AuthorError(AuthorErrorCode.SERVER);
      completed += 1;
      onProgress(completed, files.length);
    }));
    if (uploads.some(item => item.status === 'rejected')) {
      await cancelPrepared(auth, prepared);
      throw new AuthorError(AuthorErrorCode.UPLOADS);
    }
    return prepared;
  },
  savePrepared: async prepared => {
    const value = await (await checked(await auth.authenticatedFetch('/api/authors', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(prepared),
    }))).json();
    if (!isAuthorDetail(value)) throw new AuthorError(AuthorErrorCode.INVALID);
    return value;
  },
  cancelCreate: prepared => cancelPrepared(auth, prepared),
  update: async (id, name) => {
    const value = await (await checked(await auth.authenticatedFetch(`/api/authors/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    }))).json();
    if (!isAuthorDetail(value)) throw new AuthorError(AuthorErrorCode.INVALID);
    return value;
  },
  addImages: async (id, files) => {
    const request = await checked(await auth.authenticatedFetch(`/api/authors/${id}/image-uploads`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lengths: files.map(file => file.size) }),
    }));
    const tickets = await request.json();
    if (!Array.isArray(tickets) || tickets.length !== files.length || !tickets.every(uploadTicket) ||
      new Set(tickets.map(ticket => ticket.number)).size !== tickets.length) {
      throw new AuthorError(AuthorErrorCode.INVALID);
    }
    const numbers = tickets.map(ticket => ticket.number);
    const cancel = async () => {
      try {
        await auth.authenticatedFetch(`/api/authors/${id}/image-uploads/cancel`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ numbers }),
        });
      } catch {}
    };
    try {
      const uploads = await Promise.allSettled(tickets.map((ticket, index) => uploadFetch(ticket.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': 'image/png', 'If-None-Match': '*' },
        body: files[index],
      })));
      if (uploads.some(result => result.status === 'rejected' || !result.value.ok)) {
        throw new AuthorError(AuthorErrorCode.SERVER);
      }
    } catch (error) {
      await cancel();
      throw error instanceof AuthorError ? error : new AuthorError(AuthorErrorCode.SERVER);
    }
    let value;
    try {
      value = await (await checked(await auth.authenticatedFetch(`/api/authors/${id}/image-uploads/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ numbers }),
      }))).json();
    } catch (error) {
      await cancel();
      throw error;
    }
    if (!isAuthorDetail(value)) throw new AuthorError(AuthorErrorCode.INVALID);
    return value;
  },
  removeImage: async (id, number) => {
    const response = await checked(await auth.authenticatedFetch(`/api/authors/${id}/images/${number}`, { method: 'DELETE' }));
    const value = await response.json();
    if (value?.removed !== true || typeof value.cleanupUncertain !== 'boolean') throw new AuthorError(AuthorErrorCode.INVALID);
    return value;
  },
  delete: async id => checked(await auth.authenticatedFetch(`/api/authors/${id}`, { method: 'DELETE' })),
});

export const authorClient = createAuthorClient();
