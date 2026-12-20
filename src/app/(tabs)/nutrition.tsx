// Дневник питания: калории, БЖУ, вода, приёмы пищи, рецепты, шаблоны и цели.
//
// Экран работает с backend: день, история, вода, библиотека продуктов,
// рецепты, шаблоны приёмов пищи и дневные цели. Все изменения сразу
// попадают в кэш TanStack Query.

import { Ionicons } from '@expo/vector-icons'
import {
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import {
  Pressable,
  RefreshControl,
  ScrollView,
  View,
} from 'react-native'

import { BarcodeScannerPanel } from '@/components/nutrition/barcode-scanner'
import {
  NutritionLibrarySheet,
  type FoodFormPrefill,
  type LibraryOpenRequest,
  type LibraryTab,
} from '@/components/nutrition/nutrition-library-sheet'
import { WaterCard } from '@/components/nutrition/water-card'
import {
  AppText,
  Badge,
  Button,
  Card,
  Divider,
  EmptyState,
  ErrorState,
  IconButton,
  LoadingState,
  ProgressBar,
  Screen,
  SectionHeader,
  SegmentedControl,
  Sheet,
  TextField,
} from '@/components/ui'
import { getCachedBarcodeProducts } from '@/lib/barcode-cache'
import {
  findBarcodeProduct,
  getBarcodeProductLabel,
  type BarcodeProduct,
} from '@/lib/barcode-catalog'
import {
  addDays,
  parseApiDate,
  todayApiDate,
} from '@/lib/dates'
import { confirmAction, showMessage } from '@/lib/dialogs'
import {
  formatDate,
  formatNumber,
  pluralize,
} from '@/lib/format'
import {
  calculatePortion,
  filterByQuery,
  filterFoods,
  formatWaterVolume,
  getRecipeServingWeight,
  MEAL_LABELS,
} from '@/lib/nutrition'
import { queryKeys } from '@/lib/query-keys'
import {
  addNutritionWater,
  applyMealTemplate,
  createMealTemplateFromMeal,
  createNutritionEntry,
  deleteNutritionEntry,
  deleteNutritionWater,
  getMealTemplates,
  getNutritionDay,
  getNutritionFoods,
  getNutritionHistory,
  getNutritionRecipes,
  getNutritionWater,
  saveNutritionTargets,
  updateNutritionEntry,
  type EntryPayload,
  type MealType,
  type NutritionEntry,
  type NutritionFood,
  type NutritionRecipe,
} from '@/services/nutrition'
import { makeStyles, useTheme } from '@/theme'

const MEALS: {
  value: MealType
  label: string
  short: string
  icon: keyof typeof Ionicons.glyphMap
}[] = [
  { value: 'breakfast', label: MEAL_LABELS.breakfast, short: 'Завтрак', icon: 'sunny-outline' },
  { value: 'lunch', label: MEAL_LABELS.lunch, short: 'Обед', icon: 'restaurant-outline' },
  { value: 'dinner', label: MEAL_LABELS.dinner, short: 'Ужин', icon: 'moon-outline' },
  { value: 'snack', label: MEAL_LABELS.snack, short: 'Перекус', icon: 'cafe-outline' },
]

type EntrySource = 'food' | 'recipe'

function toNumber(value: string, fallback = 0): number {
  const parsed = Number(value.replace(',', '.').trim())

  return Number.isFinite(parsed) ? parsed : fallback
}

export default function NutritionScreen() {
  const theme = useTheme()
  const styles = useStyles()
  const queryClient = useQueryClient()

  const today = todayApiDate()
  const [selectedDate, setSelectedDate] = useState(today)
  const [refreshing, setRefreshing] = useState(false)
  const [cachedProducts, setCachedProducts] = useState<BarcodeProduct[]>([])

  // Шторка записи дневника.
  const [entrySheetVisible, setEntrySheetVisible] = useState(false)
  const [editingEntry, setEditingEntry] = useState<NutritionEntry | null>(null)
  const [entryMeal, setEntryMeal] = useState<MealType>('breakfast')
  const [entrySource, setEntrySource] = useState<EntrySource>('food')
  const [selectedFoodId, setSelectedFoodId] = useState<number | null>(null)
  const [selectedRecipeId, setSelectedRecipeId] = useState<number | null>(null)
  const [amount, setAmount] = useState('100')
  const [entrySearch, setEntrySearch] = useState('')
  const [entryScannerOpen, setEntryScannerOpen] = useState(false)

  // Шторка библиотеки: продукты, рецепты, шаблоны приёмов пищи.
  const [libraryVisible, setLibraryVisible] = useState(false)
  const [libraryTab, setLibraryTab] = useState<LibraryTab>('foods')
  const [libraryRequest, setLibraryRequest] =
    useState<LibraryOpenRequest | null>(null)

  // Шторка сохранения приёма пищи как шаблона.
  const [saveTemplateMeal, setSaveTemplateMeal] = useState<MealType | null>(null)
  const [templateName, setTemplateName] = useState('')

  // Шторка целей.
  const [targetsSheetVisible, setTargetsSheetVisible] = useState(false)
  const [targetsForm, setTargetsForm] = useState({
    calories: '',
    protein: '',
    fat: '',
    carbs: '',
    water: '',
  })

  // Личный кэш штрихкодов в AsyncStorage нужен для офлайн-подсказок.
  useEffect(() => {
    let active = true

    void getCachedBarcodeProducts().then((items) => {
      if (active) {
        setCachedProducts(items)
      }
    })

    return () => {
      active = false
    }
  }, [])

  const weekStart = useMemo(() => addDays(today, -6), [today])

  const dayQuery = useQuery({
    queryKey: queryKeys.nutrition.day(selectedDate),
    queryFn: () => getNutritionDay(selectedDate),
  })

  const foodsQuery = useQuery({
    queryKey: queryKeys.nutrition.foods(''),
    queryFn: () => getNutritionFoods(),
  })

  const historyQuery = useQuery({
    queryKey: queryKeys.nutrition.history(weekStart, today),
    queryFn: () => getNutritionHistory(weekStart, today),
  })

  const waterQuery = useQuery({
    queryKey: queryKeys.nutrition.water(selectedDate),
    queryFn: () => getNutritionWater(selectedDate),
  })

  const recipesQuery = useQuery({
    queryKey: queryKeys.nutrition.recipes,
    queryFn: getNutritionRecipes,
  })

  const templatesQuery = useQuery({
    queryKey: queryKeys.nutrition.mealTemplates,
    queryFn: getMealTemplates,
  })

  const day = dayQuery.data
  const water = waterQuery.data
  const foods = useMemo(
    () => foodsQuery.data ?? [],
    [foodsQuery.data],
  )
  const recipes = useMemo(
    () => recipesQuery.data ?? [],
    [recipesQuery.data],
  )
  const mealTemplates = useMemo(
    () => templatesQuery.data ?? [],
    [templatesQuery.data],
  )
  const history = useMemo(
    () => historyQuery.data ?? [],
    [historyQuery.data],
  )

  const selectedFood = useMemo(
    () => foods.find((food) => food.id === selectedFoodId) ?? null,
    [foods, selectedFoodId],
  )

  const selectedRecipe = useMemo(
    () => recipes.find((recipe) => recipe.id === selectedRecipeId) ?? null,
    [recipes, selectedRecipeId],
  )

  const filteredFoods = useMemo(
    () => filterFoods(foods, entrySearch),
    [foods, entrySearch],
  )

  const filteredRecipes = useMemo(
    () => filterByQuery(recipes, entrySearch),
    [recipes, entrySearch],
  )

  const entriesByMeal = useMemo(() => {
    const map = new Map<MealType, NutritionEntry[]>()

    for (const meal of MEALS) {
      map.set(meal.value, [])
    }

    for (const entry of day?.entries ?? []) {
      const list = map.get(entry.meal_type)
      if (list) {
        list.push(entry)
      }
    }

    return map
  }, [day])

  const historyByDate = useMemo(() => {
    const map = new Map<string, number>()

    for (const item of history) {
      map.set(item.date, item.calories)
    }

    return map
  }, [history])

  const amountValue = toNumber(amount)
  const previewPer100g =
    entrySource === 'recipe'
      ? selectedRecipe?.per_100g ?? null
      : selectedFood
  const entryPreview = previewPer100g
    ? calculatePortion(previewPer100g, Math.max(0, amountValue))
    : null
  const selectedSourceName =
    entrySource === 'recipe' ? selectedRecipe?.name : selectedFood?.name

  function invalidateNutrition() {
    return Promise.all([
      queryClient.invalidateQueries({ queryKey: ['nutrition'] }),
      queryClient.invalidateQueries({ queryKey: ['motivation'] }),
    ])
  }

  function refreshCachedProducts() {
    void getCachedBarcodeProducts().then(setCachedProducts)
  }

  const addWaterMutation = useMutation({
    mutationFn: (amountMl: number) => addNutritionWater(selectedDate, amountMl),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKeys.nutrition.water(data.date), data)
    },
    onError: (error) => {
      showMessage(
        'Не удалось добавить воду',
        error instanceof Error ? error.message : 'Попробуй ещё раз.',
      )
    },
  })

  const undoWaterMutation = useMutation({
    mutationFn: (logId: number) => deleteNutritionWater(logId),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKeys.nutrition.water(data.date), data)
    },
    onError: (error) => {
      showMessage(
        'Не удалось отменить добавление',
        error instanceof Error ? error.message : 'Попробуй ещё раз.',
      )
    },
  })

  const saveEntryMutation = useMutation({
    mutationFn: async () => {
      if (!Number.isFinite(amountValue) || amountValue <= 0) {
        throw new Error('Укажи массу порции в граммах.')
      }

      const roundedAmount = Math.max(1, Math.round(amountValue))

      if (editingEntry) {
        const payload: Partial<EntryPayload> = {
          amount_g: roundedAmount,
          meal_type: entryMeal,
          entry_date: selectedDate,
        }

        if (entrySource === 'food' && selectedFoodId) {
          payload.food_id = selectedFoodId
          payload.recipe_id = null
        } else if (entrySource === 'recipe' && selectedRecipeId) {
          payload.recipe_id = selectedRecipeId
          payload.food_id = null
        }

        return updateNutritionEntry(editingEntry.id, payload)
      }

      if (entrySource === 'recipe') {
        if (!selectedRecipeId) {
          throw new Error('Выбери рецепт из списка.')
        }

        return createNutritionEntry({
          recipe_id: selectedRecipeId,
          amount_g: roundedAmount,
          meal_type: entryMeal,
          entry_date: selectedDate,
        })
      }

      if (!selectedFoodId) {
        throw new Error('Выбери продукт из списка.')
      }

      return createNutritionEntry({
        food_id: selectedFoodId,
        amount_g: roundedAmount,
        meal_type: entryMeal,
        entry_date: selectedDate,
      })
    },
    onSuccess: async () => {
      setEntrySheetVisible(false)
      resetEntryForm()
      await invalidateNutrition()
    },
    onError: (error) => {
      showMessage(
        'Не удалось сохранить',
        error instanceof Error ? error.message : 'Попробуй ещё раз.',
      )
    },
  })

  const deleteEntryMutation = useMutation({
    mutationFn: (entryId: number) => deleteNutritionEntry(entryId),
    onSuccess: async () => {
      setEntrySheetVisible(false)
      await invalidateNutrition()
    },
    onError: (error) => {
      showMessage(
        'Не удалось удалить',
        error instanceof Error ? error.message : 'Попробуй ещё раз.',
      )
    },
  })

  const applyTemplateMutation = useMutation({
    mutationFn: (templateId: number) =>
      applyMealTemplate(templateId, {
        entry_date: selectedDate,
        meal_type: entryMeal,
      }),
    onSuccess: async () => {
      setEntrySheetVisible(false)
      resetEntryForm()
      await invalidateNutrition()
    },
    onError: (error) => {
      showMessage(
        'Не удалось добавить шаблон',
        error instanceof Error ? error.message : 'Попробуй ещё раз.',
      )
    },
  })

  const saveTemplateMutation = useMutation({
    mutationFn: async () => {
      if (!saveTemplateMeal) {
        throw new Error('Не выбран приём пищи.')
      }

      const name = templateName.trim()

      if (!name) {
        throw new Error('Укажи название шаблона.')
      }

      if (name.length > 80) {
        throw new Error('Название шаблона слишком длинное.')
      }

      return createMealTemplateFromMeal({
        name,
        entry_date: selectedDate,
        meal_type: saveTemplateMeal,
      })
    },
    onSuccess: async () => {
      setSaveTemplateMeal(null)
      setTemplateName('')
      await queryClient.invalidateQueries({
        queryKey: ['nutrition', 'meal-templates'],
      })
    },
    onError: (error) => {
      showMessage(
        'Не удалось сохранить шаблон',
        error instanceof Error ? error.message : 'Попробуй ещё раз.',
      )
    },
  })

  const targetsMutation = useMutation({
    mutationFn: () => {
      const waterGoal = Math.round(
        toNumber(targetsForm.water, day?.targets.water_goal_ml ?? 2000),
      )

      if (waterGoal < 100 || waterGoal > 10000) {
        throw new Error('Цель по воде должна быть от 100 до 10 000 мл.')
      }

      return saveNutritionTargets({
        calories: Math.max(1, toNumber(targetsForm.calories)),
        protein: Math.max(0, toNumber(targetsForm.protein)),
        fat: Math.max(0, toNumber(targetsForm.fat)),
        carbs: Math.max(0, toNumber(targetsForm.carbs)),
        water_goal_ml: waterGoal,
      })
    },
    onSuccess: async () => {
      setTargetsSheetVisible(false)
      await invalidateNutrition()
    },
    onError: (error) => {
      showMessage(
        'Не удалось сохранить цели',
        error instanceof Error ? error.message : 'Попробуй ещё раз.',
      )
    },
  })

  function resetEntryForm() {
    setEditingEntry(null)
    setEntrySource('food')
    setSelectedFoodId(null)
    setSelectedRecipeId(null)
    setEntrySearch('')
    setAmount('100')
    setEntryScannerOpen(false)
  }

  function openAddEntry(meal: MealType) {
    resetEntryForm()
    setEntryMeal(meal)
    setEntrySheetVisible(true)
  }

  function openEditEntry(entry: NutritionEntry) {
    setEditingEntry(entry)
    setEntryMeal(entry.meal_type)
    setEntrySource(entry.recipe_id ? 'recipe' : 'food')
    setSelectedFoodId(entry.food_id)
    setSelectedRecipeId(entry.recipe_id)
    setEntrySearch('')
    setAmount(String(Math.round(entry.amount_g)))
    setEntryScannerOpen(false)
    setEntrySheetVisible(true)
  }

  function confirmDeleteEntry(entry: NutritionEntry) {
    confirmAction({
      title: 'Удалить запись?',
      message: `${entry.food_name} · ${Math.round(entry.calories)} ккал`,
      onConfirm: () => deleteEntryMutation.mutate(entry.id),
    })
  }

  function openTargets() {
    setTargetsForm({
      calories: String(Math.round(day?.targets.calories ?? 2500)),
      protein: String(Math.round(day?.targets.protein ?? 150)),
      fat: String(Math.round(day?.targets.fat ?? 80)),
      carbs: String(Math.round(day?.targets.carbs ?? 295)),
      water: String(Math.round(day?.targets.water_goal_ml ?? 2000)),
    })
    setTargetsSheetVisible(true)
  }

  function openLibrary(
    tab: LibraryTab = 'foods',
    request?: Omit<LibraryOpenRequest, 'id'>,
  ) {
    setLibraryTab(tab)
    setLibraryRequest(request ? { ...request, id: Date.now() } : null)
    setLibraryVisible(true)
  }

  function handleCloseLibrary() {
    setLibraryVisible(false)
    setLibraryRequest(null)
    refreshCachedProducts()
  }

  function handleFoodCreatedForEntry(food: NutritionFood) {
    setLibraryVisible(false)
    setLibraryRequest(null)
    setEntrySource('food')
    setSelectedFoodId(food.id)
    setSelectedRecipeId(null)
    setEntrySearch('')
    setEntryScannerOpen(false)
    setEntrySheetVisible(true)
    refreshCachedProducts()
  }

  function handleRecipeCreatedForEntry(recipe: NutritionRecipe) {
    setLibraryVisible(false)
    setLibraryRequest(null)
    setEntrySource('recipe')
    setSelectedRecipeId(recipe.id)
    setSelectedFoodId(null)
    setEntrySearch('')
    setEntryScannerOpen(false)

    const servingWeight = getRecipeServingWeight(recipe)

    if (servingWeight > 0) {
      setAmount(String(servingWeight))
    }

    setEntrySheetVisible(true)
  }

  function openNewFoodFromEntry() {
    const prefill: FoodFormPrefill = entrySearch.trim()
      ? { name: entrySearch.trim() }
      : {}

    setEntrySheetVisible(false)
    openLibrary('foods', { forEntry: true, foodPrefill: prefill })
  }

  function openNewRecipeFromEntry() {
    setEntrySheetVisible(false)
    openLibrary('recipes', { forEntry: true, recipeNew: true })
  }

  function handleEntryBarcode(barcode: string) {
    setEntryScannerOpen(false)

    // 1. Продукт уже есть в личной библиотеке — выбираем его.
    const existingFood = foods.find((food) => food.barcode === barcode)

    if (existingFood) {
      setEntrySource('food')
      setSelectedFoodId(existingFood.id)
      setSelectedRecipeId(null)
      setEntrySearch('')
      return
    }

    // 2. Ищем в личном кэше и встроенном офлайн-каталоге.
    const product = findBarcodeProduct(barcode, cachedProducts)
    const foodPrefill: FoodFormPrefill = product
      ? {
          name: getBarcodeProductLabel(product),
          barcode,
          calories: product.calories,
          protein: product.protein,
          fat: product.fat,
          carbs: product.carbs,
        }
      : { barcode }

    // 3. Открываем форму нового продукта; после сохранения вернёмся в дневник.
    setEntrySheetVisible(false)
    openLibrary('foods', { forEntry: true, foodPrefill })
  }

  function handleSelectRecipe(recipe: NutritionRecipe) {
    setSelectedRecipeId(recipe.id)

    if (!editingEntry) {
      const servingWeight = getRecipeServingWeight(recipe)

      if (servingWeight > 0) {
        setAmount(String(servingWeight))
      }
    }
  }

  function openSaveTemplate(mealType: MealType) {
    const label =
      MEALS.find((meal) => meal.value === mealType)?.label ?? 'Приём пищи'

    setSaveTemplateMeal(mealType)
    setTemplateName(label)
  }

  function handleUndoWater() {
    const lastEntry = water?.entries[water.entries.length - 1]

    if (lastEntry) {
      undoWaterMutation.mutate(lastEntry.id)
    }
  }

  async function handleRefresh() {
    setRefreshing(true)

    try {
      await queryClient.invalidateQueries({ queryKey: ['nutrition'] })
    } finally {
      setRefreshing(false)
    }
  }

  const isToday = selectedDate === today

  function renderCaloriesCard() {
    if (dayQuery.isPending) {
      return (
        <Card>
          <LoadingState compact title="Считаем калории…" />
        </Card>
      )
    }

    if (dayQuery.isError || !day) {
      return (
        <Card>
          <ErrorState
            compact
            title="Дневник недоступен"
            description={dayQuery.error?.message}
            onRetry={() => dayQuery.refetch()}
          />
        </Card>
      )
    }

    const caloriesLeft = Math.max(
      0,
      day.targets.calories - day.totals.calories,
    )
    const overTarget = day.totals.calories > day.targets.calories
    const progress =
      day.targets.calories > 0
        ? day.totals.calories / day.targets.calories
        : 0

    const macros = [
      {
        label: 'Белки',
        value: day.totals.protein,
        target: day.targets.protein,
        color: theme.colors.success,
      },
      {
        label: 'Жиры',
        value: day.totals.fat,
        target: day.targets.fat,
        color: theme.colors.warning,
      },
      {
        label: 'Углеводы',
        value: day.totals.carbs,
        target: day.targets.carbs,
        color: theme.colors.info,
      },
    ]

    return (
      <Card variant="accent" style={styles.caloriesCard}>
        <View style={styles.caloriesTop}>
          <View>
            <AppText variant="overline" tone="accent">
              {overTarget ? 'ПЕРЕБОР' : 'ОСТАЛОСЬ'}
            </AppText>

            <View style={styles.valueRow}>
              <AppText variant="display">
                {formatNumber(
                  Math.round(
                    overTarget ? day.totals.calories - day.targets.calories : caloriesLeft,
                  ),
                )}
              </AppText>
              <AppText variant="caption" tone="muted" style={styles.unit}>
                ккал
              </AppText>
            </View>
          </View>

          <Badge
            label={`${formatNumber(Math.round(day.totals.calories))} / ${formatNumber(
              Math.round(day.targets.calories),
            )}`}
            tone={overTarget ? 'danger' : 'accent'}
          />
        </View>

        <ProgressBar
          value={progress}
          height={10}
          color={overTarget ? theme.colors.danger : theme.colors.accent}
        />

        <View style={styles.macrosRow}>
          {macros.map((macro) => (
            <View key={macro.label} style={styles.macro}>
              <View style={styles.macroHeader}>
                <View
                  style={[
                    styles.macroDot,
                    { backgroundColor: macro.color },
                  ]}
                />
                <AppText variant="caption" tone="secondary">
                  {macro.label}
                </AppText>
              </View>

              <AppText variant="bodyStrong" numberOfLines={1}>
                {formatNumber(Math.round(macro.value))}
                <AppText variant="caption" tone="muted">
                  {' '}
                  / {formatNumber(Math.round(macro.target))} г
                </AppText>
              </AppText>

              <ProgressBar
                value={
                  macro.target > 0 ? macro.value / macro.target : 0
                }
                height={4}
                color={macro.color}
              />
            </View>
          ))}
        </View>
      </Card>
    )
  }

  function renderHistoryStrip() {
    const maxCalories = Math.max(
      ...history.map((item) => item.calories),
      day?.targets.calories ?? 0,
      1,
    )

    return (
      <Card style={styles.historyCard}>
        <SectionHeader
          title="Последние 7 дней"
          subtitle="Калории по дням"
        />

        <View style={styles.historyRow}>
          {Array.from({ length: 7 }, (_, index) => {
            const date = addDays(weekStart, index)
            const calories = historyByDate.get(date) ?? 0
            const height = Math.max(
              4,
              Math.round((calories / maxCalories) * 58),
            )
            const isSelected = date === selectedDate

            return (
              <Pressable
                key={date}
                style={styles.historyColumn}
                onPress={() => setSelectedDate(date)}
              >
                <View style={styles.historyBarTrack}>
                  <View
                    style={[
                      styles.historyBar,
                      {
                        height,
                        backgroundColor: isSelected
                          ? theme.colors.accent
                          : theme.colors.accentSoft,
                      },
                    ]}
                  />
                </View>

                <AppText
                  variant="caption"
                  tone={isSelected ? 'accent' : 'muted'}
                >
                  {parseApiDate(date)
                    .toLocaleDateString('ru-RU', { weekday: 'short' })
                    .slice(0, 2)}
                </AppText>

                <AppText
                  variant="caption"
                  tone={date === today ? 'default' : 'muted'}
                  style={styles.historyDay}
                >
                  {parseApiDate(date).getDate()}
                </AppText>
              </Pressable>
            )
          })}
        </View>
      </Card>
    )
  }

  function renderMeals() {
    if (dayQuery.isPending || !day) {
      return null
    }

    return (
      <View style={styles.mealsBlock}>
        {MEALS.map((meal) => {
          const entries = entriesByMeal.get(meal.value) ?? []
          const mealCalories = entries.reduce(
            (sum, entry) => sum + entry.calories,
            0,
          )

          return (
            <Card key={meal.value} style={styles.mealCard}>
              <View style={styles.mealHeader}>
                <View
                  style={[
                    styles.mealIcon,
                    { backgroundColor: theme.colors.accentSoft },
                  ]}
                >
                  <Ionicons
                    name={meal.icon}
                    size={18}
                    color={theme.colors.accent}
                  />
                </View>

                <View style={styles.flex}>
                  <AppText variant="bodyStrong">{meal.label}</AppText>
                  <AppText variant="caption" tone="muted">
                    {mealCalories > 0
                      ? `${formatNumber(Math.round(mealCalories))} ккал`
                      : 'Пока нет записей'}
                  </AppText>
                </View>

                {entries.length > 0 ? (
                  <IconButton
                    icon="bookmark-outline"
                    size="sm"
                    variant="ghost"
                    onPress={() => openSaveTemplate(meal.value)}
                    accessibilityLabel={`Сохранить «${meal.label}» как шаблон`}
                  />
                ) : null}

                <IconButton
                  icon="add"
                  size="sm"
                  variant="soft"
                  onPress={() => openAddEntry(meal.value)}
                  accessibilityLabel={`Добавить в ${meal.label.toLowerCase()}`}
                />
              </View>

              {entries.length > 0 ? (
                <View style={styles.entriesList}>
                  {entries.map((entry, index) => (
                    <View key={entry.id}>
                      {index > 0 ? <Divider /> : null}

                      <Pressable
                        style={styles.entryRow}
                        onPress={() => openEditEntry(entry)}
                        onLongPress={() => confirmDeleteEntry(entry)}
                      >
                        <View style={styles.flex}>
                          <AppText
                            variant="body"
                            numberOfLines={1}
                          >
                            {entry.food_name}
                          </AppText>
                          <AppText variant="caption" tone="muted">
                            {entry.recipe_id ? 'рецепт · ' : ''}
                            {Math.round(entry.amount_g)} г · Б{' '}
                            {formatNumber(entry.protein)} · Ж{' '}
                            {formatNumber(entry.fat)} · У{' '}
                            {formatNumber(entry.carbs)}
                          </AppText>
                        </View>

                        <AppText variant="label">
                          {formatNumber(Math.round(entry.calories))}
                        </AppText>

                        <Ionicons
                          name="chevron-forward"
                          size={16}
                          color={theme.colors.textMuted}
                        />
                      </Pressable>
                    </View>
                  ))}
                </View>
              ) : null}
            </Card>
          )
        })}
      </View>
    )
  }

  function renderEntryFoods() {
    if (foodsQuery.isPending && !foodsQuery.data) {
      return <LoadingState compact title="Загружаем продукты…" />
    }

    if (foodsQuery.isError) {
      return (
        <ErrorState
          compact
          title="Не удалось загрузить продукты"
          description={foodsQuery.error?.message}
          onRetry={() => void foodsQuery.refetch()}
        />
      )
    }

    if (foods.length === 0) {
      return (
        <EmptyState
          compact
          icon="nutrition-outline"
          title="Библиотека пуста"
          description="Добавь продукт с КБЖУ на 100 г или отсканируй штрихкод."
          actionLabel="Добавить продукт"
          onAction={openNewFoodFromEntry}
        />
      )
    }

    if (filteredFoods.length === 0) {
      return (
        <EmptyState
          compact
          icon="search-outline"
          title="Ничего не нашлось"
          description="Попробуй другое название, штрихкод или добавь новый продукт."
          actionLabel="Новый продукт"
          onAction={openNewFoodFromEntry}
        />
      )
    }

    return (
      <ScrollView
        style={styles.foodList}
        nestedScrollEnabled
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {filteredFoods.map((food) => {
          const isSelected = food.id === selectedFoodId

          return (
            <Pressable
              key={food.id}
              onPress={() => setSelectedFoodId(food.id)}
              style={[
                styles.foodRow,
                {
                  borderColor: isSelected
                    ? theme.colors.accent
                    : theme.colors.border,
                  backgroundColor: isSelected
                    ? theme.colors.accentSoft
                    : theme.colors.surface,
                  borderRadius: theme.radii.md,
                },
              ]}
            >
              <View style={styles.flex}>
                <AppText variant="bodyStrong" numberOfLines={1}>
                  {food.name}
                </AppText>
                <AppText variant="caption" tone="muted">
                  {food.barcode ? `${food.barcode} · ` : ''}
                  {formatNumber(food.calories)} ккал · Б{' '}
                  {formatNumber(food.protein)} · Ж{' '}
                  {formatNumber(food.fat)} · У{' '}
                  {formatNumber(food.carbs)} на 100 г
                </AppText>
              </View>

              {isSelected ? (
                <Ionicons
                  name="checkmark-circle"
                  size={20}
                  color={theme.colors.accent}
                />
              ) : null}
            </Pressable>
          )
        })}
      </ScrollView>
    )
  }

  function renderEntryRecipes() {
    if (recipesQuery.isPending && !recipesQuery.data) {
      return <LoadingState compact title="Загружаем рецепты…" />
    }

    if (recipesQuery.isError) {
      return (
        <ErrorState
          compact
          title="Не удалось загрузить рецепты"
          description={recipesQuery.error?.message}
          onRetry={() => void recipesQuery.refetch()}
        />
      )
    }

    if (recipes.length === 0) {
      return (
        <EmptyState
          compact
          icon="restaurant-outline"
          title="Пока нет рецептов"
          description="Создай рецепт из продуктов — КБЖУ посчитается автоматически."
          actionLabel="Новый рецепт"
          onAction={openNewRecipeFromEntry}
        />
      )
    }

    if (filteredRecipes.length === 0) {
      return (
        <EmptyState
          compact
          icon="search-outline"
          title="Ничего не нашлось"
          description="Попробуй другое название рецепта или создай новый."
          actionLabel="Новый рецепт"
          onAction={openNewRecipeFromEntry}
        />
      )
    }

    return (
      <ScrollView
        style={styles.foodList}
        nestedScrollEnabled
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {filteredRecipes.map((recipe) => {
          const isSelected = recipe.id === selectedRecipeId

          return (
            <Pressable
              key={recipe.id}
              onPress={() => handleSelectRecipe(recipe)}
              style={[
                styles.foodRow,
                {
                  borderColor: isSelected
                    ? theme.colors.accent
                    : theme.colors.border,
                  backgroundColor: isSelected
                    ? theme.colors.accentSoft
                    : theme.colors.surface,
                  borderRadius: theme.radii.md,
                },
              ]}
            >
              <View style={styles.flex}>
                <AppText variant="bodyStrong" numberOfLines={1}>
                  {recipe.name}
                </AppText>
                <AppText variant="caption" tone="muted">
                  На 100 г: {formatNumber(recipe.per_100g.calories)} ккал · Б{' '}
                  {formatNumber(recipe.per_100g.protein)} · Ж{' '}
                  {formatNumber(recipe.per_100g.fat)} · У{' '}
                  {formatNumber(recipe.per_100g.carbs)}
                </AppText>
                <AppText variant="caption" tone="muted">
                  Порция {formatNumber(recipe.servings)}{' '}
                  {pluralize(recipe.servings, ['порция', 'порции', 'порций'])} ·{' '}
                  {formatNumber(recipe.per_serving.calories)} ккал
                </AppText>
              </View>

              {isSelected ? (
                <Ionicons
                  name="checkmark-circle"
                  size={20}
                  color={theme.colors.accent}
                />
              ) : null}
            </Pressable>
          )
        })}
      </ScrollView>
    )
  }

  return (
    <Screen
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={handleRefresh}
          tintColor={theme.colors.accent}
          colors={[theme.colors.accent]}
          progressBackgroundColor={theme.colors.surface}
        />
      }
    >
      <View style={styles.header}>
        <View style={styles.flex}>
          <AppText variant="overline" tone="accent">
            COACH • NUTRITION
          </AppText>
          <AppText variant="display">Питание</AppText>
        </View>

        <IconButton
          icon="book-outline"
          onPress={() => openLibrary('foods')}
          accessibilityLabel="Библиотека: продукты, рецепты и шаблоны"
          variant="surface"
        />

        <IconButton
          icon="options-outline"
          onPress={openTargets}
          accessibilityLabel="Дневные цели"
          variant="soft"
        />
      </View>

      <View style={styles.dateBar}>
        <IconButton
          icon="chevron-back"
          size="sm"
          variant="ghost"
          onPress={() => setSelectedDate(addDays(selectedDate, -1))}
          accessibilityLabel="Предыдущий день"
        />

        <Pressable
          style={styles.dateCenter}
          onPress={() => setSelectedDate(today)}
          disabled={isToday}
        >
          <AppText variant="subtitle">{formatDate(selectedDate)}</AppText>
          <AppText variant="caption" tone="muted">
            {isToday ? 'Сегодня' : 'Вернуться к сегодня'}
          </AppText>
        </Pressable>

        <IconButton
          icon="chevron-forward"
          size="sm"
          variant="ghost"
          onPress={() => setSelectedDate(addDays(selectedDate, 1))}
          accessibilityLabel="Следующий день"
        />
      </View>

      {renderCaloriesCard()}

      <WaterCard
        water={water}
        isPending={waterQuery.isPending}
        isError={waterQuery.isError}
        adding={addWaterMutation.isPending}
        undoing={undoWaterMutation.isPending}
        onAdd={(amountMl) => addWaterMutation.mutate(amountMl)}
        onUndo={handleUndoWater}
        onRetry={() => void waterQuery.refetch()}
      />

      {renderHistoryStrip()}
      {renderMeals()}

      <Card style={styles.goalsCard}>
        <SectionHeader
          title="Дневные цели"
          subtitle="Калории, БЖУ и вода, к которым ты идёшь"
          actionLabel="Изменить"
          onActionPress={openTargets}
        />

        {day ? (
          <View style={styles.goalsGrid}>
            {[
              {
                label: 'Калории',
                value: formatNumber(day.targets.calories),
                unit: 'ккал',
              },
              {
                label: 'Белки',
                value: formatNumber(day.targets.protein),
                unit: 'г',
              },
              {
                label: 'Жиры',
                value: formatNumber(day.targets.fat),
                unit: 'г',
              },
              {
                label: 'Углеводы',
                value: formatNumber(day.targets.carbs),
                unit: 'г',
              },
              {
                label: 'Вода',
                value: formatWaterVolume(day.targets.water_goal_ml),
                unit: '',
              },
            ].map((goal) => (
              <View key={goal.label} style={styles.goalCell}>
                <AppText variant="overline" tone="muted">
                  {goal.label}
                </AppText>
                <AppText variant="bodyStrong">
                  {goal.value}
                  {goal.unit ? (
                    <AppText variant="caption" tone="muted">
                      {' '}
                      {goal.unit}
                    </AppText>
                  ) : null}
                </AppText>
              </View>
            ))}
          </View>
        ) : null}
      </Card>

      {/* Шторка добавления и изменения записи */}
      <Sheet
        visible={entrySheetVisible}
        onClose={() => setEntrySheetVisible(false)}
        title={editingEntry ? 'Изменить запись' : 'Добавить в дневник'}
        subtitle={
          editingEntry
            ? editingEntry.food_name
            : `${formatDate(selectedDate)} · ${MEALS.find((meal) => meal.value === entryMeal)?.label ?? ''}`
        }
        footer={
          <View style={styles.sheetFooter}>
            {editingEntry ? (
              <IconButton
                icon="trash-outline"
                variant="danger"
                onPress={() => confirmDeleteEntry(editingEntry)}
                accessibilityLabel="Удалить запись"
              />
            ) : null}

            <Button
              label={editingEntry ? 'Сохранить' : 'Добавить'}
              fullWidth
              style={styles.flex}
              loading={saveEntryMutation.isPending}
              onPress={() => saveEntryMutation.mutate()}
            />
          </View>
        }
      >
        <View style={styles.fieldBlock}>
          <AppText variant="overline" tone="secondary">
            ПРИЁМ ПИЩИ
          </AppText>

          <SegmentedControl<MealType>
            options={MEALS.map((meal) => ({
              value: meal.value,
              label: meal.short,
            }))}
            value={entryMeal}
            onChange={setEntryMeal}
            scrollable
          />
        </View>

        {entryScannerOpen ? (
          <BarcodeScannerPanel
            onDetected={handleEntryBarcode}
            onCancel={() => setEntryScannerOpen(false)}
          />
        ) : (
          <>
            <View style={styles.fieldBlock}>
              <AppText variant="overline" tone="secondary">
                ЧТО ДОБАВЛЯЕМ
              </AppText>

              <SegmentedControl<EntrySource>
                options={[
                  { value: 'food', label: 'Продукт' },
                  { value: 'recipe', label: 'Рецепт' },
                ]}
                value={entrySource}
                onChange={(source) => {
                  setEntrySource(source)
                  setEntrySearch('')
                }}
              />
            </View>

            <Button
              label="Сканировать штрихкод"
              icon="barcode-outline"
              variant="soft"
              fullWidth
              onPress={() => setEntryScannerOpen(true)}
            />

            {!editingEntry && mealTemplates.length > 0 ? (
              <View style={styles.fieldBlock}>
                <AppText variant="overline" tone="secondary">
                  ШАБЛОНЫ ПРИЁМОВ
                </AppText>

                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.templateChips}
                >
                  {mealTemplates.map((template) => {
                    const isApplying =
                      applyTemplateMutation.isPending &&
                      applyTemplateMutation.variables === template.id

                    return (
                      <Pressable
                        key={template.id}
                        onPress={() =>
                          applyTemplateMutation.mutate(template.id)
                        }
                        disabled={applyTemplateMutation.isPending}
                        accessibilityRole="button"
                        accessibilityLabel={`Добавить шаблон ${template.name}`}
                        style={({ pressed }) => [
                          styles.templateChip,
                          {
                            borderColor: theme.colors.border,
                            backgroundColor: theme.colors.input,
                            borderRadius: theme.radii.pill,
                            opacity: applyTemplateMutation.isPending
                              ? 0.5
                              : pressed
                                ? 0.75
                                : 1,
                          },
                        ]}
                      >
                        <Ionicons
                          name={
                            isApplying ? 'hourglass-outline' : 'bookmark-outline'
                          }
                          size={14}
                          color={theme.colors.accent}
                        />
                        <AppText variant="label">{template.name}</AppText>
                        <AppText variant="caption" tone="muted">
                          {formatNumber(Math.round(template.totals.calories))} ккал
                        </AppText>
                      </Pressable>
                    )
                  })}
                </ScrollView>
              </View>
            ) : null}

            <TextField
              label={
                entrySource === 'recipe' ? 'Поиск рецепта' : 'Поиск продукта'
              }
              value={entrySearch}
              onChangeText={setEntrySearch}
              placeholder={
                entrySource === 'recipe'
                  ? 'Например: омлет'
                  : 'Название или штрихкод'
              }
              rightIcon="search"
            />

            {entrySource === 'food'
              ? renderEntryFoods()
              : renderEntryRecipes()}
          </>
        )}

        <TextField
          label={editingEntry ? 'Масса, г' : 'Масса порции, г'}
          value={amount}
          onChangeText={setAmount}
          placeholder="100"
          keyboardType="numeric"
        />

        {entryPreview ? (
          <View
            style={[
              styles.previewCard,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderRadius: theme.radii.md,
              },
            ]}
          >
            <AppText variant="caption" tone="secondary">
              {selectedSourceName ? `${selectedSourceName} · ` : ''}
              расчёт для {Math.max(0, Math.round(amountValue))} г
            </AppText>

            <View style={styles.previewRow}>
              {[
                {
                  label: 'Ккал',
                  value: entryPreview.calories,
                },
                { label: 'Б', value: entryPreview.protein },
                { label: 'Ж', value: entryPreview.fat },
                { label: 'У', value: entryPreview.carbs },
              ].map((item) => (
                <View key={item.label} style={styles.previewCell}>
                  <AppText variant="overline" tone="muted">
                    {item.label}
                  </AppText>
                  <AppText variant="bodyStrong">
                    {formatNumber(Math.round(item.value * 10) / 10)}
                  </AppText>
                </View>
              ))}
            </View>
          </View>
        ) : null}
      </Sheet>

      {/* Шторка сохранения приёма пищи как шаблона */}
      <Sheet
        visible={saveTemplateMeal !== null}
        onClose={() => {
          setSaveTemplateMeal(null)
          setTemplateName('')
        }}
        title="Сохранить как шаблон"
        subtitle={
          saveTemplateMeal
            ? `${MEALS.find((meal) => meal.value === saveTemplateMeal)?.label ?? ''} · ${formatDate(selectedDate)}`
            : undefined
        }
        footer={
          <Button
            label="Сохранить шаблон"
            icon="bookmark-outline"
            fullWidth
            loading={saveTemplateMutation.isPending}
            onPress={() => saveTemplateMutation.mutate()}
          />
        }
      >
        <TextField
          label="Название шаблона"
          value={templateName}
          onChangeText={setTemplateName}
          placeholder="Например: Мой завтрак"
          maxLength={80}
        />

        <AppText variant="caption" tone="muted">
          В шаблон попадут все блюда этого приёма пищи. Потом его можно
          добавить в дневник в один тап.
        </AppText>
      </Sheet>

      {/* Шторка целей */}
      <Sheet
        visible={targetsSheetVisible}
        onClose={() => setTargetsSheetVisible(false)}
        title="Дневные цели"
        subtitle="Нормы калорий, БЖУ и воды"
        footer={
          <Button
            label="Сохранить цели"
            fullWidth
            loading={targetsMutation.isPending}
            onPress={() => targetsMutation.mutate()}
          />
        }
      >
        <TextField
          label="Калории, ккал"
          value={targetsForm.calories}
          onChangeText={(value) =>
            setTargetsForm((form) => ({ ...form, calories: value }))
          }
          keyboardType="numeric"
          placeholder="2500"
        />

        <View style={styles.formGrid}>
          <TextField
            label="Белки, г"
            value={targetsForm.protein}
            onChangeText={(value) =>
              setTargetsForm((form) => ({ ...form, protein: value }))
            }
            keyboardType="numeric"
            placeholder="150"
          />
          <TextField
            label="Жиры, г"
            value={targetsForm.fat}
            onChangeText={(value) =>
              setTargetsForm((form) => ({ ...form, fat: value }))
            }
            keyboardType="numeric"
            placeholder="80"
          />
          <TextField
            label="Углеводы, г"
            value={targetsForm.carbs}
            onChangeText={(value) =>
              setTargetsForm((form) => ({ ...form, carbs: value }))
            }
            keyboardType="numeric"
            placeholder="295"
          />
        </View>

        <TextField
          label="Вода, мл"
          value={targetsForm.water}
          onChangeText={(value) =>
            setTargetsForm((form) => ({ ...form, water: value }))
          }
          keyboardType="numeric"
          placeholder="2000"
          hint="От 100 до 10 000 мл в день"
        />

        <AppText variant="caption" tone="muted">
          Ориентир: белки 1,6–2,2 г на кг веса, жиры не ниже 0,8 г на кг.
          Значения можно менять в любой момент.
        </AppText>
      </Sheet>

      {/* Шторка библиотеки продуктов, рецептов и шаблонов */}
      {libraryVisible ? (
        <NutritionLibrarySheet
          visible
          selectedDate={selectedDate}
          initialTab={libraryTab}
          openRequest={libraryRequest}
          onClose={handleCloseLibrary}
          onFoodCreatedForEntry={handleFoodCreatedForEntry}
          onRecipeCreatedForEntry={handleRecipeCreatedForEntry}
        />
      ) : null}
    </Screen>
  )
}

const useStyles = makeStyles((theme) => ({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    marginBottom: theme.spacing.lg,
  },
  flex: {
    flex: 1,
  },
  dateBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: theme.spacing.lg,
  },
  dateCenter: {
    alignItems: 'center',
    gap: 2,
  },
  caloriesCard: {
    gap: theme.spacing.lg,
    marginBottom: theme.spacing.lg,
  },
  caloriesTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: theme.spacing.md,
  },
  valueRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
  },
  unit: {
    marginBottom: 8,
  },
  macrosRow: {
    flexDirection: 'row',
    gap: theme.spacing.lg,
  },
  macro: {
    flex: 1,
    gap: 6,
  },
  macroHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  macroDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  historyCard: {
    gap: theme.spacing.lg,
    marginBottom: theme.spacing.lg,
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
  },
  historyColumn: {
    flex: 1,
    alignItems: 'center',
    gap: 5,
  },
  historyBarTrack: {
    height: 58,
    justifyContent: 'flex-end',
    width: '100%',
    alignItems: 'center',
  },
  historyBar: {
    width: 12,
    borderRadius: 6,
  },
  historyDay: {
    fontWeight: '700',
  },
  mealsBlock: {
    gap: theme.spacing.md,
    marginBottom: theme.spacing.lg,
  },
  mealCard: {
    gap: theme.spacing.md,
  },
  mealHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  mealIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 4,
  },
  entriesList: {
    gap: 0,
  },
  entryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    paddingVertical: 10,
  },
  goalsCard: {
    gap: theme.spacing.lg,
    marginBottom: theme.spacing.xxl,
  },
  goalsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: theme.spacing.lg,
  },
  goalCell: {
    width: '50%',
    gap: 3,
  },
  sheetFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  fieldBlock: {
    gap: theme.spacing.sm,
  },
  templateChips: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
    paddingRight: theme.spacing.md,
  },
  templateChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: 8,
  },
  foodList: {
    maxHeight: 240,
  },
  foodRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    borderWidth: 1,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.sm,
  },
  previewCard: {
    gap: theme.spacing.md,
    padding: theme.spacing.md,
  },
  previewRow: {
    flexDirection: 'row',
    gap: theme.spacing.md,
  },
  previewCell: {
    flex: 1,
    gap: 2,
  },
  formGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.md,
  },
}))
