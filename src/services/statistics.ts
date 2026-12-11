
import { API_BASE_URL } from '../config/api'
import { getAccessToken } from './auth'

// ============================================
// ОБЩАЯ СТАТИСТИКА
// ============================================

export type WorkoutStatistics = {
  completed_workouts: number
  total_duration_seconds: number
  total_duration_formatted: string
  completed_sets: number
  total_volume_kg: number

  previous_period?: {
    completed_workouts: number
    completed_sets: number
    total_volume_kg: number
    total_duration_seconds: number
  } | null
}

export type RecordHistoryItem = {
  record_type: string
  weight_kg: number
  reps: number
  record_date: string
  session_id: number
}

export type PersonalRecord = {
  exercise_name: string
  record_weight_kg: number
  record_reps: number
  record_date: string
  max_reps?: number
  max_reps_weight_kg?: number
  max_reps_date?: string
  record_history?: RecordHistoryItem[]
  history?: any[]
}

export type WorkoutFrequencyItem = {
  period: string
  workouts_count: number
}

export type WorkoutFrequency = {
  weekly: WorkoutFrequencyItem[]
  monthly: WorkoutFrequencyItem[]
}

// ============================================
// СТАТИСТИКА УПРАЖНЕНИЙ
// ============================================

export type ExerciseStatisticsItem = {
  exercise_name: string
  workouts_count: number
  completed_sets: number
  max_weight_kg: number
  total_volume_kg: number
}

// ============================================
// ДИНАМИКА ПРОГРЕССА
// ============================================

export type ExerciseProgressItem = {
  session_id: number
  workout_date: string
  exercise_name: string
  completed_sets: number
  max_weight_kg: number
  max_reps: number
  best_set_reps: number
  max_reps_weight_kg: number
  total_volume_kg: number
  weight_change_kg: number | null
  reps_change: number | null
  volume_change_kg: number | null
}

export type ProgressSummaryItem = {
  exercise_name: string
  first_max_weight_kg: number
  latest_max_weight_kg: number
  weight_change_kg: number
  workouts_count: number
}

// ============================================
// МЫШЕЧНЫЕ ГРУППЫ
// ============================================

export type MuscleGroupStatisticsItem = {
  muscle_group: string
  label: string
  completed_sets: number
  workouts_count: number
  exercises_count: number
  total_volume_kg: number
}

// Данные для оценки восстановления.
export type MuscleGroupRecoveryItem = {
  muscle_group: string
  label: string
  last_workout_at: string | null
  days_since_last_workout: number | null
  completed_sets_last_7_days: number
  workouts_last_7_days: number
}

// ============================================
// ОБЩИЕ ФУНКЦИИ ЗАПРОСОВ
// ============================================

function createDateQuery(
  dateFrom?: string,
  dateTo?: string,
): string {
  const params = new URLSearchParams()

  if (dateFrom) {
    params.append('date_from', dateFrom)
  }

  if (dateTo) {
    params.append('date_to', dateTo)
  }

  const query = params.toString()

  return query ? `?${query}` : ''
}

async function statisticsRequest<T>(
  path: string,
): Promise<T> {
  const token = await getAccessToken()

  if (!token) {
    throw new Error('Необходимо авторизоваться')
  }

  const response = await fetch(
    `${API_BASE_URL}${path}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
    },
  )

  if (!response.ok) {
    let message = `Ошибка сервера: ${response.status}`

    try {
      const errorData = await response.json()

      if (typeof errorData.detail === 'string') {
        message = errorData.detail
      }
    } catch {
      // Используем стандартное сообщение.
    }

    throw new Error(message)
  }

  return response.json() as Promise<T>
}

// ============================================
// 1. ОБЩАЯ СТАТИСТИКА
// ============================================

export function getStatistics(
  dateFrom?: string,
  dateTo?: string,
): Promise<WorkoutStatistics> {
  const query = createDateQuery(dateFrom, dateTo)

  return statisticsRequest<WorkoutStatistics>(
    `/training/statistics${query}`,
  )
}

// ============================================
// 2. ЛИЧНЫЕ РЕКОРДЫ
// ============================================

export function getPersonalRecords(
  dateFrom?: string,
  dateTo?: string,
): Promise<PersonalRecord[]> {
  const query = createDateQuery(dateFrom, dateTo)

  return statisticsRequest<PersonalRecord[]>(
    `/training/statistics/records${query}`,
  )
}

// ============================================
// 3. ЧАСТОТА ТРЕНИРОВОК
// ============================================

export function getWorkoutFrequency(
  dateFrom?: string,
  dateTo?: string,
): Promise<WorkoutFrequency> {
  const query = createDateQuery(dateFrom, dateTo)

  return statisticsRequest<WorkoutFrequency>(
    `/training/statistics/frequency${query}`,
  )
}

// ============================================
// 4. СТАТИСТИКА ОТДЕЛЬНЫХ УПРАЖНЕНИЙ
// ============================================

export function getExerciseStatistics(
  dateFrom?: string,
  dateTo?: string,
): Promise<ExerciseStatisticsItem[]> {
  const query = createDateQuery(dateFrom, dateTo)

  return statisticsRequest<ExerciseStatisticsItem[]>(
    `/training/statistics/exercises${query}`,
  )
}

// ============================================
// 5. ДИНАМИКА ПРОГРЕССА УПРАЖНЕНИЯ
// ============================================

export function getExerciseProgress(
  exerciseName: string,
  dateFrom?: string,
  dateTo?: string,
): Promise<ExerciseProgressItem[]> {
  const params = new URLSearchParams()

  params.append('exercise_name', exerciseName)

  if (dateFrom) {
    params.append('date_from', dateFrom)
  }

  if (dateTo) {
    params.append('date_to', dateTo)
  }

  return statisticsRequest<ExerciseProgressItem[]>(
    `/training/statistics/progress?${params.toString()}`,
  )
}

// ============================================
// 6. СВОДКА ПРОГРЕССА ПО УПРАЖНЕНИЯМ
// ============================================

export function getProgressSummary(
  dateFrom?: string,
  dateTo?: string,
): Promise<ProgressSummaryItem[]> {
  const query = createDateQuery(dateFrom, dateTo)

  return statisticsRequest<ProgressSummaryItem[]>(
    `/training/statistics/progress/summary${query}`,
  )
}

// ============================================
// 7. НАГРУЗКА НА МЫШЕЧНЫЕ ГРУППЫ
// ============================================

export function getMuscleGroupStatistics(
  dateFrom?: string,
  dateTo?: string,
): Promise<MuscleGroupStatisticsItem[]> {
  const query = createDateQuery(dateFrom, dateTo)

  return statisticsRequest<MuscleGroupStatisticsItem[]>(
    `/training/statistics/muscle-groups${query}`,
  )
}

// ============================================
// 8. ВОССТАНОВЛЕНИЕ МЫШЕЧНЫХ ГРУПП
// ============================================

export function getMuscleGroupRecovery():
  Promise<MuscleGroupRecoveryItem[]> {
  return statisticsRequest<MuscleGroupRecoveryItem[]>(
    '/training/statistics/recovery',
  )
}
