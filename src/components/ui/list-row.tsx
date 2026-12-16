// Строка списка с иконкой и необязательным переходом.

import { Ionicons } from '@expo/vector-icons'
import type { ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { useTheme } from '@/theme'

import { AppText } from './app-text'

type ListRowProps = {
  title: string
  subtitle?: string
  icon?: keyof typeof Ionicons.glyphMap
  right?: ReactNode
  onPress?: () => void
  tone?: 'default' | 'danger'
  showChevron?: boolean
}

export function ListRow({
  title,
  subtitle,
  icon,
  right,
  onPress,
  tone = 'default',
  showChevron = Boolean(onPress),
}: ListRowProps) {
  const theme = useTheme()
  const isDanger = tone === 'danger'
  const accentColor = isDanger ? theme.colors.danger : theme.colors.accent

  const leading = (
    <>
      {icon ? (
        <View
          style={[
            styles.icon,
            {
              backgroundColor: isDanger
                ? theme.colors.dangerSoft
                : theme.colors.accentSoft,
            },
          ]}
        >
          <Ionicons name={icon} size={18} color={accentColor} />
        </View>
      ) : null}

      <View style={styles.textBlock}>
        <AppText variant="bodyStrong" tone={isDanger ? 'danger' : 'default'}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="caption" tone="muted">
            {subtitle}
          </AppText>
        ) : null}
      </View>
    </>
  )

  const chevron = showChevron ? (
    <Ionicons
      name="chevron-forward"
      size={18}
      color={theme.colors.textMuted}
    />
  ) : null

  if (!onPress) {
    return (
      <View style={styles.row}>
        {leading}
        {right}
        {chevron}
      </View>
    )
  }

  // Кнопки действий (изменить, удалить) держим рядом с нажатием,
  // а не внутри него: в web вложенные кнопки недопустимы.
  return (
    <View style={styles.row}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={title}
        style={({ pressed }) => [
          styles.main,
          pressed && { backgroundColor: theme.colors.surfacePressed },
        ]}
      >
        {leading}
      </Pressable>

      {right}
      {chevron}
    </View>
  )
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    paddingHorizontal: 4,
    borderRadius: 12,
  },
  main: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 12,
  },
  icon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textBlock: {
    flex: 1,
    gap: 2,
  },
})
