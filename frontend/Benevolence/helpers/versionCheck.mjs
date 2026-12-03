const isOutdated = (installed, target) => {
  const a = installed.split('.').map(Number);
  const b = target.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if ((a[i] ?? 0) < (b[i] ?? 0)) return true;
    if ((a[i] ?? 0) > (b[i] ?? 0)) return false;
  }
  return false;
};

export const updateStatus = (installed, { minimumVersion, currentVersion }) => {
  if (isOutdated(installed, minimumVersion)) return 'required';
  if (isOutdated(installed, currentVersion)) return 'available';
  return null;
};
