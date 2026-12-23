// Юнит-тесты помощников push-уведомлений (без React Native).

import { describe, expect, it } from 'vitest'

import {
  formatHour,
  formatMealSchedule,
  formatWaterInterval,
  formatWaterSchedule,
  formatWorkoutSchedule,
  getNotificationRoute,
  isAnyNotificationEnabled,
} from '../notifications'

describe('formatHour', () => {
  it('дополняет час нулём', () => {
    expect(formatHour(9)).toBe('09:00')
    expect(formatHour(13)).toBe('13:00')
    expect(formatHour(0)).toBe('00:00')
  })
})

describe('formatWaterInterval', () => {
  it('склоняет интервал по-русски', () => {
    expect(formatWaterInterval(1)).toBe('каждый час')
    expect(formatWaterInterval(2)).toBe('каждые 2 часа')
    expect(formatWaterInterval(3)).toBe('каждые 3 часа')
    expect(formatWaterInterval(5)).toBe('каждые 5 часов')
    expect(formatWaterInterval(11)).toBe('каждые 11 часов')
  })
})

describe('расписания напоминаний', () => {
  it('собирает подпись для воды', () => {
    expect(
      formatWaterSchedule({
        water_start_hour: 10,
        water_end_hour: 20,
        water_interval_hours: 2,
      }),
    ).toBe('каждые 2 часа с 10:00 до 20:00')
  })

  it('собирает подписи для тренировок и питания', () => {
    expect(formatWorkoutSchedule({ workout_reminder_hour: 9 })).toBe(
      'В день запланированной тренировки в 09:00',
    )
    expect(
      formatMealSchedule({
        breakfast_hour: 9,
        lunch_hour: 13,
        dinner_hour: 19,
      }),
    ).toBe('Завтрак в 09:00 · обед в 13:00 · ужин в 19:00')
  })
})

describe('isAnyNotificationEnabled', () => {
  it('возвращает true, если включён хотя бы один тип', () => {
    expect(
      isAnyNotificationEnabled({
        workouts_enabled: false,
        water_enabled: false,
        meals_enabled: false,
      }),
    ).toBe(false)
    expect(
      isAnyNotificationEnabled({
        workouts_enabled: false,
        water_enabled: true,
        meals_enabled: false,
      }),
    ).toBe(true)
  })
})

describe('getNotificationRoute', () => {
  it('возвращает маршрут по полю screen', () => {
    expect(getNotificationRoute({ screen: 'nutrition' })).toBe('/nutrition')
    expect(getNotificationRoute({ screen: 'calendar' })).toBe('/calendar')
    expect(getNotificationRoute({ screen: 'profile' })).toBe('/profile')
  })

  it('игнорирует неизвестные и пустые данные', () => {
    expect(getNotificationRoute(null)).toBeNull()
    expect(getNotificationRoute('nutrition')).toBeNull()
    expect(getNotificationRoute({ screen: 'unknown' })).toBeNull()
    expect(getNotificationRoute({})).toBeNull()
  })
})
