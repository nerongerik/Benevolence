import { Link } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { fonts, spacing } from '../constants/theme';
import { useWebLanguage } from '../contexts/WebLanguageContext';

const copy = {
  en: { title: 'Route unavailable', body: 'This route is not available on this platform.', home: 'Home' },
  sr: { title: 'Путања није доступна', body: 'Ова путања није доступна на овој платформи.', home: 'Почетна' },
};

export default function PlatformUnavailable() {
  const { language } = useWebLanguage();
  const text = copy[language];
  return (
    <View style={styles.container}>
      <Text accessibilityRole="header" style={styles.title}>{text.title}</Text>
      <Text style={styles.body}>{text.body}</Text>
      <Link href="/" style={styles.link}>{text.home}</Link>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: 'center', backgroundColor: '#373027', flex: 1, gap: spacing.medium, justifyContent: 'center', padding: spacing.large },
  title: { color: '#fffaf0', fontFamily: fonts.editorial, fontSize: 24, fontWeight: '700', textAlign: 'center' },
  body: { color: 'rgba(255,250,240,0.72)', fontFamily: fonts.editorial, fontSize: 17, textAlign: 'center' },
  link: { color: '#d8ae70', fontFamily: fonts.editorial, fontSize: 17, marginTop: spacing.medium },
});
