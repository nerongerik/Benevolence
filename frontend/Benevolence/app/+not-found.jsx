import { Link } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts, spacing } from '../constants/theme';
import { noindexWebMetadata } from '../helpers/webMetadata.mjs';

export const generateMetadata = () => noindexWebMetadata('Page not found — Benevolence');
import { useWebLanguage } from '../contexts/WebLanguageContext';

export default function NotFound() {
  const { language } = useWebLanguage();
  const serbian = language === 'sr';
  return (
    <View style={styles.container}>
      <Text accessibilityRole="header" style={styles.title}>{serbian ? 'Страница није пронађена' : 'Page not found'}</Text>
      <Link href="/" style={styles.link}>{serbian ? 'Почетна' : 'Home'}</Link>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: 'center', backgroundColor: colors.background, flex: 1, gap: spacing.large, justifyContent: 'center', minHeight: '100vh', padding: spacing.large },
  title: { color: colors.text, fontFamily: fonts.editorial, fontSize: 28, fontWeight: '700', textAlign: 'center' },
  link: { color: colors.accent, fontFamily: fonts.editorial, fontSize: 18 },
});
