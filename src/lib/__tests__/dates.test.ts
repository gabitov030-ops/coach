// Юнит-тесты работы с датами (без React Native).

import { describe, expect, it } from 'vitest'

import {
  addDays,
  daysBetween,
  getMonthGrid,
  getMonthRange,
  parseApiDate,
  parseServerDateTime,
  startOfWeek,
  toApiDate,
} from '../dates'

describe('toApiDate / parseApiDate', () => {
  it('форматирует локальную дату без сдвига часового пояса', () => {
    expect(toApiDate(new Date(2026, 0, 5))).toBe('2026-01-05')
    expect(toApiDate(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31')
  })

  it('разбирает YYYY-MM-DD в локальную полночь', () => {
    const date = parseApiDate('2026-12-11')

    expect(date.getFullYear()).toBe(2026)
    expect(date.getMonth()).toBe(11)
    expect(date.getDate()).toBe(11)
    expect(date.getHours()).toBe(0)
  })

  it('отбрасывает время, если пришла полная строка', () => {
    const date = parseApiDate('2026-12-11T10:00:00Z')

    expect(toApiDate(date)).toBe('2026-12-11')
  })
})

describe('addDays / daysBetween', () => {
  it('переходит через границу месяца и года', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })

  it('учитывает високосный год', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29')
  })

  it('считает разницу в днях', () => {
    expect(daysBetween('2026-12-01', '2026-12-11')).toBe(10)
    expect(daysBetween('2026-12-11', '2026-12-01')).toBe(-10)
    expect(daysBetween('2026-12-11', '2026-12-11')).toBe(0)
  })
})

describe('parseServerDateTime', () => {
  it('считает время без суффикса UTC', () => {
    const date = parseServerDateTime('2026-12-10 18:30:00')

    expect(date.getTime()).toBe(Date.UTC(2026, 11, 10, 18, 30, 0))
  })

  it('поддерживает T и явный часовой пояс', () => {
    expect(parseServerDateTime('2026-12-10T18:30:00Z').getTime()).toBe(
      Date.UTC(2026, 11, 10, 18, 30, 0),
    )
    expect(parseServerDateTime('2026-12-10T21:30:00+03:00').getTime()).toBe(
      Date.UTC(2026, 11, 10, 18, 30, 0),
    )
  })

  it('не падает на пустой или некорректной строке', () => {
    expect(Number.isNaN(parseServerDateTime('').getTime())).toBe(false)
    expect(Number.isNaN(parseServerDateTime('not-a-date').getTime())).toBe(
      false,
    )
  })
})

describe('startOfWeek', () => {
  it('возвращает понедельник текущей недели в полночь', () => {
    const wednesday = new Date(2026, 11, 16, 15, 45)
    const monday = startOfWeek(wednesday)

    expect(toApiDate(monday)).toBe('2026-12-14')
    expect(monday.getDay()).toBe(1)
    expect(monday.getHours()).toBe(0)
  })

  it('для воскресенья и понедельника даёт тот же понедельник', () => {
    expect(toApiDate(startOfWeek(new Date(2026, 11, 20)))).toBe('2026-12-14')
    expect(toApiDate(startOfWeek(new Date(2026, 11, 14)))).toBe('2026-12-14')
  })

  it('не изменяет исходную дату', () => {
    const source = new Date(2026, 11, 16, 15, 45)
    startOfWeek(source)

    expect(source.getDate()).toBe(16)
    expect(source.getHours()).toBe(15)
  })
})

describe('getMonthGrid', () => {
  it('строит 6 недель по 7 дней с понедельника', () => {
    const grid = getMonthGrid(2026, 11)

    expect(grid).toHaveLength(6)
    expect(grid.every((week) => week.length === 7)).toBe(true)
    expect(toApiDate(grid[0][0])).toBe('2026-11-30')
    expect(grid[0][0].getDay()).toBe(1)
    expect(toApiDate(grid[5][6])).toBe('2027-01-10')
  })

  it('дни идут подряд без пропусков', () => {
    const grid = getMonthGrid(2026, 1)
    const days = grid.flat()

    for (let index = 1; index < days.length; index += 1) {
      expect(daysBetween(toApiDate(days[index - 1]), toApiDate(days[index]))).toBe(1)
    }
  })
})

describe('getMonthRange', () => {
  it('возвращает первый и последний день месяца', () => {
    expect(getMonthRange(2026, 1)).toEqual({
      from: '2026-02-01',
      to: '2026-02-28',
    })
    expect(getMonthRange(2028, 1)).toEqual({
      from: '2028-02-01',
      to: '2028-02-29',
    })
    expect(getMonthRange(2026, 11)).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
    })
  })
})
