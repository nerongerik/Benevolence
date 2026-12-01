export const AppStateProvider = ({ children }) => children;

export const useAppState = () => {
  throw new Error('Application state is available only on Android.');
};
