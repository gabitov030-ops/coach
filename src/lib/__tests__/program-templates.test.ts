// Юнит-тесты логики шаблонов программ (без React Native).

import { describe, expect, it } from 'vitest'

import {
  countTemplateExercises,
  estimateTemplateMinutes,
  filterTemplatesByLevel,
  formatTemplateDuration,
  formatTemplateExercisePlan,
  formatTemplateLevel,
  formatTemplateSummary,
  TEMPLATE_LEVEL_FILTERS,
} from '../program-templates'
import type {
  ProgramTemplate,
  ProgramTemplateExercise,
} from '@/services/workouts'

function makeExercise(
  overrides: Partial<ProgramTemplateExercise> = {},
): ProgramTemplateExercise {
  return {
    name: 'Приседания',
    muscle_group: 'legs',
    sets: 3,
    reps: '8-12',
    rest_seconds: 120,
    ...overrides,
  }
}

function makeTemplate(
  overrides: Partial<ProgramTemplate> = {},
): ProgramTemplate {
  return {
    id: 'test',
    title: 'Тестовый шаблон',
    description: 'Описание',
    level: 'beginner',
    days_per_week: 2,
    days: [
      { name: 'День A', exercises: [makeExercise(), makeExercise()] },
      { name: 'День B', exercises: [makeExercise()] },
    ],
    ...overrides,
  }
}

describe('formatTemplateLevel', () => {
  it('переводит уровень на русский', () => {
    expect(formatTemplateLevel('beginner')).toBe('Новичкам')
    expect(formatTemplateLevel('intermediate')).toBe('Средний уровень')
    expect(formatTemplateLevel('advanced')).toBe('Продвинутым')
  })
})

describe('filterTemplatesByLevel', () => {
  const catalog = [
    makeTemplate({ id: 'beginner-1', level: 'beginner' }),
    makeTemplate({ id: 'intermediate-1', level: 'intermediate' }),
    makeTemplate({ id: 'advanced-1', level: 'advanced' }),
  ]

  it('возвращает весь каталог для фильтра «Все»', () => {
    expect(filterTemplatesByLevel(catalog, 'all')).toEqual(catalog)
  })

  it('оставляет только шаблоны выбранного уровня', () => {
    expect(
      filterTemplatesByLevel(catalog, 'beginner').map((item) => item.id),
    ).toEqual(['beginner-1'])
    expect(
      filterTemplatesByLevel(catalog, 'intermediate').map((item) => item.id),
    ).toEqual(['intermediate-1'])
    expect(
      filterTemplatesByLevel(catalog, 'advanced').map((item) => item.id),
    ).toEqual(['advanced-1'])
  })

  it('не меняет исходный массив', () => {
    const snapshot = catalog.map((item) => item.id)

    const filtered = filterTemplatesByLevel(catalog, 'advanced')

    expect(filtered).not.toBe(catalog)
    expect(catalog.map((item) => item.id)).toEqual(snapshot)
  })

  it('содержит варианты для всех уровней', () => {
    expect(TEMPLATE_LEVEL_FILTERS.map((item) => item.value)).toEqual([
      'all',
      'beginner',
      'intermediate',
      'advanced',
    ])
  })
})

describe('countTemplateExercises', () => {
  it('суммирует упражнения по всем дням', () => {
    expect(countTemplateExercises(makeTemplate())).toBe(3)
    expect(
      countTemplateExercises(makeTemplate({ days: [] })),
    ).toBe(0)
  })
})

describe('formatTemplateSummary', () => {
  it('склоняет дни и упражнения', () => {
    expect(formatTemplateSummary(makeTemplate())).toBe(
      '2 дня в неделю · 3 упражнения',
    )
    expect(
      formatTemplateSummary(
        makeTemplate({ days_per_week: 1, days: [{ name: 'A', exercises: [makeExercise()] }] }),
      ),
    ).toBe('1 день в неделю · 1 упражнение')
    expect(
      formatTemplateSummary(
        makeTemplate({
          days_per_week: 5,
          days: [
            {
              name: 'A',
              exercises: Array.from({ length: 6 }, () => makeExercise()),
            },
          ],
        }),
      ),
    ).toBe('5 дней в неделю · 6 упражнений')
  })
})

describe('estimateTemplateMinutes', () => {
  it('считает время по подходам, отдыху и разминке', () => {
    // 3×(45+120)=495 сек ≈ 8.25 мин + 5 мин разминки = 13.25 → 15 мин.
    expect(
      estimateTemplateMinutes(
        makeTemplate({ days: [{ name: 'A', exercises: [makeExercise()] }] }),
      ),
    ).toBe(15)
  })

  it('не опускается ниже 10 минут и возвращает 0 без дней', () => {
    expect(
      estimateTemplateMinutes(
        makeTemplate({
          days: [
            {
              name: 'A',
              exercises: [makeExercise({ rest_seconds: 0, sets: 1 })],
            },
          ],
        }),
      ),
    ).toBe(10)
    expect(estimateTemplateMinutes(makeTemplate({ days: [] }))).toBe(0)
  })

  it('форматирует подпись длительности', () => {
    expect(formatTemplateDuration(makeTemplate())).toBe(
      '≈ 15 мин на тренировку',
    )
  })
})

describe('formatTemplateExercisePlan', () => {
  it('показывает подходы, повторения и отдых', () => {
    expect(formatTemplateExercisePlan(4, '6-8', 150)).toBe(
      '4×6-8 · отдых 150 сек',
    )
    expect(formatTemplateExercisePlan(3, '10-12', 120)).toBe(
      '3×10-12 · отдых 2 мин',
    )
    expect(formatTemplateExercisePlan(3, '30-45 сек', 60)).toBe(
      '3×30-45 сек · отдых 1 мин',
    )
    expect(formatTemplateExercisePlan(3, '10-15', 45)).toBe(
      '3×10-15 · отдых 45 сек',
    )
  })
})
