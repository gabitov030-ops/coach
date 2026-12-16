// Карточка Coach: поверхность с границей и мягкой тенью.

import type { ReactNode } from 'react'
import type { StyleProp, ViewStyle } from 'react-native'
import { Pressable, StyleSheet, View } from 'react-native'

import { useTheme } from '@/theme'

type CardProps = {
  children: ReactNode
  style?: StyleProp<ViewStyle>
  onPress?: () => void
  variant?: 'default' | 'elevated' | 'outline' | 'accent'
  padding?: 'none' | 'sm' | 'md' | 'lg'
  disabled?: boolean
  accessibilityLabel?: string
}

export function Card({
  children,
  style,
  onPress,
  variant = 'default',
  padding = 'lg',
  disabled = false,
  accessibilityLabel,
}: CardProps) {
  const theme = useTheme()

  const paddingValue = {
    none: 0,
    sm: theme.spacing.md,
    md: theme.spacing.lg,
    lg: theme.spacing.xl,
  }[padding]

  const variantStyle: ViewStyle =
    variant === 'outline'
      ? {
          backgroundColor: 'transparent',
          borderWidth: 1,
          borderColor: theme.colors.border,
        }
      : variant === 'accent'
        ? {
            backgroundColor: theme.colors.accentSoft,
            borderWidth: 1,
            borderColor: theme.colors.accent,
          }
        : {
            backgroundColor:
              variant === 'elevated'
                ? theme.colors.surfaceElevated
                : theme.colors.surface,
            borderWidth: 1,
            borderColor: theme.colors.border,
          }

  const content = (
    <View
      style={[
        styles.base,
        {
          borderRadius: theme.radii.lg,
          padding: paddingValue,
        },
        variantStyle,
        variant !== 'outline' ? theme.shadows.card : null,
        style,
      ]}
    >
      {children}
    </View>
  )

  if (!onPress) {
    return content
  }

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [
        pressed && { opacity: 0.85, transform: [{ scale: 0.995 }] },
        disabled && { opacity: 0.5 },
      ]}
    >
      {content}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  base: {
    overflow: 'hidden',
  },
})
