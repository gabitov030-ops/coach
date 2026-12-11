// Небольшой бейдж-пилюля.

import { StyleSheet, View } from 'react-native'

import { useTheme } from '@/theme'

import { AppText } from './app-text'

type BadgeTone = 'accent' | 'success' | 'warning' | 'danger' | 'neutral'

type BadgeProps = {
  label: string
  tone?: BadgeTone
  icon?: React.ReactNode
}

export function Badge({ label, tone = 'accent', icon }: BadgeProps) {
  const theme = useTheme()

  const colors = {
    accent: {
      background: theme.colors.accentSoft,
      text: theme.colors.accent,
    },
    success: {
      background: theme.colors.successSoft,
      text: theme.colors.success,
    },
    warning: {
      background: theme.colors.warningSoft,
      text: theme.colors.warning,
    },
    danger: {
      background: theme.colors.dangerSoft,
      text: theme.colors.danger,
    },
    neutral: {
      background: theme.colors.surfaceElevated,
      text: theme.colors.textSecondary,
    },
  }[tone]

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: colors.background,
          borderRadius: theme.radii.pill,
        },
      ]}
    >
      {icon}
      <AppText
        variant="caption"
        style={{ color: colors.text, fontWeight: '700' }}
      >
        {label}
      </AppText>
    </View>
  )
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
})
