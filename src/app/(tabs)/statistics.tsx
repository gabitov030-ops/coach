// Статистика Coach: показатели, динамика, нагрузка и личные рекорды.

import { Ionicons } from '@expo/vector-icons'
import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import {
  Pressable,
  RefreshControl,
  ScrollView,
  View,
} from 'react-native'

import {
  AppText,
  Badge,
  Card,
  Divider,
  EmptyState,
  ErrorState,
  LoadingState,
  ProgressBar,
  Screen,
  SectionHeader,
  SegmentedControl,
  StatTile,
} from '@/components/ui'
import { addDays, todayApiDate } from '@/lib/dates'
import {
  formatDecimal,
  formatNumber,
  pluralize,
} from '@/lib/format'
import { queryKeys } from '@/lib/query-keys'
import {
  getExerciseProgress,
  getExerciseStatistics,
  getMuscleGroupRecovery,
  getMuscleGroupStatistics,
  getPersonalRecords,
  getProgressSummary,
  getStatistics,
  getWorkoutFrequency,
  type ExerciseProgressItem,
  type MuscleGroupStatisticsItem,
  type PersonalRecord,
  type ProgressSummaryItem,
  type WorkoutFrequencyItem,
} from '@/services/statistics'
import { makeStyles, useTheme } from '@/theme'

type Period = '7' | '30' | 'all'

const MONTHS_SHORT = [
  'янв',
  'фев',
  'мар',
  'апр',
  'май',
  'июн',
  'июл',
  'авг',
  'сен',
  'окт',
  'ноя',
  'дек',
]

const MUSCLE_LABELS: Record<string, string> = {
  chest: 'Грудь',
  back: 'Спина',
  shoulders: 'Плечи',
  biceps: 'Бицепс',
  triceps: 'Трицепс',
  legs: 'Ноги',
  other: 'Другое',
}

function getPeriodLabel(period: string): string {
  if (period.includes('-W')) {
    return `Н${period.split('-W')[1]}`
  }

  if (period.length === 7) {
    const month = Number(period.slice(5, 7))

    return MONTHS_SHORT[month - 1] ?? period
  }

  return period.slice(5)
}

function formatDate(value: string): string {
  if (!value) {
    return '—'
  }

  const date = new Date(value.replace(' ', 'T'))

  if (Number.isNaN(date.getTime())) {
    return value.slice(0, 10)
  }

  return date.toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'short',
  })
}

function formatChange(value: number): string {
  const prefix = value > 0 ? '+' : ''

  return `${prefix}${formatDecimal(value)} кг`
}

function getRecoveryStatus(days: number | null): {
  label: string
  tone: 'success' | 'warning' | 'neutral' | 'accent'
} {
  if (days === null) {
    return { label: 'Нет данных', tone: 'neutral' }
  }

  if (days <= 1) {
    return { label: 'Восстанавливается', tone: 'warning' }
  }

  if (days <= 3) {
    return { label: 'Почти готово', tone: 'accent' }
  }

  return { label: 'Готово к работе', tone: 'success' }
}

function getRecoveryCaption(days: number | null): string {
  if (days === null) {
    return 'Ещё не тренировали'
  }

  if (days === 0) {
    return 'Была сегодня'
  }

  if (days === 1) {
    return 'Была вчера'
  }

  return `${days} ${pluralize(days, ['день', 'дня', 'дней'])} назад`
}

// ============================================
// ГРАФИК АКТИВНОСТИ
// ============================================

function ActivityChart({
  items,
  monthly,
}: {
  items: WorkoutFrequencyItem[]
  monthly: boolean
}) {
  const theme = useTheme()
  const styles = useStyles()

  const visibleItems = items.slice(-8)
  const maxValue = Math.max(
    1,
    ...visibleItems.map((item) => item.workouts_count),
  )

  return (
    <Card style={styles.chartCard}>
      <View>
        <AppText variant="heading">
          {monthly ? 'По месяцам' : 'По неделям'}
        </AppText>
        <AppText variant="caption" tone="muted">
          Завершённые тренировки
        </AppText>
      </View>

      {visibleItems.length === 0 ? (
        <EmptyState
          compact
          icon="bar-chart-outline"
          title="Пока нет данных"
          description="Завершённые тренировки появятся здесь."
        />
      ) : (
        <View style={styles.chart}>
          {visibleItems.map((item) => {
            const height = Math.max(
              6,
              (item.workouts_count / maxValue) * 104,
            )

            return (
              <View key={item.period} style={styles.chartColumn}>
                <AppText variant="caption" tone="secondary">
                  {item.workouts_count}
                </AppText>

                <View style={styles.chartBarArea}>
                  <View
                    style={[
                      styles.chartBar,
                      {
                        height,
                        backgroundColor: theme.colors.accent,
                      },
                    ]}
                  />
                </View>

                <AppText variant="caption" tone="muted">
                  {getPeriodLabel(item.period)}
                </AppText>
              </View>
            )
          })}
        </View>
      )}
    </Card>
  )
}

// ============================================
// ПРОГРЕСС УПРАЖНЕНИЯ
// ============================================

function ExerciseProgressChart({
  items,
}: {
  items: ExerciseProgressItem[]
}) {
  const theme = useTheme()
  const styles = useStyles()

  const visibleItems = items.slice(-7)
  const maxValue = Math.max(
    1,
    ...visibleItems.map((item) => item.max_weight_kg),
  )

  if (visibleItems.length === 0) {
    return (
      <Card>
        <EmptyState
          compact
          icon="trending-up-outline"
          title="Нет истории прогресса"
          description="Выполни тренировку с этим упражнением."
        />
      </Card>
    )
  }

  const latest = visibleItems[visibleItems.length - 1]
  const first = visibleItems[0]
  const change = latest.max_weight_kg - first.max_weight_kg

  return (
    <Card style={styles.chartCard}>
      <View style={styles.progressHeader}>
        <View>
          <AppText variant="heading">Максимальный вес</AppText>
          <AppText variant="caption" tone="muted">
            По завершённым тренировкам
          </AppText>
        </View>

        <AppText
          variant="bodyStrong"
          tone={
            visibleItems.length < 2
              ? 'muted'
              : change > 0
                ? 'success'
                : change < 0
                  ? 'danger'
                  : 'muted'
          }
        >
          {visibleItems.length < 2
            ? 'Первый результат'
            : formatChange(change)}
        </AppText>
      </View>

      <View style={styles.chart}>
        {visibleItems.map((item) => {
          const height = Math.max(
            6,
            (item.max_weight_kg / maxValue) * 116,
          )

          return (
            <View key={item.session_id} style={styles.chartColumn}>
              <AppText variant="caption" tone="secondary">
                {formatDecimal(item.max_weight_kg)}
              </AppText>

              <View style={styles.chartBarArea}>
                <View
                  style={[
                    styles.chartBar,
                    {
                      height,
                      backgroundColor: theme.colors.accent,
                    },
                  ]}
                />
              </View>

              <AppText variant="caption" tone="muted">
                {formatDate(item.workout_date)}
              </AppText>
            </View>
          )
        })}
      </View>

      <Divider />

      <View style={styles.progressStats}>
        <View style={styles.progressStat}>
          <AppText variant="overline" tone="muted">
            ПОСЛЕДНИЙ ВЕС
          </AppText>
          <AppText variant="bodyStrong">
            {formatDecimal(latest.max_weight_kg)} кг
          </AppText>
        </View>

        <View style={styles.progressStat}>
          <AppText variant="overline" tone="muted">
            ПОВТОРЫ
          </AppText>
          <AppText variant="bodyStrong">{latest.max_reps}</AppText>
        </View>

        <View style={styles.progressStat}>
          <AppText variant="overline" tone="muted">
            ПОДХОДЫ
          </AppText>
          <AppText variant="bodyStrong">{latest.completed_sets}</AppText>
        </View>
      </View>
    </Card>
  )
}

// ============================================
// СВОДКА ИЗМЕНЕНИЯ ВЕСОВ
// ============================================

function SummaryRow({ item }: { item: ProgressSummaryItem }) {
  const styles = useStyles()

  const positive = item.weight_change_kg > 0
  const negative = item.weight_change_kg < 0

  return (
    <View style={styles.listRow}>
      <View style={styles.flex}>
        <AppText variant="bodyStrong">{item.exercise_name}</AppText>
        <AppText variant="caption" tone="muted">
          {item.workouts_count}{' '}
          {pluralize(item.workouts_count, [
            'тренировка',
            'тренировки',
            'тренировок',
          ])}{' '}
          · {formatDecimal(item.latest_max_weight_kg)} кг сейчас
        </AppText>
      </View>

      <AppText
        variant="bodyStrong"
        tone={positive ? 'success' : negative ? 'danger' : 'muted'}
      >
        {formatChange(item.weight_change_kg)}
      </AppText>
    </View>
  )
}

// ============================================
// НАГРУЗКА НА МЫШЦЫ
// ============================================

function MuscleGroupChart({
  items,
}: {
  items: MuscleGroupStatisticsItem[]
}) {
  const styles = useStyles()

  const sortedItems = [...items].sort(
    (a, b) => b.completed_sets - a.completed_sets,
  )
  const maxSets = Math.max(
    1,
    ...sortedItems.map((item) => item.completed_sets),
  )

  if (sortedItems.length === 0) {
    return (
      <Card>
        <EmptyState
          compact
          icon="body-outline"
          title="Пока нет данных"
          description="Нагрузка появится после завершённых тренировок."
        />
      </Card>
    )
  }

  return (
    <Card style={styles.muscleCard}>
      {sortedItems.map((item, index) => (
        <View key={item.muscle_group} style={styles.muscleItem}>
          {index > 0 ? <Divider /> : null}

          <View style={styles.muscleBody}>
            <View style={styles.muscleHeader}>
              <AppText variant="bodyStrong">
                {item.label || MUSCLE_LABELS[item.muscle_group] || 'Другое'}
              </AppText>

              <AppText variant="caption" tone="secondary">
                {item.completed_sets}{' '}
                {pluralize(item.completed_sets, [
                  'подход',
                  'подхода',
                  'подходов',
                ])}
              </AppText>
            </View>

            <ProgressBar
              value={item.completed_sets / maxSets}
              height={7}
            />

            <AppText variant="caption" tone="muted">
              {item.workouts_count}{' '}
              {pluralize(item.workouts_count, [
                'тренировка',
                'тренировки',
                'тренировок',
              ])}{' '}
              · {formatNumber(item.total_volume_kg)} кг объёма
            </AppText>
          </View>
        </View>
      ))}
    </Card>
  )
}

// ============================================
// ЛИЧНЫЕ РЕКОРДЫ
// ============================================

function RecordRow({ record }: { record: PersonalRecord }) {
  const theme = useTheme()
  const styles = useStyles()

  return (
    <View style={styles.listRow}>
      <View style={styles.flex}>
        <AppText variant="bodyStrong">{record.exercise_name}</AppText>
        <AppText variant="caption" tone="muted">
          {formatDate(record.record_date)} · {record.record_reps}{' '}
          {pluralize(record.record_reps, [
            'повторение',
            'повторения',
            'повторений',
          ])}
        </AppText>
      </View>

      <View
        style={[
          styles.recordBadge,
          { backgroundColor: theme.colors.accentSoft },
        ]}
      >
        <AppText variant="caption" tone="accent" style={styles.recordText}>
          {formatDecimal(record.record_weight_kg)} кг
        </AppText>
      </View>
    </View>
  )
}

// ============================================
// ОСНОВНОЙ ЭКРАН
// ============================================

export default function StatisticsScreen() {
  const theme = useTheme()
  const styles = useStyles()
  const [period, setPeriod] = useState<Period>('7')
  const [selectedExercise, setSelectedExercise] = useState('')
  const [refreshing, setRefreshing] = useState(false)

  const today = todayApiDate()

  const range = useMemo(() => {
    if (period === 'all') {
      return { from: undefined, to: undefined }
    }

    return {
      from: addDays(today, period === '7' ? -6 : -29),
      to: today,
    }
  }, [period, today])

  const statsQuery = useQuery({
    queryKey: queryKeys.statistics.summary(range.from, range.to),
    queryFn: () => getStatistics(range.from, range.to),
  })

  const frequencyQuery = useQuery({
    queryKey: queryKeys.statistics.frequency(range.from, range.to),
    queryFn: () => getWorkoutFrequency(range.from, range.to),
  })

  const exercisesQuery = useQuery({
    queryKey: queryKeys.statistics.exercises(range.from, range.to),
    queryFn: () => getExerciseStatistics(range.from, range.to),
  })

  const summaryQuery = useQuery({
    queryKey: queryKeys.statistics.progressSummary(range.from, range.to),
    queryFn: () => getProgressSummary(range.from, range.to),
  })

  const muscleQuery = useQuery({
    queryKey: queryKeys.statistics.muscleGroups(range.from, range.to),
    queryFn: () => getMuscleGroupStatistics(range.from, range.to),
  })

  const recordsQuery = useQuery({
    queryKey: queryKeys.statistics.records(range.from, range.to),
    queryFn: () => getPersonalRecords(range.from, range.to),
  })

  const recoveryQuery = useQuery({
    queryKey: queryKeys.statistics.recovery,
    queryFn: getMuscleGroupRecovery,
  })

  const exercises = exercisesQuery.data ?? []

  const activeExercise = exercises.some(
    (item) => item.exercise_name === selectedExercise,
  )
    ? selectedExercise
    : exercises[0]?.exercise_name ?? ''

  const progressQuery = useQuery({
    queryKey: queryKeys.statistics.progress(
      activeExercise,
      range.from,
      range.to,
    ),
    queryFn: () =>
      getExerciseProgress(activeExercise, range.from, range.to),
    enabled: activeExercise.length > 0,
  })

  const statistics = statsQuery.data
  const frequency = frequencyQuery.data
  const summary = summaryQuery.data ?? []
  const muscleGroups = muscleQuery.data ?? []
  const records = recordsQuery.data ?? []
  const recovery = (recoveryQuery.data ?? []).filter(
    (item) => item.last_workout_at !== null,
  )

  const frequencyItems =
    period === 'all' ? frequency?.monthly ?? [] : frequency?.weekly ?? []

  const sortedSummary = [...summary]
    .sort(
      (a, b) =>
        Math.abs(b.weight_change_kg) - Math.abs(a.weight_change_kg),
    )
    .slice(0, 8)

  const coreQueries = [
    statsQuery,
    frequencyQuery,
    exercisesQuery,
    summaryQuery,
    muscleQuery,
    recordsQuery,
  ]

  const isInitialLoading = coreQueries.every(
    (query) => query.isPending,
  )
  const hasCoreError = coreQueries.some((query) => query.isError)
  const coreError = coreQueries.find(
    (query) => query.isError,
  )?.error

  async function handleRefresh() {
    setRefreshing(true)

    try {
      await Promise.all(
        coreQueries.map((query) => query.refetch()),
      )
      await recoveryQuery.refetch()

      if (activeExercise) {
        await progressQuery.refetch()
      }
    } finally {
      setRefreshing(false)
    }
  }

  function retryAll() {
    coreQueries.forEach((query) => query.refetch())
    recoveryQuery.refetch()
  }

  return (
    <Screen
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
        <AppText variant="overline" tone="accent">
          COACH • ANALYTICS
        </AppText>
        <AppText variant="display">Статистика</AppText>
        <AppText variant="caption" tone="muted">
          Анализируй результаты и следи за прогрессом.
        </AppText>
      </View>

      <SegmentedControl<Period>
        options={[
          { value: '7', label: '7 дней' },
          { value: '30', label: '30 дней' },
          { value: 'all', label: 'Всё время' },
        ]}
        value={period}
        onChange={setPeriod}
      />

      {isInitialLoading ? (
        <Card style={styles.loadingCard}>
          <LoadingState title="Собираем статистику…" />
        </Card>
      ) : hasCoreError && !statistics ? (
        <Card style={styles.loadingCard}>
          <ErrorState
            title="Не удалось загрузить статистику"
            description={
              coreError instanceof Error
                ? coreError.message
                : 'Проверь соединение и попробуй снова.'
            }
            onRetry={retryAll}
          />
        </Card>
      ) : (
        <>
          <View style={styles.section}>
            <SectionHeader
              title="Основные показатели"
              subtitle="За выбранный период"
            />

            <View style={styles.metricsRow}>
              <StatTile
                label="Тренировки"
                value={
                  statistics
                    ? formatNumber(statistics.completed_workouts)
                    : '—'
                }
                icon="barbell-outline"
                hint="завершено"
              />
              <StatTile
                label="Подходы"
                value={
                  statistics
                    ? formatNumber(statistics.completed_sets)
                    : '—'
                }
                icon="layers-outline"
                tone="success"
                hint="выполнено"
              />
            </View>

            <View style={styles.metricsRow}>
              <StatTile
                label="Объём"
                value={
                  statistics
                    ? formatNumber(statistics.total_volume_kg)
                    : '—'
                }
                unit="кг"
                icon="trending-up-outline"
                tone="warning"
                hint="кг × повторения"
              />
              <StatTile
                label="Время"
                value={statistics?.total_duration_formatted ?? '—'}
                icon="time-outline"
                tone="info"
                hint="часы : минуты"
              />
            </View>
          </View>

          <View style={styles.section}>
            <SectionHeader title="Тренировочная активность" />

            <ActivityChart
              items={frequencyItems}
              monthly={period === 'all'}
            />
          </View>

          <View style={styles.section}>
            <SectionHeader
              title="Прогресс упражнений"
              subtitle="Динамика рабочих весов"
            />

            {exercises.length === 0 ? (
              <Card>
                <EmptyState
                  icon="analytics-outline"
                  title="Пока нет упражнений"
                  description="Заверши тренировку с подходами, чтобы увидеть динамику."
                />
              </Card>
            ) : (
              <>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.chips}
                >
                  {exercises.map((exercise) => {
                    const selected =
                      activeExercise === exercise.exercise_name

                    return (
                      <Pressable
                        key={exercise.exercise_name}
                        onPress={() =>
                          setSelectedExercise(exercise.exercise_name)
                        }
                        style={[
                          styles.chip,
                          {
                            backgroundColor: selected
                              ? theme.colors.accentSoft
                              : theme.colors.surface,
                            borderColor: selected
                              ? theme.colors.accent
                              : theme.colors.border,
                            borderRadius: theme.radii.pill,
                          },
                        ]}
                      >
                        <AppText
                          variant="label"
                          tone={selected ? 'accent' : 'secondary'}
                          numberOfLines={1}
                        >
                          {exercise.exercise_name}
                        </AppText>
                      </Pressable>
                    )
                  })}
                </ScrollView>

                {progressQuery.isPending ? (
                  <Card>
                    <LoadingState compact title="Загружаем прогресс…" />
                  </Card>
                ) : progressQuery.isError ? (
                  <Card>
                    <ErrorState
                      compact
                      title="Прогресс недоступен"
                      description={progressQuery.error?.message}
                      onRetry={() => progressQuery.refetch()}
                    />
                  </Card>
                ) : (
                  <ExerciseProgressChart
                    items={progressQuery.data ?? []}
                  />
                )}
              </>
            )}
          </View>

          <View style={styles.section}>
            <SectionHeader
              title="Изменение весов"
              subtitle="Первый и последний результат"
            />

            <Card padding="sm">
              {sortedSummary.length === 0 ? (
                <EmptyState
                  compact
                  icon="swap-vertical-outline"
                  title="Пока нет данных"
                  description="Сводка появится после завершённых тренировок."
                />
              ) : (
                sortedSummary.map((item, index) => (
                  <View key={item.exercise_name}>
                    {index > 0 ? <Divider /> : null}
                    <SummaryRow item={item} />
                  </View>
                ))
              )}
            </Card>
          </View>

          <View style={styles.section}>
            <SectionHeader
              title="Нагрузка на мышцы"
              subtitle="По выполненным подходам"
            />

            <MuscleGroupChart items={muscleGroups} />
          </View>

          <View style={styles.section}>
            <SectionHeader
              title="Восстановление"
              subtitle="Когда мышцы готовы к работе"
            />

            {recoveryQuery.isPending ? (
              <Card>
                <LoadingState compact title="Проверяем восстановление…" />
              </Card>
            ) : recovery.length === 0 ? (
              <Card>
                <EmptyState
                  compact
                  icon="bed-outline"
                  title="Пока нет данных"
                  description="Отдохни и возвращайся к тренировкам."
                />
              </Card>
            ) : (
              <Card style={styles.recoveryCard}>
                {recovery.map((item, index) => {
                  const status = getRecoveryStatus(
                    item.days_since_last_workout,
                  )

                  return (
                    <View key={item.muscle_group}>
                      {index > 0 ? <Divider /> : null}

                      <View style={styles.recoveryRow}>
                        <View style={styles.flex}>
                          <AppText variant="bodyStrong">
                            {item.label ||
                              MUSCLE_LABELS[item.muscle_group] ||
                              'Другое'}
                          </AppText>
                          <AppText variant="caption" tone="muted">
                            {getRecoveryCaption(
                              item.days_since_last_workout,
                            )}
                            {item.completed_sets_last_7_days > 0
                              ? ` · ${item.completed_sets_last_7_days} подходов за неделю`
                              : ''}
                          </AppText>
                        </View>

                        <Badge label={status.label} tone={status.tone} />
                      </View>
                    </View>
                  )
                })}
              </Card>
            )}
          </View>

          <View style={styles.section}>
            <SectionHeader
              title="Личные рекорды"
              subtitle="Лучшие результаты упражнений"
            />

            <Card padding="sm">
              {records.length === 0 ? (
                <EmptyState
                  compact
                  icon="trophy-outline"
                  title="Пока нет рекордов"
                  description="Здесь появятся лучшие результаты."
                />
              ) : (
                records.slice(0, 10).map((record, index) => (
                  <View key={record.exercise_name}>
                    {index > 0 ? <Divider /> : null}
                    <RecordRow record={record} />
                  </View>
                ))
              )}
            </Card>
          </View>

          <Card variant="accent" style={styles.tipCard}>
            <View style={styles.tipHeader}>
              <Ionicons
                name="pulse-outline"
                size={20}
                color={theme.colors.accent}
              />
              <AppText variant="heading">Твой прогресс</AppText>
            </View>

            <AppText variant="caption" tone="secondary">
              Coach сохраняет результаты завершённых тренировок.
              Следи за рабочими весами, объёмом и распределением
              нагрузки на мышцы.
            </AppText>
          </Card>
        </>
      )}

      <View style={styles.footer}>
        <AppText variant="overline" tone="accent">
          COACH
        </AppText>
        <AppText variant="caption" tone="muted">
          PERSONAL FITNESS
        </AppText>
      </View>
    </Screen>
  )
}

const useStyles = makeStyles((theme) => ({
  flex: {
    flex: 1,
  },
  header: {
    marginBottom: theme.spacing.xl,
  },
  loadingCard: {
    marginTop: theme.spacing.lg,
  },
  section: {
    gap: theme.spacing.md,
    marginTop: theme.spacing.xl,
  },
  metricsRow: {
    flexDirection: 'row',
    gap: theme.spacing.md,
  },
  chartCard: {
    gap: theme.spacing.md,
  },
  chart: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    height: 156,
    gap: 8,
    marginTop: theme.spacing.sm,
  },
  chartColumn: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
  },
  chartBarArea: {
    width: '100%',
    height: 112,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  chartBar: {
    width: '66%',
    maxWidth: 30,
    minHeight: 6,
    borderRadius: 8,
  },
  progressHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.md,
  },
  progressStats: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: theme.spacing.md,
  },
  progressStat: {
    gap: 3,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    paddingVertical: 13,
    paddingHorizontal: theme.spacing.xs,
  },
  recordBadge: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: theme.radii.pill,
  },
  recordText: {
    fontWeight: '700',
  },
  muscleCard: {
    gap: 2,
  },
  muscleItem: {
    gap: 3,
  },
  muscleBody: {
    gap: 7,
    paddingVertical: 11,
  },
  muscleHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.md,
  },
  chips: {
    gap: theme.spacing.sm,
    paddingBottom: theme.spacing.xs,
  },
  chip: {
    maxWidth: 180,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderWidth: 1,
  },
  recoveryCard: {
    gap: 2,
  },
  recoveryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    paddingVertical: 12,
  },
  tipCard: {
    gap: theme.spacing.md,
    marginTop: theme.spacing.xl,
  },
  tipHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  footer: {
    alignItems: 'center',
    gap: 4,
    marginTop: theme.spacing.xl,
  },
}))
