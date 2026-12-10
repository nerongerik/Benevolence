import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  BackHandler,
  Easing,
  FlatList,
  Image,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import WisdomPreferencePicker from './WisdomPreferencePicker.android';
import { Language } from '../constants/languages.mjs';
import { fonts } from '../constants/theme';
import {
  formatReminderTime,
  getDeviceTimeZone,
  reminderMinutes,
  reminderWheelValue,
} from '../helpers/consumer.mjs';
import { nextOnboardingStep } from '../helpers/onboarding.mjs';
import { useAppState } from '../contexts/AppStateContext';

const copy = {
  [Language.ENGLISH]: {
    brand: 'Benevolence', chooseLanguage: 'Choose your language', english: 'English', serbian: 'Serbian',
    configure: 'Configure notifications', chooseTime: 'Choose a time', scheduleNote: 'Daily notifications will arrive at the time of your choosing.',
    makeYours: 'Your Benevolence',
    previous: 'Previous step', next: 'Continue', finish: 'Start reading', storage: 'Progress could not be saved. Check device storage and try again.',
  },
  [Language.SERBIAN]: {
    brand: 'Добротољубље', chooseLanguage: 'Изабери језик', english: 'Енглески', serbian: 'Српски',
    configure: 'Подеси обавештења', chooseTime: 'Изабери време', scheduleNote: 'Свакодневна обавештења ће стизати у изабрано време.',
    makeYours: 'Твоје Добротољубље',
    previous: 'Претходни корак', next: 'Настави', finish: 'Почни читање', storage: 'Напредак није сачуван. Провери складиште уређаја и покушај поново.',
  },
};

const englishBackground = require('../public/android-english.png');
const serbianBackground = require('../public/android-serbian.png');
const languageStepIcon = require('../public/language-step.png');
const notificationStepIcon = require('../public/notification-step.png');
const preferenceStepIcon = require('../public/preference-step.png');
const onboardingRows = Object.freeze(['content']);

export default function OnboardingScreen() {
  const router = useRouter();
  const { height: windowHeight, width: windowWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const {
    language, preferences, onboarding,
    setLanguage, setReminderMinutes, setWisdomPreference, enableNotifications,
    setOnboardingStep, completeOnboarding,
  } = useAppState();
  const [notificationReady, setNotificationReady] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const navigationRef = useRef(() => {});
  const notificationAttemptedRef = useRef(false);
  const chevronOffset = useRef(new Animated.Value(-4)).current;
  const step = Math.min(onboarding.step, 2);
  const t = copy[language];

  useEffect(() => {
    if (step !== 1 || notificationAttemptedRef.current) return undefined;
    notificationAttemptedRef.current = true;
    let active = true;
    setPreparing(true);
    setNotificationReady(false);
    enableNotifications().then(async result => {
      if (!active) return;
      const ready = result.permission === 'granted' && Boolean(getDeviceTimeZone());
      setNotificationReady(ready);
      setPreparing(false);
      if (!ready) await setOnboardingStep(2);
    });
    return () => { active = false; };
  }, [enableNotifications, setOnboardingStep, step]);

  const finish = async () => {
    setPreparing(true);
    if (!(await completeOnboarding())) {
      setStorageError(true);
      setPreparing(false);
      return;
    }
    router.replace('/wisdom');
  };

  const navigate = async direction => {
    if (preparing) return;
    if (direction === 'next' && step === 2) {
      await finish();
      return;
    }
    const next = nextOnboardingStep({ step, direction, notificationReady });
    if (next !== step) await setOnboardingStep(next);
  };
  navigationRef.current = navigate;

  const panResponder = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_event, gesture) =>
      Math.abs(gesture.dx) > 12 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.2,
    onPanResponderRelease: (_event, gesture) => {
      if (Math.abs(gesture.dx) >= 48) navigationRef.current(gesture.dx < 0 ? 'next' : 'previous');
    },
  })).current;

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      navigationRef.current('previous');
      return true;
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    const animation = Animated.loop(Animated.sequence([
      Animated.timing(chevronOffset, { duration: 650, easing: Easing.inOut(Easing.ease), toValue: 4, useNativeDriver: true }),
      Animated.timing(chevronOffset, { duration: 650, easing: Easing.inOut(Easing.ease), toValue: -4, useNativeDriver: true }),
    ]));
    animation.start();
    return () => animation.stop();
  }, [chevronOffset]);

  return (
    <BackgroundLayers language={language}>
      <View style={styles.wash} />
      <SafeAreaView edges={['top', 'right', 'bottom', 'left']} style={styles.safeArea} {...panResponder.panHandlers}>
        <FlatList
          contentContainerStyle={styles.content}
          data={onboardingRows}
          keyExtractor={value => value}
          renderItem={() => (
            <View style={styles.onboardingContent}>
              <OnboardingStep
                step={step}
                title={step === 0 ? t.brand : step === 1 ? t.configure : t.makeYours}
                availableHeight={windowHeight - insets.top - insets.bottom}
                availableWidth={windowWidth - insets.left - insets.right}
              >
                {step === 0 && (
                  <>
                    <LanguageToggle language={language} onChange={setLanguage} t={t} />
                    <Text style={styles.auxiliaryText}>{t.chooseLanguage}</Text>
                  </>
                )}
                {step === 1 && !preparing && notificationReady && (
                  <>
                    <TimePicker label={t.chooseTime} language={language} minutes={preferences.reminderMinutes} onChange={setReminderMinutes} />
                    <Text style={styles.auxiliaryText}>{t.scheduleNote}</Text>
                  </>
                )}
                {step === 2 && (
                  <WisdomPreferencePicker
                    language={language}
                    onChange={value => setWisdomPreference(value)}
                    selected={preferences.wisdomPreference}
                    strongShadow
                  />
                )}
              </OnboardingStep>
              {storageError && <Text accessibilityLiveRegion="polite" style={styles.warning}>{t.storage}</Text>}
            </View>
          )}
          showsVerticalScrollIndicator={false}
        />
        {step > 0 && (
          <Pressable accessibilityLabel={t.previous} accessibilityRole="button" onPress={() => navigate('previous')} style={styles.previous}>
            <Text style={styles.arrowText}>‹</Text>
          </Pressable>
        )}
        <Animated.View style={[styles.nextMotion, { transform: [{ translateX: chevronOffset }] }]}>
          <Pressable
            accessibilityLabel={step === 2 ? t.finish : t.next}
            accessibilityRole="button"
            disabled={preparing || (step === 1 && !notificationReady)}
            onPress={() => navigate('next')}
            style={({ pressed }) => [styles.next, (pressed || preparing) && styles.dimmed]}
          >
            <Text style={styles.arrowText}>›</Text>
            <Text style={[styles.arrowText, styles.arrowTwo]}>›</Text>
            <Text style={[styles.arrowText, styles.arrowThree]}>›</Text>
          </Pressable>
        </Animated.View>
      </SafeAreaView>
    </BackgroundLayers>
  );
}

function BackgroundLayers({ children, language }) {
  return (
    <View style={styles.background}>
      <CoverImage hidden={language !== Language.ENGLISH} source={englishBackground} />
      <CoverImage hidden={language !== Language.SERBIAN} source={serbianBackground} />
      {children}
    </View>
  );
}

function CoverImage({ hidden, source }) {
  const { height, width } = useWindowDimensions();
  const asset = Image.resolveAssetSource(source);
  const sourceWidth = asset?.width || 1080;
  const sourceHeight = asset?.height || 2400;
  const scale = Math.max(width / sourceWidth, height / sourceHeight);
  const imageWidth = sourceWidth * scale;
  const imageHeight = sourceHeight * scale;

  return (
    <Image
      pointerEvents="none"
      resizeMethod="scale"
      resizeMode="stretch"
      source={source}
      style={[
        styles.coverImage,
        {
          height: imageHeight,
          left: (width - imageWidth) / 2,
          top: (height - imageHeight) / 2,
          width: imageWidth,
        },
        hidden && styles.hiddenBackground,
      ]}
    />
  );
}

function Progress({ step }) {
  return (
    <View accessibilityLabel={`${step + 1} / 3`} style={styles.progress}>
      <View pointerEvents="none" style={styles.progressLine} />
      {['language', 'notification', 'preference'].map((value, index) => (
        <View key={value} style={[styles.progressDot, index === step && styles.progressActive, index < step && styles.progressComplete]}>
          {index === 0
            ? <Image accessible={false} resizeMode="contain" source={languageStepIcon} style={styles.progressLanguageIcon} />
            : index === 1
              ? <Image accessible={false} resizeMode="contain" source={notificationStepIcon} style={[styles.progressNotificationIcon, index <= step ? styles.progressIconActive : styles.progressIconInactive]} />
              : <Image accessible={false} resizeMode="contain" source={preferenceStepIcon} style={[styles.progressPreferenceIcon, index <= step ? styles.progressIconActive : styles.progressIconInactive]} />}
        </View>
      ))}
    </View>
  );
}

function OnboardingStep({ availableHeight, availableWidth, children, step, title }) {
  const stepHeight = Math.max(411, availableHeight - 68);
  const lowerTop = Math.min(stepHeight * 0.62, stepHeight - 264);
  return (
    <View style={[styles.step, { height: stepHeight, width: Math.min(availableWidth - 54, 390) }]}>
      <View style={styles.stepUpper}>
        <Progress step={step} />
        <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      </View>
      <View style={[styles.stepLower, { top: lowerTop }]}>
        {children}
      </View>
    </View>
  );
}

function LanguageToggle({ language, onChange, t }) {
  const serbian = language === Language.SERBIAN;
  return (
    <Pressable
      accessibilityLabel={t.chooseLanguage}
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

const WHEEL_ITEM_HEIGHT = 42;
const WHEEL_REPETITIONS = 5;

function TimePicker({ label, language, minutes, onChange }) {
  return (
    <View style={styles.timePicker}>
      <TimeWheel
        format={value => formatReminderTime(value, language)}
        label={label}
        onChange={onChange}
        selected={minutes}
        values={reminderMinutes}
      />
    </View>
  );
}

function TimeWheel({ format, label, onChange, selected, values }) {
  const listRef = useRef(null);
  const data = useMemo(
    () => Array.from({ length: values.length * WHEEL_REPETITIONS }, (_, index) => reminderWheelValue(values, index)),
    [values],
  );
  const selectedIndex = values.indexOf(selected);
  const centeredIndex = Math.floor(WHEEL_REPETITIONS / 2) * values.length + selectedIndex;

  useEffect(() => {
    listRef.current?.scrollTo({ animated: false, y: (centeredIndex - 1) * WHEEL_ITEM_HEIGHT });
  }, [centeredIndex]);

  const selectIndex = index => {
    const value = reminderWheelValue(data, index + 1);
    if (value !== selected) {
      onChange(value);
      return;
    }
    listRef.current?.scrollTo({ animated: false, y: (centeredIndex - 1) * WHEEL_ITEM_HEIGHT });
  };

  const adjust = direction => {
    const value = reminderWheelValue(values, selectedIndex + direction);
    onChange(value);
  };

  return (
    <View
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      accessibilityLabel={label}
      accessibilityRole="adjustable"
      accessibilityValue={{ text: format(selected) }}
      onAccessibilityAction={event => adjust(event.nativeEvent.actionName === 'increment' ? 1 : -1)}
      style={styles.wheelColumn}
    >
      <View style={styles.wheelViewport}>
        <ScrollView
          decelerationRate="fast"
          nestedScrollEnabled
          onMomentumScrollEnd={event => selectIndex(Math.round(event.nativeEvent.contentOffset.y / WHEEL_ITEM_HEIGHT))}
          ref={listRef}
          showsVerticalScrollIndicator={false}
          snapToInterval={WHEEL_ITEM_HEIGHT}
          style={styles.wheelList}
        >
          {data.map((item, index) => (
            <View key={index} style={styles.wheelItem}><Text style={styles.wheelText}>{format(item)}</Text></View>
          ))}
        </ScrollView>
        <View pointerEvents="none" style={styles.wheelSelection} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  background: { backgroundColor: '#373027', flex: 1, overflow: 'hidden' },
  coverImage: { position: 'absolute' },
  hiddenBackground: { opacity: 0 },
  wash: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(24,20,17,0.72)' },
  safeArea: { flex: 1, paddingHorizontal: 27 },
  content: { alignItems: 'center', flexGrow: 1, justifyContent: 'center', paddingBottom: 48, paddingTop: 20 },
  onboardingContent: { alignItems: 'center', width: '100%' },
  progress: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 40, position: 'relative', width: 164 },
  progressLine: { backgroundColor: 'rgba(255,250,240,0.28)', height: 1, left: 17, position: 'absolute', right: 17, top: 17 },
  progressDot: { alignItems: 'center', backgroundColor: 'rgba(31,27,23,0.88)', borderColor: 'rgba(255,250,240,0.42)', borderRadius: 18, borderWidth: 1, height: 34, justifyContent: 'center', width: 34 },
  progressActive: { backgroundColor: 'rgba(216,174,112,0.16)', borderColor: '#d8ae70' },
  progressComplete: { borderColor: 'rgba(216,174,112,0.8)' },
  progressLanguageIcon: { height: 20, width: 20 },
  progressNotificationIcon: { height: 19, width: 19 },
  progressPreferenceIcon: { height: 18, width: 18 },
  progressIconActive: { tintColor: '#f0cd96' },
  progressIconInactive: { tintColor: 'rgba(255,250,240,0.58)' },
  step: { alignItems: 'center', maxWidth: 390, position: 'relative', width: '100%' },
  stepUpper: { alignItems: 'center', height: 125, width: '100%' },
  stepLower: { alignItems: 'center', left: 0, position: 'absolute', right: 0 },
  languageToggle: { alignItems: 'center', backgroundColor: 'rgba(28,24,20,0.48)', borderColor: 'rgba(255,250,240,0.34)', borderRadius: 30, borderWidth: 1, flexDirection: 'row', height: 58, justifyContent: 'space-around', paddingHorizontal: 5, position: 'relative', width: 154 },
  languageThumb: { backgroundColor: 'rgba(216,174,112,0.24)', borderColor: 'rgba(240,201,134,0.86)', borderRadius: 24, borderWidth: 1, height: 46, left: 5, position: 'absolute', width: 70 },
  languageThumbSerbian: { left: 77 },
  flag: { fontSize: 27, textAlign: 'center', width: 66 },
  inactiveFlag: { opacity: 0.5 },
  title: { color: '#fffaf0', fontFamily: fonts.editorial, fontSize: 34, letterSpacing: -1.5, lineHeight: 51, textAlign: 'center', textShadowColor: '#000', textShadowOffset: { height: 3.45, width: 0 }, textShadowRadius: 9.2, width: '100%' },
  auxiliaryText: { color: 'rgba(255,250,240,0.9)', fontFamily: fonts.editorial, fontSize: 19, height: 116, lineHeight: 29, paddingTop: 17, textAlign: 'center', textShadowColor: '#000', textShadowOffset: { height: 2.3, width: 0 }, textShadowRadius: 6.9, width: 340 },
  timePicker: { alignItems: 'center', backgroundColor: 'rgba(28,24,20,0.48)', borderColor: 'rgba(255,250,240,0.34)', borderRadius: 22, borderWidth: 1, height: 148, justifyContent: 'center', overflow: 'hidden', paddingHorizontal: 14, width: 214 },
  wheelColumn: { alignItems: 'center', width: '100%' },
  wheelViewport: { height: WHEEL_ITEM_HEIGHT * 3, overflow: 'hidden', position: 'relative', width: '100%' },
  wheelList: { flexGrow: 0, height: WHEEL_ITEM_HEIGHT * 3 },
  wheelItem: { alignItems: 'center', height: WHEEL_ITEM_HEIGHT, justifyContent: 'center' },
  wheelText: { color: '#fffaf0', fontFamily: fonts.editorial, fontSize: 19, textShadowColor: '#000', textShadowOffset: { height: 2.3, width: 0 }, textShadowRadius: 6.9 },
  wheelSelection: { backgroundColor: 'rgba(216,174,112,0.13)', borderBottomColor: 'rgba(240,201,134,0.72)', borderBottomWidth: 1, borderTopColor: 'rgba(240,201,134,0.72)', borderTopWidth: 1, height: WHEEL_ITEM_HEIGHT, left: 5, position: 'absolute', right: 5, top: WHEEL_ITEM_HEIGHT },
  warning: { color: '#ffb4ab', fontFamily: fonts.editorial, fontSize: 13, lineHeight: 20, marginTop: 14, textAlign: 'center', textShadowColor: '#000', textShadowOffset: { height: 2.3, width: 0 }, textShadowRadius: 6.9 },
  previous: { alignItems: 'center', bottom: 20, height: 48, justifyContent: 'center', left: 10, position: 'absolute', width: 48 },
  nextMotion: { height: 56, position: 'absolute', right: 3, top: '48%', width: 50 },
  next: { alignItems: 'center', flexDirection: 'row', height: 56, justifyContent: 'center', width: 50 },
  arrowText: { color: 'rgba(255,250,240,0.48)', fontFamily: fonts.editorial, fontSize: 35, textShadowColor: '#000', textShadowOffset: { height: 2.3, width: 0 }, textShadowRadius: 6.9 },
  arrowTwo: { marginLeft: -18, opacity: 0.72 },
  arrowThree: { marginLeft: -18, opacity: 0.45 },
  dimmed: { opacity: 0.4 },
});
