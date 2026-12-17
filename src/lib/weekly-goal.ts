// Недельная цель по тренировкам: типы, подписи и прогресс.
// Чистые функции без React Native — покрыты юнит-тестами.

import { pluralize } from './format'

export type WeeklyGoal = {
  target: number
  completed: number
  remaining: number
  progress: number
  is_reached: boolean
  days_left: number
}

export const WEEKLY_GOAL_OPTIONS = [1, 2, 3, 4, 5, 6, 7] as const
export const DEFAULT_WEEKLY_GOAL = 3

// "2 из 3 тренировок".
export function formatWeeklyGoalProgress(goal: WeeklyGoal): string {
  return `${goal.completed} из ${goal.target} ${pluralize(goal.target, [
    'тренировки',
    'тренировок',
    'тренировок',
  ])}`
}

// "3 тренировки в неделю".
export function formatWeeklyGoalTarget(target: number): string {
  return `${target} ${pluralize(target, [
    'тренировка',
    'тренировки',
    'тренировок',
  ])} в неделю`
}

// 1 → "сегодня последний день", 3 → "3 дня до конца недели".
export function formatDaysLeft(daysLeft: number): string {
  if (daysLeft <= 1) {
    return 'сегодня последний день'
  }

  return `${daysLeft} ${pluralize(daysLeft, [
    'день',
    'дня',
    'дней',
  ])} до конца недели`
}

// Подсказка под прогрессом недельной цели.
export function describeWeeklyGoal(goal: WeeklyGoal): string {
  if (goal.is_reached) {
    return 'Цель недели выполнена — отличная работа!'
  }

  const remaining = `Осталось ${goal.remaining} ${pluralize(
    goal.remaining,
    ['тренировка', 'тренировки', 'тренировок'],
  )}`

  return `${remaining} · ${formatDaysLeft(goal.days_left)}`
}

// Доля выполнения цели от 0 до 1.
export function getWeeklyGoalRatio(goal: WeeklyGoal): number {
  if (goal.target <= 0) {
    return 0
  }

  return Math.max(0, Math.min(1, goal.completed / goal.target))
}
