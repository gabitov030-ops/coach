
import { useEffect, useState } from 'react'
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'

import {
  getExerciseProgress,
  getExerciseStatistics,
  getMuscleGroupStatistics,
  getPersonalRecords,
  getProgressSummary,
  getStatistics,
  getWorkoutFrequency,
  type ExerciseProgressItem,
  type ExerciseStatisticsItem,
  type MuscleGroupStatisticsItem,
  type PersonalRecord,
  type ProgressSummaryItem,
  type WorkoutFrequency,
  type WorkoutFrequencyItem,
  type WorkoutStatistics,
} from '@/services/statistics'

// ============================================
// ЦВЕТОВАЯ ПАЛИТРА COACH
// ============================================

const COLORS = {
  background: '#0B0A10',
  card: '#15131D',
  purple: '#A78BFA',
  text: '#F5F3FA',
  secondary: '#9691A5',
  border: '#292433',
  green: '#70D6A4',
  red: '#F08080',
}

// ============================================
// ТИПЫ И ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ
// ============================================

type Period = '7' | '30' | 'all'

function formatApiDate(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}

function getDateRange(period: Period) {
  if (period === 'all') {
    return {
      dateFrom: undefined,
      dateTo: undefined,
    }
  }

  const today = new Date()
  const dateFrom = new Date(today)

  dateFrom.setDate(
    today.getDate() - (period === '7' ? 6 : 29),
  )

  return {
    dateFrom: formatApiDate(dateFrom),
    dateTo: formatApiDate(today),
  }
}

function formatNumber(value: number): string {
  return Math.round(value).toLocaleString('ru-RU')
}

function formatDecimal(value: number): string {
  return value.toLocaleString('ru-RU', {
    maximumFractionDigits: 1,
  })
}

function formatRecordDate(value: string): string {
  if (!value) return ''

  const normalized = value.replace(' ', 'T')

  const date = new Date(
    /^\d{4}-\d{2}-\d{2}$/.test(value)
      ? `${value}T00:00:00`
      : normalized,
  )

  if (Number.isNaN(date.getTime())) {
    return value
  }

  return date.toLocaleDateString('ru-RU', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

function formatShortDate(value: string): string {
  if (!value) return ''

  const date = new Date(value.replace(' ', 'T'))

  if (Number.isNaN(date.getTime())) {
    return value.slice(0, 10)
  }

  return date.toLocaleDateString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
  })
}

function formatChange(value: number): string {
  if (value > 0) return `+${formatDecimal(value)} кг`
  if (value < 0) return `${formatDecimal(value)} кг`
  return '0 кг'
}

// ============================================
// КАРТОЧКА ПОКАЗАТЕЛЯ
// ============================================

function StatCard({
  title,
  value,
  description,
}: {
  title: string
  value: string
  description: string
}) {
  return (
    <View style={styles.statCard}>
      <Text style={styles.statTitle}>{title}</Text>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statDescription}>
        {description}
      </Text>
    </View>
  )
}

// ============================================
// ВЫБОР ПЕРИОДА
// ============================================

function PeriodButton({
  title,
  active,
  onPress,
}: {
  title: string
  active: boolean
  onPress: () => void
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.periodItem,
        active && styles.periodActive,
      ]}
    >
      <Text
        style={[
          styles.periodText,
          active && styles.periodActiveText,
        ]}
      >
        {title}
      </Text>
    </Pressable>
  )
}

// ============================================
// ГРАФИК ЧАСТОТЫ ТРЕНИРОВОК
// ============================================

function ActivityChart({
  items,
  title,
}: {
  items: WorkoutFrequencyItem[]
  title: string
}) {
  const visibleItems = items.slice(-8)

  const maxValue = Math.max(
    1,
    ...visibleItems.map((item) => item.workouts_count),
  )

  return (
    <View style={styles.chartCard}>
      <Text style={styles.chartTitle}>{title}</Text>

      {visibleItems.length === 0 ? (
        <View style={styles.chartEmpty}>
          <Text style={styles.chartEmptyTitle}>
            Пока нет данных
          </Text>

          <Text style={styles.chartEmptyText}>
            Завершённые тренировки появятся здесь.
          </Text>
        </View>
      ) : (
        <View style={styles.chart}>
          {visibleItems.map((item) => {
            const barHeight = Math.max(
              7,
              (item.workouts_count / maxValue) * 105,
            )

            const label = item.period.includes('-W')
              ? `Н${item.period.split('-W')[1]}`
              : item.period.slice(5)

            return (
              <View
                key={item.period}
                style={styles.chartColumn}
              >
                <Text style={styles.chartValue}>
                  {item.workouts_count}
                </Text>

                <View style={styles.chartBarArea}>
                  <View
                    style={[
                      styles.chartBar,
                      { height: barHeight },
                    ]}
                  />
                </View>

                <Text style={styles.chartLabel}>
                  {label}
                </Text>
              </View>
            )
          })}
        </View>
      )}

      <Text style={styles.chartHint}>
        {title === 'По месяцам'
          ? 'Количество завершённых тренировок за месяц'
          : 'Количество завершённых тренировок за неделю'}
      </Text>
    </View>
  )
}

// ============================================
// ВЫБОР УПРАЖНЕНИЯ
// ============================================

function ExerciseSelector({
  exercises,
  selectedExercise,
  onSelect,
}: {
  exercises: ExerciseStatisticsItem[]
  selectedExercise: string
  onSelect: (name: string) => void
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.exerciseSelector}
    >
      {exercises.map((exercise) => {
        const active =
          selectedExercise === exercise.exercise_name

        return (
          <Pressable
            key={exercise.exercise_name}
            onPress={() => onSelect(exercise.exercise_name)}
            style={[
              styles.exerciseChip,
              active && styles.exerciseChipActive,
            ]}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.exerciseChipText,
                active && styles.exerciseChipTextActive,
              ]}
            >
              {exercise.exercise_name}
            </Text>
          </Pressable>
        )
      })}
    </ScrollView>
  )
}

// ============================================
// ГРАФИК ПРОГРЕССА УПРАЖНЕНИЯ
// ============================================

function ExerciseProgressChart({
  items,
}: {
  items: ExerciseProgressItem[]
}) {
  const visibleItems = items.slice(-7)

  const maxValue = Math.max(
    1,
    ...visibleItems.map((item) => item.max_weight_kg),
  )

  if (visibleItems.length === 0) {
    return (
      <View style={styles.chartCard}>
        <Text style={styles.chartEmptyTitle}>
          Пока нет истории прогресса
        </Text>

        <Text style={styles.chartEmptyText}>
          Выполни и заверши тренировку с этим упражнением.
        </Text>
      </View>
    )
  }

  const latest = visibleItems[visibleItems.length - 1]
  const first = visibleItems[0]

  const totalChange =
    latest.max_weight_kg - first.max_weight_kg

  return (
    <View style={styles.chartCard}>
      <View style={styles.progressChartHeader}>
        <View>
          <Text style={styles.chartTitle}>
            Максимальный рабочий вес
          </Text>
          <Text style={styles.chartHint}>
            По завершённым тренировкам
          </Text>
        </View>

        <Text
          style={[
            styles.progressChange,
            totalChange > 0 && styles.positiveText,
            totalChange < 0 && styles.negativeText,
          ]}
        >
          {totalChange > 0 ? '+' : ''}
          {formatDecimal(totalChange)} кг
        </Text>
      </View>

      <View style={styles.progressChart}>
        {visibleItems.map((item) => {
          const barHeight = Math.max(
            7,
            (item.max_weight_kg / maxValue) * 115,
          )

          return (
            <View
              key={item.session_id}
              style={styles.progressColumn}
            >
              <Text style={styles.progressBarValue}>
                {formatDecimal(item.max_weight_kg)}
              </Text>

              <View style={styles.progressBarArea}>
                <View
                  style={[
                    styles.progressBar,
                    { height: barHeight },
                  ]}
                />
              </View>

              <Text style={styles.progressDate}>
                {formatShortDate(item.workout_date)}
              </Text>
            </View>
          )
        })}
      </View>

      <View style={styles.progressStatsRow}>
        <View>
          <Text style={styles.progressStatsLabel}>
            Последний вес
          </Text>
          <Text style={styles.progressStatsValue}>
            {formatDecimal(latest.max_weight_kg)} кг
          </Text>
        </View>

        <View>
          <Text style={styles.progressStatsLabel}>
            Повторения
          </Text>
          <Text style={styles.progressStatsValue}>
            {latest.max_reps}
          </Text>
        </View>

        <View>
          <Text style={styles.progressStatsLabel}>
            Подходы
          </Text>
          <Text style={styles.progressStatsValue}>
            {latest.completed_sets}
          </Text>
        </View>
      </View>
    </View>
  )
}

// ============================================
// СТРОКА СВОДКИ ПРОГРЕССА
// ============================================

function ProgressSummaryRow({
  item,
}: {
  item: ProgressSummaryItem
}) {
  const positive = item.weight_change_kg > 0
  const negative = item.weight_change_kg < 0

  return (
    <View style={styles.summaryRow}>
      <View style={styles.summaryInfo}>
        <Text style={styles.summaryName}>
          {item.exercise_name}
        </Text>

        <Text style={styles.summaryDescription}>
          {item.workouts_count} тренировок ·{' '}
          {formatDecimal(item.latest_max_weight_kg)} кг сейчас
        </Text>
      </View>

      <Text
        style={[
          styles.summaryChange,
          positive && styles.positiveText,
          negative && styles.negativeText,
        ]}
      >
        {formatChange(item.weight_change_kg)}
      </Text>
    </View>
  )
}

// ============================================
// НАГРУЗКА НА МЫШЕЧНЫЕ ГРУППЫ
// ============================================

function MuscleGroupChart({
  items,
}: {
  items: MuscleGroupStatisticsItem[]
}) {
  const sortedItems = [...items].sort(
    (a, b) => b.completed_sets - a.completed_sets,
  )

  const maxSets = Math.max(
    1,
    ...sortedItems.map((item) => item.completed_sets),
  )

  return (
    <View style={styles.chartCard}>
      <Text style={styles.chartTitle}>
        Распределение нагрузки
      </Text>

      <Text style={styles.chartHint}>
        По количеству выполненных подходов
      </Text>

      {sortedItems.length === 0 ? (
        <View style={styles.chartEmpty}>
          <Text style={styles.chartEmptyTitle}>
            Пока нет данных
          </Text>
        </View>
      ) : (
        sortedItems.map((item) => (
          <View
            key={item.muscle_group}
            style={styles.muscleRow}
          >
            <View style={styles.muscleHeader}>
              <Text style={styles.muscleName}>
                {item.label}
              </Text>

              <Text style={styles.muscleCount}>
                {item.completed_sets} подходов
              </Text>
            </View>

            <View style={styles.muscleBarBackground}>
              <View
                style={[
                  styles.muscleBar,
                  {
                    width: `${
                      (item.completed_sets / maxSets) * 100
                    }%`,
                  },
                ]}
              />
            </View>

            <Text style={styles.muscleDetails}>
              {item.workouts_count} тренировок ·{' '}
              {formatNumber(item.total_volume_kg)} кг объёма
            </Text>
          </View>
        ))
      )}
    </View>
  )
}

// ============================================
// КАРТОЧКА ЛИЧНОГО РЕКОРДА
// ============================================

function RecordRow({
  record,
  last,
}: {
  record: PersonalRecord
  last: boolean
}) {
  return (
    <View
      style={[
        styles.recordRow,
        last && styles.recordLast,
      ]}
    >
      <View style={styles.recordLeft}>
        <View style={styles.recordIcon}>
          <Text style={styles.recordIconText}>PR</Text>
        </View>

        <View style={styles.recordInfo}>
          <Text style={styles.recordName}>
            {record.exercise_name}
          </Text>

          <Text style={styles.recordDate}>
            {formatRecordDate(record.record_date)}
          </Text>
        </View>
      </View>

      <View style={styles.recordRight}>
        <Text style={styles.recordValue}>
          {formatDecimal(record.record_weight_kg)} кг
        </Text>

        <Text style={styles.recordReps}>
          {record.record_reps} повторений
        </Text>

        {record.max_reps !== undefined && (
          <Text style={styles.recordExtra}>
            Макс. повторений: {record.max_reps}
          </Text>
        )}
      </View>
    </View>
  )
}

// ============================================
// ОСНОВНОЙ ЭКРАН СТАТИСТИКИ
// ============================================

export default function StatisticsScreen() {
  const [period, setPeriod] = useState<Period>('7')

  const [statistics, setStatistics] =
    useState<WorkoutStatistics | null>(null)

  const [records, setRecords] =
    useState<PersonalRecord[]>([])

  const [frequency, setFrequency] =
    useState<WorkoutFrequency | null>(null)

  const [exerciseStatistics, setExerciseStatistics] =
    useState<ExerciseStatisticsItem[]>([])

  const [progressSummary, setProgressSummary] =
    useState<ProgressSummaryItem[]>([])

  const [muscleGroups, setMuscleGroups] =
    useState<MuscleGroupStatisticsItem[]>([])

  const [selectedExercise, setSelectedExercise] =
    useState('')

  const [exerciseProgress, setExerciseProgress] =
    useState<ExerciseProgressItem[]>([])

  const [loading, setLoading] = useState(true)
  const [progressLoading, setProgressLoading] =
    useState(false)

  const [refreshing, setRefreshing] = useState(false)

  const [error, setError] = useState<string | null>(null)

  const [progressError, setProgressError] =
    useState<string | null>(null)

  const [refreshKey, setRefreshKey] = useState(0)

  // ==========================================
  // ЗАГРУЗКА ОСНОВНЫХ ДАННЫХ
  // ==========================================

  useEffect(() => {
    let isMounted = true

    async function loadData() {
      if (isMounted) {
        setLoading(true)
        setError(null)
      }

      const { dateFrom, dateTo } = getDateRange(period)

      try {
        const [
          statisticsData,
          recordsData,
          frequencyData,
          exerciseData,
          summaryData,
          muscleData,
        ] = await Promise.all([
          getStatistics(dateFrom, dateTo),
          getPersonalRecords(dateFrom, dateTo),
          getWorkoutFrequency(dateFrom, dateTo),
          getExerciseStatistics(dateFrom, dateTo),
          getProgressSummary(dateFrom, dateTo),
          getMuscleGroupStatistics(dateFrom, dateTo),
        ])

        if (!isMounted) return

        setStatistics(statisticsData)
        setRecords(recordsData)
        setFrequency(frequencyData)
        setExerciseStatistics(exerciseData)
        setProgressSummary(summaryData)
        setMuscleGroups(muscleData)

        // Сохраняем выбранное упражнение,
        // если оно присутствует в новом периоде.
        setSelectedExercise((current) => {
          if (
            current &&
            exerciseData.some(
              (item) => item.exercise_name === current,
            )
          ) {
            return current
          }

          return exerciseData[0]?.exercise_name ?? ''
        })
      } catch (requestError) {
        if (!isMounted) return

        setError(
          requestError instanceof Error
            ? requestError.message
            : 'Не удалось загрузить статистику.',
        )
      } finally {
        if (isMounted) {
          setLoading(false)
          setRefreshing(false)
        }
      }
    }

    void loadData()

    return () => {
      isMounted = false
    }
  }, [period, refreshKey])

  // ==========================================
  // ЗАГРУЗКА ИСТОРИИ ВЫБРАННОГО УПРАЖНЕНИЯ
  // ==========================================

  useEffect(() => {
    let isMounted = true

    async function loadExerciseProgress() {
      if (!selectedExercise) {
        setExerciseProgress([])
        setProgressLoading(false)
        setProgressError(null)
        return
      }

      setProgressLoading(true)
      setProgressError(null)

      const { dateFrom, dateTo } = getDateRange(period)

      try {
        const data = await getExerciseProgress(
          selectedExercise,
          dateFrom,
          dateTo,
        )

        if (!isMounted) return

        setExerciseProgress(data)
      } catch (requestError) {
        if (!isMounted) return

        setProgressError(
          requestError instanceof Error
            ? requestError.message
            : 'Не удалось загрузить прогресс упражнения.',
        )

        setExerciseProgress([])
      } finally {
        if (isMounted) {
          setProgressLoading(false)
        }
      }
    }

    void loadExerciseProgress()

    return () => {
      isMounted = false
    }
  }, [selectedExercise, period, refreshKey])

  // ==========================================
  // ОБНОВЛЕНИЕ ДАННЫХ
  // ==========================================

  function handleRefresh() {
    setRefreshing(true)
    setRefreshKey((value) => value + 1)
  }

  // ==========================================
  // ПОДГОТОВКА ДАННЫХ ДЛЯ ГРАФИКОВ
  // ==========================================

  const chartItems =
    period === 'all'
      ? frequency?.monthly ?? []
      : frequency?.weekly ?? []

  const chartTitle =
    period === 'all'
      ? 'По месяцам'
      : 'По неделям'

  const sortedSummary = [...progressSummary]
    .sort(
      (a, b) =>
        Math.abs(b.weight_change_kg) -
        Math.abs(a.weight_change_kg),
    )
    .slice(0, 8)

  // ==========================================
  // ОСНОВНЫЕ ПОКАЗАТЕЛИ
  // ==========================================

  const metrics = [
    {
      title: 'Тренировки',
      value: statistics
        ? formatNumber(statistics.completed_workouts)
        : '—',
      description: 'Всего завершено',
    },
    {
      title: 'Подходы',
      value: statistics
        ? formatNumber(statistics.completed_sets)
        : '—',
      description: 'Всего выполнено',
    },
    {
      title: 'Общий объём',
      value: statistics
        ? formatNumber(statistics.total_volume_kg)
        : '—',
      description: 'Килограммы × повторения',
    },
    {
      title: 'Время',
      value: statistics?.total_duration_formatted ?? '—',
      description: 'Часы : минуты : секунды',
    },
  ]

  // ==========================================
  // ИНТЕРФЕЙС
  // ==========================================

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={COLORS.purple}
            colors={[COLORS.purple]}
          />
        }
      >
        {/* ЗАГОЛОВОК */}

        <Text style={styles.tag}>
          COACH • ANALYTICS
        </Text>

        <Text style={styles.title}>
          Статистика
        </Text>

        <Text style={styles.subtitle}>
          Анализируй результаты и следи за своим прогрессом.
        </Text>

        {/* ПЕРИОД */}

        <View style={styles.periodRow}>
          <PeriodButton
            title="7 дней"
            active={period === '7'}
            onPress={() => setPeriod('7')}
          />

          <PeriodButton
            title="30 дней"
            active={period === '30'}
            onPress={() => setPeriod('30')}
          />

          <PeriodButton
            title="Всё время"
            active={period === 'all'}
            onPress={() => setPeriod('all')}
          />
        </View>

        {/* ОШИБКА ЗАГРУЗКИ */}

        {error && (
          <View style={styles.errorCard}>
            <Text style={styles.errorTitle}>
              Не удалось загрузить данные
            </Text>

            <Text style={styles.errorText}>
              {error}
            </Text>

            <Pressable
              style={styles.retryButton}
              onPress={handleRefresh}
            >
              <Text style={styles.retryText}>
                Попробовать снова
              </Text>
            </Pressable>
          </View>
        )}

        {/* ОСНОВНОЙ КОНТЕНТ */}

        {loading && !statistics ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator
              size="large"
              color={COLORS.purple}
            />

            <Text style={styles.loadingText}>
              Загружаем статистику...
            </Text>
          </View>
        ) : (
          <>
            {/* ОСНОВНЫЕ ПОКАЗАТЕЛИ */}

            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>
                Основные показатели
              </Text>

              {loading && (
                <ActivityIndicator
                  size="small"
                  color={COLORS.purple}
                />
              )}
            </View>

            <View style={styles.metricsGrid}>
              {metrics.map((metric) => (
                <StatCard
                  key={metric.title}
                  title={metric.title}
                  value={metric.value}
                  description={metric.description}
                />
              ))}
            </View>

            {/* АКТИВНОСТЬ */}

            <Text style={styles.sectionTitle}>
              Тренировочная активность
            </Text>

            <ActivityChart
              items={chartItems}
              title={chartTitle}
            />

            {/* ПРОГРЕСС УПРАЖНЕНИЙ */}

            <Text style={styles.sectionTitle}>
              Прогресс упражнений
            </Text>

            <Text style={styles.sectionSubtitle}>
              Выбери упражнение, чтобы посмотреть динамику
              рабочих весов.
            </Text>

            {exerciseStatistics.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyTitle}>
                  Пока нет упражнений
                </Text>

                <Text style={styles.emptyText}>
                  Завершённые тренировки с выполненными
                  подходами появятся здесь.
                </Text>
              </View>
            ) : (
              <>
                <ExerciseSelector
                  exercises={exerciseStatistics}
                  selectedExercise={selectedExercise}
                  onSelect={setSelectedExercise}
                />

                {progressLoading ? (
                  <View style={styles.progressLoading}>
                    <ActivityIndicator
                      size="small"
                      color={COLORS.purple}
                    />
                    <Text style={styles.loadingText}>
                      Загружаем прогресс...
                    </Text>
                  </View>
                ) : progressError ? (
                  <View style={styles.errorCard}>
                    <Text style={styles.errorText}>
                      {progressError}
                    </Text>
                  </View>
                ) : (
                  <ExerciseProgressChart
                    items={exerciseProgress}
                  />
                )}
              </>
            )}

            {/* СВОДКА ПРОГРЕССА */}

            <Text style={styles.sectionTitle}>
              Изменение рабочих весов
            </Text>

            <Text style={styles.sectionSubtitle}>
              Сравнение первого и последнего результата
              за выбранный период.
            </Text>

            <View style={styles.summaryCard}>
              {sortedSummary.length === 0 ? (
                <View style={styles.recordsEmpty}>
                  <Text style={styles.recordsEmptyTitle}>
                    Пока нет данных
                  </Text>

                  <Text style={styles.recordsEmptyText}>
                    Сводка появится после завершённых
                    тренировок.
                  </Text>
                </View>
              ) : (
                sortedSummary.map((item) => (
                  <ProgressSummaryRow
                    key={item.exercise_name}
                    item={item}
                  />
                ))
              )}
            </View>

            {/* МЫШЕЧНЫЕ ГРУППЫ */}

            <Text style={styles.sectionTitle}>
              Нагрузка на мышцы
            </Text>

            <Text style={styles.sectionSubtitle}>
              Посмотри, как распределяются выполненные
              подходы между мышечными группами.
            </Text>

            <MuscleGroupChart items={muscleGroups} />

            {/* ЛИЧНЫЕ РЕКОРДЫ */}

            <Text style={styles.sectionTitle}>
              Личные рекорды
            </Text>

            <View style={styles.recordsCard}>
              {records.length === 0 ? (
                <View style={styles.recordsEmpty}>
                  <Text style={styles.recordsEmptyTitle}>
                    Пока нет рекордов
                  </Text>

                  <Text style={styles.recordsEmptyText}>
                    Здесь появятся лучшие результаты
                    твоих упражнений.
                  </Text>
                </View>
              ) : (
                records.slice(0, 10).map((record, index) => (
                  <RecordRow
                    key={record.exercise_name}
                    record={record}
                    last={
                      index === Math.min(records.length, 10) - 1
                    }
                  />
                ))
              )}
            </View>

            {/* ИНФОРМАЦИОННЫЙ БЛОК */}

            <View style={styles.progressCard}>
              <Text style={styles.progressTitle}>
                Твой прогресс
              </Text>

              <Text style={styles.progressText}>
                Coach сохраняет результаты завершённых
                тренировок. Следи за рабочими весами,
                тренировочным объёмом и распределением
                нагрузки на мышцы.
              </Text>
            </View>
          </>
        )}

        {/* ПОДВАЛ */}

        <View style={styles.footer}>
          <Text style={styles.footerText}>
            COACH • PERSONAL FITNESS
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  )
}

// ============================================
// СТИЛИ
// ============================================

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },

  content: {
    padding: 20,
    paddingBottom: 35,
  },

  tag: {
    color: COLORS.purple,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.5,
    marginTop: 12,
  },

  title: {
    color: COLORS.text,
    fontSize: 32,
    fontWeight: '900',
    marginTop: 10,
  },

  subtitle: {
    color: COLORS.secondary,
    fontSize: 13,
    lineHeight: 20,
    marginTop: 8,
  },

  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },

  sectionTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '800',
    marginTop: 29,
    marginBottom: 14,
  },

  sectionSubtitle: {
    color: COLORS.secondary,
    fontSize: 11,
    lineHeight: 17,
    marginTop: -7,
    marginBottom: 13,
  },

  // ПЕРИОД

  periodRow: {
    flexDirection: 'row',
    backgroundColor: COLORS.card,
    padding: 5,
    borderRadius: 13,
    marginTop: 25,
    borderWidth: 1,
    borderColor: COLORS.border,
  },

  periodItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 11,
    borderRadius: 9,
  },

  periodActive: {
    backgroundColor: '#302343',
  },

  periodText: {
    color: COLORS.secondary,
    fontSize: 11,
    fontWeight: '600',
  },

  periodActiveText: {
    color: COLORS.purple,
    fontWeight: '800',
  },

  // ОСНОВНЫЕ ПОКАЗАТЕЛИ

  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },

  statCard: {
    width: '48%',
    flexGrow: 1,
    backgroundColor: COLORS.card,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 15,
    minHeight: 116,
  },

  statTitle: {
    color: COLORS.secondary,
    fontSize: 11,
    fontWeight: '600',
  },

  statValue: {
    color: COLORS.purple,
    fontSize: 25,
    fontWeight: '900',
    marginTop: 12,
  },

  statDescription: {
    color: COLORS.secondary,
    fontSize: 9,
    marginTop: 4,
  },

  // ОБЩИЕ ГРАФИКИ

  chartCard: {
    backgroundColor: COLORS.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 17,
  },

  chartTitle: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '800',
  },

  chart: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    height: 155,
    marginTop: 14,
    gap: 8,
  },

  chartColumn: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },

  chartValue: {
    color: COLORS.text,
    fontSize: 10,
    fontWeight: '700',
    marginBottom: 5,
  },

  chartBarArea: {
    width: '100%',
    height: 110,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },

  chartBar: {
    width: '65%',
    maxWidth: 30,
    minHeight: 7,
    borderRadius: 7,
    backgroundColor: COLORS.purple,
  },

  chartLabel: {
    color: COLORS.secondary,
    fontSize: 9,
    marginTop: 7,
  },

  chartHint: {
    color: COLORS.secondary,
    fontSize: 10,
    marginTop: 12,
  },

  chartEmpty: {
    minHeight: 140,
    alignItems: 'center',
    justifyContent: 'center',
  },

  chartEmptyTitle: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '700',
  },

  chartEmptyText: {
    color: COLORS.secondary,
    fontSize: 11,
    marginTop: 7,
    textAlign: 'center',
    lineHeight: 17,
  },

  // ВЫБОР УПРАЖНЕНИЯ

  exerciseSelector: {
    gap: 8,
    paddingBottom: 13,
  },

  exerciseChip: {
    maxWidth: 190,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.card,
  },

  exerciseChipActive: {
    backgroundColor: '#302343',
    borderColor: COLORS.purple,
  },

  exerciseChipText: {
    color: COLORS.secondary,
    fontSize: 11,
    fontWeight: '600',
  },

  exerciseChipTextActive: {
    color: COLORS.purple,
    fontWeight: '800',
  },

  // ГРАФИК ПРОГРЕССА

  progressChartHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },

  progressChange: {
    fontSize: 13,
    fontWeight: '900',
  },

  positiveText: {
    color: COLORS.green,
  },

  negativeText: {
    color: COLORS.red,
  },

  progressChart: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    height: 165,
    marginTop: 17,
    gap: 7,
  },

  progressColumn: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },

  progressBarValue: {
    color: COLORS.text,
    fontSize: 9,
    fontWeight: '700',
    marginBottom: 5,
  },

  progressBarArea: {
    width: '100%',
    height: 115,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },

  progressBar: {
    width: '70%',
    maxWidth: 34,
    minHeight: 7,
    borderRadius: 7,
    backgroundColor: COLORS.purple,
  },

  progressDate: {
    color: COLORS.secondary,
    fontSize: 9,
    marginTop: 7,
  },

  progressStatsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 20,
    paddingTop: 15,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },

  progressStatsLabel: {
    color: COLORS.secondary,
    fontSize: 9,
  },

  progressStatsValue: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: '800',
    marginTop: 5,
  },

  progressLoading: {
    minHeight: 130,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // СВОДКА ПРОГРЕССА

  summaryCard: {
    backgroundColor: COLORS.card,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 15,
  },

  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },

  summaryInfo: {
    flex: 1,
  },

  summaryName: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '700',
  },

  summaryDescription: {
    color: COLORS.secondary,
    fontSize: 10,
    marginTop: 5,
  },

  summaryChange: {
    fontSize: 11,
    fontWeight: '800',
  },

  // МЫШЕЧНЫЕ ГРУППЫ

  muscleRow: {
    marginTop: 19,
  },

  muscleHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },

  muscleName: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '700',
  },

  muscleCount: {
    color: COLORS.purple,
    fontSize: 11,
    fontWeight: '800',
  },

  muscleBarBackground: {
    height: 8,
    backgroundColor: '#292433',
    borderRadius: 8,
    overflow: 'hidden',
    marginTop: 9,
  },

  muscleBar: {
    height: '100%',
    backgroundColor: COLORS.purple,
    borderRadius: 8,
  },

  muscleDetails: {
    color: COLORS.secondary,
    fontSize: 9,
    marginTop: 6,
  },

  // РЕКОРДЫ

  recordsCard: {
    backgroundColor: COLORS.card,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 16,
  },

  recordRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 15,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },

  recordLast: {
    borderBottomWidth: 0,
  },

  recordLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    flex: 1,
  },

  recordIcon: {
    width: 35,
    height: 35,
    borderRadius: 11,
    backgroundColor: '#292039',
    alignItems: 'center',
    justifyContent: 'center',
  },

  recordIconText: {
    color: COLORS.purple,
    fontSize: 11,
    fontWeight: '900',
  },

  recordInfo: {
    flex: 1,
  },

  recordName: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '700',
  },

  recordDate: {
    color: COLORS.secondary,
    fontSize: 9,
    marginTop: 5,
  },

  recordRight: {
    alignItems: 'flex-end',
    marginLeft: 8,
  },

  recordValue: {
    color: COLORS.purple,
    fontSize: 14,
    fontWeight: '800',
  },

  recordReps: {
    color: COLORS.secondary,
    fontSize: 9,
    marginTop: 4,
  },

  recordExtra: {
    color: COLORS.green,
    fontSize: 9,
    marginTop: 4,
  },

  recordsEmpty: {
    alignItems: 'center',
    paddingVertical: 28,
  },

  recordsEmptyTitle: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '700',
  },

  recordsEmptyText: {
    color: COLORS.secondary,
    fontSize: 10,
    marginTop: 7,
    textAlign: 'center',
    lineHeight: 16,
  },

  // ПОДСКАЗКА О ПРОГРЕССЕ

  progressCard: {
    backgroundColor: '#191425',
    borderWidth: 1,
    borderColor: '#35264B',
    borderRadius: 18,
    padding: 19,
    marginTop: 22,
  },

  progressTitle: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '800',
  },

  progressText: {
    color: COLORS.secondary,
    fontSize: 11,
    lineHeight: 19,
    marginTop: 9,
  },

  // ПУСТЫЕ СОСТОЯНИЯ

  emptyCard: {
    backgroundColor: COLORS.card,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 22,
    alignItems: 'center',
  },

  emptyTitle: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '800',
  },

  emptyText: {
    color: COLORS.secondary,
    fontSize: 11,
    textAlign: 'center',
    lineHeight: 17,
    marginTop: 8,
  },

  // ЗАГРУЗКА И ОШИБКИ

  loadingContainer: {
    minHeight: 250,
    alignItems: 'center',
    justifyContent: 'center',
  },

  loadingText: {
    color: COLORS.secondary,
    fontSize: 12,
    marginTop: 13,
  },

  errorCard: {
    backgroundColor: '#241719',
    borderWidth: 1,
    borderColor: '#63333A',
    borderRadius: 15,
    padding: 16,
    marginTop: 20,
  },

  errorTitle: {
    color: COLORS.red,
    fontSize: 13,
    fontWeight: '800',
  },

  errorText: {
    color: COLORS.text,
    fontSize: 11,
    lineHeight: 17,
    marginTop: 8,
  },

  retryButton: {
    alignSelf: 'flex-start',
    backgroundColor: '#382333',
    borderRadius: 9,
    paddingVertical: 9,
    paddingHorizontal: 13,
    marginTop: 13,
  },

  retryText: {
    color: COLORS.purple,
    fontSize: 11,
    fontWeight: '800',
  },

  // ПОДВАЛ

  footer: {
    alignItems: 'center',
    marginTop: 30,
  },

  footerText: {
    color: '#514B60',
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1.5,
  },
})
