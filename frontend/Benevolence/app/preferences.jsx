import PreferencesScreen from '../components/PreferencesScreen';
import { webPageMetadata } from '../helpers/webMetadata.mjs';

export const generateMetadata = () => webPageMetadata('/preferences');

export default function Preferences() {
  return <PreferencesScreen />;
}
