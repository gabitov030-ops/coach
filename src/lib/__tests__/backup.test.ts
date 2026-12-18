// Тесты чистых функций экспорта и импорта бэкапа.

import { describe, expect, it } from 'vitest'

import {
  formatFileSize,
  getImportSummary,
  MAX_BACKUP_SIZE,
  validateBackupFile,
  type BackupCounts,
  type BackupSkipped,
  type ImportBackupResult,
} from '../backup'

function makeResult(
  counts: Partial<BackupCounts> = {},
  skipped: Partial<BackupSkipped> = {},
): ImportBackupResult {
  const emptyCounts: BackupCounts = {
    profile: 0,
    avatar: 0,
    exercises: 0,
    workout_programs: 0,
    workout_days: 0,
    workout_exercises: 0,
    workout_sessions: 0,
    workout_session_exercises: 0,
    workout_sets: 0,
    calendar_events: 0,
    measurements: 0,
    nutrition_foods: 0,
    nutrition_targets: 0,
    nutrition_entries: 0,
    progress_photos: 0,
  }

  const emptySkipped: BackupSkipped = {
    avatar: 0,
    workout_sessions: 0,
    calendar_events: 0,
    measurements: 0,
    nutrition_targets: 0,
  }

  return {
    message: 'Готово',
    mode: 'merge',
    counts: { ...emptyCounts, ...counts },
    skipped: { ...emptySkipped, ...skipped },
  }
}

describe('итоги импорта бэкапа', () => {
  it('показывает только добавленные и пропущенные записи', () => {
    const summary = getImportSummary(
      makeResult(
        {
          workout_programs: 2,
          workout_sessions: 3,
          measurements: 5,
          progress_photos: 1,
        },
        { measurements: 2, avatar: 1 },
      ),
    )

    expect(summary.added.map((line) => line.key)).toEqual([
      'workout_programs',
      'workout_sessions',
      'measurements',
      'progress_photos',
    ])
    expect(summary.added.find((line) => line.key === 'measurements')).toEqual({
      key: 'measurements',
      label: 'Замеры тела',
      count: 5,
    })

    expect(summary.skipped.map((line) => line.key)).toEqual([
      'avatar',
      'measurements',
    ])
    expect(summary.skipped.find((line) => line.key === 'avatar')?.count).toBe(
      1,
    )
  })

  it('возвращает пустые списки, если переносить нечего', () => {
    const summary = getImportSummary(makeResult())

    expect(summary.added).toEqual([])
    expect(summary.skipped).toEqual([])
  })
})

describe('выбор ZIP-архива', () => {
  it('принимает ZIP в пределах лимита', () => {
    expect(validateBackupFile({ name: 'coach-backup.zip', size: 1024 })).toBeNull()
    expect(
      validateBackupFile({ name: '  COACH.ZIP ', size: MAX_BACKUP_SIZE }),
    ).toBeNull()
  })

  it('отклоняет не ZIP и слишком большой архив', () => {
    expect(validateBackupFile({ name: 'photo.png', size: 100 })).toContain(
      'ZIP',
    )
    expect(validateBackupFile({ name: 'backup.zip', size: MAX_BACKUP_SIZE + 1 }))
      .toContain('256')
    expect(validateBackupFile({ name: 'backup.zip' })).toBeNull()
  })
})

describe('размер файла', () => {
  it('форматирует байты, килобайты и мегабайты', () => {
    expect(formatFileSize(0)).toBe('')
    expect(formatFileSize(undefined)).toBe('')
    expect(formatFileSize(512)).toBe('512 Б')
    expect(formatFileSize(1536)).toBe('1.5 КБ')
    expect(formatFileSize(2.5 * 1024 * 1024)).toBe('2.5 МБ')
  })
})
