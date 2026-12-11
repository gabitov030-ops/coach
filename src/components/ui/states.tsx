// Состояния экрана: загрузка, ошибка, пустой список.

import { Ionicons } from '@expo/vector-icons'
import { ActivityIndicator, StyleSheet, View } from 'react-native'

import { useTheme } from '@/theme'

import { AppText } from './app-text'
import { Button } from './button'

type StateProps = {
  title?: string
  description?: string
  compact?: boolean
}

export function LoadingState({ title = 'Загружаем данные…', compact }: StateProps) {
  const theme = useTheme()

  return (
    <View style={[styles.container, compact && styles.compact]}>
      <ActivityIndicator color={theme.colors.accent} />
      <AppText variant="caption" tone="muted">
        {title}
      </AppText>
    </View>
  )
}

type ErrorStateProps = StateProps & {
  onRetry?: () => void
}

export function ErrorState({
  title = 'Не удалось загрузить',
  description,
  onRetry,
  compact,
}: ErrorStateProps) {
  const theme = useTheme()

  return (
    <View style={[styles.container, compact && styles.compact]}>
      <View
        style={[
          styles.iconCircle,
          { backgroundColor: theme.colors.dangerSoft },
        ]}
      >
        <Ionicons
          name="cloud-offline-outline"
          size={24}
          color={theme.colors.danger}
        />
      </View>

      <AppText variant="bodyStrong" align="center">
        {title}
      </AppText>

      {description ? (
        <AppText variant="caption" tone="muted" align="center">
          {description}
        </AppText>
      ) : null}

      {onRetry ? (
        <Button
          label="Повторить"
          variant="soft"
          size="sm"
          onPress={onRetry}
        />
      ) : null}
    </View>
  )
}

type EmptyStateProps = StateProps & {
  icon?: keyof typeof Ionicons.glyphMap
  actionLabel?: string
  onAction?: () => void
}

export function EmptyState({
  title = 'Пока пусто',
  description,
  icon = 'sparkles-outline',
  actionLabel,
  onAction,
  compact,
}: EmptyStateProps) {
  const theme = useTheme()

  return (
    <View style={[styles.container, compact && styles.compact]}>
      <View
        style={[
          styles.iconCircle,
          { backgroundColor: theme.colors.accentSoft },
        ]}
      >
        <Ionicons name={icon} size={26} color={theme.colors.accent} />
      </View>

      <AppText variant="bodyStrong" align="center">
        {title}
      </AppText>

      {description ? (
        <AppText variant="caption" tone="muted" align="center">
          {description}
        </AppText>
      ) : null}

      {actionLabel && onAction ? (
        <Button
          label={actionLabel}
          variant="primary"
          size="sm"
          onPress={onAction}
        />
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 40,
  },
  compact: {
    paddingVertical: 20,
  },
  iconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
})
