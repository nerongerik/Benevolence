import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import NotificationLifecycle from '../components/NotificationLifecycle';
import VersionUpdate from '../components/VersionUpdate';
import MobileRouteGuard from '../components/MobileRouteGuard';
import WebBrowserPolicy from '../components/WebBrowserPolicy';
import WebMetadata from '../components/WebMetadata';
import { AppStateProvider } from '../contexts/AppStateContext';
import { SessionProvider } from '../contexts/SessionContext';
import { WebLanguageProvider } from '../contexts/WebLanguageContext';
import { colors, fonts } from '../constants/theme';

if (Platform.OS === 'android') SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts([{
    fontFamily: fonts.editorial,
    fontDefinitions: [
      { path: require('../public/fonts/Literata-Regular.ttf'), weight: 400, style: 'normal' },
      { path: require('../public/fonts/Literata-Medium.ttf'), weight: 500, style: 'normal' },
      { path: require('../public/fonts/Literata-SemiBold.ttf'), weight: 600, style: 'normal' },
      { path: require('../public/fonts/Literata-Bold.ttf'), weight: 700, style: 'normal' },
      { path: require('../public/fonts/Literata-Italic.ttf'), weight: 400, style: 'italic' },
    ],
  }]);

  if (Platform.OS === 'android' && !fontsLoaded && !fontError) return null;

  return (
    <SafeAreaProvider>
      <WebLanguageProvider>
        <WebMetadata />
        <SessionProvider>
          <AppStateProvider>
            <StatusBar style="light" />
            <WebBrowserPolicy />
            <VersionUpdate>
              <MobileRouteGuard>
                <NotificationLifecycle />
                <Stack screenOptions={{ contentStyle: { backgroundColor: colors.background }, headerShown: false }} />
              </MobileRouteGuard>
            </VersionUpdate>
          </AppStateProvider>
        </SessionProvider>
      </WebLanguageProvider>
    </SafeAreaProvider>
  );
}
