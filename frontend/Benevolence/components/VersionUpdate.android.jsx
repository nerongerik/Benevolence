import { createContext, useContext, useEffect, useState } from 'react';
import * as Application from 'expo-application';
import { usePathname } from 'expo-router';
import { ActivityIndicator, Linking, Modal, Pressable, StyleSheet, Text, Vibration, View } from 'react-native';
import { Language } from '../constants/languages.mjs';
import { fonts } from '../constants/theme';
import { useAppState } from '../contexts/AppStateContext';
import { updatePromptShowsFog } from '../helpers/wisdomPresentation.mjs';
import { checkAndroidVersion } from '../helpers/versionCheck.mjs';

const VERSION_URL = 'https://www.dobrotoljublje.com/version.json';
const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.nerongerik.benevolence';
const VersionUpdateContext = createContext(false);

export const useVersionUpdateBlocked = () => useContext(VersionUpdateContext);

export default function VersionUpdate({ children }) {
  const pathname = usePathname();
  const { clearSavedWisdom, hydrated, language, resumeWisdomAfterUpdate, reveal, wisdomState } = useAppState();
  const [status, setStatus] = useState(null);
  const [dismissed, setDismissed] = useState(false);
  const [phase, setPhase] = useState('checking');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    checkAndroidVersion({
      installed: Application.nativeApplicationVersion,
      url: VERSION_URL,
      signal: controller.signal,
    }).then(result => {
      if (controller.signal.aborted) return;
      setStatus(result);
      setPhase(result ? 'clearing' : 'done');
      if (result) Vibration.vibrate(30);
    }).catch(error => {
      if (controller.signal.aborted) return;
      console.warn('Android version check failed', error);
      setPhase('error');
    });
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => {
    if (!hydrated || phase !== 'clearing') return undefined;
    let active = true;
    clearSavedWisdom().then(() => {
      if (active) setPhase('done');
    }).catch(error => {
      if (!active) return;
      console.warn('Could not clear saved wisdom for update', error);
      setPhase('clear-error');
    });
    return () => { active = false; };
  }, [clearSavedWisdom, hydrated, phase]);

  const optional = status === 'available';
  const visible = phase === 'done' && (status === 'required' || (optional && !dismissed));
  const blocked = phase !== 'done' || visible;
  const firstReveal = updatePromptShowsFog(pathname, wisdomState, reveal);
  const serbian = language === Language.SERBIAN;
  return (
    <VersionUpdateContext.Provider value={blocked}>
      {children}
      <Modal animationType="fade" navigationBarTranslucent onRequestClose={() => {}} statusBarTranslucent transparent visible={blocked}>
        <View accessibilityViewIsModal style={[styles.overlay, (!visible || !firstReveal) && styles.blackOverlay]}>
          {(phase === 'checking' || phase === 'clearing') && <ActivityIndicator color="#d8ae70" size="large" />}
          {(phase === 'error' || phase === 'clear-error') && <View style={styles.card}>
            <Text style={styles.title}>{phase === 'clear-error'
              ? serbian ? 'Припрема за ажурирање није успела' : 'Update preparation failed'
              : serbian ? 'Провера ажурирања није успела' : 'Update check failed'}</Text>
            <Text style={styles.body}>{phase === 'clear-error'
              ? serbian ? 'Није могуће очистити сачувану мудрост. Покушај поново.' : 'Could not clear saved wisdom. Try again.'
              : serbian ? 'Провери интернет везу и покушај поново.' : 'Check your connection and try again.'}</Text>
            <Pressable accessibilityRole="button" onPress={() => {
              if (phase === 'clear-error') setPhase('clearing');
              else { setPhase('checking'); setAttempt(value => value + 1); }
            }} style={styles.button}>
              <Text style={styles.buttonText}>{serbian ? 'Покушај поново' : 'Try again'}</Text>
            </Pressable>
          </View>}
          {visible && (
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
              {optional && <Pressable accessibilityRole="button" onPress={() => {
                setDismissed(true);
                resumeWisdomAfterUpdate();
              }} style={styles.dismiss}>
                <Text style={styles.dismissText}>{serbian ? 'Касније' : 'Later'}</Text>
              </Pressable>}
            </View>
          )}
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
