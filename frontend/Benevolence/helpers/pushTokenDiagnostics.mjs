export const classifyNativeTokenError = error => {
  const detail = `${error?.code ?? ''} ${error?.message ?? ''}`.toLowerCase();
  return detail.includes('firebaseapp') || detail.includes('firebase app')
    ? 'firebase-initialization'
    : 'native-token';
};
