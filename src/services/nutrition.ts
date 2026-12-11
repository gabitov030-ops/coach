// Дневник питания: цели, продукты и записи по дням.

import { api } from '@/lib/api-client'

export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack'

export type NutritionTargets = {
  calories: number
  protein: number
  fat: number
  carbs: number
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
  created_at?: string
  updated_at?: string
}

export type NutritionEntry = {
  id: number
  food_id: number | null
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

export type FoodPayload = {
  name: string
  calories: number
  protein: number
  fat: number
  carbs: number
}

export type EntryPayload = {
  food_id: number
  amount_g: number
  meal_type: MealType
  entry_date: string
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
  targets: NutritionTotals,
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
