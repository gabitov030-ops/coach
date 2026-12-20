// Шаблоны программ: подписи уровней, сводка и расчёт времени занятия.
// Чистые функции без React Native — покрыты юнит-тестами.

import { pluralize } from './format'
import type {
  ProgramTemplate,
  ProgramTemplateLevel,
} from '@/services/workouts'

export const TEMPLATE_LEVEL_LABELS: Record<ProgramTemplateLevel, string> = {
  beginner: 'Новичкам',
  intermediate: 'Средний уровень',
  advanced: 'Продвинутым',
}

export const TEMPLATE_LEVEL_TONES: Record<
  ProgramTemplateLevel,
  'success' | 'accent' | 'warning'
> = {
  beginner: 'success',
  intermediate: 'accent',
  advanced: 'warning',
}

export type TemplateLevelFilter = 'all' | ProgramTemplateLevel

// Варианты фильтра каталога по уровню подготовки.
export const TEMPLATE_LEVEL_FILTERS: {
  value: TemplateLevelFilter
  label: string
}[] = [
  { value: 'all', label: 'Все' },
  { value: 'beginner', label: 'Новичкам' },
  { value: 'intermediate', label: 'Средний' },
  { value: 'advanced', label: 'Продвинутым' },
]

// Оставляет шаблоны выбранного уровня; «Все» возвращает каталог целиком.
export function filterTemplatesByLevel(
  templates: ProgramTemplate[],
  level: TemplateLevelFilter,
): ProgramTemplate[] {
  if (level === 'all') {
    return templates
  }

  return templates.filter((template) => template.level === level)
}

// «Новичкам» / «Средний уровень».
export function formatTemplateLevel(level: ProgramTemplateLevel): string {
  return TEMPLATE_LEVEL_LABELS[level] ?? 'Любой уровень'
}

// Суммарное число упражнений в шаблоне.
export function countTemplateExercises(template: ProgramTemplate): number {
  return template.days.reduce((total, day) => total + day.exercises.length, 0)
}

// «3 дня в неделю · 18 упражнений».
export function formatTemplateSummary(template: ProgramTemplate): string {
  const exercises = countTemplateExercises(template)
  const days = template.days_per_week

  return `${days} ${pluralize(days, ['день', 'дня', 'дней'])} в неделю · ${exercises} ${pluralize(
    exercises,
    ['упражнение', 'упражнения', 'упражнений'],
  )}`
}

// Оценка длительности одной тренировки по подходам и отдыху.
// Работа в подходе ≈ 45 секунд, отдых — из шаблона.
export function estimateTemplateMinutes(template: ProgramTemplate): number {
  if (template.days.length === 0) {
    return 0
  }

  const perDay = template.days.reduce((sum, day) => {
    const seconds = day.exercises.reduce(
      (daySum, exercise) =>
        daySum + exercise.sets * (45 + exercise.rest_seconds),
      0,
    )

    // +5 минут на разминку и переходы между упражнениями.
    return sum + seconds + 300
  }, 0)

  const minutes = perDay / template.days.length / 60
  return Math.max(10, Math.round(minutes / 5) * 5)
}

// «≈ 45 мин на тренировку».
export function formatTemplateDuration(template: ProgramTemplate): string {
  return `≈ ${estimateTemplateMinutes(template)} мин на тренировку`
}

// Короткая строка упражнения для превью: «4×6-8 · отдых 2 мин».
export function formatTemplateExercisePlan(
  sets: number,
  reps: string,
  restSeconds: number,
): string {
  const rest =
    restSeconds >= 60 && restSeconds % 60 === 0
      ? `${restSeconds / 60} мин`
      : `${restSeconds} сек`

  return `${sets}×${reps} · отдых ${rest}`
}
