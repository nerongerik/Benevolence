export const SessionProvider = ({ children }) => children;

export const useSession = () => ({
  status: 'anonymous',
  editor: null,
  login: async () => { throw new Error('Editor authentication is web-only.'); },
  logout: async () => true,
  restore: async () => ({ status: 'anonymous', editor: null }),
});
