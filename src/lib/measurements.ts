// Вес и замеры тела: типы, поля и чистые расчёты динамики.
// Файл не зависит от React Native и покрыт юнит-тестами.

import { addDays } from './dates'
import { formatDecimal } from './format'

export type MeasurementField =
  | 'weight'
  | 'chest'
  | 'waist'
  | 'hips'
  | 'neck'
  | 'arm'
  | 'thigh'

export type BodyMeasurement = {
  id: number
  measured_date: string
  weight: number | null
  chest: number | null
  waist: number | null
  hips: number | null
  neck: number | null
  arm: number | null
  thigh: number | null
  note: string
  created_at?: string
  updated_at?: string
}

export type MeasurementInput = {
  measured_date: string
  weight: number | null
  chest: number | null
  waist: number | null
  hips: number | null
  neck: number | null
  arm: number | null
  thigh: number | null
  note: string
}

export type MeasurementFieldMeta = {
  key: MeasurementField
  label: string
  unit: string
  /** Подсказка в форме замера. */
  hint?: string
}

// Порядок полей совпадает с формой и карточкой замера.
export const MEASUREMENT_FIELDS: MeasurementFieldMeta[] = [
  { key: 'weight', label: 'Вес', unit: 'кг', hint: 'Утром натощак' },
  { key: 'chest', label: 'Грудь', unit: 'см' },
  { key: 'waist', label: 'Талия', unit: 'см' },
  { key: 'hips', label: 'Бёдра', unit: 'см' },
  { key: 'neck', label: 'Шея', unit: 'см' },
  { key: 'arm', label: 'Плечо', unit: 'см' },
  { key: 'thigh', label: 'Бедро', unit: 'см' },
]

// Допустимые границы те же, что проверяет backend.
export const MEASUREMENT_LIMITS: Record<
  MeasurementField,
  { min: number; max: number }
> = {
  weight: { min: 20, max: 400 },
  chest: { min: 30, max: 250 },
  waist: { min: 30, max: 250 },
  hips: { min: 30, max: 250 },
  neck: { min: 15, max: 100 },
  arm: { min: 10, max: 100 },
  thigh: { min: 20, max: 150 },
}

export function getMeasurementFieldMeta(
  field: MeasurementField,
): MeasurementFieldMeta {
  return (
    MEASUREMENT_FIELDS.find((item) => item.key === field) ?? {
      key: field,
      label: field,
      unit: '',
    }
  )
}

export type MeasurementPoint = {
  id: number
  date: string
  value: number
}

// Точки одного показателя по возрастанию даты.
export function getMeasurementSeries(
  items: BodyMeasurement[],
  field: MeasurementField,
): MeasurementPoint[] {
  return items
    .filter((item) => item[field] !== null && item[field] !== undefined)
    .map((item) => ({
      id: item.id,
      date: item.measured_date,
      value: item[field] as number,
    }))
    .sort((a, b) =>
      a.date === b.date ? a.id - b.id : a.date < b.date ? -1 : 1,
    )
}

export function getLatestPoint(
  items: BodyMeasurement[],
  field: MeasurementField,
): MeasurementPoint | null {
  const series = getMeasurementSeries(items, field)

  return series.length > 0 ? series[series.length - 1] : null
}

export type DeltaOptions = {
  /** Период в днях: сравниваем последний замер с первым внутри окна. */
  days?: number
  /** Сегодняшняя дата в формате backend: нужна только вместе с days. */
  today?: string
}

// Изменение показателя: без периода — к предыдущему замеру,
// с периодом — между крайними замерами внутри окна.
export function getFieldDelta(
  items: BodyMeasurement[],
  field: MeasurementField,
  options: DeltaOptions = {},
): number | null {
  const series = getMeasurementSeries(items, field)

  if (series.length < 2) {
    return null
  }

  if (options.days && options.today) {
    const from = addDays(options.today, -options.days)
    const until = options.today
    const scoped = series.filter(
      (point) => point.date >= from && point.date <= until,
    )

    if (scoped.length < 2) {
      return null
    }

    return roundDelta(
      scoped[scoped.length - 1].value - scoped[0].value,
    )
  }

  return roundDelta(
    series[series.length - 1].value - series[series.length - 2].value,
  )
}

// Округляем до десятых, чтобы не ловить 0.30000000000000004.
export function roundDelta(value: number): number {
  const rounded = Math.round(value * 10) / 10

  return Object.is(rounded, -0) ? 0 : rounded
}

// 1.4 → "+1,4"; -0.6 → "-0,6"; 0 → "0"; null → "—".
export function formatSignedDelta(delta: number | null): string {
  if (delta === null) {
    return '—'
  }

  const rounded = roundDelta(delta)

  if (rounded === 0) {
    return '0'
  }

  const sign = rounded > 0 ? '+' : '-'

  return `${sign}${formatDecimal(Math.abs(rounded))}`
}

// 1.4 → "+1,4 кг".
export function formatDeltaWithUnit(
  delta: number | null,
  unit: string,
): string {
  const formatted = formatSignedDelta(delta)

  if (delta === null || !unit) {
    return formatted
  }

  return `${formatted} ${unit}`
}

// "80,5 кг" — значение показателя с единицей измерения.
export function formatMeasurementValue(
  value: number | null | undefined,
  field: MeasurementField,
): string {
  if (value === null || value === undefined) {
    return '—'
  }

  const meta = getMeasurementFieldMeta(field)

  return `${formatDecimal(value)} ${meta.unit}`.trim()
}

// Заполненные числовые поля замера в порядке отображения.
export function getFilledFields(
  measurement: BodyMeasurement,
): MeasurementFieldMeta[] {
  return MEASUREMENT_FIELDS.filter(
    (meta) => measurement[meta.key] !== null,
  )
}

export type WeightChartPoint = MeasurementPoint & {
  /** Высота столбца от 0.3 до 1, чтобы даже минимум был заметен. */
  ratio: number
}

export type WeightChart = {
  points: WeightChartPoint[]
  min: number
  max: number
  change: number | null
}

// Данные для графика веса: последние limit замеров с весом.
export function buildWeightChart(
  items: BodyMeasurement[],
  limit = 8,
): WeightChart | null {
  const series = getMeasurementSeries(items, 'weight')

  if (series.length === 0) {
    return null
  }

  const visible = series.slice(-limit)
  const values = visible.map((point) => point.value)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const spread = max - min

  const points = visible.map((point) => ({
    ...point,
    ratio:
      spread === 0
        ? 0.6
        : Math.round(
            (0.3 + (0.7 * (point.value - min)) / spread) * 1000,
          ) / 1000,
  }))

  const change =
    visible.length >= 2
      ? roundDelta(
          visible[visible.length - 1].value - visible[0].value,
        )
      : null

  return { points, min, max, change }
}
