// Юнит-тесты логики фото прогресса (без React Native).

import { describe, expect, it } from 'vitest'

import type { BodyMeasurement } from '../measurements'
import {
  getPoseLabel,
  getWeightChangeBetween,
  getWeightOnDate,
  pickDefaultComparePair,
  PROGRESS_POSES,
  sortPhotosChronologically,
  type ProgressPhoto,
  type ProgressPose,
} from '../progress-photos'

function makePhoto(
  id: number,
  taken_date: string,
  pose: ProgressPose = 'front',
  values: Partial<ProgressPhoto> = {},
): ProgressPhoto {
  return {
    id,
    taken_date,
    pose,
    note: '',
    image_url: `/users/progress-photos/${id}/image`,
    ...values,
  }
}

function makeMeasurement(
  id: number,
  measured_date: string,
  weight: number | null,
): BodyMeasurement {
  return {
    id,
    measured_date,
    weight,
    chest: null,
    waist: null,
    hips: null,
    neck: null,
    arm: null,
    thigh: null,
    note: '',
  }
}

describe('ракурсы фото', () => {
  it('возвращает русские подписи для всех ракурсов', () => {
    expect(PROGRESS_POSES.map((item) => item.value)).toEqual([
      'front',
      'side',
      'back',
      'other',
    ])
    expect(getPoseLabel('front')).toBe('Спереди')
    expect(getPoseLabel('side')).toBe('Сбоку')
    expect(getPoseLabel('back')).toBe('Сзади')
    expect(getPoseLabel('other')).toBe('Другое')
    expect(getPoseLabel('unknown' as ProgressPose)).toBe('Другое')
  })
})

describe('sortPhotosChronologically', () => {
  it('сортирует по дате, затем по id, не меняя исходный массив', () => {
    const photos = [
      makePhoto(3, '2026-12-10'),
      makePhoto(1, '2026-12-01'),
      makePhoto(2, '2026-12-10'),
    ]
    const original = [...photos]

    expect(sortPhotosChronologically(photos).map((p) => p.id)).toEqual([
      1, 2, 3,
    ])
    expect(photos).toEqual(original)
  })
})

describe('pickDefaultComparePair', () => {
  it('возвращает null, если фото меньше двух', () => {
    expect(pickDefaultComparePair([])).toBeNull()
    expect(pickDefaultComparePair([makePhoto(1, '2026-12-01')])).toBeNull()
  })

  it('выбирает ракурс с самым большим разбросом дат', () => {
    const photos = [
      makePhoto(1, '2026-11-01', 'front'),
      makePhoto(2, '2026-11-21', 'front'),
      makePhoto(3, '2026-10-20', 'side'),
      makePhoto(4, '2026-11-28', 'side'),
      makePhoto(5, '2026-11-10', 'back'),
    ]

    const pair = pickDefaultComparePair(photos)

    expect(pair?.before.id).toBe(3)
    expect(pair?.after.id).toBe(4)
    expect(pair?.days).toBe(39)
  })

  it('при равном разбросе предпочитает ракурс «Спереди»', () => {
    const photos = [
      makePhoto(1, '2026-11-10', 'side'),
      makePhoto(2, '2026-11-25', 'side'),
      makePhoto(3, '2026-11-05', 'front'),
      makePhoto(4, '2026-11-20', 'front'),
    ]

    const pair = pickDefaultComparePair(photos)

    expect(pair?.before.id).toBe(3)
    expect(pair?.after.id).toBe(4)
    expect(pair?.days).toBe(15)
  })

  it('если у каждого ракурса по одному фото — берёт крайние даты', () => {
    const photos = [
      makePhoto(1, '2026-11-05', 'front'),
      makePhoto(2, '2026-11-25', 'side'),
      makePhoto(3, '2026-11-15', 'back'),
    ]

    const pair = pickDefaultComparePair(photos)

    expect(pair?.before.id).toBe(1)
    expect(pair?.after.id).toBe(2)
    expect(pair?.days).toBe(20)
  })

  it('если все фото за один день — берёт самое раннее и позднее по id', () => {
    const photos = [
      makePhoto(1, '2026-11-20', 'front'),
      makePhoto(2, '2026-11-20', 'side'),
      makePhoto(3, '2026-11-20', 'back'),
    ]

    const pair = pickDefaultComparePair(photos)

    expect(pair?.before.id).toBe(1)
    expect(pair?.after.id).toBe(3)
    expect(pair?.days).toBe(0)
  })
})

describe('вес на дату фото', () => {
  const measurements = [
    makeMeasurement(1, '2026-11-01', 82.4),
    makeMeasurement(2, '2026-11-15', null),
    makeMeasurement(3, '2026-11-29', 80.1),
  ]

  it('находит вес ровно на дату фото', () => {
    expect(getWeightOnDate(measurements, '2026-11-01')).toBe(82.4)
    expect(getWeightOnDate(measurements, '2026-11-15')).toBeNull()
    expect(getWeightOnDate(measurements, '2026-11-10')).toBeNull()
  })

  it('считает изменение веса между датами с округлением', () => {
    expect(
      getWeightChangeBetween(measurements, '2026-11-01', '2026-11-29'),
    ).toBe(-2.3)
    expect(
      getWeightChangeBetween(measurements, '2026-11-29', '2026-11-01'),
    ).toBe(2.3)
    expect(
      getWeightChangeBetween(measurements, '2026-11-01', '2026-11-15'),
    ).toBeNull()
  })
})
