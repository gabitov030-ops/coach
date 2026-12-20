// Тесты чистых помощников питания: штрихкоды, порции, рецепты и вода.

import { describe, expect, it } from 'vitest'

import {
  calculatePortion,
  calculateRecipeNutrition,
  filterByQuery,
  filterFoods,
  formatInputNumber,
  formatWaterVolume,
  getRecipeServingWeight,
  getWaterProgress,
  matchesFoodQuery,
  normalizeBarcode,
  roundNutrient,
  sanitizeBarcodeInput,
  sumNutrients,
  validateBarcode,
} from '../nutrition'

describe('штрихкоды', () => {
  it('очищает ввод и ограничивает длину', () => {
    expect(sanitizeBarcodeInput('4601 2345-67890abc')).toBe('4601234567890')
    expect(sanitizeBarcodeInput('123456789012345678')).toHaveLength(14)
    expect(normalizeBarcode(' 4601234567890 ')).toBe('4601234567890')
    expect(normalizeBarcode('460 123 456 7890')).toBe('4601234567890')
  })

  it('проверяет необязательный штрихкод', () => {
    expect(validateBarcode('')).toBeNull()
    expect(validateBarcode('   ')).toBeNull()
    expect(validateBarcode('4601234567890')).toBeNull()
    expect(validateBarcode('12345678')).toBeNull()
    expect(validateBarcode('12345678901234')).toBeNull()
    expect(validateBarcode('1234567')).toContain('от 8 до 14')
    expect(validateBarcode('123456789012345')).toContain('от 8 до 14')
    expect(validateBarcode('4601abc')).toContain('от 8 до 14')
  })
})

describe('расчёт КБЖУ', () => {
  const per100g = { calories: 120, protein: 18, fat: 5, carbs: 3 }

  it('округляет значения до двух знаков', () => {
    expect(roundNutrient(12.345)).toBe(12.35)
    expect(roundNutrient(Number.NaN)).toBe(0)
  })

  it('считает порцию по массе', () => {
    expect(calculatePortion(per100g, 150)).toEqual({
      calories: 180,
      protein: 27,
      fat: 7.5,
      carbs: 4.5,
    })
    expect(calculatePortion(per100g, 0)).toEqual({
      calories: 0,
      protein: 0,
      fat: 0,
      carbs: 0,
    })
  })

  it('складывает позиции', () => {
    expect(
      sumNutrients([
        { calories: 100.5, protein: 10, fat: 5, carbs: 20 },
        { calories: 50.25, protein: 2, fat: 1, carbs: 3 },
      ]),
    ).toEqual({ calories: 150.75, protein: 12, fat: 6, carbs: 23 })
  })
})

describe('рецепты', () => {
  it('считает итог, на 100 г готового блюда и на порцию', () => {
    const result = calculateRecipeNutrition(
      { servings: 4, cookedWeightG: 300 },
      [
        { amountG: 300, calories: 120, protein: 18, fat: 5, carbs: 3 },
        { amountG: 100, calories: 150, protein: 12, fat: 10, carbs: 1 },
      ],
    )

    expect(result.totals).toEqual({
      calories: 510,
      protein: 66,
      fat: 25,
      carbs: 10,
    })
    expect(result.totalWeightG).toBe(400)
    expect(result.per100g).toEqual({
      calories: 170,
      protein: 22,
      fat: 8.33,
      carbs: 3.33,
    })
    expect(result.perServing).toEqual({
      calories: 127.5,
      protein: 16.5,
      fat: 6.25,
      carbs: 2.5,
    })
  })

  it('без веса готового блюда берёт сумму ингредиентов', () => {
    const result = calculateRecipeNutrition(
      { servings: 1, cookedWeightG: null },
      [{ amountG: 200, calories: 150, protein: 12, fat: 10, carbs: 1 }],
    )

    expect(result.per100g).toEqual({
      calories: 150,
      protein: 12,
      fat: 10,
      carbs: 1,
    })
    expect(result.perServing).toEqual(result.totals)
  })

  it('не ломается на пустом или нулевом вводе', () => {
    const empty = calculateRecipeNutrition(
      { servings: 0, cookedWeightG: 0 },
      [],
    )

    expect(empty.totals).toEqual({ calories: 0, protein: 0, fat: 0, carbs: 0 })
    expect(empty.per100g).toEqual({
      calories: 0,
      protein: 0,
      fat: 0,
      carbs: 0,
    })
    expect(empty.perServing).toEqual({
      calories: 0,
      protein: 0,
      fat: 0,
      carbs: 0,
    })
  })

  it('считает вес порции для быстрого ввода', () => {
    expect(
      getRecipeServingWeight({
        servings: 4,
        cooked_weight_g: 900,
        total_weight_g: 1000,
      }),
    ).toBe(225)
    expect(
      getRecipeServingWeight({
        servings: 2,
        cooked_weight_g: null,
        total_weight_g: 500,
      }),
    ).toBe(250)
    expect(
      getRecipeServingWeight({
        servings: 0,
        cooked_weight_g: null,
        total_weight_g: 500,
      }),
    ).toBe(0)
  })
})

describe('вода', () => {
  it('считает прогресс, процент и остаток', () => {
    expect(getWaterProgress(500, 2000)).toEqual({
      ratio: 0.25,
      percent: 25,
      remainingMl: 1500,
      isGoalReached: false,
    })
    expect(getWaterProgress(2500, 2000)).toEqual({
      ratio: 1.25,
      percent: 100,
      remainingMl: 0,
      isGoalReached: true,
    })
    expect(getWaterProgress(100, 0)).toEqual({
      ratio: 0,
      percent: 0,
      remainingMl: 0,
      isGoalReached: false,
    })
  })

  it('форматирует объём', () => {
    expect(formatWaterVolume(0)).toBe('0 мл')
    expect(formatWaterVolume(750)).toBe('750 мл')
    expect(formatWaterVolume(1000)).toBe('1 л')
    expect(formatWaterVolume(1250)).toBe('1,25 л')
    expect(formatWaterVolume(2000)).toBe('2 л')
  })
})

describe('поиск по библиотеке', () => {
  const foods = [
    { name: 'Творог 5%', barcode: '4601234567890' },
    { name: 'Гречка', barcode: null },
    { name: 'Йогурт', barcode: '2000000000015' },
  ]

  it('ищет по названию и штрихкоду', () => {
    expect(matchesFoodQuery(foods[0], 'творог')).toBe(true)
    expect(matchesFoodQuery(foods[0], '4601234567890')).toBe(true)
    expect(matchesFoodQuery(foods[0], '0123456')).toBe(true)
    // Как и backend, ищем по подстроке штрихкода.
    expect(matchesFoodQuery(foods[0], '01')).toBe(true)
    expect(matchesFoodQuery(foods[1], '01')).toBe(false)
    expect(matchesFoodQuery(foods[0], '99')).toBe(false)
    expect(matchesFoodQuery(foods[2], '2000')).toBe(true)
    expect(filterFoods(foods, '')).toHaveLength(3)
    expect(filterFoods(foods, 'йогурт')).toEqual([foods[2]])
    expect(filterFoods(foods, '460123')).toEqual([foods[0]])
  })

  it('фильтрует рецепты и шаблоны по названию', () => {
    const items = [{ name: 'Омлет' }, { name: 'Овсянка' }]
    expect(filterByQuery(items, '')).toHaveLength(2)
    expect(filterByQuery(items, 'о')).toHaveLength(2)
    expect(filterByQuery(items, 'омл')).toEqual([items[0]])
  })

  it('форматирует числа для полей ввода', () => {
    expect(formatInputNumber(127.5)).toBe('127.5')
    expect(formatInputNumber(100)).toBe('100')
    expect(formatInputNumber(Number.NaN)).toBe('')
  })
})
