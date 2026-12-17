// Достижения Coach: серия недель, общий прогресс и награды.

import { Ionicons } from '@expo/vector-icons'
import { useQuery } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { useState } from 'react'
import {
  RefreshControl,
  View,
} from 'react-native'

import {
  AppText,
  Badge,
  Button,
  Card,
  ErrorState,
  IconButton,
  LoadingState,
  ProgressBar,
  Screen,
  SectionHeader,
  StatTile,
} from '@/components/ui'
import { parseApiDate } from '@/lib/dates'
import { showMessage } from '@/lib/dialogs'
import {
  formatDate,
  formatDuration,
  formatNumber,
  pluralize,
} from '@/lib/format'
import { queryKeys } from '@/lib/query-keys'
import { shareText } from '@/lib/share'
import {
  describeWeeklyGoal,
  formatWeeklyGoalProgress,
} from '@/lib/weekly-goal'
import {
  getMotivation,
  type Achievement,
  type MotivationWeekDay,
} from '@/services/motivation'
import { makeStyles, useTheme } from '@/theme'

// Иконки достижений живут на клиенте: сервер отдаёт только смысл награды.
const ACHIEVEMENT_ICONS: Record<
  string,
  keyof typeof Ionicons.glyphMap
> = {
  first_workout: 'footsteps',
  workouts_5: 'barbell',
  workouts_25: 'repeat',
  workouts_100: 'trophy',
  streak_2: 'flame',
  streak_4: 'flame',
  streak_12: 'rocket',
  volume_1000: 'cube',
  volume_10000: 'layers',
  volume_50000: 'trending-up',
  sets_500: 'checkmark-done',
  nutrition_7: 'restaurant',
}

const WEEKDAY_LETTERS = ['П', 'В', 'С', 'Ч', 'П', 'С', 'В']

function WeekStrip({ days }: { days: MotivationWeekDay[] }) {
  const theme = useTheme()
  const styles = useStyles()

  return (
    <View style={styles.weekStrip}>
      {days.map((day, index) => {
        const done = day.workouts > 0

        return (
          <View key={day.date} style={styles.weekDay}>
            <AppText variant="caption" tone="muted">
              {WEEKDAY_LETTERS[index] ?? ''}
            </AppText>

            <View
              style={[
                styles.weekDot,
                {
                  backgroundColor: done
                    ? theme.colors.accent
                    : 'transparent',
                  borderColor: day.is_today
                    ? theme.colors.warning
                    : theme.colors.borderStrong,
                  borderWidth: day.is_today ? 2 : 1,
                },
              ]}
            >
              {done ? (
                <Ionicons
                  name="checkmark"
                  size={14}
                  color={theme.colors.onAccent}
                />
              ) : null}
            </View>

            <AppText
              variant="caption"
              tone={day.is_today ? 'default' : 'muted'}
            >
              {parseApiDate(day.date).getDate()}
            </AppText>
          </View>
        )
      })}
    </View>
  )
}

function AchievementCard({ achievement }: { achievement: Achievement }) {
  const theme = useTheme()
  const styles = useStyles()

  const icon = ACHIEVEMENT_ICONS[achievement.id] ?? 'ribbon'
  const progress =
    achievement.target > 0
      ? achievement.progress / achievement.target
      : 0

  return (
    <Card
      padding="md"
      style={[
        styles.achievementCard,
        !achievement.unlocked && styles.achievementLocked,
      ]}
    >
      <View style={styles.achievementTop}>
        <View
          style={[
            styles.achievementIcon,
            {
              backgroundColor: achievement.unlocked
                ? theme.colors.accentSoft
                : theme.colors.input,
            },
          ]}
        >
          <Ionicons
            name={icon}
            size={20}
            color={
              achievement.unlocked
                ? theme.colors.accent
                : theme.colors.textMuted
            }
          />
        </View>

        <Ionicons
          name={
            achievement.unlocked
              ? 'checkmark-circle'
              : 'lock-closed'
          }
          size={achievement.unlocked ? 19 : 15}
          color={
            achievement.unlocked
              ? theme.colors.success
              : theme.colors.textMuted
          }
        />
      </View>

      <AppText variant="bodyStrong" numberOfLines={2}>
        {achievement.title}
      </AppText>

      <AppText variant="caption" tone="muted">
        {achievement.description}
      </AppText>

      {achievement.unlocked ? (
        <AppText variant="caption" tone="success">
          {achievement.unlocked_at
            ? formatDate(achievement.unlocked_at)
            : 'Получено'}
        </AppText>
      ) : (
        <View style={styles.achievementProgress}>
          <ProgressBar value={progress} height={5} />
          <AppText variant="caption" tone="muted">
            {formatNumber(achievement.progress)} /{' '}
            {formatNumber(achievement.target)} {achievement.unit}
          </AppText>
        </View>
      )}
    </Card>
  )
}

export default function AchievementsScreen() {
  const theme = useTheme()
  const styles = useStyles()
  const router = useRouter()

  const [refreshing, setRefreshing] = useState(false)

  const motivationQuery = useQuery({
    queryKey: queryKeys.motivation.overview,
    queryFn: getMotivation,
  })

  const data = motivationQuery.data
  const achievements = data?.achievements ?? []
  const unlocked = achievements.filter((item) => item.unlocked)
  const nextAchievement =
    achievements.find((item) => !item.unlocked) ?? null

  async function handleRefresh() {
    setRefreshing(true)

    try {
      await motivationQuery.refetch()
    } finally {
      setRefreshing(false)
    }
  }

  async function handleShare() {
    if (!data) {
      return
    }

    const weeklyGoal = data.weekly_goal

    const message = [
      'COACH · мой прогресс',
      `Серия: ${data.current_streak_weeks} ${pluralize(
        data.current_streak_weeks,
        ['неделя', 'недели', 'недель'],
      )} подряд`,
      `Цель недели: ${formatWeeklyGoalProgress(weeklyGoal)}`,
      `Тренировок: ${data.total_workouts}`,
      `Объём: ${formatNumber(Math.round(data.total_volume_kg))} кг`,
      `Достижений: ${unlocked.length} из ${achievements.length}`,
    ].join('\n')

    const result = await shareText('Мой прогресс в Coach', message)

    if (result === 'copied') {
      showMessage(
        'Скопировано',
        'Текст прогресса скопирован в буфер обмена.',
      )
    }

    if (result === 'failed') {
      showMessage(
        'Не удалось поделиться',
        'Попробуй ещё раз чуть позже.',
      )
    }
  }

  if (motivationQuery.isPending) {
    return (
      <Screen scroll={false} edges={['top', 'bottom']}>
        <LoadingState title="Считаем достижения…" />
      </Screen>
    )
  }

  if (motivationQuery.isError || !data) {
    return (
      <Screen scroll={false} edges={['top', 'bottom']}>
        <ErrorState
          title="Не удалось загрузить достижения"
          description={motivationQuery.error?.message}
          onRetry={() => motivationQuery.refetch()}
        />
      </Screen>
    )
  }

  return (
    <Screen
      edges={['top', 'bottom']}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={handleRefresh}
          tintColor={theme.colors.accent}
          colors={[theme.colors.accent]}
        />
      }
    >
      <View style={styles.header}>
        <IconButton
          icon="chevron-back"
          variant="ghost"
          onPress={() => router.back()}
          accessibilityLabel="Назад"
        />

        <View style={styles.flex}>
          <AppText variant="overline" tone="accent">
            COACH • MOTIVATION
          </AppText>
          <AppText variant="title">Достижения</AppText>
        </View>

        <IconButton
          icon="share-outline"
          variant="soft"
          onPress={handleShare}
          accessibilityLabel="Поделиться прогрессом"
        />
      </View>

      <Card variant="accent" style={styles.heroCard}>
        <View style={styles.heroTop}>
          <View style={styles.flame}>
            <Ionicons
              name="flame"
              size={26}
              color={theme.colors.warning}
            />
          </View>

          <Badge
            label={`${data.this_week_workouts} ${pluralize(
              data.this_week_workouts,
              ['тренировка', 'тренировки', 'тренировок'],
            )} на неделе`}
            tone={data.this_week_workouts > 0 ? 'success' : 'warning'}
          />
        </View>

        <View style={styles.streakRow}>
          <AppText style={styles.streakNumber}>
            {data.current_streak_weeks}
          </AppText>

          <View style={styles.flex}>
            <AppText variant="heading">
              {pluralize(data.current_streak_weeks, [
                'неделя',
                'недели',
                'недель',
              ])}{' '}
              подряд
            </AppText>

            <AppText variant="caption" tone="muted">
              Лучшая серия: {data.longest_streak_weeks}{' '}
              {pluralize(data.longest_streak_weeks, [
                'неделя',
                'недели',
                'недель',
              ])}
            </AppText>
          </View>
        </View>

        <WeekStrip days={data.week.days} />

        <View
          style={[
            styles.weeklyGoal,
            { borderTopColor: theme.colors.border },
          ]}
        >
          <View style={styles.weeklyGoalHeader}>
            <View style={styles.flex}>
              <AppText variant="overline" tone="muted">
                ЦЕЛЬ НЕДЕЛИ
              </AppText>
              <AppText variant="bodyStrong">
                {formatWeeklyGoalProgress(data.weekly_goal)}
              </AppText>
            </View>

            <Badge
              label={
                data.weekly_goal.is_reached
                  ? 'Выполнено'
                  : `Осталось ${data.weekly_goal.remaining}`
              }
              tone={data.weekly_goal.is_reached ? 'success' : 'accent'}
            />
          </View>

          <ProgressBar
            value={data.weekly_goal.progress}
            height={8}
            color={
              data.weekly_goal.is_reached
                ? theme.colors.success
                : theme.colors.accent
            }
          />

          <AppText variant="caption" tone="muted">
            {describeWeeklyGoal(data.weekly_goal)}
          </AppText>
        </View>

        <AppText variant="caption" tone="secondary">
          {data.current_streak_weeks > 0
            ? 'Одна тренировка в неделю продолжает серию. Не останавливайся!'
            : 'Проведи тренировку на этой неделе, чтобы начать серию.'}
        </AppText>
      </Card>

      <Button
        label="Поделиться прогрессом"
        icon="share-outline"
        variant="secondary"
        fullWidth
        onPress={handleShare}
      />

      <View style={styles.statsGrid}>
        <View style={styles.statsRow}>
          <StatTile
            label="Тренировки"
            value={formatNumber(data.total_workouts)}
            icon="barbell-outline"
            hint="за всё время"
          />
          <StatTile
            label="Объём"
            value={formatNumber(Math.round(data.total_volume_kg))}
            unit="кг"
            icon="trending-up-outline"
            tone="success"
            hint="поднято суммарно"
          />
        </View>

        <View style={styles.statsRow}>
          <StatTile
            label="Подходы"
            value={formatNumber(data.total_sets)}
            icon="checkmark-done-outline"
            tone="info"
          />
          <StatTile
            label="Время"
            value={formatDuration(data.total_duration_seconds)}
            icon="time-outline"
            tone="warning"
          />
        </View>
      </View>

      {nextAchievement ? (
        <Card style={styles.nextCard}>
          <SectionHeader
            title="Следующая цель"
            subtitle={nextAchievement.description}
          />

          <View style={styles.nextRow}>
            <View
              style={[
                styles.nextIcon,
                { backgroundColor: theme.colors.accentSoft },
              ]}
            >
              <Ionicons
                name={ACHIEVEMENT_ICONS[nextAchievement.id] ?? 'ribbon'}
                size={20}
                color={theme.colors.accent}
              />
            </View>

            <View style={styles.flex}>
              <View style={styles.nextTitleRow}>
                <AppText variant="bodyStrong" numberOfLines={1}>
                  {nextAchievement.title}
                </AppText>
                <AppText variant="caption" tone="muted">
                  {formatNumber(nextAchievement.progress)} /{' '}
                  {formatNumber(nextAchievement.target)}
                </AppText>
              </View>

              <ProgressBar
                value={
                  nextAchievement.target > 0
                    ? nextAchievement.progress / nextAchievement.target
                    : 0
                }
                height={6}
              />
            </View>
          </View>
        </Card>
      ) : null}

      <View style={styles.section}>
        <SectionHeader
          title="Коллекция"
          subtitle={`${unlocked.length} из ${achievements.length} получено`}
        />

        <View style={styles.grid}>
          {[...achievements]
            .sort(
              (first, second) =>
                Number(second.unlocked) - Number(first.unlocked),
            )
            .map((achievement) => (
              <AchievementCard
                key={achievement.id}
                achievement={achievement}
              />
            ))}
        </View>
      </View>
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
    gap: theme.spacing.lg,
    marginBottom: theme.spacing.md,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.sm,
  },
  flame: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.warningSoft,
  },
  streakRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.lg,
  },
  streakNumber: {
    fontSize: 56,
    fontWeight: '800',
    letterSpacing: -2,
    color: theme.colors.accent,
  },
  weekStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: theme.spacing.xs,
  },
  weekDay: {
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  weekDot: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weeklyGoal: {
    borderTopWidth: 1,
    paddingTop: theme.spacing.md,
    gap: theme.spacing.sm,
  },
  weeklyGoalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  statsGrid: {
    gap: theme.spacing.md,
    marginTop: theme.spacing.lg,
  },
  statsRow: {
    flexDirection: 'row',
    gap: theme.spacing.md,
  },
  nextCard: {
    gap: theme.spacing.lg,
    marginTop: theme.spacing.lg,
  },
  nextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  nextIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nextTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.sm,
    marginBottom: 8,
  },
  section: {
    gap: theme.spacing.md,
    marginTop: theme.spacing.xl,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.md,
  },
  achievementCard: {
    flexBasis: '46%',
    flexGrow: 1,
    gap: 6,
  },
  achievementLocked: {
    opacity: 0.72,
  },
  achievementTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  achievementIcon: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  achievementProgress: {
    gap: 6,
    marginTop: 'auto',
  },
}))
