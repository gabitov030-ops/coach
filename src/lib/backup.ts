// Экспорт и бэкап Coach: типы, режимы импорта и расшифровка итогов.

export type BackupDataset = 'workouts' | 'measurements'

export type ImportMode = 'merge' | 'replace'

// Счётчики добавленных записей из ответа POST /users/import.
export type BackupCounts = {
  profile: number
  avatar: number
  exercises: number
  workout_programs: number
  workout_days: number
  workout_exercises: number
  workout_sessions: number
  workout_session_exercises: number
  workout_sets: number
  calendar_events: number
  measurements: number
  nutrition_foods: number
  nutrition_targets: number
  nutrition_entries: number
  progress_photos: number
}

// Что импорт пропустил из-за конфликтов с текущими данными.
export type BackupSkipped = {
  avatar: number
  workout_sessions: number
  calendar_events: number
  measurements: number
  nutrition_targets: number
}

export type ImportBackupResult = {
  message: string
  mode: ImportMode
  counts: BackupCounts
  skipped: BackupSkipped
}

// Ограничение backend на размер ZIP-архива — 256 МБ.
export const MAX_BACKUP_SIZE = 256 * 1024 * 1024

export const IMPORT_MODES: {
  value: ImportMode
  label: string
  description: string
}[] = [
  {
    value: 'merge',
    label: 'Добавить',
    description:
      'Новые программы, тренировки, замеры и фото добавятся к текущим данным. Совпадающие даты замеров и существующий аватар останутся прежними.',
  },
  {
    value: 'replace',
    label: 'Заменить',
    description:
      'Все текущие программы, тренировки, замеры, питание, календарь и фото будут удалены и заменены данными из бэкапа. Логин и пароль сохранятся.',
  },
]

const ADDED_FIELDS: {
  key: keyof BackupCounts
  label: string
}[] = [
  { key: 'profile', label: 'Профиль' },
  { key: 'avatar', label: 'Фото профиля' },
  { key: 'exercises', label: 'Упражнения' },
  { key: 'workout_programs', label: 'Программы тренировок' },
  { key: 'workout_days', label: 'Тренировочные дни' },
  { key: 'workout_exercises', label: 'Упражнения в программах' },
  { key: 'workout_sessions', label: 'Тренировки' },
  { key: 'workout_session_exercises', label: 'Упражнения в тренировках' },
  { key: 'workout_sets', label: 'Подходы' },
  { key: 'calendar_events', label: 'Запланированные тренировки' },
  { key: 'measurements', label: 'Замеры тела' },
  { key: 'nutrition_foods', label: 'Продукты питания' },
  { key: 'nutrition_targets', label: 'Цели по КБЖУ' },
  { key: 'nutrition_entries', label: 'Записи дневника питания' },
  { key: 'progress_photos', label: 'Фото прогресса' },
]

const SKIPPED_FIELDS: {
  key: keyof BackupSkipped
  label: string
}[] = [
  { key: 'avatar', label: 'Фото профиля — уже было загружено' },
  { key: 'measurements', label: 'Замеры — дата уже есть в дневнике' },
  { key: 'workout_sessions', label: 'Тренировки — конфликт или активная уже идёт' },
  { key: 'calendar_events', label: 'Календарь — программа не найдена в бэкапе' },
  { key: 'nutrition_targets', label: 'Цели по КБЖУ — уже были заданы' },
]

export type ImportSummaryLine = {
  key: string
  label: string
  count: number
}

// Превращаем ответ импорта в понятные строки для экрана результата.
export function getImportSummary(result: ImportBackupResult): {
  added: ImportSummaryLine[]
  skipped: ImportSummaryLine[]
} {
  const added = ADDED_FIELDS.filter(
    (field) => (result.counts[field.key] ?? 0) > 0,
  ).map((field) => ({
    key: field.key,
    label: field.label,
    count: result.counts[field.key],
  }))

  const skipped = SKIPPED_FIELDS.filter(
    (field) => (result.skipped[field.key] ?? 0) > 0,
  ).map((field) => ({
    key: field.key,
    label: field.label,
    count: result.skipped[field.key],
  }))

  return { added, skipped }
}

// Размер файла для подписи в списке выбранного архива.
export function formatFileSize(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) {
    return ''
  }

  const units = ['Б', 'КБ', 'МБ', 'ГБ']
  let value = bytes
  let unitIndex = 0

  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024
    unitIndex += 1
  }

  const rounded =
    unitIndex === 0 ? Math.round(value) : Math.round(value * 10) / 10

  return `${rounded} ${units[unitIndex]}`
}

// Проверяем выбранный файл до отправки, чтобы сразу подсказать про формат.
export function validateBackupFile(file: {
  name?: string | null
  size?: number | null
}): string | null {
  const name = (file.name ?? '').trim().toLowerCase()

  if (!name.endsWith('.zip')) {
    return 'Выбери ZIP-архив, созданный в Coach: «Скачать бэкап».'
  }

  if (file.size != null && file.size > MAX_BACKUP_SIZE) {
    return 'Архив больше 256 МБ — сервер не сможет его принять.'
  }

  return null
}
