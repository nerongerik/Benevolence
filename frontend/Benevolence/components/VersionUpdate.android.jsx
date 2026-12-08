import { useEffect, useState } from 'react';
import * as Application from 'expo-application';
import * as SplashScreen from 'expo-splash-screen';
import { Linking, Modal, Pressable, StyleSheet, Text, Vibration, View } from 'react-native';
import { Language } from '../constants/languages.mjs';
import { fonts } from '../constants/theme';
import { useAppState } from '../contexts/AppStateContext';
import { checkAndroidVersion } from '../helpers/versionCheck.mjs';

const VERSION_URL = 'https://www.dobrotoljublje.com/version.json';
const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.nerongerik.benevolence';
export default function VersionUpdate({ children }) {
  const { language } = useAppState();
  const [status, setStatus] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    checkAndroidVersion({
      installed: Application.nativeApplicationVersion,
      url: VERSION_URL,
      signal: controller.signal,
    }).then(result => {
      if (controller.signal.aborted) return;
      setStatus(result);
      if (result) Vibration.vibrate(30);
    }).catch(error => {
      if (controller.signal.aborted) return;
      console.warn('Android version check failed', error);
    });
    return () => controller.abort();
  }, []);

  const optional = status === 'available';
  const serbian = language === Language.SERBIAN;
  return (
    <>
      {children}
      {status && (
        <Modal navigationBarTranslucent onRequestClose={() => {}} onShow={() => SplashScreen.hideAsync()} statusBarTranslucent>
          <View accessibilityViewIsModal style={styles.overlay}>
            <View style={styles.card}>
              <Text style={styles.title}>{serbian
                ? optional ? 'Ажурирање доступно!' : 'Ажурирање неопходно!'
                : optional ? 'Update Available!' : 'Update Required!'}</Text>
              <Text style={styles.body}>
                {serbian
                  ? optional
                    ? 'Твоја апликација је застарела. Молимо да преузмеш нову верзију како би добио најновије исправке.'
                    : 'Твоја апликација је застарела. Преузми нову верзију како би наставио.'
                  : optional
                    ? 'Your app is outdated. Please update to gain access to new features and bug fixes.'
                    : 'Your app is outdated and no longer supported. Please update to continue.'}
              </Text>
              <Pressable accessibilityRole="button" onPress={() => Linking.openURL(PLAY_STORE_URL)} style={styles.button}>
                <Text style={styles.buttonText}>{serbian ? 'Ажурирај' : 'Update'}</Text>
              </Pressable>
              {optional && <Pressable accessibilityRole="button" onPress={() => setStatus(null)} style={styles.dismiss}>
                <Text style={styles.dismissText}>{serbian ? 'Касније' : 'Later'}</Text>
              </Pressable>}
            </View>
          </View>
        </Modal>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  overlay: { alignItems: 'center', backgroundColor: '#000', flex: 1, justifyContent: 'center' },
  card: { alignItems: 'center', backgroundColor: '#373027', borderColor: 'rgba(255,250,240,0.2)', borderRadius: 3, borderWidth: 1, marginHorizontal: 25, maxWidth: 390, padding: 24, width: '86%' },
  title: { color: '#fffaf0', fontFamily: fonts.editorial, fontSize: 20, marginBottom: 12, textAlign: 'center' },
  body: { color: 'rgba(255,250,240,0.72)', fontFamily: fonts.editorial, fontSize: 14, lineHeight: 22, marginBottom: 24, textAlign: 'center' },
  button: { alignItems: 'center', backgroundColor: '#d8ae70', borderRadius: 3, justifyContent: 'center', minHeight: 44, paddingHorizontal: 32 },
  buttonText: { color: '#2b251e', fontFamily: fonts.editorial, fontSize: 14, fontWeight: '600' },
  dismiss: { marginTop: 16, padding: 8 },
  dismissText: { color: 'rgba(255,250,240,0.72)', fontFamily: fonts.editorial, fontSize: 14 },
});
