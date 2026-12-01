import { Redirect } from 'expo-router';
import { webPageMetadata } from '../helpers/webMetadata.mjs';

export const generateMetadata = () => webPageMetadata('/settings');

export default function Settings() {
  return <Redirect href="/preferences" />;
}
