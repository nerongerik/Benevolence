import { useEffect, useState } from 'react';
import * as Application from 'expo-application';
import { Linking, Modal, Pressable, StyleSheet, Text, Vibration, View } from 'react-native';
import { fonts } from '../constants/theme';
import { updateStatus } from '../helpers/versionCheck.mjs';

const VERSION_URL = 'https://www.dobrotoljublje.com/version.json';
const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.nerongerik.benevolence';

export default function VersionUpdate() {
  const [status, setStatus] = useState(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const response = await fetch(VERSION_URL, { cache: 'no-store' });
        const { android } = await response.json();
        const result = updateStatus(Application.nativeApplicationVersion, android);
        if (mounted && result) {
          setStatus(result);
          Vibration.vibrate(30);
        }
      } catch {
        console.log('version check failed on Android - proceeding silently');
      }
    })();
    return () => { mounted = false; };
  }, []);

  const optional = status === 'available';
  return (
    <Modal animationType="fade" onRequestClose={() => {}} transparent visible={status === 'required' || (optional && !dismissed)}>
      <View accessibilityViewIsModal style={styles.overlay}>
        <View style={styles.card}>
          <Text style={styles.title}>{optional ? 'Update Available!' : 'Update Required!'}</Text>
          <Text style={styles.body}>
            {optional
              ? 'Your Benevolence version is outdated. Please update to gain access to new features and bug fixes.'
              : 'Your Benevolence version is outdated and no longer supported. Please update to continue.'}
          </Text>
          <Pressable accessibilityRole="button" onPress={() => Linking.openURL(PLAY_STORE_URL)} style={styles.button}>
            <Text style={styles.buttonText}>Update</Text>
          </Pressable>
          {optional && <Pressable accessibilityRole="button" onPress={() => setDismissed(true)} style={styles.dismiss}>
            <Text style={styles.dismissText}>Later</Text>
          </Pressable>}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.72)', flex: 1, justifyContent: 'center' },
  card: { alignItems: 'center', backgroundColor: '#373027', borderColor: 'rgba(255,250,240,0.2)', borderRadius: 3, borderWidth: 1, marginHorizontal: 25, maxWidth: 390, padding: 24, width: '86%' },
  title: { color: '#fffaf0', fontFamily: fonts.editorial, fontSize: 20, marginBottom: 12, textAlign: 'center' },
  body: { color: 'rgba(255,250,240,0.72)', fontFamily: fonts.editorial, fontSize: 14, lineHeight: 22, marginBottom: 24, textAlign: 'center' },
  button: { alignItems: 'center', backgroundColor: '#d8ae70', borderRadius: 3, justifyContent: 'center', minHeight: 44, paddingHorizontal: 32 },
  buttonText: { color: '#2b251e', fontFamily: fonts.editorial, fontSize: 14, fontWeight: '600' },
  dismiss: { marginTop: 16, padding: 8 },
  dismissText: { color: 'rgba(255,250,240,0.72)', fontFamily: fonts.editorial, fontSize: 14 },
});
