import OnboardingScreen from '../components/OnboardingScreen';
import { webPageMetadata } from '../helpers/webMetadata.mjs';

export const generateMetadata = () => webPageMetadata('/onboarding');

export default function Onboarding() {
  return <OnboardingScreen />;
}
