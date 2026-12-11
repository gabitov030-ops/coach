// Круглая иконочная кнопка.

import { Ionicons } from '@expo/vector-icons'
import { Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native'

import { useTheme } from '@/theme'

type IconButtonProps = {
  icon: keyof typeof Ionicons.glyphMap
  onPress?: () => void
  size?: 'sm' | 'md' | 'lg'
  variant?: 'surface' | 'soft' | 'ghost' | 'danger'
  accessibilityLabel?: string
  style?: StyleProp<ViewStyle>
  disabled?: boolean
}

export function IconButton({
  icon,
  onPress,
  size = 'md',
  variant = 'surface',
  accessibilityLabel,
  style,
  disabled,
}: IconButtonProps) {
  const theme = useTheme()

  const dimension = { sm: 34, md: 42, lg: 50 }[size]
  const iconSize = { sm: 17, md: 20, lg: 24 }[size]

  const colors = {
    surface: {
      background: theme.colors.surfaceElevated,
      border: theme.colors.border,
      icon: theme.colors.text,
    },
    soft: {
      background: theme.colors.accentSoft,
      border: 'transparent',
      icon: theme.colors.accent,
    },
    ghost: {
      background: 'transparent',
      border: 'transparent',
      icon: theme.colors.textSecondary,
    },
    danger: {
      background: theme.colors.dangerSoft,
      border: 'transparent',
      icon: theme.colors.danger,
    },
  }[variant]

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [
        styles.base,
        {
          width: dimension,
          height: dimension,
          borderRadius: dimension / 2,
          backgroundColor: colors.background,
          borderColor: colors.border,
          borderWidth: 1,
        },
        pressed && { opacity: 0.7 },
        disabled && { opacity: 0.4 },
        style,
      ]}
    >
      <Ionicons name={icon} size={iconSize} color={colors.icon} />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
  },
})
