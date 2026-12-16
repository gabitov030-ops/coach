// Итоги завершённой тренировки: время, объём, подходы и шеринг.

import { Ionicons } from '@expo/vector-icons'
import { useQuery } from '@tanstack/react-query'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useMemo } from 'react'
import { View } from 'react-native'

import {
  AppText,
  Badge,
  Button,
  Card,
  Divider,
  ErrorState,
  IconButton,
  LoadingState,
  Screen,
  StatTile,
} from '@/components/ui'
import { formatDate, formatDuration, formatNumber, formatTime } from '@/lib/format'
import { showMessage } from '@/lib/dialogs'
import { queryKeys } from '@/lib/query-keys'
import { shareText } from '@/lib/share'
import { getWorkoutSession } from '@/services/sessions'
import { makeStyles, useTheme } from '@/theme'

export default function WorkoutSummaryScreen() {
  const theme = useTheme()
  const styles = useStyles()
  const router = useRouter()
  const params = useLocalSearchParams<{ sessionId?: string }>()

  const sessionId = Number(params.sessionId)
  const hasSession = Number.isFinite(sessionId) && sessionId > 0

  const sessionQuery = useQuery({
    queryKey: queryKeys.sessions.details(sessionId),
    queryFn: () => getWorkoutSession(sessionId),
    enabled: hasSession,
  })

  const details = sessionQuery.data

  const totals = useMemo(() => {
    if (!details) {
      return {
        completedSets: 0,
        totalSets: 0,
        volume: 0,
      }
    }

    let completedSets = 0
    let totalSets = 0
    let volume = 0

    for (const exercise of details.exercises) {
      totalSets += exercise.sets.length

      for (const set of exercise.sets) {
        if (!set.is_completed) {
          continue
        }

        completedSets += 1
        volume += (set.weight ?? 0) * (set.reps ?? 0)
      }
    }

    return {
      completedSets,
      totalSets,
      volume: Math.round(volume),
    }
  }, [details])

  async function handleShare() {
    if (!details) {
      return
    }

    const { session } = details
    const message = [
      'COACH · тренировка',
      `${session.day_name ?? 'Тренировка'}${
        session.program_name ? ` · ${session.program_name}` : ''
      }`,
      `${formatDate(session.started_at.slice(0, 10), {
        day: 'numeric',
        month: 'long',
      })}, ${formatTime(session.started_at)} · ${formatDuration(
        session.duration_seconds,
      )}`,
      `Подходов: ${totals.completedSets} · Объём: ${formatNumber(
        totals.volume,
      )} кг`,
    ].join('\n')

    const result = await shareText('Итоги тренировки в Coach', message)

    if (result === 'copied') {
      showMessage(
        'Скопировано',
        'Итоги тренировки скопированы в буфер обмена.',
      )
    }

    if (result === 'failed') {
      showMessage('Не удалось поделиться', 'Попробуй ещё раз чуть позже.')
    }
  }

  if (!hasSession) {
    return (
      <Screen scroll={false} edges={['top', 'bottom']}>
        <ErrorState
          title="Тренировка не найдена"
          description="Похоже, ссылка на итоги устарела."
          onRetry={() => router.replace('/workouts')}
        />
      </Screen>
    )
  }

  if (sessionQuery.isPending) {
    return (
      <Screen scroll={false} edges={['top', 'bottom']}>
        <LoadingState title="Загружаем итоги…" />
      </Screen>
    )
  }

  if (sessionQuery.isError || !details) {
    return (
      <Screen scroll={false} edges={['top', 'bottom']}>
        <ErrorState
          title="Не удалось открыть итоги"
          description={sessionQuery.error?.message}
          onRetry={() => sessionQuery.refetch()}
        />
      </Screen>
    )
  }

  const { session, exercises } = details
  const allSetsDone =
    totals.totalSets > 0 && totals.completedSets === totals.totalSets

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={styles.header}>
        <IconButton
          icon="chevron-back"
          variant="ghost"
          onPress={() => router.back()}
          accessibilityLabel="Назад"
        />

        <View style={styles.flex}>
          <AppText variant="overline" tone="accent">
            COACH • WORKOUT DONE
          </AppText>
          <AppText variant="title">Итоги тренировки</AppText>
        </View>
      </View>

      <Card variant="accent" style={styles.heroCard}>
        <View
          style={[
            styles.checkCircle,
            { backgroundColor: theme.colors.successSoft },
          ]}
        >
          <Ionicons
            name="checkmark-done"
            size={30}
            color={theme.colors.success}
          />
        </View>

        <AppText variant="heading">
          {allSetsDone ? 'Все подходы выполнены' : 'Тренировка завершена'}
        </AppText>

        <AppText variant="body" tone="secondary" align="center">
          Отличная работа! Итоги сохранены в историю и уже учитываются
          в статистике.
        </AppText>

        <Badge
          label={`${formatDate(session.started_at.slice(0, 10), {
            day: 'numeric',
            month: 'long',
          })} · ${formatTime(session.started_at)}`}
          tone="success"
        />
      </Card>

      <Card style={styles.workoutCard}>
        <View style={styles.workoutHeader}>
          <View style={styles.flex}>
            <AppText variant="heading" numberOfLines={1}>
              {session.day_name ?? 'Тренировка'}
            </AppText>
            <AppText variant="caption" tone="muted" numberOfLines={1}>
              {session.program_name ?? 'Программа'}
            </AppText>
          </View>

          <Ionicons
            name="barbell-outline"
            size={22}
            color={theme.colors.accent}
          />
        </View>

        <View style={styles.statsRow}>
          <StatTile
            label="Время"
            value={formatDuration(session.duration_seconds)}
            icon="time-outline"
            tone="warning"
          />
          <StatTile
            label="Объём"
            value={formatNumber(totals.volume)}
            unit="кг"
            icon="trending-up-outline"
            tone="success"
          />
        </View>

        <View style={styles.statsRow}>
          <StatTile
            label="Подходы"
            value={`${totals.completedSets}/${totals.totalSets}`}
            icon="checkmark-done-outline"
          />
          <StatTile
            label="Упражнения"
            value={formatNumber(exercises.length)}
            icon="list-outline"
            tone="info"
          />
        </View>
      </Card>

      <View style={styles.section}>
        <AppText variant="heading">Упражнения</AppText>

        <Card padding="sm">
          {exercises.map((exercise, index) => {
            const completed = exercise.sets.filter(
              (set) => set.is_completed,
            ).length

            return (
              <View key={exercise.id}>
                {index > 0 ? <Divider /> : null}

                <View style={styles.exerciseRow}>
                  <View style={styles.flex}>
                    <AppText variant="bodyStrong" numberOfLines={1}>
                      {exercise.name}
                    </AppText>
                    <AppText variant="caption" tone="muted">
                      План: {exercise.planned_sets} ×{' '}
                      {exercise.planned_reps}
                    </AppText>
                  </View>

                  <Badge
                    label={`${completed}/${exercise.sets.length}`}
                    tone={completed === exercise.sets.length ? 'success' : 'accent'}
                  />
                </View>
              </View>
            )
          })}
        </Card>
      </View>

      <Button
        label="Поделиться итогами"
        icon="share-outline"
        fullWidth
        onPress={handleShare}
      />

      <Button
        label="Готово"
        variant="secondary"
        fullWidth
        onPress={() => router.replace('/workouts')}
      />
    </Screen>
  )
}

const useStyles = makeStyles((theme) => ({
  flex: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    marginBottom: theme.spacing.xl,
  },
  heroCard: {
    alignItems: 'center',
    gap: theme.spacing.md,
    marginBottom: theme.spacing.lg,
  },
  checkCircle: {
    width: 64,
    height: 64,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  workoutCard: {
    gap: theme.spacing.lg,
  },
  workoutHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  statsRow: {
    flexDirection: 'row',
    gap: theme.spacing.md,
  },
  section: {
    gap: theme.spacing.md,
    marginVertical: theme.spacing.xl,
  },
  exerciseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    paddingVertical: 12,
    paddingHorizontal: 4,
  },
}))
