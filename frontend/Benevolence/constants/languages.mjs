export const Language = Object.freeze({
  ENGLISH: 0,
  SERBIAN: 1,
});

export const isLanguage = (value) => value === Language.ENGLISH || value === Language.SERBIAN;
