// Заголовок секции с необязательным действием.

import type { ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { useTheme } from '@/theme'

import { AppText } from './app-text'

type SectionHeaderProps = {
  title: string
  subtitle?: string
  actionLabel?: string
  onActionPress?: () => void
  right?: ReactNode
}

export function SectionHeader({
  title,
  subtitle,
  actionLabel,
  onActionPress,
  right,
}: SectionHeaderProps) {
  const theme = useTheme()

  return (
    <View style={styles.container}>
      <View style={styles.textBlock}>
        <AppText variant="heading">{title}</AppText>
        {subtitle ? (
          <AppText variant="caption" tone="muted" style={styles.subtitle}>
            {subtitle}
          </AppText>
        ) : null}
      </View>

      {right}

      {actionLabel && onActionPress ? (
        <Pressable onPress={onActionPress} hitSlop={8}>
          <AppText
            variant="label"
            style={{ color: theme.colors.accent }}
          >
            {actionLabel}
          </AppText>
        </Pressable>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  textBlock: {
    flex: 1,
  },
  subtitle: {
    marginTop: 2,
  },
})
