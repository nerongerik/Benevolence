import { Redirect } from 'expo-router';
import { webPageMetadata } from '../helpers/webMetadata.mjs';

export const generateMetadata = () => webPageMetadata('/contributing');

export default function Contributing() {
  return <Redirect href="/submissions" />;
}
