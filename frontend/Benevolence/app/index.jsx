import { Redirect } from 'expo-router';
import { Platform } from 'react-native';
import WebLanding from '../components/WebLanding';
import WebSessionLoading from '../components/WebSessionLoading';
import { useSession } from '../contexts/SessionContext';
import { webPageMetadata } from '../helpers/webMetadata.mjs';

export const generateMetadata = () => webPageMetadata('/');

export default function Index() {
  const session = useSession();
  if (Platform.OS === 'android') return <Redirect href="/wisdom" />;
  if (session.status === 'loading') return <WebSessionLoading />;
  if (session.status === 'authenticated') return <Redirect href="/dashboard" />;
  if (session.status === 'recoverable') return <Redirect href="/login" />;
  return <WebLanding />;
}
