export const nextOnboardingStep = ({ step, direction, notificationReady }) => {
  if (direction === 'previous') {
    if (step === 0) return 0;
    return step === 2 && !notificationReady ? 0 : step - 1;
  }
  return Math.min(2, step + 1);
};
