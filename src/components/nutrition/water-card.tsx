// Карточка воды в дневнике питания: прогресс, быстрые кнопки и отмена.

import { Ionicons } from '@expo/vector-icons'
import { Pressable, View } from 'react-native'

import { AppText, Card, LoadingState, ProgressBar } from '@/components/ui'
import {
  formatWaterVolume,
  getWaterProgress,
  WATER_QUICK_AMOUNTS,
} from '@/lib/nutrition'
import type { NutritionWaterDay } from '@/services/nutrition'
import { makeStyles, useTheme } from '@/theme'

type WaterCardProps = {
  water: NutritionWaterDay | undefined
  isPending: boolean
  isError: boolean
  adding: boolean
  undoing: boolean
  onAdd: (amountMl: number) => void
  onUndo: () => void
  onRetry: () => void
}

export function WaterCard({
  water,
  isPending,
  isError,
  adding,
  undoing,
  onAdd,
  onUndo,
  onRetry,
}: WaterCardProps) {
  const theme = useTheme()
  const styles = useStyles()

  if (isPending && !water) {
    return (
      <Card style={styles.card}>
        <LoadingState compact title="Считаем воду…" />
      </Card>
    )
  }

  if (isError || !water) {
    return (
      <Card style={styles.card}>
        <View style={styles.header}>
          <View>
            <AppText variant="overline" tone="secondary">
              ВОДА
            </AppText>
            <AppText variant="bodyStrong">Дневник воды недоступен</AppText>
          </View>

          <Pressable onPress={onRetry} hitSlop={8}>
            <AppText variant="label" tone="accent">
              Повторить
            </AppText>
          </Pressable>
        </View>
      </Card>
    )
  }

  const progress = getWaterProgress(water.total_ml, water.goal_ml)
  const lastEntry = water.entries[water.entries.length - 1]
  const isBusy = adding || undoing

  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <View
            style={[
              styles.icon,
              { backgroundColor: theme.colors.infoSoft },
            ]}
          >
            <Ionicons
              name="water-outline"
              size={18}
              color={theme.colors.info}
            />
          </View>

          <View>
            <AppText variant="overline" tone="secondary">
              ВОДА
            </AppText>
            <AppText variant="bodyStrong">
              {formatWaterVolume(water.total_ml)}
              <AppText variant="caption" tone="muted">
                {' '}
                из {formatWaterVolume(water.goal_ml)}
              </AppText>
            </AppText>
          </View>
        </View>

        <AppText variant="label" tone={progress.isGoalReached ? 'success' : 'accent'}>
          {progress.isGoalReached ? 'Цель выполнена' : `${progress.percent}%`}
        </AppText>
      </View>

      <ProgressBar
        value={progress.ratio}
        height={8}
        color={progress.isGoalReached ? theme.colors.success : theme.colors.info}
      />

      <AppText variant="caption" tone="muted">
        {progress.isGoalReached
          ? 'Отличный темп! Можно добавить ещё воды.'
          : `Осталось выпить ${formatWaterVolume(progress.remainingMl)}`}
      </AppText>

      <View style={styles.quickRow}>
        {WATER_QUICK_AMOUNTS.map((amount) => (
          <Pressable
            key={amount}
            onPress={() => onAdd(amount)}
            disabled={isBusy}
            accessibilityRole="button"
            accessibilityLabel={`Добавить ${amount} миллилитров воды`}
            style={({ pressed }) => [
              styles.quickButton,
              {
                backgroundColor: theme.colors.input,
                borderColor: theme.colors.border,
                borderRadius: theme.radii.md,
                opacity: isBusy ? 0.5 : pressed ? 0.75 : 1,
              },
            ]}
          >
            <Ionicons name="add" size={16} color={theme.colors.accent} />
            <AppText variant="label">
              {amount} мл
            </AppText>
          </Pressable>
        ))}
      </View>

      {lastEntry ? (
        <Pressable
          onPress={onUndo}
          disabled={isBusy}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Отменить последнее добавление воды"
          style={styles.undoRow}
        >
          <Ionicons
            name="arrow-undo-outline"
            size={14}
            color={theme.colors.textMuted}
          />
          <AppText variant="caption" tone="muted">
            Отменить последнее: {lastEntry.amount_ml} мл
          </AppText>
        </Pressable>
      ) : null}
    </Card>
  )
}

const useStyles = makeStyles((theme) => ({
  card: {
    gap: theme.spacing.md,
    marginBottom: theme.spacing.lg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.md,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    flex: 1,
  },
  icon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickRow: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
  },
  quickButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    borderWidth: 1,
    paddingVertical: 10,
  },
  undoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
  },
}))
