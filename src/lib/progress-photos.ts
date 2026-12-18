// Фото прогресса: типы, ракурсы и чистые расчёты для сравнения «до/после».
// Файл не зависит от React Native и покрыт юнит-тестами.

import { daysBetween } from './dates'
import { roundDelta, type BodyMeasurement } from './measurements'

export type ProgressPose = 'front' | 'side' | 'back' | 'other'

export type ProgressPhoto = {
  id: number
  taken_date: string
  pose: ProgressPose
  note: string
  image_url: string
  created_at?: string
  updated_at?: string
}

export type ProgressPhotoUpdate = {
  taken_date?: string
  pose?: ProgressPose
  note?: string
}

export type ProgressPoseMeta = {
  value: ProgressPose
  label: string
}

export const PROGRESS_POSES: ProgressPoseMeta[] = [
  { value: 'front', label: 'Спереди' },
  { value: 'side', label: 'Сбоку' },
  { value: 'back', label: 'Сзади' },
  { value: 'other', label: 'Другое' },
]

export function getPoseLabel(pose: ProgressPose): string {
  return (
    PROGRESS_POSES.find((item) => item.value === pose)?.label ?? 'Другое'
  )
}

// Фото в хронологическом порядке: от старых к новым.
export function sortPhotosChronologically(
  photos: ProgressPhoto[],
): ProgressPhoto[] {
  return [...photos].sort((a, b) =>
    a.taken_date === b.taken_date
      ? a.id - b.id
      : a.taken_date < b.taken_date
        ? -1
        : 1,
  )
}

export type ProgressComparePair = {
  before: ProgressPhoto
  after: ProgressPhoto
  days: number
}

// Пара «до/после» по умолчанию: для ракурса с самым большим разбросом дат
// берём крайние фото. Если такого ракурса нет — самые ранние и поздние фото.
export function pickDefaultComparePair(
  photos: ProgressPhoto[],
): ProgressComparePair | null {
  if (photos.length < 2) {
    return null
  }

  let best: ProgressComparePair | null = null

  for (const meta of PROGRESS_POSES) {
    const group = sortPhotosChronologically(
      photos.filter((photo) => photo.pose === meta.value),
    )

    if (group.length < 2) {
      continue
    }

    const before = group[0]
    const after = group[group.length - 1]
    const pair = {
      before,
      after,
      days: daysBetween(before.taken_date, after.taken_date),
    }

    if (best === null || pair.days > best.days) {
      best = pair
    }
  }

  if (best && best.days > 0) {
    return best
  }

  // Все фото одного дня или у каждого ракурса по одному снимку:
  // показываем самые ранние и самые поздние фото.
  const sorted = sortPhotosChronologically(photos)
  const before = sorted[0]
  const after = sorted[sorted.length - 1]

  return {
    before,
    after,
    days: daysBetween(before.taken_date, after.taken_date),
  }
}

// Вес из замера ровно на дату фото (если в этот день взвешивались).
export function getWeightOnDate(
  measurements: BodyMeasurement[],
  date: string,
): number | null {
  const match = measurements.find((item) => item.measured_date === date)

  return match?.weight ?? null
}

// Изменение веса между датами двух фото: null, если одного из замеров нет.
export function getWeightChangeBetween(
  measurements: BodyMeasurement[],
  beforeDate: string,
  afterDate: string,
): number | null {
  const before = getWeightOnDate(measurements, beforeDate)
  const after = getWeightOnDate(measurements, afterDate)

  if (before === null || after === null) {
    return null
  }

  return roundDelta(after - before)
}
