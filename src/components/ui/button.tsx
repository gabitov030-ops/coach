// Кнопка Coach с вариантами, иконкой и состоянием загрузки.

import { Ionicons } from '@expo/vector-icons'
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native'

import { useTheme, type AppTheme } from '@/theme'

import { AppText, type TextTone } from './app-text'

type ButtonVariant = 'primary' | 'secondary' | 'soft' | 'ghost' | 'danger'
type ButtonSize = 'sm' | 'md' | 'lg'

type ButtonProps = {
  label: string
  onPress?: () => void
  variant?: ButtonVariant
  size?: ButtonSize
  icon?: keyof typeof Ionicons.glyphMap
  iconPosition?: 'left' | 'right'
  loading?: boolean
  disabled?: boolean
  fullWidth?: boolean
  style?: StyleProp<ViewStyle>
}

function getButtonColors(
  theme: AppTheme,
  variant: ButtonVariant,
): { background: string; border: string; text: string; icon: string } {
  switch (variant) {
    case 'primary':
      return {
        background: theme.colors.accent,
        border: theme.colors.accent,
        text: theme.colors.onAccent,
        icon: theme.colors.onAccent,
      }
    case 'secondary':
      return {
        background: theme.colors.surfaceElevated,
        border: theme.colors.borderStrong,
        text: theme.colors.text,
        icon: theme.colors.text,
      }
    case 'soft':
      return {
        background: theme.colors.accentSoft,
        border: 'transparent',
        text: theme.colors.accent,
        icon: theme.colors.accent,
      }
    case 'danger':
      return {
        background: theme.colors.dangerSoft,
        border: 'transparent',
        text: theme.colors.danger,
        icon: theme.colors.danger,
      }
    case 'ghost':
    default:
      return {
        background: 'transparent',
        border: 'transparent',
        text: theme.colors.textSecondary,
        icon: theme.colors.textSecondary,
      }
  }
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  iconPosition = 'left',
  loading = false,
  disabled = false,
  fullWidth = false,
  style,
}: ButtonProps) {
  const theme = useTheme()
  const colors = getButtonColors(theme, variant)

  const height = { sm: 40, md: 52, lg: 58 }[size]
  const fontSize = { sm: 13, md: 15, lg: 16 }[size]
  const horizontalPadding = { sm: 14, md: 20, lg: 24 }[size]
  const isDisabled = disabled || loading

  const tone: TextTone =
    variant === 'danger'
      ? 'danger'
      : variant === 'primary'
        ? 'onAccent'
        : variant === 'ghost'
          ? 'secondary'
          : variant === 'soft'
            ? 'accent'
            : 'default'

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      style={({ pressed }) => [
        styles.base,
        {
          height,
          paddingHorizontal: horizontalPadding,
          borderRadius: theme.radii.md,
          backgroundColor: colors.background,
          borderColor: colors.border,
          borderWidth: variant === 'primary' ? 0 : 1,
        },
        fullWidth ? styles.fullWidth : null,
        pressed && !isDisabled ? { opacity: 0.8 } : null,
        isDisabled ? { opacity: 0.5 } : null,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={colors.icon} />
      ) : (
        <View style={styles.content}>
          {icon && iconPosition === 'left' ? (
            <Ionicons name={icon} size={fontSize + 4} color={colors.icon} />
          ) : null}

          <AppText
            tone={tone}
            style={{ fontSize, fontWeight: '700' }}
            numberOfLines={1}
          >
            {label}
          </AppText>

          {icon && iconPosition === 'right' ? (
            <Ionicons name={icon} size={fontSize + 4} color={colors.icon} />
          ) : null}
        </View>
      )}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  fullWidth: {
    alignSelf: 'stretch',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
})
