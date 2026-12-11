import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, Group, Path } from '@shopify/react-native-skia';
import { Animated, BackHandler, Image, Linking, PanResponder, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import ReminderPicker from './ReminderPicker';
import WisdomPreferencePicker from './WisdomPreferencePicker.android';
import { Language } from '../constants/languages.mjs';
import { fonts } from '../constants/theme';
import { useAppState } from '../contexts/AppStateContext';
import { notificationPresentation } from '../helpers/notificationSync.mjs';
import { backArrowPath } from '../constants/icons';

const languageIcon = require('../public/language-step.png');
const notificationIcon = require('../public/notification-step.png');
const preferenceIcon = require('../public/preference-step.png');

const copy = {
  [Language.ENGLISH]: {
    title: 'Preferences',
    language: 'Language', english: 'English', serbian: 'Serbian', wisdomPreference: 'Your Benevolence',
    notifications: 'Notifications', enable: 'Turn on', disable: 'Turn off', reminder: 'Reminder time', retry: 'Try again',
    openSettings: 'Enable in Android settings',
    standard: "Daylight Saving Time is a symptom of our fallen world, and Benevolence doesn't consent to its depravity.",
    trouble: 'Having trouble? ', contact: 'Contact us.', developer: 'Benevolence - developed by ',
  },
  [Language.SERBIAN]: {
    title: 'Поставке',
    language: 'Језик', english: 'Енглески', serbian: 'Српски', wisdomPreference: 'Твоје Добротољубље',
    notifications: 'Обавештења', enable: 'Укључи', disable: 'Искључи', reminder: 'Време подсетника', retry: 'Покушај поново',
    openSettings: 'Укључи у Андроид поставкама',
    standard: 'Летње рачунање времена је гомила јевтарија, а Добротољубље на саборе незнабожачке не излази.',
    trouble: 'Нешто не ваља? ', contact: 'Контактирај нас.', developer: 'Добротољубље - рукотворио ',
  },
};

const contactUrls = {
  [Language.ENGLISH]: 'https://www.dobrotoljublje.com/contact?language=en',
  [Language.SERBIAN]: 'https://www.dobrotoljublje.com/contact?language=sr',
};
const sourceUrl = 'https://www.github.com/nerongerik/Benevolence';
const applicationId = Constants.expoConfig?.android?.package ?? 'com.nerongerik.benevolence';

const openNotificationSettings = async () => {
  try {
    await Linking.sendIntent('android.settings.APP_NOTIFICATION_SETTINGS', [
      { key: 'android.provider.extra.APP_PACKAGE', value: applicationId },
    ]);
  } catch {
    await Linking.openSettings();
  }
};

export default function PreferencesScreen() {
  const router = useRouter();
  const {
    language, preferences, notificationState,
    setLanguage, setReminderMinutes, setWisdomPreference, enableNotifications, disableNotifications, reconcileConsumer,
  } = useAppState();
  const [busy, setBusy] = useState(false);
  const notificationOperation = useRef(false);
  const [reminderDraft, setReminderDraft] = useState(preferences.reminderMinutes);
  const entrance = useRef(new Animated.Value(12)).current;
  const pendingReminder = useRef(null);
  const reminderTimer = useRef(null);
  const t = copy[language];
  const back = useCallback(() => {
    router.replace('/wisdom');
    return true;
  }, [router]);
  const swipe = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, { dx, dy }) => dx < -12 && Math.abs(dx) > Math.abs(dy),
    onPanResponderRelease: (_, { dx, vx }) => {
      if (dx < -50 || vx < -0.5) back();
    },
    onPanResponderTerminationRequest: () => true,
  }), [back]);
  useEffect(() => {
    Animated.timing(entrance, { duration: 320, toValue: 0, useNativeDriver: true }).start();
    const subscription = BackHandler.addEventListener('hardwareBackPress', back);
    return () => subscription.remove();
  }, [back, entrance]);

  useEffect(() => {
    if (pendingReminder.current === null) setReminderDraft(preferences.reminderMinutes);
  }, [preferences.reminderMinutes]);

  useEffect(() => () => {
    clearTimeout(reminderTimer.current);
    if (pendingReminder.current !== null) setReminderMinutes(pendingReminder.current);
  }, [setReminderMinutes]);

  const changeReminder = useCallback(value => {
    setReminderDraft(value);
    pendingReminder.current = value;
    clearTimeout(reminderTimer.current);
    reminderTimer.current = setTimeout(() => {
      pendingReminder.current = null;
      setReminderMinutes(value);
    }, 500);
  }, [setReminderMinutes]);

  const changeNotifications = async enabled => {
    if (notificationOperation.current) return;
    notificationOperation.current = true;
    setBusy(true);
    try {
      if (enabled) await enableNotifications();
      else await disableNotifications();
    } finally {
      notificationOperation.current = false;
      setBusy(false);
    }
  };

  const retryNotifications = async () => {
    if (notificationOperation.current) return;
    notificationOperation.current = true;
    setBusy(true);
    try {
      await reconcileConsumer();
    } finally {
      notificationOperation.current = false;
      setBusy(false);
    }
  };

  const notification = notificationPresentation(preferences.notificationPreference, notificationState);
  const recoveryLabel = notification.action === 'settings'
    ? t.openSettings
    : notification.action === 'enable' ? t.enable : t.retry;
  const recoverNotifications = () => notification.action === 'settings'
    ? openNotificationSettings()
    : notification.action === 'retry' ? retryNotifications() : changeNotifications(true);

  return (
    <SafeAreaView edges={['top', 'right', 'bottom', 'left']} style={styles.safeArea}>
      <Animated.View {...swipe.panHandlers} style={[styles.screen, { transform: [{ translateX: entrance }] }]}>
        <ScrollView contentContainerStyle={styles.content} nestedScrollEnabled showsVerticalScrollIndicator={false}>
          <View style={styles.titleRow}>
            <Pressable accessibilityLabel={language === Language.SERBIAN ? 'Назад на мудрост' : 'Back to wisdom'} accessibilityRole="button" hitSlop={15} onPress={back} style={styles.backButton}>
              <Canvas pointerEvents="none" style={styles.backIcon}><Group transform={[{ scale: 26 / 1024 }]}><Path color="#fffaf0" path={backArrowPath} /></Group></Canvas>
            </Pressable>
            <Text accessibilityRole="header" style={styles.title}>{t.title}</Text>
          </View>

          <PreferenceSection icon={languageIcon} title={t.language}>
            <LanguageToggle language={language} onChange={setLanguage} t={t} />
          </PreferenceSection>

          <PreferenceSection icon={preferenceIcon} title={t.wisdomPreference}>
            <WisdomPreferencePicker language={language} selected={preferences.wisdomPreference} onChange={setWisdomPreference} />
          </PreferenceSection>

          <PreferenceSection icon={notificationIcon} title={t.notifications}>
            {notification.showReminder && (
              <ReminderPicker language={language} label={t.reminder} selected={reminderDraft} onChange={changeReminder} />
            )}
            {notification.action && (
              <ActionButton disabled={busy} label={recoveryLabel} onPress={recoverNotifications} uppercase={notification.action === 'enable'} />
            )}
            {notification.showReminder && (
              <Pressable accessibilityRole="button" disabled={busy} onPress={() => changeNotifications(false)} style={styles.turnOff}>
                <Text style={styles.turnOffText}>{t.disable}</Text>
              </Pressable>
            )}
          </PreferenceSection>

          <View style={styles.standardSection}>
            <Text style={styles.standardText}>* {t.standard}</Text>
          </View>

          <View style={styles.contactSection}>
            <Text style={styles.contactText}>
              {t.trouble}
              <Text accessibilityRole="link" onPress={() => Linking.openURL(contactUrls[language])} style={styles.footerLink}>{t.contact}</Text>
            </Text>
          </View>

          <View style={styles.footer}>
            <Text style={styles.footerText}>
              {t.developer}
              <Text accessibilityRole="link" onPress={() => Linking.openURL(sourceUrl)} style={styles.footerLink}>nerongerik</Text>
            </Text>
          </View>
        </ScrollView>
      </Animated.View>
    </SafeAreaView>
  );
}

function PreferenceSection({ children, icon, title }) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeading}>
        <Image accessible={false} resizeMode="contain" source={icon} style={styles.sectionIcon} />
        <Text accessibilityRole="header" style={styles.sectionTitle}>{title}</Text>
      </View>
      {children}
    </View>
  );
}

function LanguageToggle({ language, onChange, t }) {
  const serbian = language === Language.SERBIAN;
  return (
    <Pressable
      accessibilityLabel={t.language}
      accessibilityRole="switch"
      accessibilityState={{ checked: serbian }}
      accessibilityValue={{ text: serbian ? t.serbian : t.english }}
      onPress={() => onChange(serbian ? Language.ENGLISH : Language.SERBIAN)}
      style={styles.languageToggle}
    >
      <View pointerEvents="none" style={[styles.languageThumb, serbian && styles.languageThumbSerbian]} />
      <Text style={[styles.flag, serbian && styles.inactiveFlag]}>🇬🇧</Text>
      <Text style={[styles.flag, !serbian && styles.inactiveFlag]}>🇷🇸</Text>
    </Pressable>
  );
}

function ActionButton({ disabled = false, label, onPress, uppercase = false }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.action, (pressed || disabled) && styles.dimmed]}
    >
      <Text style={[styles.actionText, uppercase && styles.uppercase]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safeArea: { backgroundColor: '#373027', flex: 1 },
  screen: { flex: 1, paddingHorizontal: 25 },
  content: { alignSelf: 'center', maxWidth: 390, paddingBottom: 24, width: '100%' },
  titleRow: { alignItems: 'center', flexDirection: 'row', gap: 7.5, marginBottom: 20, marginTop: 25 },
  backButton: { alignItems: 'center', height: 44, justifyContent: 'center', transform: [{ translateY: 5 }], width: 26 },
  backIcon: { height: 26, width: 26 },
  title: { color: '#fffaf0', fontFamily: fonts.editorial, fontSize: 34, letterSpacing: -2, lineHeight: 51 },
  section: { borderTopColor: 'rgba(255,250,240,0.14)', borderTopWidth: 1, paddingBottom: 14, paddingTop: 15 },
  sectionHeading: { alignItems: 'center', flexDirection: 'row', gap: 9, marginBottom: 18.5 },
  sectionIcon: { height: 17, tintColor: '#e2b878', width: 17 },
  sectionTitle: { color: 'rgba(255,250,240,0.91)', fontFamily: fonts.editorial, fontSize: 16 },
  languageToggle: { alignItems: 'center', alignSelf: 'center', backgroundColor: 'rgba(28,24,20,0.36)', borderColor: 'rgba(255,250,240,0.24)', borderRadius: 30, borderWidth: 1, flexDirection: 'row', height: 58, justifyContent: 'space-around', paddingHorizontal: 5, position: 'relative', width: 154 },
  languageThumb: { backgroundColor: 'rgba(216,174,112,0.24)', borderColor: 'rgba(240,201,134,0.86)', borderRadius: 24, borderWidth: 1, height: 46, left: 5, position: 'absolute', width: 70 },
  languageThumbSerbian: { left: 77 },
  flag: { fontSize: 27, textAlign: 'center', width: 66 },
  inactiveFlag: { opacity: 0.5 },
  action: { alignItems: 'center', backgroundColor: '#d8ae70', borderColor: '#d8ae70', borderRadius: 3, borderWidth: 1, justifyContent: 'center', minHeight: 40, paddingHorizontal: 13 },
  actionText: { color: '#2b251e', fontFamily: fonts.editorial, fontSize: 10, fontWeight: '600', textAlign: 'center' },
  uppercase: { textTransform: 'uppercase' },
  dimmed: { opacity: 0.55 },
  turnOff: { alignSelf: 'center', justifyContent: 'center', marginTop: 8, minHeight: 32, paddingHorizontal: 8 },
  turnOffText: { color: 'rgba(255,250,240,0.56)', fontFamily: fonts.editorial, fontSize: 9, textDecorationLine: 'underline' },
  standardSection: { paddingBottom: 14, paddingTop: 15 },
  standardText: { color: 'rgba(255,250,240,0.63)', fontFamily: fonts.editorial, fontSize: 12, lineHeight: 20, textAlign: 'center' },
  contactSection: { borderTopColor: 'rgba(255,250,240,0.14)', borderTopWidth: 1, marginTop: 9, paddingTop: 15 },
  contactText: { color: 'rgba(255,250,240,0.63)', fontFamily: fonts.editorial, fontSize: 12, lineHeight: 20 },
  footer: { alignItems: 'center', marginTop: 100 },
  footerText: { color: 'rgba(255,250,240,0.52)', fontFamily: fonts.editorial, fontSize: 10, textAlign: 'center' },
  footerLink: { color: '#e7c48e', fontFamily: fonts.editorial, textDecorationLine: 'underline' },
});
