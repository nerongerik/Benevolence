import { Link } from 'expo-router';
import { Canvas, Group, Path } from '@shopify/react-native-skia';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, findNodeHandle, Modal, PanResponder, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { text } from '../constants/strings.mjs';
import { fonts } from '../constants/theme';
import { isCurrentDailyWisdom } from '../helpers/durableState.mjs';
import { currentLanguageFurtherReading, isHttpUrl, nextWisdomCountdown } from '../helpers/wisdomPresentation.mjs';

const savePath = 'M896.128 661.12v234.688H128V661.12h85.312v149.312h597.44V661.12h85.376zM554.496 128v408.896l119.36-119.296 60.288 60.352-199.488 199.552a32 32 0 0 1-45.312 0L289.92 477.952l60.288-60.352 119.04 118.976V128h85.312z';

export default function WisdomMenu({ language, onClose, onSave, onShare, visible, wisdom }) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const slide = useRef(new Animated.Value(0)).current;
  const shareRef = useRef(null);
  const [countdownNow, setCountdownNow] = useState(() => new Date());

  useEffect(() => {
    if (!visible) return undefined;
    setCountdownNow(new Date());
    const timer = setInterval(() => setCountdownNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, [visible]);

  useEffect(() => {
    if (!visible) return undefined;
    slide.setValue(0);
    const animation = Animated.timing(slide, {
      duration: 420,
      easing: Easing.out(Easing.cubic),
      toValue: 1,
      useNativeDriver: true,
    });
    animation.start(({ finished }) => {
      if (!finished) return;
      const node = findNodeHandle(shareRef.current);
      if (node) AccessibilityInfo.setAccessibilityFocus(node);
    });
    return () => animation.stop();
  }, [slide, visible]);

  const close = useCallback(callback => {
    Animated.timing(slide, {
      duration: 180,
      easing: Easing.in(Easing.cubic),
      toValue: 0,
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) (callback ?? onClose)();
    });
  }, [onClose, slide]);

  const reading = currentLanguageFurtherReading(wisdom.furtherReading, language);
  const elaboration = wisdom.elaboration?.[language];
  const countdown = nextWisdomCountdown(countdownNow);
  const countdownClock = [countdown.hours, countdown.minutes, countdown.seconds]
    .map(value => String(value).padStart(2, '0')).join(':');
  const sheetHeight = (height - insets.top - insets.bottom) * 0.6;
  const translateY = slide.interpolate({ inputRange: [0, 1], outputRange: [sheetHeight, 0] });
  const swipe = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, { dx, dy }) => dy > 12 && Math.abs(dy) > Math.abs(dx),
    onPanResponderRelease: (_, { dy, vy }) => {
      if (dy > 60 || vy > 0.5) close();
    },
  }), [close]);

  return (
    <Modal animationType="fade" onRequestClose={() => close()} transparent visible={visible}>
      <View accessibilityViewIsModal style={[styles.modal, {
        paddingBottom: insets.bottom,
        paddingLeft: insets.left,
        paddingRight: insets.right,
      }]}>
        <Pressable accessibilityLabel={text(language, 'closeMenu')} accessibilityRole="button" onPress={() => close()} style={StyleSheet.absoluteFill} />
        <Animated.View style={[styles.sheet, { maxHeight: sheetHeight, transform: [{ translateY }] }]}>
          <View {...swipe.panHandlers} style={styles.handleArea}>
            <Pressable accessibilityLabel={text(language, 'closeMenu')} accessibilityRole="button" onPress={() => close()} style={styles.handleTouch}>
              <View style={styles.handle} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.scrollContent} nestedScrollEnabled style={styles.scroll}>
            <View style={[styles.section, styles.countdownSection]}><Text style={[styles.body, styles.countdown]}>{isCurrentDailyWisdom(wisdom, countdownNow)
              ? `${text(language, 'nextWisdom')} ${countdownClock}`
              : text(language, 'todaysWisdomPending')}</Text><View style={styles.divider} /></View>
            {elaboration && <View style={styles.section}><Text style={styles.sectionHeading}>{text(language, 'editorialNote')}</Text><Text style={styles.body}>{elaboration}</Text><View style={styles.divider} /></View>}
            {reading.length > 0 && <View style={styles.section}><Text style={styles.sectionHeading}>{text(language, 'furtherReading')}</Text>{reading.map((item, index) => <View key={`${index}:${item}`} style={styles.readingRow}><Text style={styles.readingNumber}>{index + 1}.</Text>{isHttpUrl(item) ? <Link href={item} style={styles.readingLink}>{item}</Link> : <Text style={styles.readingText}>{item}</Text>}</View>)}<View style={styles.divider} /></View>}
            {wisdom.contributor && <View style={styles.section}>
              <View accessible accessibilityLabel={`${text(language, 'submittedBy')} ${wisdom.contributor.signingName}`} style={styles.signatureRow}>
                <Text style={styles.signature}>{text(language, 'submittedBy')}</Text>
                <View style={styles.signatureBadge}><Text style={styles.signatureName}>{wisdom.contributor.signingName}</Text></View>
              </View>
              <View style={styles.divider} />
            </View>}
            <View style={[styles.section, styles.actionSection]}>
              <Pressable accessibilityRole="button" onPress={() => close(onShare)} ref={shareRef} style={({ pressed }) => [styles.action, pressed && styles.actionPressed]}>
                <View accessible={false} style={styles.shareIcon}>
                  <View style={[styles.shareLine, styles.shareLineTop]} />
                  <View style={[styles.shareLine, styles.shareLineBottom]} />
                  <View style={[styles.shareDot, styles.shareDotLeft]} />
                  <View style={[styles.shareDot, styles.shareDotTop]} />
                  <View style={[styles.shareDot, styles.shareDotBottom]} />
                </View>
                <Text style={styles.actionText}>{text(language, 'shareWisdom')}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => close(onSave)} style={({ pressed }) => [styles.action, pressed && styles.actionPressed]}>
                <Canvas pointerEvents="none" style={styles.saveIcon}>
                  <Group transform={[{ scale: 20 / 1024 }]}>
                    <Path color="#2b251e" path={savePath} />
                  </Group>
                </Canvas>
                <Text style={styles.actionText}>{text(language, 'saveWisdom')}</Text>
              </Pressable>
            </View>
            <View style={[styles.section, styles.disclaimerSection]}>
              <Text style={[styles.body, styles.disclaimer]}>{text(language, 'wisdomDisclaimer')}</Text>
            </View>
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modal: { backgroundColor: 'rgba(17,15,12,0.49)', flex: 1, justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#373027', borderColor: 'rgba(255,250,240,0.2)', borderTopLeftRadius: 20, borderTopRightRadius: 20, borderWidth: 1, overflow: 'hidden', shadowColor: '#0e0c09', shadowOffset: { height: -18, width: 0 }, shadowOpacity: 0.32, shadowRadius: 28 },
  handleArea: { alignItems: 'center', height: 44 },
  handleTouch: { alignItems: 'center', height: 44, paddingTop: 14, width: 80 },
  handle: { backgroundColor: 'rgba(255,250,240,0.68)', borderRadius: 3, height: 5, width: 40 },
  scroll: { flexShrink: 1 },
  scrollContent: { paddingBottom: 16 },
  section: { paddingBottom: 23, paddingHorizontal: 24, paddingTop: 21, position: 'relative' },
  divider: { backgroundColor: 'rgba(255,250,240,0.15)', bottom: 0, height: 1, left: 24, position: 'absolute', right: 24 },
  countdownSection: { alignItems: 'center', paddingBottom: 28 },
  countdown: { textAlign: 'center' },
  sectionHeading: { color: 'rgba(255,250,240,0.91)', fontFamily: fonts.editorial, fontSize: 17, letterSpacing: -0.45, marginBottom: 9, marginLeft: -4 },
  body: { color: 'rgba(255,250,240,0.68)', fontFamily: fonts.editorial, fontSize: 13, lineHeight: 22 },
  disclaimerSection: { paddingTop: 10 },
  disclaimer: { fontSize: 10, lineHeight: 15, opacity: 0.75, textAlign: 'center' },
  readingRow: { flexDirection: 'row', gap: 7, marginBottom: 9, paddingLeft: 4 },
  readingNumber: { color: '#e2b878', fontFamily: fonts.editorial, fontSize: 13, lineHeight: 20, width: 16 },
  readingText: { color: 'rgba(255,250,240,0.68)', flex: 1, fontFamily: fonts.editorial, fontSize: 13, lineHeight: 20 },
  readingLink: { color: '#e7c48e', flex: 1, fontFamily: fonts.editorial, fontSize: 13, lineHeight: 20, textDecorationLine: 'underline' },
  signatureRow: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  signature: { color: 'rgba(255,250,240,0.72)', fontFamily: fonts.editorial, fontSize: 13, lineHeight: 22 },
  signatureBadge: { backgroundColor: 'rgba(216,174,112,0.14)', borderColor: 'rgba(216,174,112,0.35)', borderRadius: 6, borderWidth: 1, maxWidth: '100%', paddingHorizontal: 7, paddingVertical: 2 },
  signatureName: { color: '#e7c48e', fontFamily: fonts.editorial, fontSize: 13, lineHeight: 20 },
  actionSection: { alignItems: 'center', borderBottomWidth: 0, flexDirection: 'row', gap: 10, justifyContent: 'center', paddingBottom: 12 },
  action: { alignItems: 'center', backgroundColor: '#d8ae70', borderColor: '#d8ae70', borderRadius: 3, borderWidth: 1, flexDirection: 'row', gap: 9, minHeight: 48, paddingHorizontal: 20 },
  actionPressed: { backgroundColor: '#c49a5f', borderColor: '#c49a5f' },
  shareIcon: { height: 20, position: 'relative', width: 20 },
  shareLine: { backgroundColor: '#2b251e', height: 2, left: 5, position: 'absolute', width: 10 },
  shareLineTop: { top: 6, transform: [{ rotate: '-32deg' }] },
  shareLineBottom: { bottom: 6, transform: [{ rotate: '32deg' }] },
  shareDot: { backgroundColor: '#2b251e', borderRadius: 3, height: 6, position: 'absolute', width: 6 },
  shareDotLeft: { left: 0, top: 7 },
  shareDotTop: { right: 0, top: 0 },
  shareDotBottom: { bottom: 0, right: 0 },
  saveIcon: { height: 20, width: 20 },
  actionText: { color: '#2b251e', fontFamily: fonts.editorial, fontSize: 11, fontWeight: '600', letterSpacing: 0.99, textAlign: 'center' },
});
