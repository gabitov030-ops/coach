// Статистика тренировок.

import { api } from '@/lib/api-client'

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
}

export type WorkoutFrequencyItem = {
  period: string
  workouts_count: number
}

export type WorkoutFrequency = {
  weekly: WorkoutFrequencyItem[]
  monthly: WorkoutFrequencyItem[]
}

export type ExerciseStatisticsItem = {
  exercise_name: string
  workouts_count: number
  completed_sets: number
  max_weight_kg: number
  total_volume_kg: number
}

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

export type MuscleGroupStatisticsItem = {
  muscle_group: string
  label: string
  completed_sets: number
  workouts_count: number
  exercises_count: number
  total_volume_kg: number
}

export type MuscleGroupRecoveryItem = {
  muscle_group: string
  label: string
  last_workout_at: string | null
  days_since_last_workout: number | null
  completed_sets_last_7_days: number
  workouts_last_7_days: number
}

function createDateQuery(dateFrom?: string, dateTo?: string): string {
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

export function getStatistics(
  dateFrom?: string,
  dateTo?: string,
): Promise<WorkoutStatistics> {
  return api.get<WorkoutStatistics>(
    `/training/statistics${createDateQuery(dateFrom, dateTo)}`,
  )
}

export function getPersonalRecords(
  dateFrom?: string,
  dateTo?: string,
): Promise<PersonalRecord[]> {
  return api.get<PersonalRecord[]>(
    `/training/statistics/records${createDateQuery(dateFrom, dateTo)}`,
  )
}

export function getWorkoutFrequency(
  dateFrom?: string,
  dateTo?: string,
): Promise<WorkoutFrequency> {
  return api.get<WorkoutFrequency>(
    `/training/statistics/frequency${createDateQuery(dateFrom, dateTo)}`,
  )
}

export function getExerciseStatistics(
  dateFrom?: string,
  dateTo?: string,
): Promise<ExerciseStatisticsItem[]> {
  return api.get<ExerciseStatisticsItem[]>(
    `/training/statistics/exercises${createDateQuery(dateFrom, dateTo)}`,
  )
}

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

  return api.get<ExerciseProgressItem[]>(
    `/training/statistics/progress?${params.toString()}`,
  )
}

export function getProgressSummary(
  dateFrom?: string,
  dateTo?: string,
): Promise<ProgressSummaryItem[]> {
  return api.get<ProgressSummaryItem[]>(
    `/training/statistics/progress/summary${createDateQuery(dateFrom, dateTo)}`,
  )
}

export function getMuscleGroupStatistics(
  dateFrom?: string,
  dateTo?: string,
): Promise<MuscleGroupStatisticsItem[]> {
  return api.get<MuscleGroupStatisticsItem[]>(
    `/training/statistics/muscle-groups${createDateQuery(dateFrom, dateTo)}`,
  )
}

export function getMuscleGroupRecovery(): Promise<MuscleGroupRecoveryItem[]> {
  return api.get<MuscleGroupRecoveryItem[]>(
    '/training/statistics/recovery',
  )
}
