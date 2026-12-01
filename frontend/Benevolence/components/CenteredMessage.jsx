import { StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Button from './Button';
import { colors, fonts, spacing } from '../constants/theme';

export default function CenteredMessage({ message, action, onAction }) {
  return (
    <SafeAreaView edges={['top', 'right', 'bottom', 'left']} style={styles.container}>
      <Text accessibilityLiveRegion="polite" style={styles.message}>{message}</Text>
      {action && onAction && <Button label={action} onPress={onAction} />}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    backgroundColor: colors.background,
    flex: 1,
    gap: spacing.medium,
    justifyContent: 'center',
    padding: spacing.large,
  },
  message: { color: colors.text, fontFamily: fonts.editorial, fontSize: 18, lineHeight: 27, maxWidth: 520, textAlign: 'center' },
});
