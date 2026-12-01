export const webLanguageStorageKey = '@benevolence/web-language:v1';

export const isWebLanguage = value => value === 'en' || value === 'sr';

export const readWebLanguage = storage => {
  try {
    const value = storage?.getItem(webLanguageStorageKey);
    return isWebLanguage(value) ? value : 'en';
  } catch {
    return 'en';
  }
};

export const writeWebLanguage = (storage, language) => {
  if (!isWebLanguage(language)) return false;
  try {
    storage?.setItem(webLanguageStorageKey, language);
    return Boolean(storage);
  } catch {
    return false;
  }
};
