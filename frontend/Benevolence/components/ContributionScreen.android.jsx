import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, Group, Path } from '@shopify/react-native-skia';
import { ActivityIndicator, Animated, BackHandler, KeyboardAvoidingView, Modal, PanResponder, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Language } from '../constants/languages.mjs';
import { fonts } from '../constants/theme';
import { useAppState } from '../contexts/AppStateContext';
import { createLatestRequestGate } from '../helpers/latestRequest.mjs';
import { createSubmission, searchSubmissionAuthors, SubmissionErrorCode } from '../helpers/submissions.mjs';
import { backArrowPath } from '../constants/icons';

const copy = {
  [Language.ENGLISH]: {
    title: 'Submissions',
    signature: 'Signature', signaturePlaceholder: 'John Wisdom',
    email: 'Email', emailPlaceholder: 'johnwisdom@gmail.com',
    author: 'Author', authorPlaceholder: 'Christ Jesus',
    authorHelp: 'Choose an existing author or keep your own wording.',
    searchAuthors: 'Looking for authors…', noAuthors: 'No matches. Your author name will stay as written.',
    authorsUnavailable: 'Suggestions are unavailable. You can still enter a name.',
    authorsTimedOut: 'Suggestions took too long. Keep typing or try again.',
    quote: 'Quote', quotePlaceholder: 'I and the Father are one.',
    elaboration: 'Elaboration', elaborationPlaceholder: "Coming from John 10:30, these words affirm Christ's divinity and confess he is just as fully God as he is fully human, being one person of the Holy Trinity.",
    submit: 'Submit', submitting: 'Sending…', cancel: 'Cancel',
    success: 'Your submission was sent to the editors.', back: 'Back to wisdom', dismiss: 'OK',
    missingSignature: 'Enter your signature.', missingEmail: 'Enter your email.', invalidEmail: 'Enter a valid email.', missingAuthor: 'Enter an author.', missingQuote: 'Enter the quote.',
    invalid: 'Check the signing name, email, author, and quote.',
    rateLimited: 'Too many attempts were sent. Please try again later.',
    failed: 'The submission could not be sent. Check your connection and try again.',
    timedOut: 'The request took too long. Your submission may already have arrived. Check before trying again.',
  },
  [Language.SERBIAN]: {
    title: 'Доприноси',
    signature: 'Потпис', signaturePlaceholder: 'Јован Мудри',
    email: 'Имејл', emailPlaceholder: 'јованмудри@gmail.com',
    author: 'Аутор', authorPlaceholder: 'Христ Исус',
    authorHelp: 'Изабери постојећег аутора или остави свој унос.',
    searchAuthors: 'Претраживање аутора…', noAuthors: 'Нема поклапања. Име аутора остаје онако како је унето.',
    authorsUnavailable: 'Предлози нису доступни. Име можеш унети ручно.',
    authorsTimedOut: 'Претрага је предуго трајала. Настави са уносом или покушај поново.',
    quote: 'Цитат', quotePlaceholder: 'Ја и Отац једно смо.',
    elaboration: 'Објашњење', elaborationPlaceholder: 'Извирући из Светога Јеванђеља по Јовану (10:30), ове речи потврђују Христа Исуса као потпуно Бога и потпуно човека, исповедајући га једним лицем једносуштне Свете Тројице.',
    submit: 'Поднеси', submitting: 'Слање…', cancel: 'Откажи',
    success: 'Твој предлог је послат уредницима.', back: 'Назад на мудрост', dismiss: 'У реду',
    missingSignature: 'Унеси потпис.', missingEmail: 'Унеси имејл.', invalidEmail: 'Унеси исправан имејл.', missingAuthor: 'Унеси аутора.', missingQuote: 'Унеси цитат.',
    invalid: 'Провери потпис, имејл, аутора и цитат.',
    rateLimited: 'Послато је превише покушаја. Покушај касније.',
    failed: 'Предлог није послат. Провери везу и покушај поново.',
    timedOut: 'Захтев је предуго трајао. Предлог је можда већ стигао. Провери пре поновног покушаја.',
  },
};

const errorText = (text, code) => {
  if (text[code]) return text[code];
  if (code === SubmissionErrorCode.INVALID) return text.invalid;
  if (code === SubmissionErrorCode.RATE_LIMITED) return text.rateLimited;
  if (code === SubmissionErrorCode.TIMEOUT) return text.timedOut;
  return text.failed;
};

export default function ContributionScreen() {
  const router = useRouter();
  const { language } = useAppState();
  const [draftLanguage] = useState(language);
  const [signingName, setSigningName] = useState('');
  const [email, setEmail] = useState('');
  const [authorText, setAuthorText] = useState('');
  const [selectedAuthor, setSelectedAuthor] = useState(null);
  const [quote, setQuote] = useState('');
  const [elaboration, setElaboration] = useState('');
  const [matches, setMatches] = useState(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [submitted, setSubmitted] = useState(false);
  const [focused, setFocused] = useState(null);
  const gate = useRef(createLatestRequestGate()).current;
  const submissionAbortRef = useRef(null);
  const entrance = useRef(new Animated.Value(-12)).current;
  const text = copy[draftLanguage];
  const requiredFieldsFilled = Boolean(signingName.trim() && email.trim() && authorText.trim() && quote.trim());
  const back = useCallback(() => {
    router.replace('/wisdom');
    return true;
  }, [router]);
  const swipe = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, { dx, dy }) => dx > 12 && Math.abs(dx) > Math.abs(dy),
    onPanResponderRelease: (_, { dx, vx }) => {
      if (dx > 50 || vx > 0.5) back();
    },
    onPanResponderTerminationRequest: () => true,
  }), [back]);
  useEffect(() => {
    Animated.timing(entrance, { duration: 320, toValue: 0, useNativeDriver: true }).start();
    const subscription = BackHandler.addEventListener('hardwareBackPress', back);
    return () => subscription.remove();
  }, [back, entrance]);

  useEffect(() => () => submissionAbortRef.current?.abort(), []);

  useEffect(() => {
    if (authorText.trim().length < 2 || selectedAuthor) {
      gate.invalidate();
      setMatches(null);
      setSearching(false);
      setSearchError(false);
      return undefined;
    }
    const token = gate.begin();
    const controller = new AbortController();
    setSearching(true);
    setSearchError(false);
    const timer = setTimeout(() => {
      searchSubmissionAuthors(authorText, { signal: controller.signal }).then(value => {
        if (gate.isCurrent(token)) setMatches(value.items);
      }).catch(failure => {
        if (gate.isCurrent(token) && failure?.name !== 'AbortError') setSearchError(failure?.code ?? true);
      }).finally(() => { if (gate.isCurrent(token)) setSearching(false); });
    }, 220);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [authorText, gate, selectedAuthor]);

  const changeAuthor = value => {
    setAuthorText(value);
    setSelectedAuthor(null);
    setError(null);
  };
  const chooseAuthor = author => {
    setSelectedAuthor(author);
    setAuthorText(author.name[draftLanguage]);
    setMatches(null);
    setError(null);
  };
  const submit = async () => {
    if (submitting || submitted) return;
    const validationError = !signingName.trim() ? 'missingSignature'
      : !email.trim() ? 'missingEmail'
        : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ? 'invalidEmail'
          : !authorText.trim() ? 'missingAuthor'
            : !quote.trim() ? 'missingQuote' : null;
    if (validationError) {
      setError(validationError);
      return;
    }
    setSubmitting(true);
    setError(null);
    const controller = new AbortController();
    submissionAbortRef.current = controller;
    try {
      await createSubmission({
        signingName,
        email,
        language: draftLanguage,
        authorId: selectedAuthor?.id ?? null,
        proposedAuthorName: selectedAuthor ? null : authorText,
        quote,
        elaboration: elaboration.trim() || null,
      }, { signal: controller.signal });
      setSigningName('');
      setEmail('');
      setAuthorText('');
      setSelectedAuthor(null);
      setQuote('');
      setElaboration('');
      setMatches(null);
      setSubmitted(true);
    } catch (failure) {
      if (failure?.name !== 'AbortError') setError(failure?.code ?? SubmissionErrorCode.NETWORK);
    } finally {
      if (submissionAbortRef.current === controller) submissionAbortRef.current = null;
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'right', 'bottom', 'left']} style={styles.safeArea}>
      <Animated.View {...swipe.panHandlers} style={[styles.screen, { transform: [{ translateX: entrance }] }]}>
        <KeyboardAvoidingView behavior="padding" style={styles.screen}>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <View style={styles.titleRow}>
              <Pressable accessibilityLabel={text.back} accessibilityRole="button" hitSlop={15} onPress={back} style={styles.backButton}>
                <Canvas pointerEvents="none" style={styles.backIcon}><Group transform={[{ scale: 26 / 1024 }]}><Path color="#fffaf0" path={backArrowPath} /></Group></Canvas>
              </Pressable>
              <Text accessibilityRole="header" style={styles.title}>{text.title}</Text>
            </View>

                <Field label={text.signature} required>
                  <Input accessibilityLabel={text.signature} autoComplete="name" editable={!submitting} focused={focused === 'signature'} maxLength={200} onBlur={() => setFocused(null)} onChangeText={value => { setSigningName(value); setError(null); }} onFocus={() => setFocused('signature')} placeholder={text.signaturePlaceholder} value={signingName} />
                </Field>

                <Field label={text.email} required>
                  <Input accessibilityLabel={text.email} autoCapitalize="none" autoComplete="email" editable={!submitting} focused={focused === 'email'} keyboardType="email-address" maxLength={320} onBlur={() => setFocused(null)} onChangeText={value => { setEmail(value); setError(null); }} onFocus={() => setFocused('email')} placeholder={text.emailPlaceholder} value={email} />
                </Field>

                <Field help={text.authorHelp} label={text.author} required>
                  <Input accessibilityLabel={text.author} editable={!submitting} focused={focused === 'author'} maxLength={200} onBlur={() => setFocused(null)} onChangeText={changeAuthor} onFocus={() => setFocused('author')} placeholder={text.authorPlaceholder} value={authorText} />
                  {(searching || searchError || matches) && (
                    <View style={styles.authorMenu}>
                      {searching ? (
                        <View style={styles.authorStatus}>
                          <ActivityIndicator accessibilityLabel={text.searchAuthors} color="#e2b878" size="small" />
                          <Text style={styles.authorStatusText}>{text.searchAuthors}</Text>
                        </View>
                      ) : searchError ? (
                        <Text style={styles.authorStatusText}>{searchError === SubmissionErrorCode.TIMEOUT ? text.authorsTimedOut : text.authorsUnavailable}</Text>
                      ) : matches?.length ? matches.map(author => (
                        <Pressable accessibilityRole="button" key={author.id} onPress={() => chooseAuthor(author)} style={styles.authorOption}>
                          <Text style={styles.authorOptionText}>{author.name[draftLanguage]}</Text>
                          {selectedAuthor?.id === author.id && <Text style={styles.check}>✓</Text>}
                        </Pressable>
                      )) : (
                        <Text style={styles.authorStatusText}>{text.noAuthors}</Text>
                      )}
                    </View>
                  )}
                </Field>

                <Field label={text.quote} required>
                  <Input accessibilityLabel={text.quote} editable={!submitting} focused={focused === 'quote'} maxLength={2000} multiline onBlur={() => setFocused(null)} onChangeText={value => { setQuote(value); setError(null); }} onFocus={() => setFocused('quote')} placeholder={text.quotePlaceholder} style={styles.quoteInput} value={quote} />
                </Field>

                <Field label={text.elaboration}>
                  <Input accessibilityLabel={text.elaboration} editable={!submitting} focused={focused === 'elaboration'} multiline onBlur={() => setFocused(null)} onChangeText={value => { setElaboration(value); setError(null); }} onFocus={() => setFocused('elaboration')} placeholder={text.elaborationPlaceholder} style={styles.elaborationInput} value={elaboration} />
                </Field>

                <View style={styles.actions}>
                  <Action disabled={submitting || !requiredFieldsFilled} label={submitting ? text.submitting : text.submit} onPress={submit} />
                  <Action disabled={submitting} label={text.cancel} onPress={back} secondary />
                </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Animated.View>
      <Modal animationType="fade" onRequestClose={submitted ? back : () => setError(null)} transparent visible={submitted || Boolean(error)}>
        <View accessibilityViewIsModal style={styles.popupOverlay}>
          <SafeAreaView edges={['top', 'right', 'bottom', 'left']} style={styles.popupSafeArea}>
            <View style={styles.messagePanel}>
              <Text accessibilityLiveRegion={submitted ? 'polite' : 'assertive'} style={styles.message}>
                {submitted ? text.success : errorText(text, error)}
              </Text>
              <Pressable accessibilityRole="button" onPress={submitted ? back : () => setError(null)} style={styles.primaryAction}>
                <Text style={styles.primaryActionText}>{submitted ? text.back : text.dismiss}</Text>
              </Pressable>
            </View>
          </SafeAreaView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function Field({ children, help, label, required = false }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>
        {label} {required && <Text style={styles.required}>*</Text>}
      </Text>
      {children}
      {help && <Text style={styles.help}>{help}</Text>}
    </View>
  );
}

function Input({ focused, style, ...props }) {
  return <TextInput placeholderTextColor="rgba(255,250,240,0.39)" style={[styles.input, props.multiline && styles.multiline, focused && styles.inputFocused, style]} textAlignVertical={props.multiline ? 'top' : 'center'} {...props} />;
}

function Action({ disabled = false, label, onPress, secondary = false }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.action, secondary && styles.actionSecondary, (pressed || disabled) && styles.dimmed]}>
      <Text style={[styles.actionText, secondary && styles.actionSecondaryText]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safeArea: { backgroundColor: '#373027', flex: 1 },
  screen: { flex: 1 },
  content: { alignSelf: 'center', maxWidth: 390, paddingBottom: 24, paddingHorizontal: 25, width: '100%' },
  titleRow: { alignItems: 'center', flexDirection: 'row', gap: 7.5, marginBottom: 20, marginTop: 25 },
  backButton: { alignItems: 'center', height: 44, justifyContent: 'center', transform: [{ translateY: 5 }], width: 26 },
  backIcon: { height: 26, width: 26 },
  title: { color: '#fffaf0', fontFamily: fonts.editorial, fontSize: 34, fontWeight: '400', letterSpacing: -2, lineHeight: 51 },
  field: { gap: 6, marginBottom: 13 },
  label: { color: 'rgba(255,250,240,0.87)', fontFamily: fonts.editorial, fontSize: 10, fontWeight: '600', letterSpacing: 0.25 },
  required: { color: '#e2b878', fontFamily: fonts.editorial },
  input: { backgroundColor: 'rgba(28,24,20,0.24)', borderColor: 'rgba(255,250,240,0.2)', borderRadius: 3, borderWidth: 1, color: '#fffaf0', fontFamily: fonts.editorial, fontSize: 12, lineHeight: 18, minHeight: 43, paddingHorizontal: 12, paddingVertical: 10 },
  inputFocused: { borderColor: 'rgba(226,184,120,0.8)' },
  multiline: { minHeight: 92 },
  quoteInput: { minHeight: 92 },
  elaborationInput: { minHeight: 78 },
  help: { color: 'rgba(255,250,240,0.45)', fontFamily: fonts.editorial, fontSize: 9, lineHeight: 14 },
  authorMenu: { backgroundColor: '#453b31', borderColor: 'rgba(255,250,240,0.2)', borderRadius: 3, borderWidth: 1, overflow: 'hidden' },
  authorStatus: { alignItems: 'center', flexDirection: 'row', gap: 7, paddingHorizontal: 10, paddingVertical: 11 },
  authorStatusText: { color: 'rgba(255,250,240,0.68)', fontFamily: fonts.editorial, fontSize: 10, lineHeight: 15, paddingHorizontal: 10, paddingVertical: 11 },
  authorOption: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 37, paddingHorizontal: 9 },
  authorOptionText: { color: 'rgba(255,250,240,0.79)', fontFamily: fonts.editorial, fontSize: 11 },
  check: { color: '#e2b878', fontFamily: fonts.editorial, fontSize: 13 },
  actions: { alignItems: 'center', gap: 10, marginTop: 2 },
  action: { alignItems: 'center', backgroundColor: '#d8ae70', borderColor: '#d8ae70', borderRadius: 3, borderWidth: 1, justifyContent: 'center', minHeight: 47, paddingHorizontal: 24, width: 128 },
  actionSecondary: { backgroundColor: 'transparent', borderColor: 'rgba(255,250,240,0.2)' },
  actionText: { color: '#2b251e', fontFamily: fonts.editorial, fontSize: 11, fontWeight: '600' },
  actionSecondaryText: { color: 'rgba(255,250,240,0.72)' },
  dimmed: { opacity: 0.5 },
  popupOverlay: { alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.72)', flex: 1, justifyContent: 'center' },
  popupSafeArea: { alignItems: 'center', flex: 1, justifyContent: 'center', width: '100%' },
  messagePanel: { alignItems: 'center', backgroundColor: '#373027', borderColor: 'rgba(255,250,240,0.2)', borderRadius: 3, borderWidth: 1, gap: 14, marginHorizontal: 25, maxWidth: 390, padding: 24, width: '86%' },
  message: { color: '#fffaf0', fontFamily: fonts.editorial, fontSize: 16, lineHeight: 24, textAlign: 'center' },
  primaryAction: { alignItems: 'center', backgroundColor: '#d8ae70', borderRadius: 3, justifyContent: 'center', minHeight: 44, paddingHorizontal: 24 },
  primaryActionText: { color: '#2b251e', fontFamily: fonts.editorial, fontSize: 11, fontWeight: '600' },
});
