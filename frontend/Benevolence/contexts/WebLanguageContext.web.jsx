import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { isWebLanguage, readWebLanguage, webLanguageStorageKey, writeWebLanguage } from '../helpers/webLanguage.mjs';

const WebLanguageContext = createContext(null);

const browserStorage = () => {
  try {
    return globalThis.window?.localStorage ?? null;
  } catch {
    return null;
  }
};

export const WebLanguageProvider = ({ children }) => {
  const [language, setLanguageState] = useState('en');

  useEffect(() => {
    const storage = browserStorage();
    const requestedLanguage = new URLSearchParams(globalThis.window?.location.search).get('language');
    const initialLanguage = isWebLanguage(requestedLanguage) ? requestedLanguage : readWebLanguage(storage);
    setLanguageState(initialLanguage);
    if (isWebLanguage(requestedLanguage)) writeWebLanguage(storage, requestedLanguage);
    const synchronize = event => {
      if (event.key === webLanguageStorageKey) setLanguageState(isWebLanguage(event.newValue) ? event.newValue : 'en');
    };
    globalThis.window?.addEventListener('storage', synchronize);
    return () => globalThis.window?.removeEventListener('storage', synchronize);
  }, []);

  const setLanguage = useCallback(next => {
    if (!isWebLanguage(next)) return;
    setLanguageState(next);
    writeWebLanguage(browserStorage(), next);
  }, []);

  useEffect(() => {
    if (globalThis.document) globalThis.document.documentElement.lang = language === 'sr' ? 'sr-Cyrl' : 'en';
  }, [language]);

  const value = useMemo(() => ({ language, setLanguage }), [language, setLanguage]);
  return <WebLanguageContext.Provider value={value}>{children}</WebLanguageContext.Provider>;
};

export const useWebLanguage = () => {
  const value = useContext(WebLanguageContext);
  if (!value) throw new Error('useWebLanguage must be used inside WebLanguageProvider.');
  return value;
};
