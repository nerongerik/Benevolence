import { useIsFocused, useRouter } from 'expo-router';
import { Canvas, Circle, Group, Path, RadialGradient } from '@shopify/react-native-skia';
import * as Clipboard from 'expo-clipboard';
import * as SplashScreen from 'expo-splash-screen';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  AppState,
  Easing,
  Image,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  Vibration,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import CenteredMessage from './CenteredMessage';
import FogReveal from './FogReveal';
import WisdomExportModal from './WisdomExportModal';
import WisdomMenu from './WisdomMenu';
import { text } from '../constants/strings.mjs';
import { fonts, spacing } from '../constants/theme';
import { useAppState } from '../contexts/AppStateContext';
import { wisdomIdentity } from '../helpers/durableState.mjs';
import {
  canCompleteVisibleReveal,
  chooseRandomImage,
  classifyReveal,
  interactionsEnabled,
  isLongQuote,
  progressiveLines,
  RevealKind,
  RevealPhase,
  revealCanAdvance,
  revealTiming,
  shouldSettleVibrate,
} from '../helpers/wisdomPresentation.mjs';

const identityKey = identity => identity
  ? `${identity.audience}|${identity.fetchedUtcDay}|${identity.wisdomId}|${identity.selectedAtUtc}`
  : null;

const IMAGE_TIMEOUT_MS = 30_000;

const preferencesPath = 'M29 12.256h-1.88c-.198-.585-.405-1.072-.643-1.541l1.369-1.257a1.66 1.66 0 0 0 .57-1.236c0-.406-.149-.778-.396-1.063l-3.176-3.176a1.6 1.6 0 0 0-1.061-.395c-.494 0-.937.221-1.234.57l-1.334 1.332a12 12 0 0 0-1.472-.611l.009-1.88a1.62 1.62 0 0 0-1.498-1.75h-4.496a1.62 1.62 0 0 0-1.499 1.756v1.879a12 12 0 0 0-1.473.61L9.462 4.158a1.62 1.62 0 0 0-2.299-.176L3.984 7.161a1.62 1.62 0 0 0 .176 2.297l1.331 1.331a12 12 0 0 0-.611 1.477L3 12.257a1.62 1.62 0 0 0-1.75 1.499v4.495a1.62 1.62 0 0 0 1.756 1.499h1.88a12 12 0 0 0 .612 1.475l-1.335 1.32a1.62 1.62 0 0 0-.176 2.303l3.179 3.178a1.62 1.62 0 0 0 2.299-.177l1.33-1.33a12 12 0 0 0 1.477.612l-.009 1.878a1.62 1.62 0 0 0 1.499 1.75h4.496a1.62 1.62 0 0 0 1.503-1.756v-1.881a12 12 0 0 0 1.476-.612l1.321 1.333a1.62 1.62 0 0 0 2.296.003l3.177-3.177a1.62 1.62 0 0 0 .002-2.299l-1.331-1.332a12 12 0 0 0 .611-1.472l1.879.009a1.62 1.62 0 0 0 1.75-1.5v-4.495A1.62 1.62 0 0 0 29 12.256ZM29.004 18.25l-2.416-.012a.72.72 0 0 0-.676.508 10.4 10.4 0 0 1-.97 2.303.72.72 0 0 0 .14.845l1.707 1.709-3.305 3.307-1.945-1.844a.72.72 0 0 0-.801-.107 10.4 10.4 0 0 1-2.22.922.72.72 0 0 0-.52.69v2.412h-4.66l.012-2.412a.72.72 0 0 0-.52-.69 10.4 10.4 0 0 1-2.222-.922.72.72 0 0 0-.8.107l-1.705 1.705-3.308-3.305 1.844-1.945a.72.72 0 0 0 .107-.801 10.4 10.4 0 0 1-.922-2.22.72.72 0 0 0-.69-.52H2.722v-4.66l2.416.012a.72.72 0 0 0 .69-.52 10.4 10.4 0 0 1 .922-2.222.72.72 0 0 0-.107-.8L4.938 8.103l3.305-3.308 1.945 1.844a.72.72 0 0 0 .801.107 10.4 10.4 0 0 1 2.22-.922.72.72 0 0 0 .52-.69V2.722h4.66l-.012 2.412a.72.72 0 0 0 .52.69 10.4 10.4 0 0 1 2.222.922.72.72 0 0 0 .8-.107l1.709-1.705 3.307 3.305-1.844 1.945a.72.72 0 0 0-.107.801 10.4 10.4 0 0 1 .922 2.22.72.72 0 0 0 .69.52h2.412ZM16 11.25a4.75 4.75 0 1 0 0 9.5 4.75 4.75 0 0 0 0-9.5Zm0 8a3.25 3.25 0 1 1 0-6.5 3.25 3.25 0 0 1 0 6.5Z';
const submissionsPath = 'M28.0117 35.1837c1.0078 0 1.8515-.8437 1.8515-1.8281V9.4962l-.1406-3.5157 1.5703 1.6641 3.5625 3.7735c.3281.375.8203.5624 1.2656.5624.9844 0 1.7109-.6796 1.7109-1.6405 0-.4922-.2109-.8673-.5624-1.2188l-7.8985-7.664c-.4922-.469-.8906-.6096-1.3593-.6096-.4922 0-.8907.1406-1.3594.6096l-7.9219 7.664c-.3516.3515-.5625.7266-.5625 1.2188 0 .9609.7031 1.6405 1.6875 1.6405.4453 0 .9609-.1874 1.289-.5624l3.5626-3.7735 1.5703-1.6641-.1407 3.5157v23.8594c0 .9844.8673 1.8281 1.8751 1.8281ZM7.7148 55.1524h40.5704c4.8984 0 7.3594-2.4375 7.3594-7.2656V34.0118c0-2.1094-.2813-3.164-1.3358-4.4531l-7.4064-9.1172c-2.9064-3.5391-3.961-4.3594-8.1095-4.3594h-4.6172v3.2813h4.875c1.711 0 2.7891.3281 4.172 2.0156l7.6171 9.5625c.961 1.1953.6091 1.6641-.6797 1.6641H35.2304c-1.1953 0-1.7812.914-1.7812 1.8984v.0703c0 2.7188-2.1329 5.6016-5.461 5.6016-3.3047 0-5.4375-2.8828-5.4375-5.6016v-.0703c0-.9844-.5859-1.8984-1.7812-1.8984H5.8632c-1.3359 0-1.5937-.5391-.7031-1.6641l7.5703-9.4922c1.4297-1.7344 2.5078-2.0859 4.2188-2.0859h4.8984v-3.2813h-4.6406c-4.1485 0-5.1797.7969-8.1563 4.4297l-7.3594 9.047c-1.0312 1.2656-1.3359 2.3437-1.3359 4.4531v13.875c0 4.8516 2.4844 7.2656 7.3594 7.2656Zm.0703-3.7734c-2.3438 0-3.6563-1.2422-3.6563-3.6797V36.0274h14.8594c.5859 4.3828 4.2422 7.6172 9 7.6172s8.4375-3.2578 9-7.6172h14.8826v11.6719c0 2.4375-1.3358 3.6797-3.6561 3.6797Z';

function FogLine({ children, style, visible }) {
  return (
    <View style={styles.fogLineBox}>
      <Text importantForAccessibility="no" style={[style, styles.fogPlaceholder]}>{children}</Text>
      <Text importantForAccessibility="no" style={[style, styles.fogVisibleLine]}>{visible}</Text>
    </View>
  );
}

export default function WisdomScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const { height, width } = useWindowDimensions();
  const {
    completeWisdomReveal,
    hydrated,
    language,
    recordWisdomEntry,
    rememberWisdomImage,
    reveal,
    retryWisdom,
    wisdomState,
  } = useAppState();
  const wisdom = wisdomState.wisdom;
  const identity = useMemo(
    () => wisdomIdentity(wisdom, wisdomState.fetchedUtcDay),
    [wisdom, wisdomState.fetchedUtcDay],
  );
  const currentIdentityKey = identityKey(identity);
  const currentKeyRef = useRef(currentIdentityKey);
  const generationRef = useRef(0);
  const animationsRef = useRef([]);
  const revealTransitionRef = useRef(null);
  const enteredRef = useRef(null);
  const failedImageUrlsRef = useRef(new Set());
  const failedImageIdentityRef = useRef(null);
  const previousReducedMotionRef = useRef(null);
  const vibratedRef = useRef(false);
  const characterCountRef = useRef(0);
  const [appState, setAppState] = useState(AppState.currentState);
  const [reducedMotion, setReducedMotion] = useState(null);
  const [revealKind, setRevealKind] = useState(null);
  const [phase, setPhase] = useState(RevealPhase.INTRO);
  const [characterCount, setCharacterCount] = useState(0);
  const [introComplete, setIntroComplete] = useState(false);
  const [image, setImage] = useState(null);
  const imageUrl = image?.key === currentIdentityKey ? image.url : null;
  const [imageReady, setImageReady] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const [imageAttempt, setImageAttempt] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [exportDestination, setExportDestination] = useState(null);
  const quoteTouchSequenceRef = useRef(false);
  const quoteTouchUnlockFrameRef = useRef(null);
  const introOpacity = useRef(new Animated.Value(1)).current;
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const quoteOpacity = useRef(new Animated.Value(0)).current;
  const quoteTranslate = useRef(new Animated.Value(height * 0.65)).current;
  const authorOpacity = useRef(new Animated.Value(0)).current;

  const stopAnimations = useCallback(() => {
    revealTransitionRef.current = null;
    animationsRef.current.splice(0).forEach(animation => animation.stop());
    introOpacity.stopAnimation();
    backdropOpacity.stopAnimation();
    quoteOpacity.stopAnimation();
    quoteTranslate.stopAnimation();
    authorOpacity.stopAnimation();
  }, [authorOpacity, backdropOpacity, introOpacity, quoteOpacity, quoteTranslate]);

  const resetVisuals = useCallback(kind => {
    stopAnimations();
    introOpacity.setValue(1);
    backdropOpacity.setValue(0);
    quoteOpacity.setValue(0);
    quoteTranslate.setValue(kind === RevealKind.FIRST ? height * 0.65 : 0);
    authorOpacity.setValue(0);
    characterCountRef.current = 0;
    setCharacterCount(0);
    setIntroComplete(false);
    setPhase(kind === RevealKind.REPEAT ? RevealPhase.QUICK : RevealPhase.INTRO);
    vibratedRef.current = false;
  }, [authorOpacity, backdropOpacity, height, introOpacity, quoteOpacity, quoteTranslate, stopAnimations]);

  const completeFogReveal = useCallback(() => {
    const transition = revealTransitionRef.current;
    if (!transition) return;
    const { generation, identity: transitionIdentity, key, kind, reduced } = transition;
    const current = () => generation === generationRef.current && key === currentKeyRef.current &&
      isFocused && AppState.currentState === 'active';
    if (!current()) return;
    revealTransitionRef.current = null;
    setPhase(RevealPhase.QUOTE);
    if (reduced) quoteTranslate.setValue(0);
    const quote = Animated.parallel([
      Animated.timing(quoteOpacity, {
        duration: reduced ? revealTiming.reducedFade : revealTiming.quoteFly,
        easing: Easing.out(Easing.cubic),
        toValue: 1,
        useNativeDriver: true,
      }),
      Animated.timing(quoteTranslate, {
        duration: reduced ? 0 : revealTiming.quoteFly,
        easing: Easing.out(Easing.cubic),
        toValue: 0,
        useNativeDriver: true,
      }),
    ]);
    animationsRef.current.push(quote);
    quote.start(({ finished: quoteFinished }) => {
      if (!quoteFinished || !current()) return;
      if (shouldSettleVibrate({ appState: AppState.currentState, isFocused, kind, reducedMotion: reduced, vibrated: vibratedRef.current })) {
        vibratedRef.current = true;
        Vibration.vibrate(revealTiming.vibration);
      }
      setPhase(RevealPhase.AUTHOR);
      const author = Animated.timing(authorOpacity, {
        duration: reduced ? revealTiming.reducedFade : revealTiming.authorFade,
        easing: Easing.out(Easing.quad),
        toValue: 1,
        useNativeDriver: true,
      });
      animationsRef.current.push(author);
      author.start(({ finished: authorFinished }) => {
        if (!authorFinished || !transitionIdentity || !canCompleteVisibleReveal({
          appState: AppState.currentState,
          currentGeneration: generationRef.current,
          currentIdentityKey: currentKeyRef.current,
          generation,
          identityKey: key,
          isFocused,
          phase: RevealPhase.AUTHOR,
        })) return;
        completeWisdomReveal(transitionIdentity).catch(() => {});
        setPhase(RevealPhase.READY);
      });
    });
  }, [authorOpacity, completeWisdomReveal, isFocused, quoteOpacity, quoteTranslate]);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled().then(value => { if (active) setReducedMotion(value); });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReducedMotion);
    return () => { active = false; subscription.remove(); };
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', setAppState);
    return () => subscription.remove();
  }, []);

  const endQuoteTouch = useCallback(() => {
    if (quoteTouchUnlockFrameRef.current !== null) {
      cancelAnimationFrame(quoteTouchUnlockFrameRef.current);
    }
    quoteTouchUnlockFrameRef.current = requestAnimationFrame(() => {
      quoteTouchSequenceRef.current = false;
      quoteTouchUnlockFrameRef.current = null;
    });
  }, []);

  useEffect(() => () => {
    if (quoteTouchUnlockFrameRef.current !== null) {
      cancelAnimationFrame(quoteTouchUnlockFrameRef.current);
    }
  }, []);

  useEffect(() => {
    endQuoteTouch();
  }, [appState, currentIdentityKey, language, isFocused, endQuoteTouch]);

  useEffect(() => {
    if (!hydrated || !isFocused) return undefined;
    const presentable = wisdomState.status === 'error' || wisdomState.status === 'loading' ||
      revealKind === RevealKind.FIRST ||
      revealKind === RevealKind.REPEAT && (imageReady || imageFailed);
    if (!presentable) return undefined;
    const frame = requestAnimationFrame(() => SplashScreen.hideAsync());
    return () => cancelAnimationFrame(frame);
  }, [hydrated, imageFailed, imageReady, isFocused, revealKind, wisdomState.status]);

  useEffect(() => {
    if (!hydrated || identity) return;
    if (wisdomState.status === 'loading' && revealKind === null) {
      setRevealKind(RevealKind.FIRST);
      resetVisuals(RevealKind.FIRST);
    } else if (wisdomState.status === 'error' && revealKind !== null) {
      generationRef.current += 1;
      setRevealKind(null);
      resetVisuals(RevealKind.FIRST);
    }
  }, [hydrated, identity, resetVisuals, revealKind, wisdomState.status]);

  useEffect(() => {
    const previousKey = currentKeyRef.current;
    currentKeyRef.current = currentIdentityKey;
    generationRef.current += 1;
    setMenuOpen(false);
    setExportDestination(null);
    setImageReady(false);
    setImageFailed(false);
    setImage(null);
    enteredRef.current = null;
    if (!identity || !wisdom) {
      setRevealKind(null);
      resetVisuals(RevealKind.FIRST);
      return undefined;
    }

    if (failedImageIdentityRef.current !== currentIdentityKey) {
      failedImageIdentityRef.current = currentIdentityKey;
      failedImageUrlsRef.current.clear();
    }
    const kind = classifyReveal(reveal, identity);
    setRevealKind(kind);
    if (!(previousKey === null && revealKind === RevealKind.FIRST && kind === RevealKind.FIRST)) resetVisuals(kind);
    const eligibleUrls = wisdom.authorImageUrls.filter(url => !failedImageUrlsRef.current.has(url));
    const selectedImageUrl = chooseRandomImage({
      urls: eligibleUrls.length ? eligibleUrls : wisdom.authorImageUrls,
    });
    let pending = true;
    const settle = loaded => {
      if (!pending) return;
      pending = false;
      clearTimeout(deadline);
      if (loaded) {
        setImageReady(true);
        rememberWisdomImage(identity, selectedImageUrl).catch(() => {});
      } else {
        failedImageUrlsRef.current.add(selectedImageUrl);
        generationRef.current += 1;
        stopAnimations();
        setImageFailed(true);
      }
    };
    const deadline = setTimeout(() => settle(false), IMAGE_TIMEOUT_MS);
    setImage({ key: currentIdentityKey, url: selectedImageUrl, onLoad: () => settle(true), onError: () => settle(false) });
    wisdom.authorImageUrls
      .filter(url => url !== selectedImageUrl)
      .forEach(url => { Image.prefetch(url).catch(() => {}); });
    return () => {
      pending = false;
      clearTimeout(deadline);
      generationRef.current += 1;
      stopAnimations();
    };
    // Reveal classification is captured once for this selection identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentIdentityKey, imageAttempt]);

  useEffect(() => {
    if (reducedMotion === null) return;
    if (previousReducedMotionRef.current === null) {
      previousReducedMotionRef.current = reducedMotion;
      return;
    }
    if (previousReducedMotionRef.current === reducedMotion || !revealKind || phase === RevealPhase.READY) return;
    previousReducedMotionRef.current = reducedMotion;
    generationRef.current += 1;
    resetVisuals(revealKind);
  }, [phase, reducedMotion, resetVisuals, revealKind]);

  useEffect(() => {
    if (!identity || !isFocused || appState !== 'active') {
      enteredRef.current = null;
      return;
    }
    if (enteredRef.current === currentIdentityKey) return;
    enteredRef.current = currentIdentityKey;
    recordWisdomEntry(identity).catch(() => {});
  }, [appState, currentIdentityKey, identity, recordWisdomEntry, isFocused]);

  useEffect(() => {
    if (revealKind !== RevealKind.FIRST || !imageReady || reducedMotion === null || !isFocused || appState !== 'active') return undefined;
    const generation = generationRef.current;
    const lines = progressiveLines(language, 0);
    if (reducedMotion) {
      characterCountRef.current = lines.total;
      setCharacterCount(lines.total);
      setIntroComplete(true);
      setPhase(RevealPhase.WAITING);
      return undefined;
    }

    const timers = [];
    const startingCount = characterCountRef.current;
    if (startingCount >= lines.total) {
      setIntroComplete(true);
      setPhase(RevealPhase.WAITING);
      return undefined;
    }
    let delay = revealTiming.introLead;
    for (let count = startingCount + 1; count <= lines.total; count += 1) {
      if (count === lines.full[0].length + 1) delay += revealTiming.linePause;
      timers.push(setTimeout(() => {
        if (generation !== generationRef.current || currentKeyRef.current !== currentIdentityKey) return;
        characterCountRef.current = count;
        setCharacterCount(count);
        if (count === lines.total) {
          setIntroComplete(true);
          setPhase(RevealPhase.WAITING);
        }
      }, delay));
      delay += revealTiming.character;
    }
    return () => timers.forEach(clearTimeout);
  }, [appState, currentIdentityKey, imageReady, isFocused, language, reducedMotion, revealKind]);

  useEffect(() => {
    if (isFocused && appState === 'active') return;
    if (!revealKind) return;
    generationRef.current += 1;
    const nextKind = phase === RevealPhase.READY ? RevealKind.REPEAT : revealKind;
    setRevealKind(nextKind);
    resetVisuals(nextKind);
  }, [appState, isFocused, phase, resetVisuals, revealKind]);

  useEffect(() => {
    if (!revealKind || reducedMotion === null || imageFailed ||
      !revealCanAdvance({ appState, imageReady, introComplete, isFocused, kind: revealKind })) return undefined;
    if (![RevealPhase.WAITING, RevealPhase.QUICK].includes(phase)) return undefined;
    const generation = generationRef.current;
    const key = currentIdentityKey;
    const duration = reducedMotion ? revealTiming.reducedFade : revealTiming.quickFade;
    const track = animation => {
      animationsRef.current.push(animation);
      return animation;
    };
    const current = () => generation === generationRef.current && key === currentKeyRef.current &&
      isFocused && AppState.currentState === 'active';
    const finish = () => {
      if (!current()) return;
      setPhase(RevealPhase.READY);
    };

    if (revealKind === RevealKind.REPEAT) {
      setPhase(RevealPhase.QUICK);
      const quick = track(Animated.parallel([
        Animated.timing(backdropOpacity, { duration, toValue: 1, useNativeDriver: true }),
        Animated.timing(quoteOpacity, { duration, toValue: 1, useNativeDriver: true }),
        Animated.timing(authorOpacity, { duration, toValue: 1, useNativeDriver: true }),
      ]));
      quick.start(({ finished }) => { if (finished) finish(); });
      return undefined;
    }

    setPhase(RevealPhase.DISSIPATING);
    const fogDuration = reducedMotion ? revealTiming.reducedFade : revealTiming.fogDissipate;
    revealTransitionRef.current = { generation, identity, key, kind: revealKind, reduced: reducedMotion };
    const backdrop = track(Animated.parallel([
      Animated.timing(backdropOpacity, {
        duration: fogDuration,
        easing: Easing.inOut(Easing.cubic),
        toValue: 1,
        useNativeDriver: true,
      }),
      Animated.timing(introOpacity, {
        duration: fogDuration,
        easing: Easing.inOut(Easing.cubic),
        toValue: 0,
        useNativeDriver: true,
      }),
    ]));
    backdrop.start(({ finished }) => {
      if (!finished) revealTransitionRef.current = null;
    });
    return undefined;
  }, [
    appState,
    authorOpacity,
    backdropOpacity,
    currentIdentityKey,
    identity,
    imageFailed,
    imageReady,
    introOpacity,
    introComplete,
    isFocused,
    phase,
    quoteOpacity,
    quoteTranslate,
    reducedMotion,
    revealKind,
  ]);

  const interactions = interactionsEnabled(phase);
  const openMenu = useCallback(() => {
    if (interactions && !quoteTouchSequenceRef.current) setMenuOpen(true);
  }, [interactions]);
  const beginQuoteTouch = useCallback(() => {
    if (!interactions) return;
    if (quoteTouchUnlockFrameRef.current !== null) {
      cancelAnimationFrame(quoteTouchUnlockFrameRef.current);
      quoteTouchUnlockFrameRef.current = null;
    }
    quoteTouchSequenceRef.current = true;
  }, [interactions]);
  const copyQuote = useCallback(async () => {
    if (!interactions || !wisdom) return;
    try {
      const copied = await Clipboard.setStringAsync(`"${wisdom.quote[language]}"\n— ${wisdom.authorName[language]}`);
      if (!copied) throw new Error('Clipboard copy failed');
      Vibration.vibrate(300);
    } catch {}
  }, [interactions, language, wisdom]);
  const panResponder = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, gesture) => interactions && !quoteTouchSequenceRef.current && (
      Math.abs(gesture.dx) > 20 && Math.abs(gesture.dx) > Math.abs(gesture.dy)
    ),
    onPanResponderRelease: (_, gesture) => {
      if (quoteTouchSequenceRef.current) return;
      if (Math.abs(gesture.dx) <= Math.abs(gesture.dy)) return;
      if (gesture.dx > 60) router.replace('/preferences');
      else if (gesture.dx < -60) router.replace('/submissions');
    },
  }), [interactions, router]);
  const menuPeekSwipe = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, { dx, dy }) => interactions && dy < -12 && Math.abs(dy) > Math.abs(dx),
    onPanResponderRelease: (_, { dy, vy }) => {
      if (dy < -50 || vy < -0.5) openMenu();
    },
  }), [interactions, openMenu]);

  const retryImage = () => {
    setImageAttempt(value => value + 1);
    void retryWisdom();
  };

  if (!hydrated) return null;
  if (wisdomState.status === 'error') {
    return <CenteredMessage message={text(language, wisdomState.error)} action={text(language, 'retry')} onAction={retryWisdom} />;
  }
  if (imageFailed) {
    return <CenteredMessage message={text(language, 'imageError')} action={text(language, 'retry')} onAction={retryImage} />;
  }

  const lines = progressiveLines(language, characterCount);
  const longQuote = wisdom && isLongQuote(wisdom.quote[language]);
  const showFog = wisdomState.status === 'loading' || revealKind === RevealKind.FIRST &&
    [RevealPhase.INTRO, RevealPhase.WAITING].includes(phase);
  const showFogCopy = imageReady && revealKind === RevealKind.FIRST &&
    [RevealPhase.INTRO, RevealPhase.WAITING, RevealPhase.DISSIPATING].includes(phase);

  return (
    <View
      onTouchCancel={endQuoteTouch}
      onTouchEnd={endQuoteTouch}
      style={styles.container}
      {...panResponder.panHandlers}
    >
      {imageUrl && <Animated.View style={[StyleSheet.absoluteFill, { opacity: backdropOpacity }]}>
        <Image
          accessibilityLabel={wisdom.authorName[language]}
          accessible={interactions}
          key={`${currentIdentityKey}:${imageUrl}:${imageAttempt}`}
          onError={image.onError}
          onLoad={image.onLoad}
          resizeMode="cover"
          source={{ uri: imageUrl }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>}

      {wisdom && <SafeAreaView
        edges={['top', 'bottom']}
        importantForAccessibility={!interactions || menuOpen || exportDestination ? 'no-hide-descendants' : 'auto'}
        pointerEvents={interactions ? 'box-none' : 'none'}
        style={styles.safeArea}
      >
        <View pointerEvents="box-none" style={styles.contentLayers}>
          <View onTouchStart={beginQuoteTouch} pointerEvents="box-none" style={styles.quotePressable}>
            <Animated.View style={[styles.quoteLayer, { opacity: quoteOpacity, transform: [{ translateY: quoteTranslate }] }]}>
              <Pressable
                accessibilityHint={text(language, 'quoteCopyHint')}
                accessibilityLabel={wisdom.quote[language]}
                accessibilityRole="button"
                disabled={!interactions}
                onPressIn={beginQuoteTouch}
                onLongPress={copyQuote}
                onPress={event => event.stopPropagation()}
                style={styles.quotePressable}
              >
                <Text accessible={false} adjustsFontSizeToFit style={[styles.quote, { maxHeight: height * 0.66 }, longQuote && styles.longQuote]}>“{wisdom.quote[language]}”</Text>
              </Pressable>
            </Animated.View>
          </View>
          <Animated.View pointerEvents="box-none" style={[styles.authorLayer, { opacity: authorOpacity }]}>
            <Pressable accessible={false} onPress={event => event.stopPropagation()}>
              <Text style={[styles.author, longQuote && styles.longAuthor]}>— {wisdom.authorName[language]}</Text>
            </Pressable>
          </Animated.View>
        </View>
      </SafeAreaView>}

      <FogReveal
        duration={reducedMotion ? revealTiming.reducedFade : revealTiming.fogDissipate}
        onRevealComplete={completeFogReveal}
        visible={showFog}
      />
      {showFogCopy && <Animated.View
        accessibilityLabel={`${lines.full[0]}. ${lines.full[1]}`}
        accessibilityRole="header"
        pointerEvents="none"
        style={[styles.fogCopy, { height, opacity: introOpacity, width }]}
      >
        <FogLine style={styles.fogBrand} visible={lines.visible[0]}>{lines.full[0]}</FogLine>
        <FogLine style={styles.fogTitle} visible={lines.visible[1]}>{lines.full[1]}</FogLine>
      </Animated.View>}
      {wisdom && interactions && <>
        <Pressable
          accessibilityLabel={text(language, 'preferences')}
          accessibilityRole="button"
          onPress={() => router.replace('/preferences')}
          style={[styles.routeButton, { left: insets.left + 16, top: insets.top + 8 }]}
        >
          <Canvas pointerEvents="none" style={styles.routeShadow}>
            <Circle cx={24} cy={24} r={24}><RadialGradient c={{ x: 24, y: 24 }} r={24} colors={['rgba(0,0,0,0.5)', 'rgba(0,0,0,0)']} /></Circle>
          </Canvas>
          <Canvas pointerEvents="none" style={styles.routeIcon}>
            <Group transform={[{ scale: 24 / 32 }]}><Path color="#fff" path={preferencesPath} /></Group>
          </Canvas>
        </Pressable>
        <Pressable
          accessibilityLabel={text(language, 'submissions')}
          accessibilityRole="button"
          onPress={() => router.replace('/submissions')}
          style={[styles.routeButton, { right: insets.right + 16, top: insets.top + 8 }]}
        >
          <Canvas pointerEvents="none" style={styles.routeShadow}>
            <Circle cx={24} cy={24} r={24}><RadialGradient c={{ x: 24, y: 24 }} r={24} colors={['rgba(0,0,0,0.5)', 'rgba(0,0,0,0)']} /></Circle>
          </Canvas>
          <Canvas pointerEvents="none" style={styles.routeIcon}>
            <Group transform={[{ scale: 24 / 56 }]}><Path color="#fff" path={submissionsPath} /></Group>
          </Canvas>
        </Pressable>
        <View {...menuPeekSwipe.panHandlers} style={[styles.menuPeek, { paddingBottom: insets.bottom }]}>
          <Pressable
            accessibilityLabel={text(language, 'openMenu')}
            accessibilityRole="button"
            onPress={openMenu}
            style={styles.menuHandleTouch}
          >
            <View style={styles.menuHandle} />
          </Pressable>
        </View>
      </>}
      {wisdom && <WisdomMenu
        language={language}
        onClose={() => setMenuOpen(false)}
        onSave={() => { setMenuOpen(false); setExportDestination('save'); }}
        onShare={() => { setMenuOpen(false); setExportDestination('share'); }}
        visible={menuOpen}
        wisdom={wisdom}
      />}
      {wisdom && imageUrl && <WisdomExportModal
        destination={exportDestination}
        imageUrl={imageUrl}
        language={language}
        onClose={() => setExportDestination(null)}
        visible={Boolean(exportDestination)}
        wisdom={wisdom}
      />}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { backgroundColor: '#373027', flex: 1 },
  routeButton: { alignItems: 'center', height: 48, justifyContent: 'center', position: 'absolute', width: 48, zIndex: 22 },
  routeShadow: { height: 48, position: 'absolute', width: 48 },
  routeIcon: { height: 24, width: 24 },
  menuPeek: { alignItems: 'center', backgroundColor: '#373027', borderColor: 'rgba(255,250,240,0.2)', borderTopLeftRadius: 20, borderTopRightRadius: 20, borderWidth: 1, bottom: 0, elevation: 22, left: 0, position: 'absolute', right: 0, zIndex: 22 },
  menuHandleTouch: { alignItems: 'center', height: 44, justifyContent: 'flex-start', paddingTop: 14, width: 80 },
  menuHandle: { backgroundColor: 'rgba(255,250,240,0.68)', borderRadius: 3, height: 5, width: 40 },
  fogCopy: { alignItems: 'center', elevation: 21, gap: 18, justifyContent: 'center', left: 0, paddingHorizontal: 24, position: 'absolute', top: 0, zIndex: 21 },
  fogLineBox: { alignItems: 'center', position: 'relative' },
  fogPlaceholder: { opacity: 0 },
  fogVisibleLine: { left: 0, position: 'absolute', right: 0, top: 0 },
  fogBrand: { color: '#fff', fontFamily: fonts.editorial, fontSize: 22, fontWeight: '500', letterSpacing: 2.2, textAlign: 'center', textShadowColor: '#1f1b17', textShadowOffset: { height: 2, width: 0 }, textShadowRadius: 6 },
  fogTitle: { color: '#fff', fontFamily: fonts.editorial, fontSize: 34, fontWeight: '700', letterSpacing: 0.4, lineHeight: 51, textAlign: 'center', textShadowColor: '#1f1b17', textShadowOffset: { height: 2, width: 0 }, textShadowRadius: 7 },
  safeArea: { flex: 1, padding: spacing.medium },
  contentLayers: { flex: 1, justifyContent: 'center', paddingHorizontal: spacing.small, paddingVertical: spacing.medium },
  quotePressable: { flexShrink: 1, width: '100%' },
  quoteLayer: { alignItems: 'center', flexShrink: 1 },
  authorLayer: { alignItems: 'center', marginTop: spacing.large },
  quote: { color: '#fffaf0', flexShrink: 1, fontFamily: fonts.editorial, fontSize: 24, fontWeight: '400', lineHeight: 36, textAlign: 'justify', textShadowColor: 'rgba(0,0,0,0.8625)', textShadowOffset: { width: 0, height: 3 }, textShadowRadius: 16 },
  longQuote: { fontSize: 20, lineHeight: 20 },
  author: { color: '#fffaf0', fontFamily: fonts.editorial, fontSize: 18, lineHeight: 27, textAlign: 'center', textShadowColor: '#000', textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 6 },
  longAuthor: { fontSize: 15, lineHeight: 22.5 },
});
