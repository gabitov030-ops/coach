// Мотивация: серия тренировочных недель и достижения.

import { api } from '@/lib/api-client'
import type { WeeklyGoal } from '@/lib/weekly-goal'

export type MotivationWeekDay = {
  date: string
  workouts: number
  is_today: boolean
}

export type AchievementMetric =
  | 'workouts'
  | 'streak'
  | 'volume'
  | 'sets'
  | 'nutrition'

export type Achievement = {
  id: string
  title: string
  description: string
  metric: AchievementMetric
  target: number
  unit: string
  progress: number
  current: number
  unlocked: boolean
  unlocked_at: string | null
}

export type MotivationWeek = {
  start: string
  days: MotivationWeekDay[]
}

export type MotivationOverview = {
  current_streak_weeks: number
  longest_streak_weeks: number
  this_week_workouts: number
  weekly_goal: WeeklyGoal
  total_workouts: number
  total_volume_kg: number
  total_sets: number
  total_duration_seconds: number
  nutrition_days: number
  last_workout_date: string | null
  week: MotivationWeek
  achievements: Achievement[]
}

export function getMotivation(): Promise<MotivationOverview> {
  return api.get<MotivationOverview>('/training/motivation')
}
