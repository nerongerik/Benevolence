import { Pressable, StyleSheet, Text } from 'react-native';
import { colors, fonts, radius, spacing } from '../constants/theme';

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
    backgroundColor: colors.accent,
    borderColor: colors.accent,
    borderRadius: radius.medium,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: spacing.large,
    paddingVertical: spacing.small,
  },
  secondary: { backgroundColor: colors.surface, borderColor: colors.border },
  label: { color: colors.background, fontFamily: fonts.editorial, fontSize: 16, fontWeight: '700', textAlign: 'center' },
  secondaryLabel: { color: colors.text },
  dimmed: { opacity: 0.55 },
});
