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
import { fonts, spacing, wisdomCopyStyles } from '../constants/theme';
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
const submissionsPath = 'M7.7148 48.0039 L48.2852 48.0039 C53.1836 48.0039 55.6446 45.5664 55.6446 40.7383 L55.6446 26.8633 C55.6446 24.7539 55.3398 23.6992 54.3088 22.4102 L46.1992 12.4023 C43.4569 9.0274 42.2382 7.9961 38.0898 7.9961 L17.9101 7.9961 C13.7617 7.9961 12.5429 9.0274 9.8007 12.4023 L1.6913 22.4102 C.6601 23.6992 .3554 24.7539 .3554 26.8633 L.3554 40.7383 C.3554 45.5898 2.8398 48.0039 7.7148 48.0039 Z M27.9882 33.0274 C24.6835 33.0274 22.5507 30.1445 22.5507 27.4258 L22.5507 27.3555 C22.5507 26.3711 21.9648 25.4570 20.7695 25.4570 L5.3007 25.4570 C4.5273 25.4570 4.3632 24.7774 4.7617 24.2852 L13.4570 13.3164 C14.6288 11.8633 15.9413 11.2774 17.6523 11.2774 L38.3476 11.2774 C40.0585 11.2774 41.3710 11.8633 42.5430 13.3164 L51.2382 24.2852 C51.6366 24.7774 51.4724 25.4570 50.6992 25.4570 L35.2304 25.4570 C34.0351 25.4570 33.4492 26.3711 33.4492 27.3555 L33.4492 27.4258 C33.4492 30.1445 31.3163 33.0274 27.9882 33.0274 Z M37.8554 14.7227 L18.1679 14.7227 C17.5117 14.7227 17.0429 15.2149 17.0429 15.8477 C17.0429 16.4805 17.5117 16.9727 18.1679 16.9727 L37.8554 16.9727 C38.4882 16.9727 38.9570 16.4805 38.9570 15.8477 C38.9570 15.2149 38.4882 14.7227 37.8554 14.7227 Z M40.9726 20.0196 L15.0507 20.0196 C14.3710 20.0196 13.8788 20.6055 13.8788 21.2383 C13.8788 21.8711 14.3710 22.4102 15.0507 22.4102 L40.9726 22.4102 C41.6288 22.4102 42.1210 21.8711 42.1210 21.2383 C42.1210 20.6055 41.6288 20.0196 40.9726 20.0196 Z M7.7851 44.2305 C5.4413 44.2305 4.1288 42.9883 4.1288 40.5508 L4.1288 28.8789 L18.9882 28.8789 C19.5741 33.2617 23.2304 36.4961 27.9882 36.4961 C32.7460 36.4961 36.4257 33.2383 36.9882 28.8789 L51.8708 28.8789 L51.8708 40.5508 C51.8708 42.9883 50.5350 44.2305 48.2147 44.2305 Z';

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
  const rootRef = useRef(null);
  const quoteTextRef = useRef(null);
  const copyTimerRef = useRef(null);
  const copyShake = useRef(new Animated.Value(0)).current;
  const [feedback, setFeedback] = useState(null);
  const introOpacity = useRef(new Animated.Value(1)).current;
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const quoteOpacity = useRef(new Animated.Value(0)).current;
  const quoteTranslate = useRef(new Animated.Value(height * 0.65)).current;
  const authorOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => () => {
    clearTimeout(copyTimerRef.current);
    copyShake.stopAnimation();
  }, [copyShake]);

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
  const showFeedback = useCallback(label => {
    clearTimeout(copyTimerRef.current);
    quoteTextRef.current?.measureInWindow((_, quoteY) => {
      rootRef.current?.measureInWindow((__, rootY) => {
        setFeedback({ label, top: Math.max(insets.top + 5, quoteY - rootY - 37) });
      });
    });
    copyTimerRef.current = setTimeout(() => setFeedback(null), 3000);
  }, [insets.top]);
  const copyQuote = useCallback(async () => {
    if (!interactions || !wisdom) return;
    try {
      const copied = await Clipboard.setStringAsync(`"${wisdom.quote[language]}"\n— ${wisdom.authorName[language]}`);
      if (!copied) throw new Error('Clipboard copy failed');
      Vibration.vibrate(100);
      copyShake.stopAnimation();
      copyShake.setValue(0);
      Animated.sequence(Array.from({ length: 10 }, (_, index) => Animated.timing(copyShake, {
        toValue: index === 9 ? 0 : index % 2 ? -3 : 3,
        duration: 50,
        useNativeDriver: true,
      }))).start();
      showFeedback(text(language, 'copiedToast'));
    } catch {}
  }, [copyShake, interactions, language, showFeedback, wisdom]);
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
      ref={rootRef}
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
                <Animated.View style={{ transform: [{ translateX: copyShake }] }}>
                  <Text accessible={false} adjustsFontSizeToFit ref={quoteTextRef} style={[wisdomCopyStyles.quote, { maxHeight: height * 0.75 }, longQuote && wisdomCopyStyles.longQuote]}>“{wisdom.quote[language]}”</Text>
                </Animated.View>
              </Pressable>
            </Animated.View>
          </View>
          <Animated.View pointerEvents="box-none" style={[styles.authorLayer, { opacity: authorOpacity }]}>
            <Pressable accessible={false} onPress={event => event.stopPropagation()} style={styles.authorPressable}>
              <Text style={[wisdomCopyStyles.author, styles.authorText, longQuote && wisdomCopyStyles.longAuthor]}>— {wisdom.authorName[language]}</Text>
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
      {feedback && <View accessibilityLiveRegion="polite" pointerEvents="none" style={[styles.copiedToast, { top: feedback.top }]}>
        <Text style={styles.copiedToastText}>{feedback.label}</Text>
        <View style={styles.copiedIcon}><Text style={styles.copiedCheck}>✓</Text></View>
      </View>}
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
        onComplete={destination => showFeedback(text(language, destination === 'save' ? 'savedToast' : 'sharedToast'))}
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
  fogTitle: { color: '#fff', fontFamily: fonts.editorial, fontSize: 32, fontWeight: '700', letterSpacing: 0.4, lineHeight: 51, textAlign: 'center', textShadowColor: '#1f1b17', textShadowOffset: { height: 2, width: 0 }, textShadowRadius: 7 },
  copiedToast: { alignItems: 'center', alignSelf: 'center', backgroundColor: '#d8ae70', borderRadius: 3, elevation: 30, flexDirection: 'row', gap: 4, height: 32, paddingHorizontal: 11, position: 'absolute', zIndex: 30 },
  copiedToastText: { color: '#2b251e', fontFamily: fonts.editorial, fontSize: 11, fontWeight: '600' },
  copiedIcon: { alignItems: 'center', borderColor: '#2b251e', borderRadius: 9, borderWidth: 1.5, height: 18, justifyContent: 'center', width: 18 },
  copiedCheck: { color: '#2b251e', fontSize: 12, fontWeight: '700', includeFontPadding: false, lineHeight: 15, textAlign: 'center', textAlignVertical: 'center' },
  safeArea: { flex: 1, padding: spacing.medium },
  contentLayers: { flex: 1, justifyContent: 'center', paddingHorizontal: spacing.small, paddingVertical: spacing.medium },
  quotePressable: { flexShrink: 1, width: '100%' },
  quoteLayer: { alignItems: 'center', flexShrink: 1 },
  authorLayer: { alignItems: 'center', marginTop: spacing.large, width: '100%' },
  authorPressable: { width: '100%' },
  authorText: { width: '100%' },
});
