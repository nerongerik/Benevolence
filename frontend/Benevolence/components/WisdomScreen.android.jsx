import { useIsFocused, useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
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
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  Vibration,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import CenteredMessage from './CenteredMessage';
import FogReveal from './FogReveal';
import WisdomExportModal from './WisdomExportModal';
import WisdomMenu from './WisdomMenu';
import { useVersionUpdateBlocked } from './VersionUpdate';
import { text } from '../constants/strings.mjs';
import { colors, fonts, spacing } from '../constants/theme';
import { useAppState } from '../contexts/AppStateContext';
import { wisdomIdentity } from '../helpers/durableState.mjs';
import {
  canCompleteVisibleReveal,
  chooseRandomImage,
  classifyReveal,
  interactionsEnabled,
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
  const isFocused = useIsFocused();
  const updateBlocked = useVersionUpdateBlocked();
  const revealFocused = isFocused && !updateBlocked;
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
  const [imageUrl, setImageUrl] = useState(null);
  const [imageReady, setImageReady] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const [imageAttempt, setImageAttempt] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [exportDestination, setExportDestination] = useState(null);
  const [quotePreviewLanguage, setQuotePreviewLanguage] = useState(null);
  const quotePreviewRef = useRef(false);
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
      revealFocused && AppState.currentState === 'active';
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
      if (shouldSettleVibrate({ appState: AppState.currentState, isFocused: revealFocused, kind, reducedMotion: reduced, vibrated: vibratedRef.current })) {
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
          isFocused: revealFocused,
          phase: RevealPhase.AUTHOR,
        })) return;
        completeWisdomReveal(transitionIdentity).catch(() => {});
        setPhase(RevealPhase.READY);
      });
    });
  }, [authorOpacity, completeWisdomReveal, revealFocused, quoteOpacity, quoteTranslate]);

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

  const stopQuotePreview = useCallback(() => {
    quotePreviewRef.current = false;
    setQuotePreviewLanguage(null);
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
    stopQuotePreview();
  }, [appState, currentIdentityKey, language, revealFocused, stopQuotePreview]);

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
    setImageUrl(null);
    enteredRef.current = null;
    if (failedImageIdentityRef.current !== currentIdentityKey) {
      failedImageIdentityRef.current = currentIdentityKey;
      failedImageUrlsRef.current.clear();
    }
    if (!identity || !wisdom) {
      setRevealKind(null);
      resetVisuals(RevealKind.FIRST);
      return undefined;
    }

    const generation = generationRef.current;
    const kind = classifyReveal(reveal, identity);
    setRevealKind(kind);
    if (!(previousKey === null && revealKind === RevealKind.FIRST && kind === RevealKind.FIRST)) resetVisuals(kind);
    const eligibleUrls = wisdom.authorImageUrls.filter(url => !failedImageUrlsRef.current.has(url));
    const selectedImageUrl = chooseRandomImage({
      urls: eligibleUrls.length ? eligibleUrls : wisdom.authorImageUrls,
    });
    setImageUrl(selectedImageUrl);
    wisdom.authorImageUrls
      .filter(url => url !== selectedImageUrl)
      .forEach(url => { Image.prefetch(url).catch(() => {}); });
    return () => {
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
    if (!identity || !revealFocused || appState !== 'active') {
      enteredRef.current = null;
      return;
    }
    if (enteredRef.current === currentIdentityKey) return;
    enteredRef.current = currentIdentityKey;
    recordWisdomEntry(identity).catch(() => {});
  }, [appState, currentIdentityKey, identity, recordWisdomEntry, revealFocused]);

  useEffect(() => {
    if (revealKind !== RevealKind.FIRST || reducedMotion === null || !revealFocused || appState !== 'active') return undefined;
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
  }, [appState, currentIdentityKey, language, reducedMotion, revealFocused, revealKind]);

  useEffect(() => {
    if (revealFocused && appState === 'active') return;
    if (!revealKind) return;
    generationRef.current += 1;
    const nextKind = phase === RevealPhase.READY ? RevealKind.REPEAT : revealKind;
    setRevealKind(nextKind);
    resetVisuals(nextKind);
  }, [appState, phase, resetVisuals, revealFocused, revealKind]);

  useEffect(() => {
    if (!revealKind || reducedMotion === null || imageFailed ||
      !revealCanAdvance({ appState, imageReady, introComplete, isFocused: revealFocused, kind: revealKind })) return undefined;
    if (![RevealPhase.WAITING, RevealPhase.QUICK].includes(phase)) return undefined;
    const generation = generationRef.current;
    const key = currentIdentityKey;
    const duration = reducedMotion ? revealTiming.reducedFade : revealTiming.quickFade;
    const track = animation => {
      animationsRef.current.push(animation);
      return animation;
    };
    const current = () => generation === generationRef.current && key === currentKeyRef.current &&
      revealFocused && AppState.currentState === 'active';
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
    revealFocused,
    phase,
    quoteOpacity,
    quoteTranslate,
    reducedMotion,
    revealKind,
  ]);

  const interactions = !updateBlocked && interactionsEnabled(phase);
  const openMenu = useCallback(() => {
    if (interactions && !quoteTouchSequenceRef.current) setMenuOpen(true);
  }, [interactions]);
  const startQuotePreview = useCallback(() => {
    if (!interactions || !wisdom || quotePreviewRef.current) return;
    if (quoteTouchUnlockFrameRef.current !== null) {
      cancelAnimationFrame(quoteTouchUnlockFrameRef.current);
      quoteTouchUnlockFrameRef.current = null;
    }
    quoteTouchSequenceRef.current = true;
    quotePreviewRef.current = true;
    setQuotePreviewLanguage(language === 0 ? 1 : 0);
    Vibration.vibrate(300);
  }, [interactions, language, wisdom]);
  const panResponder = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, gesture) => interactions && !quoteTouchSequenceRef.current && (
      (Math.abs(gesture.dx) > 20 && Math.abs(gesture.dx) > Math.abs(gesture.dy)) ||
      (gesture.dy < -32 && Math.abs(gesture.dy) > Math.abs(gesture.dx))
    ),
    onPanResponderRelease: (_, gesture) => {
      if (quoteTouchSequenceRef.current) return;
      if (Math.abs(gesture.dx) > Math.abs(gesture.dy)) {
        if (gesture.dx > 60) router.replace('/preferences');
        else if (gesture.dx < -60) router.replace('/submissions');
      } else if (gesture.dy < -60) openMenu();
    },
  }), [interactions, openMenu, router]);

  const retryImage = () => {
    generationRef.current += 1;
    setImageFailed(false);
    setImageReady(false);
    setImageAttempt(value => value + 1);
  };

  if (!hydrated) return null;
  if (wisdomState.status === 'error') {
    return <CenteredMessage message={text(language, wisdomState.error)} action={text(language, 'retry')} onAction={retryWisdom} />;
  }
  if (imageFailed) {
    return <CenteredMessage message={text(language, 'imageError')} action={text(language, 'retryImage')} onAction={retryImage} />;
  }

  const lines = progressiveLines(language, characterCount);
  const showFog = wisdomState.status === 'loading' || revealKind === RevealKind.FIRST &&
    [RevealPhase.INTRO, RevealPhase.WAITING].includes(phase);
  const showFogCopy = wisdomState.status === 'loading' || revealKind === RevealKind.FIRST &&
    [RevealPhase.INTRO, RevealPhase.WAITING, RevealPhase.DISSIPATING].includes(phase);

  return (
    <View
      onTouchCancel={stopQuotePreview}
      onTouchEnd={stopQuotePreview}
      style={styles.container}
      {...panResponder.panHandlers}
    >
      {imageUrl && <Animated.View style={[StyleSheet.absoluteFill, { opacity: backdropOpacity }]}>
        <Image
          accessible={false}
          blurRadius={42}
          resizeMode="cover"
          source={{ uri: imageUrl }}
          style={[StyleSheet.absoluteFill, styles.backgroundFill]}
        />
        <LinearGradient
          colors={['rgba(17,21,18,0.46)', 'rgba(17,21,18,0.08)', 'rgba(17,21,18,0.42)']}
          locations={[0, 0.5, 1]}
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
        />
        <Image
          accessibilityLabel={wisdom.authorName[language]}
          accessible={interactions}
          key={`${currentIdentityKey}:${imageUrl}:${imageAttempt}`}
          onError={() => {
            if (currentKeyRef.current === currentIdentityKey) {
              failedImageUrlsRef.current.add(imageUrl);
              generationRef.current += 1;
              stopAnimations();
              setImageFailed(true);
              setImageReady(false);
            }
          }}
          onLoad={() => {
            if (currentKeyRef.current === currentIdentityKey) {
              setImageReady(true);
              setImageFailed(false);
              rememberWisdomImage(identity, imageUrl).catch(() => {});
            }
          }}
          resizeMode="contain"
          source={{ uri: imageUrl }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>}

      <Pressable
        accessibilityLabel={text(language, 'openMenu')}
        accessibilityRole="button"
        disabled={!interactions}
        onPress={openMenu}
        style={StyleSheet.absoluteFill}
      />

      {wisdom && <SafeAreaView
        edges={['top', 'bottom']}
        importantForAccessibility={!interactions || menuOpen || exportDestination ? 'no-hide-descendants' : 'auto'}
        pointerEvents={interactions ? 'box-none' : 'none'}
        style={styles.safeArea}
      >
        <View pointerEvents="box-none" style={styles.contentLayers}>
          <View pointerEvents="box-none" style={styles.quotePressable}>
            <ScrollView contentContainerStyle={styles.quoteScroll} nestedScrollEnabled showsVerticalScrollIndicator={false}>
              <Animated.View style={[styles.quoteLayer, { opacity: quoteOpacity, transform: [{ translateY: quoteTranslate }] }]}>
                <Pressable
                  accessibilityHint={text(language, 'quotePreviewHint')}
                  accessibilityLabel={wisdom.quote[language]}
                  accessibilityRole="button"
                  disabled={!interactions}
                  onPressIn={startQuotePreview}
                  onPress={event => event.stopPropagation()}
                >
                  <Text accessible={false} style={styles.quote}>“{wisdom.quote[quotePreviewLanguage ?? language]}”</Text>
                </Pressable>
              </Animated.View>
            </ScrollView>
          </View>
          <Animated.View pointerEvents="box-none" style={[styles.authorLayer, { opacity: authorOpacity }]}>
            <Pressable accessible={false} onPress={event => event.stopPropagation()}>
              <Text style={styles.author}>— {wisdom.authorName[language]}</Text>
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
  container: { backgroundColor: colors.background, flex: 1 },
  backgroundFill: { opacity: 0.9, transform: [{ scale: 1.08 }] },
  fogCopy: { alignItems: 'center', elevation: 21, gap: 18, justifyContent: 'center', left: 0, paddingHorizontal: 24, position: 'absolute', top: 0, zIndex: 21 },
  fogLineBox: { alignItems: 'center', position: 'relative' },
  fogPlaceholder: { opacity: 0 },
  fogVisibleLine: { left: 0, position: 'absolute', right: 0, top: 0 },
  fogBrand: { color: '#fff', fontFamily: fonts.editorial, fontSize: 22, fontWeight: '500', letterSpacing: 2.2, textAlign: 'center', textShadowColor: '#191c1a', textShadowOffset: { height: 2, width: 0 }, textShadowRadius: 6 },
  fogTitle: { color: '#fff', fontFamily: fonts.editorial, fontSize: 34, fontWeight: '700', letterSpacing: 0.4, lineHeight: 51, textAlign: 'center', textShadowColor: '#191c1a', textShadowOffset: { height: 2, width: 0 }, textShadowRadius: 7 },
  safeArea: { flex: 1, padding: spacing.medium },
  contentLayers: { flex: 1, justifyContent: 'center', paddingHorizontal: spacing.small, paddingVertical: spacing.medium },
  quotePressable: { flexShrink: 1, maxHeight: '66%', minHeight: 80 },
  quoteScroll: { flexGrow: 1, justifyContent: 'center', paddingVertical: spacing.small },
  quoteLayer: { alignItems: 'center' },
  authorLayer: { alignItems: 'center', marginTop: spacing.large },
  quote: { color: colors.text, fontFamily: fonts.editorial, fontSize: 30, fontWeight: '600', lineHeight: 45, textAlign: 'center', textShadowColor: '#000', textShadowOffset: { width: 0, height: 3 }, textShadowRadius: 8 },
  author: { color: colors.text, fontFamily: fonts.editorial, fontSize: 20, lineHeight: 30, textAlign: 'center', textShadowColor: '#000', textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 6 },
});
