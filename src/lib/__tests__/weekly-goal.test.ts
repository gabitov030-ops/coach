// Юнит-тесты недельной цели по тренировкам (без React Native).

import { describe, expect, it } from 'vitest'

import {
  describeWeeklyGoal,
  formatDaysLeft,
  formatWeeklyGoalProgress,
  formatWeeklyGoalTarget,
  getWeeklyGoalRatio,
  type WeeklyGoal,
} from '../weekly-goal'

function makeGoal(overrides: Partial<WeeklyGoal> = {}): WeeklyGoal {
  return {
    target: 3,
    completed: 1,
    remaining: 2,
    progress: 1 / 3,
    is_reached: false,
    days_left: 5,
    ...overrides,
  }
}

describe('formatWeeklyGoalProgress', () => {
  it('склоняет слово «тренировка» после «из N»', () => {
    expect(
      formatWeeklyGoalProgress(makeGoal({ completed: 1, target: 3 })),
    ).toBe('1 из 3 тренировок')
    expect(
      formatWeeklyGoalProgress(makeGoal({ completed: 1, target: 1 })),
    ).toBe('1 из 1 тренировки')
    expect(
      formatWeeklyGoalProgress(makeGoal({ completed: 2, target: 5 })),
    ).toBe('2 из 5 тренировок')
  })
})

describe('formatWeeklyGoalTarget', () => {
  it('склоняет цель на неделю', () => {
    expect(formatWeeklyGoalTarget(1)).toBe('1 тренировка в неделю')
    expect(formatWeeklyGoalTarget(3)).toBe('3 тренировки в неделю')
    expect(formatWeeklyGoalTarget(5)).toBe('5 тренировок в неделю')
    expect(formatWeeklyGoalTarget(7)).toBe('7 тренировок в неделю')
  })
})

describe('formatDaysLeft', () => {
  it('для последнего дня говорит «сегодня»', () => {
    expect(formatDaysLeft(1)).toBe('сегодня последний день')
    expect(formatDaysLeft(0)).toBe('сегодня последний день')
  })

  it('склоняет оставшиеся дни', () => {
    expect(formatDaysLeft(2)).toBe('2 дня до конца недели')
    expect(formatDaysLeft(5)).toBe('5 дней до конца недели')
    expect(formatDaysLeft(7)).toBe('7 дней до конца недели')
  })
})

describe('describeWeeklyGoal', () => {
  it('показывает остаток и дни до конца недели', () => {
    expect(
      describeWeeklyGoal(
        makeGoal({ completed: 1, target: 3, remaining: 2, days_left: 4 }),
      ),
    ).toBe('Осталось 2 тренировки · 4 дня до конца недели')

    expect(
      describeWeeklyGoal(
        makeGoal({ completed: 2, target: 5, remaining: 3, days_left: 1 }),
      ),
    ).toBe('Осталось 3 тренировки · сегодня последний день')
  })

  it('поздравляет с выполненной целью', () => {
    expect(
      describeWeeklyGoal(
        makeGoal({
          completed: 3,
          remaining: 0,
          is_reached: true,
          days_left: 2,
        }),
      ),
    ).toBe('Цель недели выполнена — отличная работа!')
  })
})

describe('getWeeklyGoalRatio', () => {
  it('ограничивает прогресс диапазоном от 0 до 1', () => {
    expect(getWeeklyGoalRatio(makeGoal({ completed: 0 }))).toBe(0)
    expect(getWeeklyGoalRatio(makeGoal({ completed: 3 }))).toBe(1)
    expect(getWeeklyGoalRatio(makeGoal({ completed: 5 }))).toBe(1)
    expect(getWeeklyGoalRatio(makeGoal({ completed: -1 }))).toBe(0)
    expect(getWeeklyGoalRatio(makeGoal({ target: 0, completed: 2 }))).toBe(0)
  })
})
