const ORIGIN_PATH_PATTERN = /^\/$/;

export const getApiOrigin = (value = process.env.EXPO_PUBLIC_API_URL) => {
  if (typeof value !== 'string' || value.trim().length === 0) return null;

  try {
    const url = new URL(value.trim());
    if (!['http:', 'https:'].includes(url.protocol) || !ORIGIN_PATH_PATTERN.test(url.pathname)) return null;
    if (url.search || url.hash || url.username || url.password) return null;
    return url.origin;
  } catch {
    return null;
  }
};
