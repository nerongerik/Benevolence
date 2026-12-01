import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { editorAuth } from '../helpers/editorAuth.mjs';

const SessionContext = createContext(null);
const loading = { status: 'loading', editor: null, persistent: true };

export const SessionProvider = ({ children }) => {
  const [session, setSession] = useState(loading);
  const lifecycle = useRef(0);

  const restore = useCallback(async () => {
    const operation = ++lifecycle.current;
    setSession(current => current.status === 'authenticated' ? current : loading);
    try {
      const result = await editorAuth.restore();
      if (operation === lifecycle.current) setSession(result);
      return result;
    } catch (error) {
      if (error?.code !== 'stale') throw error;
      return null;
    }
  }, []);

  useEffect(() => {
    let active = true;
    const applyRestore = async () => {
      const operation = ++lifecycle.current;
      try {
        const result = await editorAuth.restore();
        if (active && operation === lifecycle.current) setSession(result);
      } catch (error) {
        if (error?.code !== 'stale') throw error;
      }
    };
    applyRestore();
    const unsubscribe = editorAuth.subscribe(() => {
      setSession(loading);
      applyRestore();
    });
    return () => { active = false; lifecycle.current += 1; unsubscribe(); };
  }, []);

  const value = useMemo(() => ({
    ...session,
    login: async (usernameOrEmail, password) => {
      const operation = ++lifecycle.current;
      const result = await editorAuth.login(usernameOrEmail, password);
      if (operation === lifecycle.current) setSession(result);
      return result;
    },
    logout: async () => {
      const operation = ++lifecycle.current;
      const revoked = await editorAuth.logout();
      if (operation === lifecycle.current) {
        setSession({ status: 'anonymous', editor: null, persistent: session.persistent, remoteRevocationSucceeded: revoked });
      }
      return revoked;
    },
    restore,
  }), [restore, session]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
};

export const useSession = () => {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside SessionProvider.');
  return value;
};
