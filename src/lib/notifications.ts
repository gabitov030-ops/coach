// Чистые помощники для push-уведомлений.
// Здесь нет нативных модулей, поэтому файл легко тестировать в vitest.

export type NotificationSettings = {
  workouts_enabled: boolean
  water_enabled: boolean
  meals_enabled: boolean
  workout_reminder_hour: number
  water_start_hour: number
  water_end_hour: number
  water_interval_hours: number
  breakfast_hour: number
  lunch_hour: number
  dinner_hour: number
  timezone: string
  devices_count: number
}

export type NotificationSettingsUpdate = Partial<
  Pick<
    NotificationSettings,
    | 'workouts_enabled'
    | 'water_enabled'
    | 'meals_enabled'
    | 'workout_reminder_hour'
    | 'water_start_hour'
    | 'water_end_hour'
    | 'water_interval_hours'
    | 'breakfast_hour'
    | 'lunch_hour'
    | 'dinner_hour'
  >
>

export type NotificationRoute = '/nutrition' | '/calendar' | '/profile'

/** Час в формате 09:00. */
export function formatHour(hour: number): string {
  const safe = ((Math.trunc(hour) % 24) + 24) % 24

  return `${String(safe).padStart(2, '0')}:00`
}

/** Есть ли хотя бы один включённый тип напоминаний. */
export function isAnyNotificationEnabled(
  settings: Pick<
    NotificationSettings,
    'workouts_enabled' | 'water_enabled' | 'meals_enabled'
  >,
): boolean {
  return (
    settings.workouts_enabled ||
    settings.water_enabled ||
    settings.meals_enabled
  )
}

/** Интервал напоминаний о воде: «каждые 2 часа», «каждый час». */
export function formatWaterInterval(hours: number): string {
  const value = Math.max(1, Math.trunc(hours))

  if (value === 1) {
    return 'каждый час'
  }

  const mod10 = value % 10
  const mod100 = value % 100

  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return `каждые ${value} часа`
  }

  return `каждые ${value} часов`
}

/** Расписание воды для подписи в настройках. */
export function formatWaterSchedule(
  settings: Pick<
    NotificationSettings,
    'water_start_hour' | 'water_end_hour' | 'water_interval_hours'
  >,
): string {
  return (
    `${formatWaterInterval(settings.water_interval_hours)} ` +
    `с ${formatHour(settings.water_start_hour)} ` +
    `до ${formatHour(settings.water_end_hour)}`
  )
}

/** Расписание напоминаний о тренировках. */
export function formatWorkoutSchedule(
  settings: Pick<NotificationSettings, 'workout_reminder_hour'>,
): string {
  return (
    'В день запланированной тренировки в ' +
    formatHour(settings.workout_reminder_hour)
  )
}

/** Расписание приёмов пищи. */
export function formatMealSchedule(
  settings: Pick<
    NotificationSettings,
    'breakfast_hour' | 'lunch_hour' | 'dinner_hour'
  >,
): string {
  return (
    `Завтрак в ${formatHour(settings.breakfast_hour)} · ` +
    `обед в ${formatHour(settings.lunch_hour)} · ` +
    `ужин в ${formatHour(settings.dinner_hour)}`
  )
}

/** Куда перейти по нажатию на push-уведомление. */
export function getNotificationRoute(data: unknown): NotificationRoute | null {
  if (!data || typeof data !== 'object') {
    return null
  }

  const screen = (data as { screen?: unknown }).screen

  if (screen === 'nutrition') {
    return '/nutrition'
  }

  if (screen === 'calendar') {
    return '/calendar'
  }

  if (screen === 'profile') {
    return '/profile'
  }

  return null
}
