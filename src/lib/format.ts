// Форматирование чисел, дат и длительности для интерфейса.

import { parseApiDate, parseServerDateTime } from './dates'

const numberFormatter = new Intl.NumberFormat('ru-RU', {
  maximumFractionDigits: 1,
})

/** 1250.5 → "1 250,5" */
export function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '—'
  }

  return numberFormatter.format(value)
}

/** Число без лишних нулей: 12.0 → "12", 12.34 → "12,3". */
export function formatDecimal(value: number | null | undefined): string {
  return formatNumber(value)
}

/** Секунды → "1 ч 05 мин" / "45 мин" / "44 сек" / "0 мин". */
export function formatDuration(totalSeconds: number | null | undefined): string {
  const safeSeconds = Math.max(0, Math.round(totalSeconds ?? 0))
  const hours = Math.floor(safeSeconds / 3600)
  const minutes = Math.floor((safeSeconds % 3600) / 60)

  if (hours > 0) {
    return `${hours} ч ${String(minutes).padStart(2, '0')} мин`
  }

  // Короткие тренировки не должны выглядеть как «0 мин».
  if (minutes === 0 && safeSeconds > 0) {
    return `${safeSeconds} сек`
  }

  return `${minutes} мин`
}

/** 75 → "1:15". */
export function formatClock(totalSeconds: number): string {
  const safeSeconds = Math.max(0, Math.round(totalSeconds))
  const minutes = Math.floor(safeSeconds / 60)
  const seconds = safeSeconds % 60

  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

/** Дата backend → "11 декабря". */
export function formatDate(
  value: string | null | undefined,
  options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long' },
): string {
  if (!value) {
    return '—'
  }

  return parseApiDate(value).toLocaleDateString('ru-RU', options)
}

/** Дата backend → "Сегодня" / "Вчера" / "11 декабря". */
export function formatRelativeDate(value: string): string {
  const today = new Date()
  const target = parseApiDate(value)
  const diff = Math.round(
    (new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime() -
      target.getTime()) /
      86_400_000,
  )

  if (diff === 0) {
    return 'Сегодня'
  }

  if (diff === 1) {
    return 'Вчера'
  }

  if (diff === -1) {
    return 'Завтра'
  }

  return formatDate(value)
}

/** Время из backend → "18:30". */
export function formatTime(value: string | null | undefined): string {
  if (!value) {
    return '—'
  }

  return parseServerDateTime(value).toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
  })
}

/** Дата и время из backend → "10 декабря, 18:30". */
export function formatDateTime(value: string | null | undefined): string {
  if (!value) {
    return '—'
  }

  return parseServerDateTime(value).toLocaleString('ru-RU', {
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/** День недели и число → "Чт, 11 декабря". */
export function formatWeekdayDate(value: string): string {
  const formatted = parseApiDate(value).toLocaleDateString('ru-RU', {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
  })

  return formatted.charAt(0).toUpperCase() + formatted.slice(1)
}

/** 3 → "тренировки". */
export function pluralize(
  count: number,
  forms: [string, string, string],
): string {
  const absolute = Math.abs(count) % 100
  const lastDigit = absolute % 10

  if (absolute > 10 && absolute < 20) {
    return forms[2]
  }

  if (lastDigit === 1) {
    return forms[0]
  }

  if (lastDigit >= 2 && lastDigit <= 4) {
    return forms[1]
  }

  return forms[2]
}

/** "Александр" → "А". */
export function getInitial(name: string | null | undefined): string {
  return name?.trim().charAt(0).toUpperCase() || 'C'
}

/** Приветствие по времени суток. */
export function getGreeting(date = new Date()): string {
  const hour = date.getHours()

  if (hour < 6) {
    return 'Доброй ночи'
  }

  if (hour < 12) {
    return 'Доброе утро'
  }

  if (hour < 18) {
    return 'Добрый день'
  }

  return 'Добрый вечер'
}
