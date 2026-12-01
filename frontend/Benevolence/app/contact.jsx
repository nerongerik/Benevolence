import { Redirect } from 'expo-router';
import { Platform } from 'react-native';
import WebContact from '../components/WebContact';
import { webPageMetadata } from '../helpers/webMetadata.mjs';

export const generateMetadata = () => webPageMetadata('/contact');

export default function Contact() {
  if (Platform.OS !== 'web') return <Redirect href="/wisdom" />;
  return <WebContact />;
}
