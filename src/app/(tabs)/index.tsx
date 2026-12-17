// Главный экран Coach: сегодняшняя тренировка, неделя, питание и история.

import { Ionicons } from '@expo/vector-icons'
import {
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { useMemo, useState } from 'react'
import {
  Pressable,
  RefreshControl,
  StyleSheet,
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
} from '@/components/ui'
import { useAuth } from '@/contexts/auth-context'
import { addDays, startOfWeek, toApiDate, todayApiDate } from '@/lib/dates'
import { showMessage } from '@/lib/dialogs'
import {
  formatDate,
  formatDuration,
  formatNumber,
  formatRelativeDate,
  formatTime,
  formatWeekdayDate,
  getGreeting,
  getInitial,
  pluralize,
} from '@/lib/format'
import { queryKeys } from '@/lib/query-keys'
import { shareText } from '@/lib/share'
import { formatWeeklyGoalProgress } from '@/lib/weekly-goal'
import { getCalendarEvents, type CalendarEvent } from '@/services/calendar'
import { getMotivation } from '@/services/motivation'
import { getNutritionDay } from '@/services/nutrition'
import {
  getActiveWorkoutSession,
  getRecentWorkoutSessions,
  startWorkoutSession,
  type WorkoutHistoryItem,
} from '@/services/sessions'
import { getStatistics } from '@/services/statistics'
import { makeStyles, useTheme, useThemeSettings } from '@/theme'

export default function HomeScreen() {
  const theme = useTheme()
  const styles = useStyles()
  const router = useRouter()
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const { resolvedMode, toggleTheme } = useThemeSettings()

  const [refreshing, setRefreshing] = useState(false)

  const today = todayApiDate()
  const weekStart = useMemo(
    () => toApiDate(startOfWeek(new Date())),
    [],
  )
  const weekEnd = useMemo(() => addDays(weekStart, 6), [weekStart])

  const activeQuery = useQuery({
    queryKey: queryKeys.sessions.active,
    queryFn: getActiveWorkoutSession,
  })

  const recentQuery = useQuery({
    queryKey: queryKeys.sessions.recent(3),
    queryFn: () => getRecentWorkoutSessions(3),
  })

  const statsQuery = useQuery({
    queryKey: queryKeys.statistics.summary(weekStart, today),
    queryFn: () => getStatistics(weekStart, today),
  })

  const nutritionQuery = useQuery({
    queryKey: queryKeys.nutrition.day(today),
    queryFn: () => getNutritionDay(today),
  })

  const calendarQuery = useQuery({
    queryKey: queryKeys.calendar.range(today, weekEnd),
    queryFn: () => getCalendarEvents(today, weekEnd),
  })

  const motivationQuery = useQuery({
    queryKey: queryKeys.motivation.overview,
    queryFn: getMotivation,
  })

  const startMutation = useMutation({
    mutationFn: ({
      programId,
      dayId,
    }: {
      programId: number
      dayId: number
    }) => startWorkoutSession(programId, dayId),
    onSuccess: (result) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.sessions.active,
      })
      router.push({
        pathname: '/active-workout',
        params: { sessionId: String(result.session_id) },
      })
    },
    onError: (error) => {
      showMessage(
        'Не удалось начать тренировку',
        error instanceof Error ? error.message : 'Попробуй ещё раз.',
      )
    },
  })

  const activeSession = activeQuery.data ?? null
  const calendarEvents = calendarQuery.data ?? []
  const todayEvents = calendarEvents.filter(
    (event) => event.scheduled_date === today,
  )
  const todayEvent = todayEvents[0] ?? null
  const nextEvent =
    calendarEvents.find(
      (event) =>
        event.scheduled_date > today && event.is_completed === 0,
    ) ?? null

  const stats = statsQuery.data
  const nutrition = nutritionQuery.data
  const recent = recentQuery.data ?? []
  const nickname = user?.nickname ?? 'атлет'

  const hasError = [
    activeQuery,
    recentQuery,
    statsQuery,
    nutritionQuery,
    calendarQuery,
  ].some((query) => query.isError)

  const isInitialLoading =
    statsQuery.isPending && nutritionQuery.isPending && recentQuery.isPending

  async function handleRefresh() {
    setRefreshing(true)

    try {
      await queryClient.invalidateQueries()
    } finally {
      setRefreshing(false)
    }
  }

  function openWorkout(event: CalendarEvent) {
    startMutation.mutate({
      programId: event.program_id,
      dayId: event.day_id,
    })
  }

  async function handleShareSession(session: WorkoutHistoryItem) {
    const message = [
      'COACH · тренировка',
      `${session.day_name ?? 'Тренировка'}${
        session.program_name ? ` · ${session.program_name}` : ''
      }`,
      `${formatRelativeDate(
        session.started_at.slice(0, 10),
      )} · ${formatDuration(session.duration_seconds)}`,
      session.completed_sets
        ? `Подходов: ${session.completed_sets}`
        : '',
    ]
      .filter(Boolean)
      .join('\n')

    const result = await shareText('Моя тренировка в Coach', message)

    if (result === 'copied') {
      showMessage(
        'Скопировано',
        'Описание тренировки скопировано в буфер обмена.',
      )
    }

    if (result === 'failed') {
      showMessage('Не удалось поделиться', 'Попробуй ещё раз чуть позже.')
    }
  }

  function renderMotivation() {
    const motivation = motivationQuery.data

    if (!motivation) {
      return null
    }

    const unlockedCount = motivation.achievements.filter(
      (achievement) => achievement.unlocked,
    ).length

    const nextAchievement =
      motivation.achievements.find(
        (achievement) => !achievement.unlocked,
      ) ?? null

    const weekLetters = ['П', 'В', 'С', 'Ч', 'П', 'С', 'В']

    return (
      <Card
        style={styles.motivationCard}
        onPress={() => router.push('/achievements')}
        accessibilityLabel="Открыть достижения и серию"
      >
        <View style={styles.motivationTop}>
          <View style={styles.motivationFlame}>
            <Ionicons
              name="flame"
              size={22}
              color={theme.colors.warning}
            />
          </View>

          <View style={styles.flex}>
            <AppText variant="overline" tone="muted">
              СЕРИЯ
            </AppText>

            <AppText variant="subtitle" numberOfLines={1}>
              {motivation.current_streak_weeks > 0
                ? `${motivation.current_streak_weeks} ${pluralize(
                    motivation.current_streak_weeks,
                    ['неделя', 'недели', 'недель'],
                  )} подряд`
                : 'Начни новую серию'}
            </AppText>
          </View>

          <Badge
            label={`${unlockedCount}/${motivation.achievements.length}`}
            tone="accent"
          />

          <Ionicons
            name="chevron-forward"
            size={18}
            color={theme.colors.textMuted}
          />
        </View>

        <View style={styles.miniWeek}>
          {motivation.week.days.map((day, index) => (
            <View key={day.date} style={styles.miniWeekDay}>
              <AppText variant="caption" tone="muted">
                {weekLetters[index]}
              </AppText>

              <View
                style={[
                  styles.miniDot,
                  {
                    backgroundColor:
                      day.workouts > 0
                        ? theme.colors.accent
                        : 'transparent',
                    borderColor: day.is_today
                      ? theme.colors.warning
                      : theme.colors.borderStrong,
                    borderWidth: day.is_today ? 2 : 1,
                  },
                ]}
              />
            </View>
          ))}
        </View>

        <View
          style={[
            styles.weeklyGoal,
            { borderTopColor: theme.colors.border },
          ]}
        >
          <View style={styles.weeklyGoalHeader}>
            <AppText variant="caption" tone="secondary">
              Цель недели
            </AppText>

            <AppText
              variant="caption"
              tone={
                motivation.weekly_goal.is_reached ? 'success' : 'accent'
              }
            >
              {formatWeeklyGoalProgress(motivation.weekly_goal)}
            </AppText>
          </View>

          <ProgressBar
            value={motivation.weekly_goal.progress}
            height={6}
            color={
              motivation.weekly_goal.is_reached
                ? theme.colors.success
                : theme.colors.accent
            }
          />
        </View>

        {nextAchievement ? (
          <>
            <View style={styles.motivationNextRow}>
              <AppText
                variant="caption"
                tone="muted"
                numberOfLines={1}
                style={styles.flex}
              >
                До «{nextAchievement.title}»
              </AppText>

              <AppText variant="caption" tone="secondary">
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
          </>
        ) : (
          <AppText variant="caption" tone="success">
            Все достижения получены. Ты легенда Coach!
          </AppText>
        )}
      </Card>
    )
  }

  function renderHero() {
    if (activeQuery.isPending) {
      return (
        <Card>
          <LoadingState compact title="Проверяем тренировку…" />
        </Card>
      )
    }

    if (activeSession) {
      return (
        <Card variant="accent" style={styles.heroCard}>
          <View style={styles.heroTop}>
            <Badge label="Тренировка в процессе" tone="warning" />

            <View style={styles.liveDot}>
              <View
                style={[
                  styles.liveDotInner,
                  { backgroundColor: theme.colors.warning },
                ]}
              />
              <AppText variant="caption" tone="warning">
                {formatTime(activeSession.started_at)}
              </AppText>
            </View>
          </View>

          <AppText variant="title" numberOfLines={2}>
            {activeSession.day_name ?? 'Тренировка'}
          </AppText>

          <AppText variant="body" tone="secondary">
            {activeSession.program_name ?? 'Программа'} ·{' '}
            {formatDuration(activeSession.duration_seconds)}
          </AppText>

          <Button
            label="Продолжить тренировку"
            icon="play"
            onPress={() =>
              router.push({
                pathname: '/active-workout',
                params: {
                  sessionId: String(activeSession.id),
                },
              })
            }
          />
        </Card>
      )
    }

    if (todayEvent) {
      return (
        <Card style={styles.heroCard}>
          <View style={styles.heroTop}>
            <Badge label="Запланировано на сегодня" tone="success" />
            <Ionicons
              name="calendar-outline"
              size={18}
              color={theme.colors.textMuted}
            />
          </View>

          <AppText variant="title" numberOfLines={2}>
            {todayEvent.day_name ?? 'Тренировка'}
          </AppText>

          <AppText variant="body" tone="secondary">
            {todayEvent.program_name ?? 'Программа'}
            {todayEvent.note ? ` · ${todayEvent.note}` : ''}
          </AppText>

          <View style={styles.heroActions}>
            <Button
              label="Начать"
              icon="play"
              loading={startMutation.isPending}
              onPress={() => openWorkout(todayEvent)}
            />

            <Button
              label="Календарь"
              variant="secondary"
              onPress={() => router.push('/calendar')}
            />
          </View>
        </Card>
      )
    }

    return (
      <Card style={styles.heroCard}>
        <View style={styles.freeDayIcon}>
          <Ionicons
            name="barbell-outline"
            size={22}
            color={theme.colors.accent}
          />
        </View>

        <AppText variant="heading">Свободный день</AppText>

        <AppText variant="body" tone="secondary">
          {nextEvent
            ? `Ближайшая тренировка: ${formatWeekdayDate(
                nextEvent.scheduled_date,
              )}`
            : 'Выбери тренировочный день в программе или запланируй занятие.'}
        </AppText>

        <View style={styles.heroActions}>
          <Button
            label="Выбрать тренировку"
            onPress={() => router.push('/workouts')}
          />

          <Button
            label="Календарь"
            variant="secondary"
            onPress={() => router.push('/calendar')}
          />
        </View>
      </Card>
    )
  }

  function renderWeekSummary() {
    if (statsQuery.isPending) {
      return (
        <Card>
          <LoadingState compact title="Считаем неделю…" />
        </Card>
      )
    }

    if (statsQuery.isError || !stats) {
      return (
        <Card>
          <ErrorState
            compact
            title="Статистика недоступна"
            description={statsQuery.error?.message}
            onRetry={() => statsQuery.refetch()}
          />
        </Card>
      )
    }

    // Длительность разбиваем на число и единицу, чтобы «1 ч 05 мин»
    // не обрезалось в узкой колонке.
    const durationParts = formatDuration(
      stats.total_duration_seconds,
    ).split(' ')
    const durationValue =
      durationParts.length === 2 ? durationParts[0] : durationParts.join(' ')
    const durationSuffix = durationParts.length === 2 ? durationParts[1] : ''

    const metrics = [
      {
        label: 'Тренировки',
        value: formatNumber(stats.completed_workouts),
        suffix: pluralize(stats.completed_workouts, [
          'шт',
          'шт',
          'шт',
        ]),
      },
      {
        label: 'Объём',
        value: formatNumber(Math.round(stats.total_volume_kg)),
        suffix: 'кг',
      },
      {
        label: 'Время',
        value: durationValue,
        suffix: durationSuffix,
      },
    ]

    return (
      <Card style={styles.weekCard}>
        <SectionHeader
          title="Эта неделя"
          subtitle={`${formatDate(weekStart, {
            day: 'numeric',
            month: 'short',
          })} — ${formatDate(today, {
            day: 'numeric',
            month: 'short',
          })}`}
        />

        <View style={styles.metricsRow}>
          {metrics.map((metric, index) => (
            <View key={metric.label} style={styles.metric}>
              {index > 0 ? (
                <View
                  style={[
                    styles.metricDivider,
                    { backgroundColor: theme.colors.border },
                  ]}
                />
              ) : null}

              <AppText variant="overline" tone="muted" numberOfLines={1}>
                {metric.label.toUpperCase()}
              </AppText>

              <View style={styles.metricValueRow}>
                <AppText
                  variant="heading"
                  numberOfLines={1}
                  style={[
                    styles.metricValue,
                    metric.value.length + metric.suffix.length > 7 &&
                      styles.metricValueCompact,
                  ]}
                >
                  {metric.value}
                </AppText>
                {metric.suffix ? (
                  <AppText variant="caption" tone="muted">
                    {metric.suffix}
                  </AppText>
                ) : null}
              </View>
            </View>
          ))}
        </View>
      </Card>
    )
  }

  function renderNutrition() {
    if (nutritionQuery.isPending) {
      return (
        <Card>
          <LoadingState compact title="Загружаем питание…" />
        </Card>
      )
    }

    if (nutritionQuery.isError || !nutrition) {
      return (
        <Card>
          <ErrorState
            compact
            title="Дневник питания недоступен"
            description={nutritionQuery.error?.message}
            onRetry={() => nutritionQuery.refetch()}
          />
        </Card>
      )
    }

    const caloriesLeft = Math.max(
      0,
      nutrition.targets.calories - nutrition.totals.calories,
    )
    const calorieProgress =
      nutrition.targets.calories > 0
        ? nutrition.totals.calories / nutrition.targets.calories
        : 0

    const macros = [
      {
        label: 'Б',
        value: nutrition.totals.protein,
        target: nutrition.targets.protein,
        color: theme.colors.success,
      },
      {
        label: 'Ж',
        value: nutrition.totals.fat,
        target: nutrition.targets.fat,
        color: theme.colors.warning,
      },
      {
        label: 'У',
        value: nutrition.totals.carbs,
        target: nutrition.targets.carbs,
        color: theme.colors.info,
      },
    ]

    return (
      <Card style={styles.nutritionCard}>
        <SectionHeader
          title="Питание"
          subtitle={`${nutrition.entries.length} ${pluralize(
            nutrition.entries.length,
            ['запись', 'записи', 'записей'],
          )} за сегодня`}
          actionLabel="Дневник"
          onActionPress={() => router.push('/nutrition')}
        />

        <View style={styles.caloriesRow}>
          <View style={styles.caloriesText}>
            <AppText variant="overline" tone="muted">
              ОСТАЛОСЬ
            </AppText>

            <View style={styles.metricValueRow}>
              <AppText variant="title">
                {formatNumber(Math.round(caloriesLeft))}
              </AppText>
              <AppText variant="caption" tone="muted" style={styles.unit}>
                ккал
              </AppText>
            </View>
          </View>

          <AppText variant="caption" tone="muted">
            {formatNumber(Math.round(nutrition.totals.calories))} /{' '}
            {formatNumber(Math.round(nutrition.targets.calories))}
          </AppText>
        </View>

        <ProgressBar value={calorieProgress} height={9} />

        <View style={styles.macrosRow}>
          {macros.map((macro) => (
            <View key={macro.label} style={styles.macro}>
              <View style={styles.macroHeader}>
                <View
                  style={[
                    styles.macroDot,
                    { backgroundColor: macro.color },
                  ]}
                />

                <AppText variant="caption" tone="secondary">
                  {macro.label}
                </AppText>
              </View>

              <AppText variant="label" numberOfLines={1}>
                {formatNumber(Math.round(macro.value))}
                <AppText variant="caption" tone="muted">
                  {' '}
                  / {formatNumber(Math.round(macro.target))} г
                </AppText>
              </AppText>
            </View>
          ))}
        </View>
      </Card>
    )
  }

  if (isInitialLoading) {
    return (
      <Screen>
        <LoadingState title="Загружаем Coach…" />
      </Screen>
    )
  }

  return (
    <Screen
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={handleRefresh}
          tintColor={theme.colors.accent}
          colors={[theme.colors.accent]}
          progressBackgroundColor={theme.colors.surface}
        />
      }
    >
      <View style={styles.header}>
        <View style={styles.headerText}>
          <AppText variant="overline" tone="accent">
            COACH • {getGreeting().toUpperCase()}
          </AppText>

          <AppText variant="display" numberOfLines={1}>
            Привет, {nickname}
          </AppText>

          <AppText variant="caption" tone="muted">
            {formatWeekdayDate(today)}
          </AppText>
        </View>

        <Pressable
          onPress={() => router.push('/profile')}
          accessibilityRole="button"
          accessibilityLabel="Открыть профиль"
        >
          <View
            style={[
              styles.avatar,
              {
                backgroundColor: theme.colors.accentSoft,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <AppText
              variant="heading"
              style={{ color: theme.colors.accent }}
            >
              {getInitial(nickname)}
            </AppText>
          </View>
        </Pressable>

        <IconButton
          icon={resolvedMode === 'dark' ? 'sunny-outline' : 'moon-outline'}
          onPress={toggleTheme}
          accessibilityLabel="Переключить тему"
          variant="soft"
        />
      </View>

      {hasError ? (
        <Card style={styles.errorBanner}>
          <View style={styles.errorBannerRow}>
            <Ionicons
              name="warning-outline"
              size={18}
              color={theme.colors.warning}
            />
            <AppText variant="caption" tone="secondary" style={styles.flex}>
              Часть данных не загрузилась. Потяни экран вниз, чтобы обновить.
            </AppText>
          </View>
        </Card>
      ) : null}

      {renderHero()}
      {renderMotivation()}
      {renderWeekSummary()}
      {renderNutrition()}

      <View style={styles.section}>
        <SectionHeader
          title="Последние тренировки"
          actionLabel={recent.length > 0 ? 'Все' : undefined}
          onActionPress={
            recent.length > 0 ? () => router.push('/statistics') : undefined
          }
        />

        {recentQuery.isPending ? (
          <Card>
            <LoadingState compact />
          </Card>
        ) : recent.length === 0 ? (
          <Card>
            <View style={styles.emptyRecent}>
              <AppText variant="bodyStrong">Пока нет тренировок</AppText>
              <AppText variant="caption" tone="muted" align="center">
                Заверши первую тренировку — она появится здесь.
              </AppText>
            </View>
          </Card>
        ) : (
          <Card padding="sm">
            {recent.map((session, index) => (
              <View key={session.id}>
                {index > 0 ? (
                  <View
                    style={[
                      styles.rowDivider,
                      { backgroundColor: theme.colors.border },
                    ]}
                  />
                ) : null}

                <View style={styles.sessionRow}>
                  <Pressable
                    onPress={() =>
                      router.push({
                        pathname: '/workout-summary',
                        params: { sessionId: String(session.id) },
                      })
                    }
                    accessibilityRole="button"
                    accessibilityLabel={`Открыть итоги тренировки ${
                      session.day_name ?? ''
                    }`}
                    style={({ pressed }) => [
                      styles.sessionMain,
                      pressed && { opacity: 0.7 },
                    ]}
                  >
                    <View
                      style={[
                        styles.sessionIcon,
                        { backgroundColor: theme.colors.accentSoft },
                      ]}
                    >
                      <Ionicons
                        name="checkmark-done"
                        size={18}
                        color={theme.colors.accent}
                      />
                    </View>

                    <View style={styles.flex}>
                      <AppText variant="bodyStrong" numberOfLines={1}>
                        {session.day_name ?? 'Тренировка'}
                      </AppText>

                      <AppText
                        variant="caption"
                        tone="muted"
                        numberOfLines={1}
                      >
                        {formatRelativeDate(
                          session.started_at.slice(0, 10),
                        )}
                        {session.program_name
                          ? ` · ${session.program_name}`
                          : ''}
                        {session.completed_sets
                          ? ` · ${session.completed_sets} подходов`
                          : ''}
                      </AppText>
                    </View>
                  </Pressable>

                  <AppText variant="caption" tone="secondary">
                    {formatDuration(session.duration_seconds)}
                  </AppText>

                  <IconButton
                    icon="share-outline"
                    size="sm"
                    variant="ghost"
                    accessibilityLabel="Поделиться тренировкой"
                    onPress={() => handleShareSession(session)}
                  />
                </View>
              </View>
            ))}
          </Card>
        )}
      </View>

      {activeSession ? (
        <Button
          label="Вернуться к тренировке"
          icon="play"
          fullWidth
          onPress={() =>
            router.push({
              pathname: '/active-workout',
              params: { sessionId: String(activeSession.id) },
            })
          }
        />
      ) : (
        <Button
          label="Начать тренировку"
          icon="add"
          fullWidth
          onPress={() => router.push('/workouts')}
        />
      )}
    </Screen>
  )
}

const useStyles = makeStyles((theme) => ({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    marginBottom: theme.spacing.xl,
  },
  headerText: {
    flex: 1,
    gap: 3,
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flex: {
    flex: 1,
  },
  heroCard: {
    gap: theme.spacing.md,
    marginBottom: theme.spacing.lg,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.sm,
  },
  liveDot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  liveDotInner: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  heroActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.sm,
    marginTop: theme.spacing.xs,
  },
  freeDayIcon: {
    width: 44,
    height: 44,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.accentSoft,
  },
  motivationCard: {
    gap: theme.spacing.md,
    marginBottom: theme.spacing.lg,
  },
  motivationTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  motivationFlame: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.warningSoft,
  },
  miniWeek: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: theme.spacing.xs,
  },
  miniWeekDay: {
    flex: 1,
    alignItems: 'center',
    gap: 5,
  },
  miniDot: {
    width: 11,
    height: 11,
    borderRadius: 6,
  },
  weeklyGoal: {
    borderTopWidth: 1,
    paddingTop: theme.spacing.md,
    gap: theme.spacing.sm,
  },
  weeklyGoalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.sm,
  },
  motivationNextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  weekCard: {
    gap: theme.spacing.lg,
    marginBottom: theme.spacing.lg,
  },
  metricsRow: {
    flexDirection: 'row',
  },
  metric: {
    flex: 1,
    gap: 5,
    paddingHorizontal: theme.spacing.sm,
  },
  metricDivider: {
    position: 'absolute',
    left: 0,
    top: 2,
    bottom: 2,
    width: StyleSheet.hairlineWidth,
  },
  metricValueRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 4,
  },
  metricValue: {
    flexShrink: 1,
  },
  metricValueCompact: {
    fontSize: 16,
  },
  unit: {
    marginBottom: 4,
  },
  nutritionCard: {
    gap: theme.spacing.md,
    marginBottom: theme.spacing.xxl,
  },
  caloriesRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: theme.spacing.md,
  },
  caloriesText: {
    gap: 2,
  },
  macrosRow: {
    flexDirection: 'row',
    gap: theme.spacing.md,
    paddingTop: theme.spacing.xs,
  },
  macro: {
    flex: 1,
    gap: 4,
  },
  macroHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  macroDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  section: {
    gap: theme.spacing.md,
    marginBottom: theme.spacing.xxl,
  },
  emptyRecent: {
    alignItems: 'center',
    gap: 4,
    paddingVertical: theme.spacing.md,
  },
  sessionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
  },
  sessionMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  sessionIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowDivider: {
    height: StyleSheet.hairlineWidth,
  },
  errorBanner: {
    marginBottom: theme.spacing.lg,
    padding: theme.spacing.md,
  },
  errorBannerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
}))
