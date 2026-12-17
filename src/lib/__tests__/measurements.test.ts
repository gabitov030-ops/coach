// Юнит-тесты расчётов веса и замеров тела (без React Native).

import { describe, expect, it } from 'vitest'

import {
  buildWeightChart,
  formatDeltaWithUnit,
  formatMeasurementValue,
  formatSignedDelta,
  getFilledFields,
  getFieldDelta,
  getLatestPoint,
  getMeasurementSeries,
  roundDelta,
  type BodyMeasurement,
} from '../measurements'

function makeMeasurement(
  id: number,
  measured_date: string,
  values: Partial<BodyMeasurement> = {},
): BodyMeasurement {
  return {
    id,
    measured_date,
    weight: null,
    chest: null,
    waist: null,
    hips: null,
    neck: null,
    arm: null,
    thigh: null,
    note: '',
    ...values,
  }
}

describe('getMeasurementSeries / getLatestPoint', () => {
  it('оставляет только заполненные значения и сортирует по дате', () => {
    const items = [
      makeMeasurement(3, '2026-12-10', { weight: 80.2 }),
      makeMeasurement(1, '2026-12-01', { waist: 86 }),
      makeMeasurement(2, '2026-12-05', { weight: 81 }),
    ]

    expect(getMeasurementSeries(items, 'weight')).toEqual([
      { id: 2, date: '2026-12-05', value: 81 },
      { id: 3, date: '2026-12-10', value: 80.2 },
    ])

    expect(getMeasurementSeries(items, 'chest')).toEqual([])
  })

  it('находит последний замер показателя', () => {
    const items = [
      makeMeasurement(1, '2026-12-01', { waist: 86 }),
      makeMeasurement(2, '2026-12-05', { weight: 81 }),
      makeMeasurement(3, '2026-12-10', { waist: 84.5 }),
    ]

    expect(getLatestPoint(items, 'waist')).toEqual({
      id: 3,
      date: '2026-12-10',
      value: 84.5,
    })
    expect(getLatestPoint(items, 'weight')).toEqual({
      id: 2,
      date: '2026-12-05',
      value: 81,
    })
    expect(getLatestPoint(items, 'arm')).toBeNull()
  })
})

describe('getFieldDelta', () => {
  const items = [
    makeMeasurement(1, '2026-10-01', { weight: 85 }),
    makeMeasurement(2, '2026-11-10', { weight: 82.4 }),
    makeMeasurement(3, '2026-11-17', { weight: 81.9 }),
    makeMeasurement(4, '2026-12-10', { weight: 81.2 }),
    makeMeasurement(5, '2026-12-15', { weight: 80.7 }),
  ]

  it('без периода сравнивает с предыдущим замером', () => {
    expect(getFieldDelta(items, 'weight')).toBe(-0.5)
    expect(getFieldDelta(items, 'waist')).toBeNull()
  })

  it('для одного замера возвращает null', () => {
    const single = [makeMeasurement(1, '2026-12-10', { weight: 80 })]

    expect(getFieldDelta(single, 'weight')).toBeNull()
  })

  it('с периодом сравнивает крайние замеры внутри окна', () => {
    // Окно 30 дней от 17.12.2026 начинается 17.11.2026 включительно.
    expect(
      getFieldDelta(items, 'weight', {
        days: 30,
        today: '2026-12-17',
      }),
    ).toBe(-1.2)
  })

  it('игнорирует замеры вне окна и будущие даты', () => {
    const withFuture = [
      ...items,
      makeMeasurement(6, '2026-12-20', { weight: 70 }),
    ]

    expect(
      getFieldDelta(withFuture, 'weight', {
        days: 30,
        today: '2026-12-17',
      }),
    ).toBe(-1.2)

    // В окне только один замер — динамику не считаем.
    expect(
      getFieldDelta(items, 'weight', {
        days: 3,
        today: '2026-12-17',
      }),
    ).toBeNull()
  })

  it('округляет плавающую арифметику', () => {
    const floating = [
      makeMeasurement(1, '2026-12-10', { waist: 86.3 }),
      makeMeasurement(2, '2026-12-11', { waist: 86 }),
    ]

    expect(getFieldDelta(floating, 'waist')).toBe(-0.3)
  })
})

describe('formatSignedDelta / formatDeltaWithUnit', () => {
  it('добавляет знак и оставляет одну десятую', () => {
    expect(formatSignedDelta(1.44)).toBe('+1,4')
    expect(formatSignedDelta(-0.6)).toBe('-0,6')
    expect(formatSignedDelta(0)).toBe('0')
    expect(formatSignedDelta(0.04)).toBe('0')
    expect(formatSignedDelta(-0.04)).toBe('0')
    expect(formatSignedDelta(null)).toBe('—')
  })

  it('добавляет единицу измерения', () => {
    expect(formatDeltaWithUnit(-0.6, 'кг')).toBe('-0,6 кг')
    expect(formatDeltaWithUnit(2, 'см')).toBe('+2 см')
    expect(formatDeltaWithUnit(0, 'кг')).toBe('0 кг')
    expect(formatDeltaWithUnit(null, 'кг')).toBe('—')
  })

  it('roundDelta не возвращает минус ноль', () => {
    expect(Object.is(roundDelta(-0.04), 0)).toBe(true)
    expect(roundDelta(0.25)).toBe(0.3)
  })
})

describe('formatMeasurementValue / getFilledFields', () => {
  it('форматирует значение с единицей и прочерк для пустого', () => {
    expect(formatMeasurementValue(80.5, 'weight')).toBe('80,5 кг')
    expect(formatMeasurementValue(84, 'waist')).toBe('84 см')
    expect(formatMeasurementValue(null, 'weight')).toBe('—')
  })

  it('возвращает заполненные поля в порядке отображения', () => {
    const measurement = makeMeasurement(1, '2026-12-10', {
      waist: 84,
      weight: 80,
      arm: 38,
    })

    expect(getFilledFields(measurement).map((item) => item.key)).toEqual([
      'weight',
      'waist',
      'arm',
    ])
  })
})

describe('buildWeightChart', () => {
  it('для пустой истории возвращает null', () => {
    expect(buildWeightChart([])).toBeNull()
    expect(
      buildWeightChart([makeMeasurement(1, '2026-12-10', { waist: 84 })]),
    ).toBeNull()
  })

  it('один замер — без изменения и средней высоты', () => {
    const chart = buildWeightChart([
      makeMeasurement(1, '2026-12-10', { weight: 80 }),
    ])

    expect(chart).not.toBeNull()
    expect(chart?.change).toBeNull()
    expect(chart?.points[0].ratio).toBe(0.6)
    expect(chart?.min).toBe(80)
  })

  it('масштабирует столбцы от 0.3 до 1 и считает изменение', () => {
    const chart = buildWeightChart([
      makeMeasurement(1, '2026-12-01', { weight: 82 }),
      makeMeasurement(2, '2026-12-05', { weight: 80 }),
      makeMeasurement(3, '2026-12-10', { weight: 81 }),
    ])

    expect(chart?.min).toBe(80)
    expect(chart?.max).toBe(82)
    expect(chart?.change).toBe(-1)
    expect(chart?.points.map((point) => point.ratio)).toEqual([1, 0.3, 0.65])
  })

  it('берёт последние limit замеров', () => {
    const items = [1, 2, 3, 4].map((index) =>
      makeMeasurement(index, `2026-12-0${index}`, {
        weight: 80 + index,
      }),
    )

    const chart = buildWeightChart(items, 3)

    expect(chart?.points.map((point) => point.value)).toEqual([82, 83, 84])
    expect(chart?.change).toBe(2)
  })
})
