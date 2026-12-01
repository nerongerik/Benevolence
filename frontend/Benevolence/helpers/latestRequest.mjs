export const createLatestRequestGate = () => {
  let latest = 0;
  return {
    begin: () => ++latest,
    isCurrent: token => token === latest,
    invalidate: () => ++latest,
  };
};
