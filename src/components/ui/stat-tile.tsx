// Компактная плитка со значением (для главной и статистики).

import { Ionicons } from '@expo/vector-icons'
import { StyleSheet, View } from 'react-native'

import { useTheme } from '@/theme'

import { AppText } from './app-text'

type StatTileTone = 'accent' | 'success' | 'warning' | 'danger' | 'info'

type StatTileProps = {
  label: string
  value: string
  unit?: string
  icon?: keyof typeof Ionicons.glyphMap
  tone?: StatTileTone
  hint?: string
}

export function StatTile({
  label,
  value,
  unit,
  icon,
  tone = 'accent',
  hint,
}: StatTileProps) {
  const theme = useTheme()

  // Длинные значения («1 ч 05 мин») не помещаются в плитку при 26 px.
  const isLongValue = value.length > 7

  const toneColor = {
    accent: theme.colors.accent,
    success: theme.colors.success,
    warning: theme.colors.warning,
    danger: theme.colors.danger,
    info: theme.colors.info,
  }[tone]

  const toneBackground = {
    accent: theme.colors.accentSoft,
    success: theme.colors.successSoft,
    warning: theme.colors.warningSoft,
    danger: theme.colors.dangerSoft,
    info: theme.colors.infoSoft,
  }[tone]

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.border,
          borderRadius: theme.radii.lg,
        },
        theme.shadows.card,
      ]}
    >
      {icon ? (
        <View
          style={[styles.icon, { backgroundColor: toneBackground }]}
        >
          <Ionicons name={icon} size={16} color={toneColor} />
        </View>
      ) : null}

      <AppText variant="overline" tone="muted" numberOfLines={1}>
        {label}
      </AppText>

      <View style={styles.valueRow}>
        <AppText
          variant="number"
          numberOfLines={1}
          style={[styles.value, isLongValue && styles.valueCompact]}
        >
          {value}
        </AppText>
        {unit ? (
          <AppText variant="caption" tone="muted" style={styles.unit}>
            {unit}
          </AppText>
        ) : null}
      </View>

      {hint ? (
        <AppText variant="caption" tone="muted" numberOfLines={1}>
          {hint}
        </AppText>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    borderWidth: 1,
    padding: 14,
    gap: 6,
    minWidth: 0,
  },
  icon: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  valueRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 4,
  },
  value: {
    fontSize: 26,
  },
  valueCompact: {
    fontSize: 19,
  },
  unit: {
    marginBottom: 4,
  },
})
