import { Redirect } from 'expo-router';
import { Platform } from 'react-native';
import WebPrivacy from '../components/WebPrivacy';
import { webPageMetadata } from '../helpers/webMetadata.mjs';

export const generateMetadata = () => webPageMetadata('/privacy');

export default function Privacy() {
  if (Platform.OS !== 'web') return <Redirect href="/wisdom" />;
  return <WebPrivacy />;
}
