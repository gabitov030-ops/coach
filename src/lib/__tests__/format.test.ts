// Юнит-тесты форматирования (без React Native).

import { describe, expect, it } from 'vitest'

import { addDays, todayApiDate } from '../dates'
import {
  formatClock,
  formatDate,
  formatDecimal,
  formatDuration,
  formatNumber,
  formatRelativeDate,
  getGreeting,
  getInitial,
  pluralize,
} from '../format'

/** Убирает пробелы-разделители разрядов, которые Intl может менять. */
function normalizeSpaces(value: string): string {
  return value.replace(/[\u00A0\u202F]/g, ' ')
}

describe('formatNumber / formatDecimal', () => {
  it('форматирует число в русской локали', () => {
    expect(normalizeSpaces(formatNumber(1250.5))).toBe('1 250,5')
    expect(formatDecimal(12)).toBe('12')
    expect(normalizeSpaces(formatDecimal(12.34))).toBe('12,3')
    expect(formatNumber(0)).toBe('0')
  })

  it('для пустых значений возвращает прочерк', () => {
    expect(formatNumber(null)).toBe('—')
    expect(formatNumber(undefined)).toBe('—')
    expect(formatNumber(Number.NaN)).toBe('—')
  })
})

describe('formatDuration', () => {
  it('показывает часы и минуты', () => {
    expect(formatDuration(3900)).toBe('1 ч 05 мин')
    expect(formatDuration(3600)).toBe('1 ч 00 мин')
    expect(formatDuration(86_399)).toBe('23 ч 59 мин')
  })

  it('показывает минуты и секунды', () => {
    expect(formatDuration(0)).toBe('0 мин')
    expect(formatDuration(60)).toBe('1 мин')
    expect(formatDuration(125.4)).toBe('2 мин')
    expect(formatDuration(44)).toBe('44 сек')
    expect(formatDuration(45.6)).toBe('46 сек')
  })

  it('защищён от пустых и отрицательных значений', () => {
    expect(formatDuration(null)).toBe('0 мин')
    expect(formatDuration(undefined)).toBe('0 мин')
    expect(formatDuration(-10)).toBe('0 мин')
  })
})

describe('formatClock', () => {
  it('форматирует таймер как M:SS', () => {
    expect(formatClock(0)).toBe('0:00')
    expect(formatClock(75)).toBe('1:15')
    expect(formatClock(600)).toBe('10:00')
    expect(formatClock(59.6)).toBe('1:00')
    expect(formatClock(-5)).toBe('0:00')
  })
})

describe('formatDate', () => {
  it('форматирует дату backend по-русски', () => {
    expect(formatDate('2026-12-11')).toBe('11 декабря')
    expect(formatDate('2026-01-05', { day: 'numeric', month: 'short' })).toBe(
      '5 янв.',
    )
  })

  it('для пустого значения возвращает прочерк', () => {
    expect(formatDate(null)).toBe('—')
    expect(formatDate('')).toBe('—')
  })
})

describe('formatRelativeDate', () => {
  it('подписывает сегодня, вчера и завтра', () => {
    const today = todayApiDate()

    expect(formatRelativeDate(today)).toBe('Сегодня')
    expect(formatRelativeDate(addDays(today, 1))).toBe('Завтра')
    expect(formatRelativeDate(addDays(today, -1))).toBe('Вчера')
  })

  it('для остальных дат показывает дату', () => {
    const old = addDays(todayApiDate(), -10)

    expect(formatRelativeDate(old)).toBe(formatDate(old))
  })
})

describe('pluralize', () => {
  const forms: [string, string, string] = [
    'тренировка',
    'тренировки',
    'тренировок',
  ]

  it('склоняет по русским правилам', () => {
    expect(pluralize(1, forms)).toBe('тренировка')
    expect(pluralize(2, forms)).toBe('тренировки')
    expect(pluralize(4, forms)).toBe('тренировки')
    expect(pluralize(5, forms)).toBe('тренировок')
    expect(pluralize(0, forms)).toBe('тренировок')
    expect(pluralize(21, forms)).toBe('тренировка')
    expect(pluralize(22, forms)).toBe('тренировки')
  })

  it('обрабатывает 11–14 и отрицательные числа', () => {
    expect(pluralize(11, forms)).toBe('тренировок')
    expect(pluralize(12, forms)).toBe('тренировок')
    expect(pluralize(14, forms)).toBe('тренировок')
    expect(pluralize(111, forms)).toBe('тренировок')
    expect(pluralize(-1, forms)).toBe('тренировка')
  })
})

describe('getInitial', () => {
  it('берёт первую букву и поднимает регистр', () => {
    expect(getInitial('Александр')).toBe('А')
    expect(getInitial('  данил')).toBe('Д')
  })

  it('возвращает запасную букву для пустого имени', () => {
    expect(getInitial('')).toBe('C')
    expect(getInitial(null)).toBe('C')
    expect(getInitial('   ')).toBe('C')
  })
})

describe('getGreeting', () => {
  function atHour(hour: number): Date {
    return new Date(2026, 11, 17, hour, 0, 0)
  }

  it('меняет приветствие по времени суток', () => {
    expect(getGreeting(atHour(0))).toBe('Доброй ночи')
    expect(getGreeting(atHour(5))).toBe('Доброй ночи')
    expect(getGreeting(atHour(6))).toBe('Доброе утро')
    expect(getGreeting(atHour(11))).toBe('Доброе утро')
    expect(getGreeting(atHour(12))).toBe('Добрый день')
    expect(getGreeting(atHour(17))).toBe('Добрый день')
    expect(getGreeting(atHour(18))).toBe('Добрый вечер')
    expect(getGreeting(atHour(23))).toBe('Добрый вечер')
  })
})
