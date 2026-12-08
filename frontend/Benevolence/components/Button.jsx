import { Pressable, StyleSheet, Text } from 'react-native';
import { fonts, spacing } from '../constants/theme';

export default function Button({
  label,
  onPress,
  accessibilityLabel = label,
  accessibilityRole = 'button',
  accessibilityState,
  disabled = false,
  secondary = false,
}) {
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole={accessibilityRole}
      accessibilityState={{ disabled, ...accessibilityState }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        secondary && styles.secondary,
        (pressed || disabled) && styles.dimmed,
      ]}
    >
      <Text style={[styles.label, secondary && styles.secondaryLabel]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    backgroundColor: '#d8ae70',
    borderColor: '#d8ae70',
    borderRadius: 3,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: spacing.large,
    paddingVertical: spacing.small,
  },
  secondary: { backgroundColor: '#453b31', borderColor: 'rgba(255,250,240,0.2)' },
  label: { color: '#2b251e', fontFamily: fonts.editorial, fontSize: 16, fontWeight: '400', textAlign: 'center' },
  secondaryLabel: { color: '#fffaf0' },
  dimmed: { opacity: 0.55 },
});
