import { editorAuth } from './editorAuth.mjs';

const guid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const item = value => value && guid.test(value.id) && guid.test(value.submissionId) &&
  typeof value.date === 'string' && !Number.isNaN(Date.parse(value.date)) && typeof value.read === 'boolean' &&
  typeof value.signingName === 'string' && typeof value.email === 'string' &&
  (value.language === 0 || value.language === 1) && (value.authorId === null || guid.test(value.authorId)) &&
  (value.proposedAuthorName === null || typeof value.proposedAuthorName === 'string') &&
  typeof value.quote === 'string' && (value.elaboration === null || typeof value.elaboration === 'string');

export const InboxErrorCode = Object.freeze({ INVALID: 'invalid', MISSING: 'missing', SESSION: 'session', SERVER: 'server' });
export class InboxError extends Error {
  constructor(code) { super(code); this.name = 'InboxError'; this.code = code; }
}

const checked = response => {
  if (response.status === 401) throw new InboxError(InboxErrorCode.SESSION);
  if (response.status === 404) throw new InboxError(InboxErrorCode.MISSING);
  if (!response.ok) throw new InboxError(InboxErrorCode.SERVER);
  return response;
};

export const createInboxClient = (auth = editorAuth) => ({
  list: async ({ direction = 'desc', page = 1, pageSize = 20, signal } = {}) => {
    const query = new URLSearchParams({ direction, page: String(page), pageSize: String(pageSize) });
    const value = await checked(await auth.authenticatedFetch(`/api/inbox?${query}`, { signal })).json();
    if (!value || value.page !== page || value.pageSize !== pageSize || !Number.isInteger(value.totalCount) ||
      !Array.isArray(value.items) || !value.items.every(item)) throw new InboxError(InboxErrorCode.INVALID);
    return value;
  },
  get: async (id, signal) => {
    const value = await checked(await auth.authenticatedFetch(`/api/inbox/${id}`, { signal })).json();
    if (!item(value)) throw new InboxError(InboxErrorCode.INVALID);
    return value;
  },
  markRead: async ids => checked(await auth.authenticatedFetch('/api/inbox/read', {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ inboxEntryIds: ids }),
  })),
  delete: async id => checked(await auth.authenticatedFetch(`/api/inbox/${id}`, { method: 'DELETE' })),
});

export const inboxClient = createInboxClient();
export const displayedUnreadIds = page => page?.items.filter(item => !item.read).map(item => item.id) ?? [];
