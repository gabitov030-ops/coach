// Чистые помощники расширенного питания:
// расчёт порций и рецептов, вода, штрихкоды и поиск по библиотеке.

export type NutrientValues = {
  calories: number
  protein: number
  fat: number
  carbs: number
}

export const NUTRIENT_KEYS = [
  'calories',
  'protein',
  'fat',
  'carbs',
] as const

// Быстрые кнопки добавления воды, мл.
export const WATER_QUICK_AMOUNTS = [200, 250, 500] as const

export const BARCODE_MIN_LENGTH = 8
export const BARCODE_MAX_LENGTH = 14

// Подписи приёмов пищи для списков и шаблонов.
export const MEAL_LABELS = {
  breakfast: 'Завтрак',
  lunch: 'Обед',
  dinner: 'Ужин',
  snack: 'Перекус',
} as const

export type MealTypeKey = keyof typeof MEAL_LABELS

// Округляем значение КБЖУ до двух знаков после запятой.
export function roundNutrient(value: number): number {
  if (!Number.isFinite(value)) {
    return 0
  }

  return Math.round(value * 100) / 100
}

// Оставляем в штрихкоде только цифры и ограничиваем длину.
export function sanitizeBarcodeInput(value: string): string {
  return value.replace(/\D/g, '').slice(0, BARCODE_MAX_LENGTH)
}

// Приводим штрихкод к формату backend: убираем пробелы и дефисы.
export function normalizeBarcode(value: string): string {
  return value.replace(/[\s-]/g, '').trim()
}

// Проверяем необязательный штрихкод. Пустая строка допустима.
export function validateBarcode(value: string): string | null {
  const normalized = normalizeBarcode(value)

  if (!normalized) {
    return null
  }

  if (
    !/^\d+$/.test(normalized) ||
    normalized.length < BARCODE_MIN_LENGTH ||
    normalized.length > BARCODE_MAX_LENGTH
  ) {
    return `Штрихкод должен содержать от ${BARCODE_MIN_LENGTH} до ${BARCODE_MAX_LENGTH} цифр.`
  }

  return null
}

// Считаем КБЖУ порции по значениям на 100 граммов.
export function calculatePortion(
  per100g: NutrientValues,
  amountG: number,
): NutrientValues {
  const multiplier = Number.isFinite(amountG) ? amountG / 100 : 0

  return {
    calories: roundNutrient(per100g.calories * multiplier),
    protein: roundNutrient(per100g.protein * multiplier),
    fat: roundNutrient(per100g.fat * multiplier),
    carbs: roundNutrient(per100g.carbs * multiplier),
  }
}

// Складываем КБЖУ нескольких позиций.
export function sumNutrients(items: NutrientValues[]): NutrientValues {
  const totals: NutrientValues = {
    calories: 0,
    protein: 0,
    fat: 0,
    carbs: 0,
  }

  for (const item of items) {
    for (const key of NUTRIENT_KEYS) {
      totals[key] += Number.isFinite(item[key]) ? item[key] : 0
    }
  }

  return {
    calories: roundNutrient(totals.calories),
    protein: roundNutrient(totals.protein),
    fat: roundNutrient(totals.fat),
    carbs: roundNutrient(totals.carbs),
  }
}

export type RecipeNutritionInput = {
  servings: number
  cookedWeightG: number | null
}

export type RecipeIngredientNutrition = NutrientValues & {
  amountG: number
}

export type RecipeNutrition = {
  totals: NutrientValues
  totalWeightG: number
  per100g: NutrientValues
  perServing: NutrientValues
}

// Считаем итог рецепта, КБЖУ на 100 г и на порцию.
// Вес готового блюда необязателен: без него берём сумму ингредиентов.
export function calculateRecipeNutrition(
  recipe: RecipeNutritionInput,
  ingredients: RecipeIngredientNutrition[],
): RecipeNutrition {
  const totals: NutrientValues = {
    calories: 0,
    protein: 0,
    fat: 0,
    carbs: 0,
  }
  let totalWeightG = 0

  for (const item of ingredients) {
    const amountG = Number.isFinite(item.amountG) && item.amountG > 0
      ? item.amountG
      : 0
    totalWeightG += amountG

    for (const key of NUTRIENT_KEYS) {
      const value = Number.isFinite(item[key]) ? item[key] : 0
      totals[key] += (value * amountG) / 100
    }
  }

  const roundedTotals = {
    calories: roundNutrient(totals.calories),
    protein: roundNutrient(totals.protein),
    fat: roundNutrient(totals.fat),
    carbs: roundNutrient(totals.carbs),
  }

  const basisWeight =
    recipe.cookedWeightG && recipe.cookedWeightG > 0
      ? recipe.cookedWeightG
      : totalWeightG
  const servings =
    Number.isFinite(recipe.servings) && recipe.servings > 0
      ? recipe.servings
      : 0

  const per100g: NutrientValues = {
    calories: basisWeight > 0
      ? roundNutrient((roundedTotals.calories / basisWeight) * 100)
      : 0,
    protein: basisWeight > 0
      ? roundNutrient((roundedTotals.protein / basisWeight) * 100)
      : 0,
    fat: basisWeight > 0
      ? roundNutrient((roundedTotals.fat / basisWeight) * 100)
      : 0,
    carbs: basisWeight > 0
      ? roundNutrient((roundedTotals.carbs / basisWeight) * 100)
      : 0,
  }
  const perServing: NutrientValues = {
    calories: servings > 0
      ? roundNutrient(roundedTotals.calories / servings)
      : 0,
    protein: servings > 0
      ? roundNutrient(roundedTotals.protein / servings)
      : 0,
    fat: servings > 0 ? roundNutrient(roundedTotals.fat / servings) : 0,
    carbs: servings > 0
      ? roundNutrient(roundedTotals.carbs / servings)
      : 0,
  }

  return {
    totals: roundedTotals,
    totalWeightG: Math.round(totalWeightG * 10) / 10,
    per100g,
    perServing,
  }
}

// Вес одной порции готового блюда в граммах: для быстрого ввода массы.
export function getRecipeServingWeight(recipe: {
  servings: number
  cooked_weight_g: number | null
  total_weight_g: number
}): number {
  if (!Number.isFinite(recipe.servings) || recipe.servings <= 0) {
    return 0
  }

  const basis =
    recipe.cooked_weight_g && recipe.cooked_weight_g > 0
      ? recipe.cooked_weight_g
      : recipe.total_weight_g

  return basis > 0 ? Math.round(basis / recipe.servings) : 0
}

export type WaterProgress = {
  ratio: number
  percent: number
  remainingMl: number
  isGoalReached: boolean
}

// Прогресс по воде: доля от цели, процент и остаток.
export function getWaterProgress(
  totalMl: number,
  goalMl: number,
): WaterProgress {
  const safeTotal = Math.max(0, Math.round(totalMl))
  const safeGoal = goalMl > 0 ? goalMl : 0
  const ratio = safeGoal > 0 ? safeTotal / safeGoal : 0
  const percent = Math.min(100, Math.round(ratio * 100))

  return {
    ratio,
    percent,
    remainingMl: Math.max(0, safeGoal - safeTotal),
    isGoalReached: safeGoal > 0 && safeTotal >= safeGoal,
  }
}

// Объём воды в привычном виде: «750 мл» или «1,25 л».
export function formatWaterVolume(ml: number): string {
  const safe = Math.max(0, Math.round(ml))

  if (safe < 1000) {
    return `${safe} мл`
  }

  const liters = Math.round((safe / 1000) * 100) / 100
  const text = Number.isInteger(liters)
    ? String(liters)
    : String(liters).replace('.', ',')

  return `${text} л`
}

// Поиск продукта по названию или штрихкоду (повторяет логику backend).
export function matchesFoodQuery(
  food: { name: string; barcode?: string | null },
  query: string,
): boolean {
  const text = query.trim().toLowerCase()

  if (!text) {
    return true
  }

  if (food.name.toLowerCase().includes(text)) {
    return true
  }

  if (!food.barcode) {
    return false
  }

  if (food.barcode.includes(text)) {
    return true
  }

  const digits = text.replace(/\D/g, '')

  return digits.length >= 3 && food.barcode.includes(digits)
}

export function filterFoods<T extends { name: string; barcode?: string | null }>(
  foods: T[],
  query: string,
): T[] {
  return foods.filter((food) => matchesFoodQuery(food, query))
}

// Поиск шаблона приёма пищи или рецепта по названию.
export function filterByQuery<T extends { name: string }>(
  items: T[],
  query: string,
): T[] {
  const text = query.trim().toLowerCase()

  if (!text) {
    return items
  }

  return items.filter((item) => item.name.toLowerCase().includes(text))
}

// Форматируем число для полей ввода без лишних нулей.
export function formatInputNumber(value: number): string {
  if (!Number.isFinite(value)) {
    return ''
  }

  return String(Math.round(value * 100) / 100)
}
