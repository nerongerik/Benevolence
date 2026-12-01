import { Redirect } from 'expo-router';
import { Platform } from 'react-native';
import WebLogin from '../components/WebLogin';
import WebSessionLoading from '../components/WebSessionLoading';
import { useSession } from '../contexts/SessionContext';
import { webPageMetadata } from '../helpers/webMetadata.mjs';

export const generateMetadata = () => webPageMetadata('/login');

export default function Login() {
  const session = useSession();
  if (Platform.OS !== 'web') return <Redirect href="/wisdom" />;
  if (session.status === 'loading') return <WebSessionLoading />;
  if (session.status === 'authenticated') return <Redirect href="/dashboard" />;
  return <WebLogin />;
}
