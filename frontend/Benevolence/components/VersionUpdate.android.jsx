import { createContext, useContext, useEffect, useState } from 'react';
import * as Application from 'expo-application';
import { usePathname } from 'expo-router';
import { Linking, Modal, Pressable, StyleSheet, Text, Vibration, View } from 'react-native';
import { Language } from '../constants/languages.mjs';
import { fonts } from '../constants/theme';
import { useAppState } from '../contexts/AppStateContext';
import { updatePromptShowsFog } from '../helpers/wisdomPresentation.mjs';
import { updateStatus } from '../helpers/versionCheck.mjs';

const VERSION_URL = 'https://www.dobrotoljublje.com/version.json';
const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.nerongerik.benevolence';
const VersionUpdateContext = createContext(false);

export const useVersionUpdateBlocked = () => useContext(VersionUpdateContext);

export default function VersionUpdate({ children }) {
  const pathname = usePathname();
  const { clearSavedWisdom, hydrated, language, reveal, wisdomState } = useAppState();
  const [status, setStatus] = useState(null);
  const [dismissed, setDismissed] = useState(false);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let mounted = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    (async () => {
      try {
        const response = await fetch(VERSION_URL, { cache: 'no-store', signal: controller.signal });
        const { android } = await response.json();
        const result = updateStatus(Application.nativeApplicationVersion, android);
        if (mounted && result) {
          setStatus(result);
          Vibration.vibrate(30);
        }
      } catch (error) {
        if (mounted && !controller.signal.aborted) {
          console.warn('Android version check failed; continuing without an update prompt', error);
        }
      } finally {
        clearTimeout(timeout);
        if (mounted) setChecking(false);
      }
    })();
    return () => { mounted = false; clearTimeout(timeout); controller.abort(); };
  }, []);

  useEffect(() => {
    if (hydrated && status) clearSavedWisdom();
  }, [clearSavedWisdom, hydrated, status]);

  const optional = status === 'available';
  const visible = hydrated && (status === 'required' || (optional && !dismissed));
  const firstReveal = updatePromptShowsFog(pathname, wisdomState, reveal);
  const serbian = language === Language.SERBIAN;
  return (
    <VersionUpdateContext.Provider value={checking || visible}>
      {children}
      <Modal animationType="fade" navigationBarTranslucent onRequestClose={() => {}} statusBarTranslucent transparent visible={visible}>
        <View accessibilityViewIsModal style={[styles.overlay, !firstReveal && styles.blackOverlay]}>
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
          {optional && <Pressable accessibilityRole="button" onPress={() => setDismissed(true)} style={styles.dismiss}>
            <Text style={styles.dismissText}>{serbian ? 'Касније' : 'Later'}</Text>
          </Pressable>}
          </View>
        </View>
      </Modal>
    </VersionUpdateContext.Provider>
  );
}

const styles = StyleSheet.create({
  overlay: { alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.72)', flex: 1, justifyContent: 'center' },
  blackOverlay: { backgroundColor: '#000' },
  card: { alignItems: 'center', backgroundColor: '#373027', borderColor: 'rgba(255,250,240,0.2)', borderRadius: 3, borderWidth: 1, marginHorizontal: 25, maxWidth: 390, padding: 24, width: '86%' },
  title: { color: '#fffaf0', fontFamily: fonts.editorial, fontSize: 20, marginBottom: 12, textAlign: 'center' },
  body: { color: 'rgba(255,250,240,0.72)', fontFamily: fonts.editorial, fontSize: 14, lineHeight: 22, marginBottom: 24, textAlign: 'center' },
  button: { alignItems: 'center', backgroundColor: '#d8ae70', borderRadius: 3, justifyContent: 'center', minHeight: 44, paddingHorizontal: 32 },
  buttonText: { color: '#2b251e', fontFamily: fonts.editorial, fontSize: 14, fontWeight: '600' },
  dismiss: { marginTop: 16, padding: 8 },
  dismissText: { color: 'rgba(255,250,240,0.72)', fontFamily: fonts.editorial, fontSize: 14 },
});
