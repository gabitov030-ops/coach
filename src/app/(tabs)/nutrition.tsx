// Дневник питания: калории, БЖУ, приёмы пищи, продукты и цели.
//
// Экран полностью работает с backend: день, история, библиотека продуктов
// и дневные цели. Все изменения сразу попадают в кэш TanStack Query.

import { Ionicons } from '@expo/vector-icons'
import {
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import {
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  View,
} from 'react-native'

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
import {
  addDays,
  parseApiDate,
  todayApiDate,
} from '@/lib/dates'
import {
  formatDate,
  formatNumber,
  pluralize,
} from '@/lib/format'
import { queryKeys } from '@/lib/query-keys'
import {
  createNutritionEntry,
  createNutritionFood,
  deleteNutritionEntry,
  deleteNutritionFood,
  getNutritionDay,
  getNutritionFoods,
  getNutritionHistory,
  saveNutritionTargets,
  updateNutritionEntry,
  updateNutritionFood,
  type FoodPayload,
  type MealType,
  type NutritionEntry,
  type NutritionFood,
} from '@/services/nutrition'
import { makeStyles, useTheme } from '@/theme'

const MEALS: {
  value: MealType
  label: string
  short: string
  icon: keyof typeof Ionicons.glyphMap
}[] = [
  { value: 'breakfast', label: 'Завтрак', short: 'Завтрак', icon: 'sunny-outline' },
  { value: 'lunch', label: 'Обед', short: 'Обед', icon: 'restaurant-outline' },
  { value: 'dinner', label: 'Ужин', short: 'Ужин', icon: 'moon-outline' },
  { value: 'snack', label: 'Перекус', short: 'Перекус', icon: 'cafe-outline' },
]

type FoodFormState = {
  id: number | null
  name: string
  calories: string
  protein: string
  fat: string
  carbs: string
}

const EMPTY_FOOD_FORM: FoodFormState = {
  id: null,
  name: '',
  calories: '',
  protein: '',
  fat: '',
  carbs: '',
}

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

  // Шторка записи дневника.
  const [entrySheetVisible, setEntrySheetVisible] = useState(false)
  const [editingEntry, setEditingEntry] = useState<NutritionEntry | null>(null)
  const [entryMeal, setEntryMeal] = useState<MealType>('breakfast')
  const [selectedFoodId, setSelectedFoodId] = useState<number | null>(null)
  const [amount, setAmount] = useState('100')
  const [foodSearch, setFoodSearch] = useState('')

  // Шторка библиотеки продуктов.
  const [foodsSheetVisible, setFoodsSheetVisible] = useState(false)
  const [foodForm, setFoodForm] = useState<FoodFormState>(EMPTY_FOOD_FORM)
  const [foodFormVisible, setFoodFormVisible] = useState(false)
  // Если продукт создают из шторки записи, после сохранения возвращаемся к ней.
  const [returnToEntryAfterFood, setReturnToEntryAfterFood] =
    useState(false)

  // Шторка целей.
  const [targetsSheetVisible, setTargetsSheetVisible] = useState(false)
  const [targetsForm, setTargetsForm] = useState({
    calories: '',
    protein: '',
    fat: '',
    carbs: '',
  })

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

  const day = dayQuery.data
  const foods = useMemo(
    () => foodsQuery.data ?? [],
    [foodsQuery.data],
  )
  const history = useMemo(
    () => historyQuery.data ?? [],
    [historyQuery.data],
  )

  const selectedFood = useMemo(
    () => foods.find((food) => food.id === selectedFoodId) ?? null,
    [foods, selectedFoodId],
  )

  const filteredFoods = useMemo(() => {
    const query = foodSearch.trim().toLowerCase()

    if (!query) {
      return foods
    }

    return foods.filter((food) =>
      food.name.toLowerCase().includes(query),
    )
  }, [foods, foodSearch])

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
  const foodPreview = selectedFood
    ? {
        calories: (selectedFood.calories * amountValue) / 100,
        protein: (selectedFood.protein * amountValue) / 100,
        fat: (selectedFood.fat * amountValue) / 100,
        carbs: (selectedFood.carbs * amountValue) / 100,
      }
    : null

  function invalidateNutrition() {
    return queryClient.invalidateQueries({ queryKey: ['nutrition'] })
  }

  const saveEntryMutation = useMutation({
    mutationFn: async () => {
      if (editingEntry) {
        return updateNutritionEntry(editingEntry.id, {
          amount_g: Math.max(1, Math.round(amountValue)),
          meal_type: entryMeal,
          entry_date: selectedDate,
        })
      }

      if (!selectedFoodId) {
        throw new Error('Выбери продукт из списка.')
      }

      if (amountValue <= 0) {
        throw new Error('Укажи массу продукта в граммах.')
      }

      return createNutritionEntry({
        food_id: selectedFoodId,
        amount_g: Math.round(amountValue),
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
      Alert.alert(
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
      Alert.alert(
        'Не удалось удалить',
        error instanceof Error ? error.message : 'Попробуй ещё раз.',
      )
    },
  })

  const saveFoodMutation = useMutation({
    mutationFn: async () => {
      const payload: FoodPayload = {
        name: foodForm.name.trim(),
        calories: toNumber(foodForm.calories),
        protein: toNumber(foodForm.protein),
        fat: toNumber(foodForm.fat),
        carbs: toNumber(foodForm.carbs),
      }

      if (payload.name.length < 2) {
        throw new Error('Название продукта слишком короткое.')
      }

      if (
        payload.calories < 0 ||
        payload.protein < 0 ||
        payload.fat < 0 ||
        payload.carbs < 0
      ) {
        throw new Error('Значения КБЖУ не могут быть отрицательными.')
      }

      if (foodForm.id) {
        return updateNutritionFood(foodForm.id, payload)
      }

      return createNutritionFood(payload)
    },
    onSuccess: async (food) => {
      const shouldReturnToEntry =
        returnToEntryAfterFood && !foodForm.id

      setFoodFormVisible(false)
      setFoodForm(EMPTY_FOOD_FORM)

      if (shouldReturnToEntry) {
        // Продукт добавлен из записи дневника: сразу подставляем его.
        setReturnToEntryAfterFood(false)
        setSelectedFoodId(food.id)
        setFoodSearch('')
        setFoodsSheetVisible(false)
        setEntrySheetVisible(true)
      }

      await queryClient.invalidateQueries({
        queryKey: ['nutrition', 'foods'],
      })
    },
    onError: (error) => {
      Alert.alert(
        'Не удалось сохранить продукт',
        error instanceof Error ? error.message : 'Попробуй ещё раз.',
      )
    },
  })

  const deleteFoodMutation = useMutation({
    mutationFn: (foodId: number) => deleteNutritionFood(foodId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ['nutrition', 'foods'],
      })
    },
    onError: (error) => {
      Alert.alert(
        'Не удалось удалить продукт',
        error instanceof Error ? error.message : 'Попробуй ещё раз.',
      )
    },
  })

  const targetsMutation = useMutation({
    mutationFn: () =>
      saveNutritionTargets({
        calories: Math.max(1, toNumber(targetsForm.calories)),
        protein: Math.max(0, toNumber(targetsForm.protein)),
        fat: Math.max(0, toNumber(targetsForm.fat)),
        carbs: Math.max(0, toNumber(targetsForm.carbs)),
      }),
    onSuccess: async () => {
      setTargetsSheetVisible(false)
      await invalidateNutrition()
    },
    onError: (error) => {
      Alert.alert(
        'Не удалось сохранить цели',
        error instanceof Error ? error.message : 'Попробуй ещё раз.',
      )
    },
  })

  function resetEntryForm() {
    setEditingEntry(null)
    setSelectedFoodId(null)
    setFoodSearch('')
    setAmount('100')
  }

  function openAddEntry(meal: MealType) {
    resetEntryForm()
    setEntryMeal(meal)
    setEntrySheetVisible(true)
  }

  function openEditEntry(entry: NutritionEntry) {
    setEditingEntry(entry)
    setEntryMeal(entry.meal_type)
    setSelectedFoodId(entry.food_id)
    setAmount(String(Math.round(entry.amount_g)))
    setEntrySheetVisible(true)
  }

  function confirmDeleteEntry(entry: NutritionEntry) {
    Alert.alert(
      'Удалить запись?',
      `${entry.food_name} · ${Math.round(entry.calories)} ккал`,
      [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Удалить',
          style: 'destructive',
          onPress: () => deleteEntryMutation.mutate(entry.id),
        },
      ],
    )
  }

  function openTargets() {
    setTargetsForm({
      calories: String(Math.round(day?.targets.calories ?? 2500)),
      protein: String(Math.round(day?.targets.protein ?? 150)),
      fat: String(Math.round(day?.targets.fat ?? 80)),
      carbs: String(Math.round(day?.targets.carbs ?? 295)),
    })
    setTargetsSheetVisible(true)
  }

  function openFoodForm(food?: NutritionFood, initialName?: string) {
    setFoodForm(
      food
        ? {
            id: food.id,
            name: food.name,
            calories: String(food.calories),
            protein: String(food.protein),
            fat: String(food.fat),
            carbs: String(food.carbs),
          }
        : {
            ...EMPTY_FOOD_FORM,
            name: initialName?.trim() ?? '',
          },
    )
    setFoodFormVisible(true)
  }

  function confirmDeleteFood(food: NutritionFood) {
    Alert.alert(
      'Удалить продукт?',
      `${food.name} исчезнет из библиотеки, но останется в старых записях.`,
      [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Удалить',
          style: 'destructive',
          onPress: () => deleteFoodMutation.mutate(food.id),
        },
      ],
    )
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
          onPress={() => {
            setReturnToEntryAfterFood(false)
            setFoodsSheetVisible(true)
          }}
          accessibilityLabel="Библиотека продуктов"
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
      {renderHistoryStrip()}
      {renderMeals()}

      <Card style={styles.goalsCard}>
        <SectionHeader
          title="Дневные цели"
          subtitle="Калории и БЖУ, к которым ты идёшь"
          actionLabel="Изменить"
          onActionPress={openTargets}
        />

        {day ? (
          <View style={styles.goalsGrid}>
            {[
              { label: 'Калории', value: day.targets.calories, unit: 'ккал' },
              { label: 'Белки', value: day.targets.protein, unit: 'г' },
              { label: 'Жиры', value: day.targets.fat, unit: 'г' },
              { label: 'Углеводы', value: day.targets.carbs, unit: 'г' },
            ].map((goal) => (
              <View key={goal.label} style={styles.goalCell}>
                <AppText variant="overline" tone="muted">
                  {goal.label}
                </AppText>
                <AppText variant="bodyStrong">
                  {formatNumber(goal.value)}
                  <AppText variant="caption" tone="muted">
                    {' '}
                    {goal.unit}
                  </AppText>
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

        {!editingEntry ? (
          <>
            <TextField
              label="Поиск продукта"
              value={foodSearch}
              onChangeText={setFoodSearch}
              placeholder="Например: творог"
              rightIcon="search"
            />

            {foodsQuery.isPending ? (
              <LoadingState compact title="Загружаем продукты…" />
            ) : foods.length === 0 ? (
              <EmptyState
                compact
                icon="nutrition-outline"
                title="Библиотека пуста"
                description="Сначала добавь продукт с КБЖУ на 100 г."
                actionLabel="Добавить продукт"
                onAction={() => {
                  setEntrySheetVisible(false)
                  setFoodsSheetVisible(true)
                  setReturnToEntryAfterFood(true)
                  openFoodForm(undefined, foodSearch)
                }}
              />
            ) : filteredFoods.length === 0 ? (
              <EmptyState
                compact
                icon="search-outline"
                title="Ничего не нашлось"
                description="Попробуй другое название или добавь продукт."
                actionLabel="Новый продукт"
                onAction={() => {
                  setEntrySheetVisible(false)
                  setFoodsSheetVisible(true)
                  setReturnToEntryAfterFood(true)
                  openFoodForm(undefined, foodSearch)
                }}
              />
            ) : (
              <ScrollView
                style={styles.foodList}
                nestedScrollEnabled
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
            )}
          </>
        ) : null}

        <TextField
          label={editingEntry ? 'Масса, г' : 'Масса порции, г'}
          value={amount}
          onChangeText={setAmount}
          placeholder="100"
          keyboardType="numeric"
        />

        {foodPreview ? (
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
              Расчёт для {Math.max(0, Math.round(amountValue))} г
            </AppText>

            <View style={styles.previewRow}>
              {[
                {
                  label: 'Ккал',
                  value: foodPreview.calories,
                },
                { label: 'Б', value: foodPreview.protein },
                { label: 'Ж', value: foodPreview.fat },
                { label: 'У', value: foodPreview.carbs },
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

      {/* Шторка библиотеки продуктов */}
      <Sheet
        visible={foodsSheetVisible}
        onClose={() => {
          setFoodsSheetVisible(false)
          setFoodFormVisible(false)
          setFoodForm(EMPTY_FOOD_FORM)
          setReturnToEntryAfterFood(false)
        }}
        title={foodFormVisible ? 'Продукт' : 'Библиотека продуктов'}
        subtitle={
          foodFormVisible
            ? 'КБЖУ указывай на 100 граммов'
            : `${foods.length} ${pluralize(foods.length, [
                'продукт',
                'продукта',
                'продуктов',
              ])}`
        }
        footer={
          foodFormVisible ? (
            <Button
              label={foodForm.id ? 'Сохранить' : 'Добавить продукт'}
              fullWidth
              loading={saveFoodMutation.isPending}
              onPress={() => saveFoodMutation.mutate()}
            />
          ) : (
            <Button
              label="Новый продукт"
              icon="add"
              fullWidth
              onPress={() => {
                setReturnToEntryAfterFood(false)
                openFoodForm()
              }}
            />
          )
        }
      >
        {foodFormVisible ? (
          <>
            <TextField
              label="Название"
              value={foodForm.name}
              onChangeText={(value) =>
                setFoodForm((form) => ({ ...form, name: value }))
              }
              placeholder="Например: греческий йогурт"
              autoCapitalize="sentences"
              maxLength={80}
            />

            <View style={styles.formGrid}>
              <TextField
                label="Ккал"
                value={foodForm.calories}
                onChangeText={(value) =>
                  setFoodForm((form) => ({ ...form, calories: value }))
                }
                keyboardType="numeric"
                placeholder="0"
                style={styles.formInput}
              />
              <TextField
                label="Белки, г"
                value={foodForm.protein}
                onChangeText={(value) =>
                  setFoodForm((form) => ({ ...form, protein: value }))
                }
                keyboardType="numeric"
                placeholder="0"
                style={styles.formInput}
              />
              <TextField
                label="Жиры, г"
                value={foodForm.fat}
                onChangeText={(value) =>
                  setFoodForm((form) => ({ ...form, fat: value }))
                }
                keyboardType="numeric"
                placeholder="0"
                style={styles.formInput}
              />
              <TextField
                label="Углеводы, г"
                value={foodForm.carbs}
                onChangeText={(value) =>
                  setFoodForm((form) => ({ ...form, carbs: value }))
                }
                keyboardType="numeric"
                placeholder="0"
                style={styles.formInput}
              />
            </View>
          </>
        ) : foodsQuery.isPending ? (
          <LoadingState compact title="Загружаем продукты…" />
        ) : foods.length === 0 ? (
          <EmptyState
            compact
            icon="nutrition-outline"
            title="Пока пусто"
            description="Добавь продукты, которые часто ешь — потом будет быстрее."
            actionLabel="Добавить продукт"
            onAction={() => openFoodForm()}
          />
        ) : (
          <View style={styles.foodLibraryList}>
            {foods.map((food, index) => (
              <View key={food.id}>
                {index > 0 ? <Divider /> : null}

                <View style={styles.foodLibraryRow}>
                  <Pressable
                    style={styles.flex}
                    onPress={() => openFoodForm(food)}
                  >
                    <AppText variant="bodyStrong" numberOfLines={1}>
                      {food.name}
                    </AppText>
                    <AppText variant="caption" tone="muted">
                      {formatNumber(food.calories)} ккал · Б{' '}
                      {formatNumber(food.protein)} · Ж{' '}
                      {formatNumber(food.fat)} · У{' '}
                      {formatNumber(food.carbs)} / 100 г
                    </AppText>
                  </Pressable>

                  <IconButton
                    icon="trash-outline"
                    size="sm"
                    variant="ghost"
                    onPress={() => confirmDeleteFood(food)}
                    accessibilityLabel="Удалить продукт"
                  />
                </View>
              </View>
            ))}
          </View>
        )}
      </Sheet>

      {/* Шторка целей */}
      <Sheet
        visible={targetsSheetVisible}
        onClose={() => setTargetsSheetVisible(false)}
        title="Дневные цели"
        subtitle="Нормы калорий и БЖУ"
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

        <AppText variant="caption" tone="muted">
          Ориентир: белки 1,6–2,2 г на кг веса, жиры не ниже 0,8 г на кг.
          Значения можно менять в любой момент.
        </AppText>
      </Sheet>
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
    gap: theme.spacing.md,
  },
  mealIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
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
  formInput: {
    minWidth: 120,
    flexGrow: 1,
    flexBasis: '45%',
  },
  foodLibraryList: {
    gap: 0,
  },
  foodLibraryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    paddingVertical: 10,
  },
}))
