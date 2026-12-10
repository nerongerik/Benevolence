import * as Sharing from 'expo-sharing';
import { Asset, getPermissionsAsync, requestPermissionsAsync } from 'expo-media-library';
import { useEffect, useRef, useState } from 'react';
import { AppState, Image, Linking, Modal, PixelRatio, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import ViewShot, { captureRef, releaseCapture } from 'react-native-view-shot';
import { Language } from '../constants/languages.mjs';
import { text } from '../constants/strings.mjs';
import { fonts, spacing, wisdomCopyStyles } from '../constants/theme';
import { createWisdomExportCoordinator, ExportErrorCode } from '../helpers/wisdomExport.mjs';
import { isLongQuote } from '../helpers/wisdomPresentation.mjs';

const EXPORT_SIZE = { width: 1080, height: 2400 };

export default function WisdomExportModal({ destination, imageUrl, language, onClose, onComplete, visible, wisdom }) {
  const shotRef = useRef(null);
  const closeRef = useRef(onClose);
  const completeRef = useRef(onComplete);
  const waitingForSettings = useRef(false);
  closeRef.current = onClose;
  completeRef.current = onComplete;
  const { height, width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [exportState, setExportState] = useState({ session: 0, status: 'idle' });
  const coordinatorRef = useRef(null);
  if (!coordinatorRef.current) {
    coordinatorRef.current = createWisdomExportCoordinator({
      getImageSize: () => EXPORT_SIZE,
      isSharingAvailable: Sharing.isAvailableAsync,
      capture: async (target, size) => {
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        return captureRef(target, { ...size, format: 'png', result: 'tmpfile' });
      },
      share: (uri, dialogTitle) => Sharing.shareAsync(uri, { dialogTitle, mimeType: 'image/png' }),
      save: uri => Asset.create(uri),
      needsSavePermission: Number(Platform.Version) < 30,
      getSavePermission: () => getPermissionsAsync(true, ['photo']),
      requestSavePermission: () => requestPermissionsAsync(true, ['photo']),
      release: releaseCapture,
      onState: setExportState,
      onComplete: completedDestination => {
        closeRef.current();
        completeRef.current?.(completedDestination);
      },
    });
  }

  useEffect(() => {
    if (!visible || !imageUrl) {
      coordinatorRef.current.cancel();
      return undefined;
    }
    coordinatorRef.current.open({
      captureTarget: () => shotRef.current,
      destination,
      dialogTitle: text(language, 'shareWisdom'),
      imageUrl,
    });
    return () => coordinatorRef.current.cancel();
  }, [destination, imageUrl, language, visible, wisdom?.id]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active' && waitingForSettings.current) {
        waitingForSettings.current = false;
        coordinatorRef.current.retry();
      }
    });
    return () => subscription.remove();
  }, []);

  const close = () => {
    coordinatorRef.current.cancel();
    closeRef.current();
  };
  const imageSize = exportState.size;
  const compositionWidth = EXPORT_SIZE.width / PixelRatio.get();
  const compositionHeight = EXPORT_SIZE.height / PixelRatio.get();
  const layoutScale = compositionWidth / width;
  const longQuote = wisdom && isLongQuote(wisdom.quote[language]);
  const compositionScale = imageSize ? Math.min(
    1,
    (width - insets.left - insets.right - 32) / compositionWidth,
    (height - insets.top - insets.bottom - 32) / compositionHeight,
  ) : 1;
  const errorMessage = {
    [ExportErrorCode.IMAGE_SIZE]: 'exportImageError',
    [ExportErrorCode.IMAGE_LOAD]: 'exportImageError',
    [ExportErrorCode.CAPTURE]: 'exportCaptureError',
    [ExportErrorCode.SHARING_UNAVAILABLE]: 'exportUnavailable',
    [ExportErrorCode.SHARE]: 'exportShareError',
    [ExportErrorCode.SAVE_PERMISSION]: 'exportSavePermission',
    [ExportErrorCode.SAVE_PERMISSION_PERMANENT]: 'exportSavePermission',
    [ExportErrorCode.SAVE]: 'exportSaveError',
  }[exportState.error];
  const openGallerySettings = () => {
    waitingForSettings.current = true;
    Linking.openSettings();
  };

  return (
    <Modal animationType="fade" onRequestClose={close} transparent visible={visible}>
      <View accessibilityViewIsModal style={styles.overlay}>
        <SafeAreaView edges={['top', 'right', 'bottom', 'left']} style={styles.modalSafeArea}>
          {imageSize && !['error', 'success'].includes(exportState.status) && <View style={[
            styles.compositionViewport,
            { height: compositionHeight, transform: [{ scale: compositionScale }], width: compositionWidth },
          ]}>
            <ViewShot
              collapsable={false}
              key={exportState.session}
              onLayout={event => {
                if (Math.abs(event.nativeEvent.layout.height - compositionHeight) < 1) {
                  coordinatorRef.current.layoutReady(exportState.session);
                }
              }}
              ref={shotRef}
              style={[styles.composition, { height: compositionHeight, width: compositionWidth }]}
            >
              <Image
                onError={() => coordinatorRef.current.imageFailed(exportState.session)}
                onLoad={() => coordinatorRef.current.imageLoaded(exportState.session)}
                resizeMode="cover"
                source={{ uri: imageUrl }}
                style={StyleSheet.absoluteFill}
              />
              <View style={[styles.brandRow, { gap: 2 * layoutScale, left: 24 * layoutScale, top: 24 * layoutScale }]}>
                <Image resizeMode="contain" source={require('../public/android-icon-foreground.png')} style={{ height: 34 * layoutScale, width: 34 * layoutScale }} />
                <Text allowFontScaling={false} style={[styles.brand, { fontSize: 16 * layoutScale }]}>{language === Language.SERBIAN ? 'Добротољубље' : 'Benevolence'}</Text>
              </View>
              <View style={[styles.copy, {
                paddingHorizontal: (spacing.medium + spacing.small) * layoutScale,
                paddingTop: (insets.top + spacing.medium * 2) * layoutScale,
                paddingBottom: (insets.bottom + spacing.medium * 2) * layoutScale,
              }]}>
                <Text adjustsFontSizeToFit style={[
                  wisdomCopyStyles.quote,
                  { fontSize: (longQuote ? wisdomCopyStyles.longQuote.fontSize : wisdomCopyStyles.quote.fontSize) * layoutScale,
                    lineHeight: (longQuote ? wisdomCopyStyles.longQuote.lineHeight : wisdomCopyStyles.quote.lineHeight) * layoutScale,
                    maxHeight: compositionHeight * 0.75,
                    textShadowOffset: { width: 0, height: 3 * layoutScale },
                    textShadowRadius: 16 * layoutScale },
                ]}>“{wisdom.quote[language]}”</Text>
                <Text style={[
                  wisdomCopyStyles.author,
                  { fontSize: (longQuote ? wisdomCopyStyles.longAuthor.fontSize : wisdomCopyStyles.author.fontSize) * layoutScale,
                    lineHeight: (longQuote ? wisdomCopyStyles.longAuthor.lineHeight : wisdomCopyStyles.author.lineHeight) * layoutScale,
                    marginTop: spacing.large * layoutScale,
                    textShadowOffset: { width: 0, height: 2 * layoutScale },
                    textShadowRadius: 6 * layoutScale },
                ]}>— {wisdom.authorName[language]}</Text>
              </View>
            </ViewShot>
          </View>}

          {exportState.status === 'error' ? (
            <View style={styles.messagePanel}>
              <Text accessibilityLiveRegion="assertive" style={styles.message}>
                {text(language, errorMessage)}
              </Text>
              <Pressable accessibilityRole="button" onPress={exportState.error === ExportErrorCode.SAVE_PERMISSION_PERMANENT
                  ? openGallerySettings
                  : () => coordinatorRef.current.retry()} style={styles.primaryAction}>
                <Text style={styles.primaryActionText}>{text(language, exportState.error === ExportErrorCode.SAVE_PERMISSION_PERMANENT
                    ? 'exportSettings'
                    : 'exportRetry')}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={close} style={styles.cancelAction}>
                <Text style={styles.cancelText}>{text(language, 'exportCancel')}</Text>
              </Pressable>
            </View>
          ) : null}
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const shadow = {
  textShadowColor: 'rgba(0,0,0,0.9)',
  textShadowOffset: { height: 2, width: 0 },
  textShadowRadius: 6,
};

const styles = StyleSheet.create({
  overlay: { alignItems: 'center', backgroundColor: '#000', flex: 1, justifyContent: 'center' },
  modalSafeArea: { alignItems: 'center', flex: 1, justifyContent: 'center', width: '100%' },
  compositionViewport: { alignItems: 'center', justifyContent: 'center' },
  composition: { overflow: 'hidden' },
  brandRow: { alignItems: 'center', flexDirection: 'row', position: 'absolute', zIndex: 1 },
  brand: { ...shadow, color: '#fff', fontFamily: fonts.editorial },
  copy: { alignItems: 'center', flex: 1, justifyContent: 'center', zIndex: 1 },
  messagePanel: { alignItems: 'center', backgroundColor: '#373027', borderColor: 'rgba(255,250,240,0.2)', borderRadius: 3, borderWidth: 1, gap: 14, marginHorizontal: 25, maxWidth: 390, padding: 24, width: '86%' },
  message: { color: '#fffaf0', fontFamily: fonts.editorial, fontSize: 16, lineHeight: 24, textAlign: 'center' },
  primaryAction: { alignItems: 'center', backgroundColor: '#d8ae70', borderRadius: 3, justifyContent: 'center', minHeight: 44, paddingHorizontal: 24 },
  primaryActionText: { color: '#2b251e', fontFamily: fonts.editorial, fontSize: 11, fontWeight: '600' },
  cancelAction: { justifyContent: 'center', minHeight: 34, paddingHorizontal: 12 },
  cancelText: { color: 'rgba(255,250,240,0.72)', fontFamily: fonts.editorial, fontSize: 11, textDecorationLine: 'underline' },
});
