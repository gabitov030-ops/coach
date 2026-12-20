// Дневник питания: цели, продукты, записи, вода, рецепты и шаблоны приёмов.

import { api } from '@/lib/api-client'

export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack'

export type NutritionTargets = {
  calories: number
  protein: number
  fat: number
  carbs: number
  water_goal_ml: number
  updated_at?: string
}

export type NutritionTotals = {
  calories: number
  protein: number
  fat: number
  carbs: number
}

export type NutritionFood = {
  id: number
  name: string
  calories: number
  protein: number
  fat: number
  carbs: number
  barcode: string | null
  created_at?: string
  updated_at?: string
}

export type NutritionEntry = {
  id: number
  food_id: number | null
  recipe_id: number | null
  entry_date: string
  meal_type: MealType
  food_name: string
  amount_g: number
  calories: number
  protein: number
  fat: number
  carbs: number
  created_at?: string
}

export type NutritionDay = {
  date: string
  targets: NutritionTargets
  totals: NutritionTotals
  entries: NutritionEntry[]
}

export type NutritionHistoryItem = {
  date: string
  calories: number
  protein: number
  fat: number
  carbs: number
  entries_count: number
}

export type NutritionWaterEntry = {
  id: number
  amount_ml: number
  created_at?: string
}

export type NutritionWaterDay = {
  date: string
  total_ml: number
  goal_ml: number
  entries: NutritionWaterEntry[]
}

export type RecipeItemInput = {
  food_id: number
  amount_g: number
}

// Ингредиент рецепта: КБЖУ указаны на 100 г продукта.
export type NutritionRecipeItem = NutritionTotals & {
  id: number
  food_id: number | null
  name: string
  amount_g: number
}

export type NutritionRecipe = {
  id: number
  name: string
  servings: number
  cooked_weight_g: number | null
  total_weight_g: number
  totals: NutritionTotals
  per_100g: NutritionTotals
  per_serving: NutritionTotals
  items: NutritionRecipeItem[]
  created_at?: string
  updated_at?: string
}

export type RecipePayload = {
  name: string
  servings: number
  cooked_weight_g?: number | null
  items: RecipeItemInput[]
}

export type MealTemplateItem = NutritionTotals & {
  id: number
  food_id: number | null
  recipe_id: number | null
  name: string
  amount_g: number
}

export type NutritionMealTemplate = {
  id: number
  name: string
  meal_type: MealType
  items: MealTemplateItem[]
  totals: NutritionTotals
  created_at?: string
  updated_at?: string
}

export type MealTemplateApplyPayload = {
  entry_date: string
  meal_type?: MealType
}

export type MealTemplateApplyResult = {
  message: string
  template_id: number
  entry_date: string
  meal_type: MealType
  created: number
}

export type FoodPayload = {
  name: string
  calories: number
  protein: number
  fat: number
  carbs: number
  barcode?: string | null
}

export type EntryPayload = {
  food_id?: number | null
  recipe_id?: number | null
  amount_g: number
  meal_type: MealType
  entry_date: string
}

export type NutritionTargetsPayload = NutritionTotals & {
  water_goal_ml?: number
}

export function getNutritionDay(date: string): Promise<NutritionDay> {
  return api.get<NutritionDay>(
    `/training/nutrition/day?date=${encodeURIComponent(date)}`,
  )
}

export function getNutritionFoods(search?: string): Promise<NutritionFood[]> {
  const query = search?.trim()
    ? `?search=${encodeURIComponent(search.trim())}`
    : ''

  return api.get<NutritionFood[]>(`/training/nutrition/foods${query}`)
}

export function createNutritionFood(
  payload: FoodPayload,
): Promise<NutritionFood> {
  return api.post<NutritionFood>('/training/nutrition/foods', payload)
}

export function updateNutritionFood(
  foodId: number,
  payload: Partial<FoodPayload>,
): Promise<NutritionFood> {
  return api.patch<NutritionFood>(
    `/training/nutrition/foods/${foodId}`,
    payload,
  )
}

export function deleteNutritionFood(foodId: number): Promise<void> {
  return api.delete(`/training/nutrition/foods/${foodId}`)
}

export function saveNutritionTargets(
  targets: NutritionTargetsPayload,
): Promise<NutritionTargets> {
  return api.put<NutritionTargets>('/training/nutrition/targets', targets)
}

export function createNutritionEntry(
  payload: EntryPayload,
): Promise<NutritionEntry> {
  return api.post<NutritionEntry>('/training/nutrition/entries', payload)
}

export function updateNutritionEntry(
  entryId: number,
  payload: Partial<EntryPayload>,
): Promise<NutritionEntry> {
  return api.patch<NutritionEntry>(
    `/training/nutrition/entries/${entryId}`,
    payload,
  )
}

export function deleteNutritionEntry(entryId: number): Promise<void> {
  return api.delete(`/training/nutrition/entries/${entryId}`)
}

export function getNutritionHistory(
  dateFrom: string,
  dateTo: string,
): Promise<NutritionHistoryItem[]> {
  return api.get<NutritionHistoryItem[]>(
    `/training/nutrition/history?date_from=${encodeURIComponent(dateFrom)}` +
      `&date_to=${encodeURIComponent(dateTo)}`,
  )
}

// ============================================
// ВОДА
// ============================================

export function getNutritionWater(date: string): Promise<NutritionWaterDay> {
  return api.get<NutritionWaterDay>(
    `/training/nutrition/water?date=${encodeURIComponent(date)}`,
  )
}

export function addNutritionWater(
  entryDate: string,
  amountMl: number,
): Promise<NutritionWaterDay> {
  return api.post<NutritionWaterDay>('/training/nutrition/water', {
    entry_date: entryDate,
    amount_ml: amountMl,
  })
}

export function deleteNutritionWater(
  logId: number,
): Promise<NutritionWaterDay> {
  return api.delete<NutritionWaterDay>(`/training/nutrition/water/${logId}`)
}

// ============================================
// РЕЦЕПТЫ
// ============================================

export function getNutritionRecipes(): Promise<NutritionRecipe[]> {
  return api.get<NutritionRecipe[]>('/training/nutrition/recipes')
}

export function createNutritionRecipe(
  payload: RecipePayload,
): Promise<NutritionRecipe> {
  return api.post<NutritionRecipe>('/training/nutrition/recipes', payload)
}

export function updateNutritionRecipe(
  recipeId: number,
  payload: Partial<RecipePayload>,
): Promise<NutritionRecipe> {
  return api.patch<NutritionRecipe>(
    `/training/nutrition/recipes/${recipeId}`,
    payload,
  )
}

export function deleteNutritionRecipe(recipeId: number): Promise<void> {
  return api.delete(`/training/nutrition/recipes/${recipeId}`)
}

// ============================================
// ШАБЛОНЫ ПРИЁМОВ ПИЩИ
// ============================================

export function getMealTemplates(): Promise<NutritionMealTemplate[]> {
  return api.get<NutritionMealTemplate[]>(
    '/training/nutrition/meal-templates',
  )
}

export function createMealTemplateFromMeal(payload: {
  name: string
  entry_date: string
  meal_type: MealType
}): Promise<NutritionMealTemplate> {
  return api.post<NutritionMealTemplate>(
    '/training/nutrition/meal-templates/from-meal',
    payload,
  )
}

export function applyMealTemplate(
  templateId: number,
  payload: MealTemplateApplyPayload,
): Promise<MealTemplateApplyResult> {
  return api.post<MealTemplateApplyResult>(
    `/training/nutrition/meal-templates/${templateId}/apply`,
    payload,
  )
}

export function deleteMealTemplate(templateId: number): Promise<void> {
  return api.delete(`/training/nutrition/meal-templates/${templateId}`)
}
