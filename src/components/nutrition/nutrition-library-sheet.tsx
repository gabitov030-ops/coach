// Шторка библиотеки питания: продукты, рецепты и шаблоны приёмов пищи.
//
// Компонент сам загружает справочники и сохраняет изменения через API,
// а после мутаций инвалидирует общие ключи TanStack Query — экран питания
// и дневник обновляются автоматически.

import { Ionicons } from '@expo/vector-icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { Pressable, ScrollView, View } from 'react-native'

import {
  AppText,
  Button,
  Divider,
  EmptyState,
  ErrorState,
  IconButton,
  LoadingState,
  SegmentedControl,
  Sheet,
  TextField,
} from '@/components/ui'
import {
  forgetBarcodeProduct,
  rememberBarcodeProduct,
} from '@/lib/barcode-cache'
import {
  findCatalogProduct,
  getBarcodeProductLabel,
} from '@/lib/barcode-catalog'
import { confirmAction, showMessage } from '@/lib/dialogs'
import { formatDate, formatNumber, pluralize } from '@/lib/format'
import {
  calculateRecipeNutrition,
  filterByQuery,
  filterFoods,
  formatInputNumber,
  MEAL_LABELS,
  normalizeBarcode,
  sanitizeBarcodeInput,
  validateBarcode,
} from '@/lib/nutrition'
import { queryKeys } from '@/lib/query-keys'
import {
  applyMealTemplate,
  createNutritionFood,
  createNutritionRecipe,
  deleteMealTemplate,
  deleteNutritionFood,
  deleteNutritionRecipe,
  getMealTemplates,
  getNutritionFoods,
  getNutritionRecipes,
  updateNutritionFood,
  updateNutritionRecipe,
  type FoodPayload,
  type NutritionFood,
  type NutritionMealTemplate,
  type NutritionRecipe,
  type RecipePayload,
} from '@/services/nutrition'
import { makeStyles, useTheme } from '@/theme'

import { BarcodeScannerPanel } from './barcode-scanner'

export type LibraryTab = 'foods' | 'recipes' | 'mealTemplates'

export type FoodFormPrefill = {
  name?: string
  barcode?: string
  calories?: number
  protein?: number
  fat?: number
  carbs?: number
}

// Запрос на открытие библиотеки с конкретной вкладки или формы.
export type LibraryOpenRequest = {
  id: number
  tab?: LibraryTab
  foodPrefill?: FoodFormPrefill
  recipeNew?: boolean
  forEntry?: boolean
}

type NutritionLibrarySheetProps = {
  visible: boolean
  selectedDate: string
  initialTab?: LibraryTab
  openRequest?: LibraryOpenRequest | null
  onClose: () => void
  onFoodCreatedForEntry?: (food: NutritionFood) => void
  onRecipeCreatedForEntry?: (recipe: NutritionRecipe) => void
}

type FoodFormState = {
  id: number | null
  name: string
  calories: string
  protein: string
  fat: string
  carbs: string
  barcode: string
}

const EMPTY_FOOD_FORM: FoodFormState = {
  id: null,
  name: '',
  calories: '',
  protein: '',
  fat: '',
  carbs: '',
  barcode: '',
}

type RecipeItemDraft = {
  key: string
  food_id: number | null
  name: string
  calories: number
  protein: number
  fat: number
  carbs: number
  amount: string
}

type RecipeFormState = {
  id: number | null
  name: string
  servings: string
  cookedWeight: string
  items: RecipeItemDraft[]
}

const EMPTY_RECIPE_FORM: RecipeFormState = {
  id: null,
  name: '',
  servings: '1',
  cookedWeight: '',
  items: [],
}

let draftKeyCounter = 0

function nextDraftKey(): string {
  draftKeyCounter += 1
  return `recipe-item-${draftKeyCounter}`
}

function toNumber(value: string, fallback = 0): number {
  const parsed = Number(value.replace(',', '.').trim())

  return Number.isFinite(parsed) ? parsed : fallback
}

function foodToForm(food: NutritionFood): FoodFormState {
  return {
    id: food.id,
    name: food.name,
    calories: String(food.calories),
    protein: String(food.protein),
    fat: String(food.fat),
    carbs: String(food.carbs),
    barcode: food.barcode ?? '',
  }
}

function buildPrefillForm(prefill?: FoodFormPrefill): FoodFormState {
  if (!prefill) {
    return EMPTY_FOOD_FORM
  }

  return {
    id: null,
    name: prefill.name ?? '',
    calories:
      prefill.calories !== undefined
        ? formatInputNumber(prefill.calories)
        : '',
    protein:
      prefill.protein !== undefined ? formatInputNumber(prefill.protein) : '',
    fat: prefill.fat !== undefined ? formatInputNumber(prefill.fat) : '',
    carbs: prefill.carbs !== undefined ? formatInputNumber(prefill.carbs) : '',
    barcode: prefill.barcode ? sanitizeBarcodeInput(prefill.barcode) : '',
  }
}

function recipeToForm(recipe: NutritionRecipe): RecipeFormState {
  return {
    id: recipe.id,
    name: recipe.name,
    servings: formatInputNumber(recipe.servings),
    cookedWeight:
      recipe.cooked_weight_g !== null
        ? formatInputNumber(recipe.cooked_weight_g)
        : '',
    items: recipe.items.map((item) => ({
      key: nextDraftKey(),
      food_id: item.food_id,
      name: item.name,
      calories: item.calories,
      protein: item.protein,
      fat: item.fat,
      carbs: item.carbs,
      amount: formatInputNumber(item.amount_g),
    })),
  }
}

export function NutritionLibrarySheet({
  visible,
  selectedDate,
  initialTab,
  openRequest,
  onClose,
  onFoodCreatedForEntry,
  onRecipeCreatedForEntry,
}: NutritionLibrarySheetProps) {
  const theme = useTheme()
  const styles = useStyles()
  const queryClient = useQueryClient()

  const [activeTab, setActiveTab] = useState<LibraryTab>(() => {
    if (openRequest?.recipeNew) {
      return 'recipes'
    }

    if (openRequest?.foodPrefill) {
      return 'foods'
    }

    return openRequest?.tab ?? initialTab ?? 'foods'
  })

  // Продукты.
  const [foodSearch, setFoodSearch] = useState('')
  const [foodForm, setFoodForm] = useState<FoodFormState>(() =>
    buildPrefillForm(openRequest?.foodPrefill),
  )
  const [foodFormVisible, setFoodFormVisible] = useState(
    Boolean(openRequest?.foodPrefill),
  )
  const [foodFormForEntry, setFoodFormForEntry] = useState(
    Boolean(openRequest?.forEntry),
  )
  const [editingFoodBarcode, setEditingFoodBarcode] = useState<string | null>(
    null,
  )
  const [foodScannerOpen, setFoodScannerOpen] = useState(false)

  // Рецепты.
  const [recipeSearch, setRecipeSearch] = useState('')
  const [recipeForm, setRecipeForm] = useState<RecipeFormState>(
    EMPTY_RECIPE_FORM,
  )
  const [recipeFormVisible, setRecipeFormVisible] = useState(
    Boolean(openRequest?.recipeNew),
  )
  const [recipeFormForEntry, setRecipeFormForEntry] = useState(
    Boolean(openRequest?.forEntry && openRequest?.recipeNew),
  )
  const [ingredientPickerOpen, setIngredientPickerOpen] = useState(false)
  const [ingredientSearch, setIngredientSearch] = useState('')

  const foodsQuery = useQuery({
    queryKey: queryKeys.nutrition.foods(''),
    queryFn: () => getNutritionFoods(),
  })

  const recipesQuery = useQuery({
    queryKey: queryKeys.nutrition.recipes,
    queryFn: getNutritionRecipes,
  })

  const templatesQuery = useQuery({
    queryKey: queryKeys.nutrition.mealTemplates,
    queryFn: getMealTemplates,
  })

  const foods = useMemo(() => foodsQuery.data ?? [], [foodsQuery.data])
  const recipes = useMemo(() => recipesQuery.data ?? [], [recipesQuery.data])
  const templates = useMemo(
    () => templatesQuery.data ?? [],
    [templatesQuery.data],
  )

  const filteredFoods = useMemo(
    () => filterFoods(foods, foodSearch),
    [foods, foodSearch],
  )

  const filteredRecipes = useMemo(
    () => filterByQuery(recipes, recipeSearch),
    [recipes, recipeSearch],
  )

  const filteredIngredients = useMemo(
    () => filterFoods(foods, ingredientSearch),
    [foods, ingredientSearch],
  )

  const recipePreview = useMemo(
    () =>
      calculateRecipeNutrition(
        {
          servings: toNumber(recipeForm.servings, 1),
          cookedWeightG:
            toNumber(recipeForm.cookedWeight) > 0
              ? toNumber(recipeForm.cookedWeight)
              : null,
        },
        recipeForm.items.map((item) => ({
          amountG: toNumber(item.amount),
          calories: item.calories,
          protein: item.protein,
          fat: item.fat,
          carbs: item.carbs,
        })),
      ),
    [
      recipeForm.servings,
      recipeForm.cookedWeight,
      recipeForm.items,
    ],
  )

  function openFoodForm(food?: NutritionFood) {
    if (food) {
      setFoodForm(foodToForm(food))
      setEditingFoodBarcode(food.barcode ?? null)
    } else {
      setFoodForm(EMPTY_FOOD_FORM)
      setEditingFoodBarcode(null)
    }

    setFoodFormForEntry(false)
    setFoodScannerOpen(false)
    setFoodFormVisible(true)
  }

  function closeFoodForm() {
    setFoodFormVisible(false)
    setFoodForm(EMPTY_FOOD_FORM)
    setFoodFormForEntry(false)
    setEditingFoodBarcode(null)
    setFoodScannerOpen(false)
  }

  function openRecipeForm(recipe?: NutritionRecipe) {
    setRecipeForm(recipe ? recipeToForm(recipe) : EMPTY_RECIPE_FORM)
    setRecipeFormForEntry(false)
    setIngredientPickerOpen(false)
    setIngredientSearch('')
    setRecipeFormVisible(true)
  }

  function closeRecipeForm() {
    setRecipeFormVisible(false)
    setRecipeFormForEntry(false)
    setRecipeForm(EMPTY_RECIPE_FORM)
    setIngredientPickerOpen(false)
    setIngredientSearch('')
  }

  function handleFoodFormBarcode(code: string) {
    setFoodScannerOpen(false)
    setFoodForm((form) => {
      const next = { ...form, barcode: code }

      // Для нового продукта без названия подставляем данные из офлайн-каталога.
      if (!form.id && !form.name.trim()) {
        const product = findCatalogProduct(code)

        if (product) {
          return {
            ...next,
            name: getBarcodeProductLabel(product),
            calories: formatInputNumber(product.calories),
            protein: formatInputNumber(product.protein),
            fat: formatInputNumber(product.fat),
            carbs: formatInputNumber(product.carbs),
          }
        }
      }

      return next
    })
  }

  const saveFoodMutation = useMutation({
    mutationFn: async () => {
      const name = foodForm.name.trim()

      if (name.length < 2) {
        throw new Error('Название продукта слишком короткое.')
      }

      const payload: FoodPayload = {
        name,
        calories: toNumber(foodForm.calories),
        protein: toNumber(foodForm.protein),
        fat: toNumber(foodForm.fat),
        carbs: toNumber(foodForm.carbs),
      }

      if (
        payload.calories < 0 ||
        payload.protein < 0 ||
        payload.fat < 0 ||
        payload.carbs < 0
      ) {
        throw new Error('Значения КБЖУ не могут быть отрицательными.')
      }

      const barcodeError = validateBarcode(foodForm.barcode)

      if (barcodeError) {
        throw new Error(barcodeError)
      }

      const normalizedBarcode = normalizeBarcode(foodForm.barcode)
      payload.barcode = normalizedBarcode || null

      if (foodForm.id) {
        return updateNutritionFood(foodForm.id, payload)
      }

      return createNutritionFood(payload)
    },
    onSuccess: async (food) => {
      if (food.barcode) {
        await rememberBarcodeProduct({
          barcode: food.barcode,
          name: food.name,
          calories: food.calories,
          protein: food.protein,
          fat: food.fat,
          carbs: food.carbs,
        })
      }

      if (editingFoodBarcode && editingFoodBarcode !== food.barcode) {
        await forgetBarcodeProduct(editingFoodBarcode)
      }

      await queryClient.invalidateQueries({
        queryKey: ['nutrition', 'foods'],
      })

      if (foodFormForEntry && onFoodCreatedForEntry) {
        closeFoodForm()
        onFoodCreatedForEntry(food)
        return
      }

      closeFoodForm()
    },
    onError: (error) => {
      showMessage(
        'Не удалось сохранить продукт',
        error instanceof Error ? error.message : 'Попробуй ещё раз.',
      )
    },
  })

  const deleteFoodMutation = useMutation({
    mutationFn: (food: NutritionFood) => deleteNutritionFood(food.id),
    onSuccess: async (_result, food) => {
      if (food.barcode) {
        await forgetBarcodeProduct(food.barcode)
      }

      await queryClient.invalidateQueries({
        queryKey: ['nutrition', 'foods'],
      })
    },
    onError: (error) => {
      showMessage(
        'Не удалось удалить продукт',
        error instanceof Error ? error.message : 'Попробуй ещё раз.',
      )
    },
  })

  const saveRecipeMutation = useMutation({
    mutationFn: async () => {
      const name = recipeForm.name.trim()

      if (!name) {
        throw new Error('Укажи название рецепта.')
      }

      if (name.length > 120) {
        throw new Error('Название рецепта слишком длинное.')
      }

      const servings = toNumber(recipeForm.servings, 0)

      if (servings <= 0 || servings > 100) {
        throw new Error('Количество порций должно быть больше 0 и не больше 100.')
      }

      const cookedWeight = recipeForm.cookedWeight.trim()
        ? toNumber(recipeForm.cookedWeight, 0)
        : null

      if (
        cookedWeight !== null &&
        (cookedWeight < 1 || cookedWeight > 10000)
      ) {
        throw new Error('Вес готового блюда должен быть от 1 до 10 000 г.')
      }

      if (recipeForm.items.length === 0) {
        throw new Error('Добавь хотя бы один ингредиент.')
      }

      const items = recipeForm.items.map((item) => {
        if (item.food_id === null) {
          throw new Error(
            `Продукт «${item.name}» удалён из библиотеки — убери его из рецепта.`,
          )
        }

        const amountG = toNumber(item.amount, 0)

        if (amountG <= 0 || amountG > 10000) {
          throw new Error(
            `Проверь вес ингредиента «${item.name}» — от 1 до 10 000 г.`,
          )
        }

        return { food_id: item.food_id, amount_g: amountG }
      })

      const payload: RecipePayload = {
        name,
        servings,
        cooked_weight_g: cookedWeight,
        items,
      }

      if (recipeForm.id) {
        return updateNutritionRecipe(recipeForm.id, payload)
      }

      return createNutritionRecipe(payload)
    },
    onSuccess: async (recipe) => {
      const shouldReturnToEntry = recipeFormForEntry
      closeRecipeForm()
      await queryClient.invalidateQueries({
        queryKey: ['nutrition', 'recipes'],
      })

      if (shouldReturnToEntry && onRecipeCreatedForEntry) {
        onRecipeCreatedForEntry(recipe)
      }
    },
    onError: (error) => {
      showMessage(
        'Не удалось сохранить рецепт',
        error instanceof Error ? error.message : 'Попробуй ещё раз.',
      )
    },
  })

  const deleteRecipeMutation = useMutation({
    mutationFn: (recipeId: number) => deleteNutritionRecipe(recipeId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ['nutrition', 'recipes'],
      })
    },
    onError: (error) => {
      showMessage(
        'Не удалось удалить рецепт',
        error instanceof Error ? error.message : 'Попробуй ещё раз.',
      )
    },
  })

  const deleteTemplateMutation = useMutation({
    mutationFn: (templateId: number) => deleteMealTemplate(templateId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ['nutrition', 'meal-templates'],
      })
    },
    onError: (error) => {
      showMessage(
        'Не удалось удалить шаблон',
        error instanceof Error ? error.message : 'Попробуй ещё раз.',
      )
    },
  })

  const applyTemplateMutation = useMutation({
    mutationFn: (template: NutritionMealTemplate) =>
      applyMealTemplate(template.id, { entry_date: selectedDate }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['nutrition'] }),
        queryClient.invalidateQueries({ queryKey: ['motivation'] }),
      ])
      onClose()
    },
    onError: (error) => {
      showMessage(
        'Не удалось добавить шаблон',
        error instanceof Error ? error.message : 'Попробуй ещё раз.',
      )
    },
  })

  function confirmDeleteFood(food: NutritionFood) {
    confirmAction({
      title: 'Удалить продукт?',
      message: `${food.name} исчезнет из библиотеки, но останется в старых записях и рецептах.`,
      onConfirm: () => deleteFoodMutation.mutate(food),
    })
  }

  function confirmDeleteRecipe(recipe: NutritionRecipe) {
    confirmAction({
      title: 'Удалить рецепт?',
      message: `${recipe.name} исчезнет из библиотеки, но записи дневника останутся со снимком КБЖУ.`,
      onConfirm: () => deleteRecipeMutation.mutate(recipe.id),
    })
  }

  function confirmDeleteTemplate(template: NutritionMealTemplate) {
    confirmAction({
      title: 'Удалить шаблон?',
      message: `«${template.name}» больше не будет доступен для быстрого добавления.`,
      onConfirm: () => deleteTemplateMutation.mutate(template.id),
    })
  }

  function addIngredient(food: NutritionFood) {
    setRecipeForm((form) => ({
      ...form,
      items: [
        ...form.items,
        {
          key: nextDraftKey(),
          food_id: food.id,
          name: food.name,
          calories: food.calories,
          protein: food.protein,
          fat: food.fat,
          carbs: food.carbs,
          amount: '100',
        },
      ],
    }))
    setIngredientPickerOpen(false)
    setIngredientSearch('')
  }

  function updateIngredientAmount(key: string, amount: string) {
    setRecipeForm((form) => ({
      ...form,
      items: form.items.map((item) =>
        item.key === key ? { ...item, amount } : item,
      ),
    }))
  }

  function removeIngredient(key: string) {
    setRecipeForm((form) => ({
      ...form,
      items: form.items.filter((item) => item.key !== key),
    }))
  }

  function renderFoodsTab() {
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

    return (
      <>
        <TextField
          value={foodSearch}
          onChangeText={setFoodSearch}
          placeholder="Название или штрихкод"
          rightIcon="search"
        />

        {foods.length === 0 ? (
          <EmptyState
            compact
            icon="nutrition-outline"
            title="Пока пусто"
            description="Добавь продукты, которые часто ешь — потом будет быстрее."
            actionLabel="Добавить продукт"
            onAction={() => openFoodForm()}
          />
        ) : filteredFoods.length === 0 ? (
          <EmptyState
            compact
            icon="search-outline"
            title="Ничего не нашлось"
            description="Попробуй другое название или штрихкод."
            actionLabel="Новый продукт"
            onAction={() => openFoodForm()}
          />
        ) : (
          <View style={styles.list}>
            {filteredFoods.map((food, index) => (
              <View key={food.id}>
                {index > 0 ? <Divider /> : null}

                <View style={styles.row}>
                  <Pressable style={styles.flex} onPress={() => openFoodForm(food)}>
                    <AppText variant="bodyStrong" numberOfLines={1}>
                      {food.name}
                    </AppText>
                    <AppText variant="caption" tone="muted">
                      {food.barcode ? `${food.barcode} · ` : ''}
                      {formatNumber(food.calories)} ккал · Б{' '}
                      {formatNumber(food.protein)} · Ж {formatNumber(food.fat)} · У{' '}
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
      </>
    )
  }

  function renderFoodForm() {
    if (foodScannerOpen) {
      return (
        <BarcodeScannerPanel
          onDetected={handleFoodFormBarcode}
          onCancel={() => setFoodScannerOpen(false)}
        />
      )
    }

    return (
      <>
        <Pressable onPress={closeFoodForm} hitSlop={8} style={styles.backRow}>
          <Ionicons
            name="arrow-back"
            size={16}
            color={theme.colors.textSecondary}
          />
          <AppText variant="label" tone="secondary">
            К списку продуктов
          </AppText>
        </Pressable>

        <TextField
          label="Название"
          value={foodForm.name}
          onChangeText={(value) =>
            setFoodForm((form) => ({ ...form, name: value }))
          }
          placeholder="Например: греческий йогурт"
          autoCapitalize="sentences"
          maxLength={120}
        />

        <TextField
          label="Штрихкод"
          value={foodForm.barcode}
          onChangeText={(value) =>
            setFoodForm((form) => ({
              ...form,
              barcode: sanitizeBarcodeInput(value),
            }))
          }
          placeholder="8–14 цифр, необязательно"
          keyboardType="numeric"
          maxLength={14}
          rightIcon="barcode-outline"
          onRightIconPress={() => setFoodScannerOpen(true)}
          hint="Нажми на иконку, чтобы отсканировать штрихкод камерой."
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
    )
  }

  function renderRecipesTab() {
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

    return (
      <>
        <TextField
          value={recipeSearch}
          onChangeText={setRecipeSearch}
          placeholder="Например: омлет"
          rightIcon="search"
        />

        {recipes.length === 0 ? (
          <EmptyState
            compact
            icon="restaurant-outline"
            title="Пока нет рецептов"
            description="Собери блюдо из продуктов — КБЖУ на 100 г и на порцию посчитается автоматически."
            actionLabel="Новый рецепт"
            onAction={() => openRecipeForm()}
          />
        ) : filteredRecipes.length === 0 ? (
          <EmptyState
            compact
            icon="search-outline"
            title="Ничего не нашлось"
            description="Попробуй другое название рецепта."
            actionLabel="Сбросить поиск"
            onAction={() => setRecipeSearch('')}
          />
        ) : (
          <View style={styles.list}>
            {filteredRecipes.map((recipe, index) => (
              <View key={recipe.id}>
                {index > 0 ? <Divider /> : null}

                <View style={styles.row}>
                  <Pressable
                    style={styles.flex}
                    onPress={() => openRecipeForm(recipe)}
                  >
                    <AppText variant="bodyStrong" numberOfLines={1}>
                      {recipe.name}
                    </AppText>
                    <AppText variant="caption" tone="muted">
                      На порцию: {formatNumber(recipe.per_serving.calories)} ккал · Б{' '}
                      {formatNumber(recipe.per_serving.protein)} · Ж{' '}
                      {formatNumber(recipe.per_serving.fat)} · У{' '}
                      {formatNumber(recipe.per_serving.carbs)}
                    </AppText>
                    <AppText variant="caption" tone="muted">
                      {formatNumber(recipe.servings)}{' '}
                      {pluralize(recipe.servings, ['порция', 'порции', 'порций'])} ·{' '}
                      {recipe.items.length}{' '}
                      {pluralize(recipe.items.length, ['ингредиент', 'ингредиента', 'ингредиентов'])}
                    </AppText>
                  </Pressable>

                  <IconButton
                    icon="trash-outline"
                    size="sm"
                    variant="ghost"
                    onPress={() => confirmDeleteRecipe(recipe)}
                    accessibilityLabel="Удалить рецепт"
                  />
                </View>
              </View>
            ))}
          </View>
        )}
      </>
    )
  }

  function renderRecipeForm() {
    return (
      <>
        <Pressable onPress={closeRecipeForm} hitSlop={8} style={styles.backRow}>
          <Ionicons
            name="arrow-back"
            size={16}
            color={theme.colors.textSecondary}
          />
          <AppText variant="label" tone="secondary">
            К списку рецептов
          </AppText>
        </Pressable>

        <TextField
          label="Название"
          value={recipeForm.name}
          onChangeText={(value) =>
            setRecipeForm((form) => ({ ...form, name: value }))
          }
          placeholder="Например: омлет с овощами"
          autoCapitalize="sentences"
          maxLength={120}
        />

        <View style={styles.formGrid}>
          <TextField
            label="Порции"
            value={recipeForm.servings}
            onChangeText={(value) =>
              setRecipeForm((form) => ({ ...form, servings: value }))
            }
            keyboardType="numeric"
            placeholder="1"
            style={styles.formInput}
          />
          <TextField
            label="Вес готового блюда, г"
            value={recipeForm.cookedWeight}
            onChangeText={(value) =>
              setRecipeForm((form) => ({ ...form, cookedWeight: value }))
            }
            keyboardType="numeric"
            placeholder="Необязательно"
            style={styles.formInput}
          />
        </View>

        <View style={styles.recipeSectionHeader}>
          <AppText variant="overline" tone="secondary">
            ИНГРЕДИЕНТЫ
          </AppText>
          <AppText variant="caption" tone="muted">
            {recipeForm.items.length}
          </AppText>
        </View>

        {recipeForm.items.length === 0 ? (
          <AppText variant="caption" tone="muted">
            Добавь продукты, из которых состоит блюдо.
          </AppText>
        ) : (
          <View style={styles.ingredientsList}>
            {recipeForm.items.map((item) => {
              const amountValue = toNumber(item.amount)
              const itemCalories = (item.calories * amountValue) / 100

              return (
                <View
                  key={item.key}
                  style={[
                    styles.ingredientRow,
                    {
                      borderColor: theme.colors.border,
                      backgroundColor: theme.colors.surfaceElevated,
                      borderRadius: theme.radii.md,
                    },
                  ]}
                >
                  <View style={styles.flex}>
                    <AppText
                      variant="bodyStrong"
                      tone={item.food_id === null ? 'danger' : 'default'}
                      numberOfLines={1}
                    >
                      {item.name}
                    </AppText>
                    <AppText variant="caption" tone="muted">
                      {item.food_id === null
                        ? 'Продукт удалён из библиотеки — убери его из рецепта'
                        : `${formatNumber(Math.round(itemCalories))} ккал · ${formatNumber(item.calories)} ккал на 100 г`}
                    </AppText>
                  </View>

                  <TextField
                    value={item.amount}
                    onChangeText={(value) =>
                      updateIngredientAmount(item.key, value)
                    }
                    keyboardType="numeric"
                    placeholder="г"
                    style={styles.amountInput}
                    accessibilityLabel={`Вес ингредиента ${item.name}, граммы`}
                  />

                  <IconButton
                    icon="close-circle-outline"
                    size="sm"
                    variant="ghost"
                    onPress={() => removeIngredient(item.key)}
                    accessibilityLabel={`Убрать ${item.name}`}
                  />
                </View>
              )
            })}
          </View>
        )}

        <Button
          label={ingredientPickerOpen ? 'Скрыть список продуктов' : 'Добавить ингредиент'}
          icon={ingredientPickerOpen ? 'chevron-up' : 'add'}
          variant="soft"
          fullWidth
          onPress={() => {
            setIngredientPickerOpen((open) => !open)
            setIngredientSearch('')
          }}
        />

        {ingredientPickerOpen ? (
          <View
            style={[
              styles.pickerBox,
              {
                borderColor: theme.colors.border,
                backgroundColor: theme.colors.input,
                borderRadius: theme.radii.md,
              },
            ]}
          >
            <TextField
              value={ingredientSearch}
              onChangeText={setIngredientSearch}
              placeholder="Поиск продукта"
              rightIcon="search"
            />

            {foods.length === 0 ? (
              <AppText variant="caption" tone="muted">
                Сначала добавь продукты на вкладке «Продукты».
              </AppText>
            ) : filteredIngredients.length === 0 ? (
              <AppText variant="caption" tone="muted">
                Ничего не нашлось — попробуй другое название.
              </AppText>
            ) : (
              <ScrollView
                style={styles.pickerList}
                nestedScrollEnabled
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                {filteredIngredients.map((food) => (
                  <Pressable
                    key={food.id}
                    onPress={() => addIngredient(food)}
                    style={[
                      styles.pickerRow,
                      {
                        borderColor: theme.colors.border,
                        backgroundColor: theme.colors.surface,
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
                        {formatNumber(food.protein)} · Ж {formatNumber(food.fat)} · У{' '}
                        {formatNumber(food.carbs)} / 100 г
                      </AppText>
                    </View>

                    <Ionicons
                      name="add-circle-outline"
                      size={22}
                      color={theme.colors.accent}
                    />
                  </Pressable>
                ))}
              </ScrollView>
            )}
          </View>
        ) : null}

        <View
          style={[
            styles.previewCard,
            {
              backgroundColor: theme.colors.surfaceElevated,
              borderRadius: theme.radii.md,
            },
          ]}
        >
          <AppText variant="bodyStrong">Расчёт рецепта</AppText>

          <AppText variant="caption" tone="secondary">
            На 100 г: {formatNumber(recipePreview.per100g.calories)} ккал · Б{' '}
            {formatNumber(recipePreview.per100g.protein)} · Ж{' '}
            {formatNumber(recipePreview.per100g.fat)} · У{' '}
            {formatNumber(recipePreview.per100g.carbs)}
          </AppText>

          <AppText variant="caption" tone="secondary">
            На порцию: {formatNumber(recipePreview.perServing.calories)} ккал · Б{' '}
            {formatNumber(recipePreview.perServing.protein)} · Ж{' '}
            {formatNumber(recipePreview.perServing.fat)} · У{' '}
            {formatNumber(recipePreview.perServing.carbs)}
          </AppText>

          <AppText variant="caption" tone="muted">
            Итого: {formatNumber(recipePreview.totals.calories)} ккал · вес
            ингредиентов {formatNumber(recipePreview.totalWeightG)} г
          </AppText>
        </View>
      </>
    )
  }

  function renderTemplatesTab() {
    if (templatesQuery.isPending && !templatesQuery.data) {
      return <LoadingState compact title="Загружаем шаблоны…" />
    }

    if (templatesQuery.isError) {
      return (
        <ErrorState
          compact
          title="Не удалось загрузить шаблоны"
          description={templatesQuery.error?.message}
          onRetry={() => void templatesQuery.refetch()}
        />
      )
    }

    if (templates.length === 0) {
      return (
        <EmptyState
          compact
          icon="bookmark-outline"
          title="Пока нет шаблонов"
          description="Открой приём пищи в дневнике и нажми на закладку — все его блюда сохранятся как шаблон."
        />
      )
    }

    return (
      <>
        <AppText variant="caption" tone="muted">
          Шаблон добавится в выбранный день: {formatDate(selectedDate)}.
        </AppText>

        <View style={styles.list}>
          {templates.map((template, index) => {
            const isApplying =
              applyTemplateMutation.isPending &&
              applyTemplateMutation.variables?.id === template.id

            return (
              <View key={template.id}>
                {index > 0 ? <Divider /> : null}

                <View style={styles.templateRow}>
                  <View
                    style={[
                      styles.templateIcon,
                      { backgroundColor: theme.colors.accentSoft },
                    ]}
                  >
                    <Ionicons
                      name="bookmark-outline"
                      size={18}
                      color={theme.colors.accent}
                    />
                  </View>

                  <View style={styles.flex}>
                    <AppText variant="bodyStrong" numberOfLines={1}>
                      {template.name}
                    </AppText>
                    <AppText variant="caption" tone="muted">
                      {MEAL_LABELS[template.meal_type]} · {template.items.length}{' '}
                      {pluralize(template.items.length, [
                        'позиция',
                        'позиции',
                        'позиций',
                      ])}{' '}
                      · {formatNumber(Math.round(template.totals.calories))} ккал
                    </AppText>
                  </View>

                  <Button
                    label="В дневник"
                    size="sm"
                    variant="soft"
                    loading={isApplying}
                    disabled={
                      applyTemplateMutation.isPending && !isApplying
                    }
                    onPress={() => applyTemplateMutation.mutate(template)}
                  />

                  <IconButton
                    icon="trash-outline"
                    size="sm"
                    variant="ghost"
                    onPress={() => confirmDeleteTemplate(template)}
                    accessibilityLabel="Удалить шаблон"
                  />
                </View>
              </View>
            )
          })}
        </View>
      </>
    )
  }

  const isFormOpen = foodFormVisible || recipeFormVisible

  const title = foodFormVisible
    ? foodForm.id
      ? 'Изменить продукт'
      : 'Новый продукт'
    : recipeFormVisible
      ? recipeForm.id
        ? 'Изменить рецепт'
        : 'Новый рецепт'
      : 'Библиотека'

  const subtitle = foodFormVisible
    ? 'КБЖУ указывай на 100 граммов'
    : recipeFormVisible
      ? 'КБЖУ посчитается по ингредиентам'
      : `${foods.length} ${pluralize(foods.length, ['продукт', 'продукта', 'продуктов'])} · ${recipes.length} ${pluralize(recipes.length, ['рецепт', 'рецепта', 'рецептов'])} · ${templates.length} ${pluralize(templates.length, ['шаблон', 'шаблона', 'шаблонов'])}`

  const footer = foodFormVisible ? (
    <Button
      label={foodForm.id ? 'Сохранить продукт' : 'Добавить продукт'}
      fullWidth
      loading={saveFoodMutation.isPending}
      onPress={() => saveFoodMutation.mutate()}
    />
  ) : recipeFormVisible ? (
    <Button
      label={recipeForm.id ? 'Сохранить рецепт' : 'Создать рецепт'}
      fullWidth
      loading={saveRecipeMutation.isPending}
      onPress={() => saveRecipeMutation.mutate()}
    />
  ) : activeTab === 'foods' ? (
    <Button
      label="Новый продукт"
      icon="add"
      fullWidth
      onPress={() => openFoodForm()}
    />
  ) : activeTab === 'recipes' ? (
    <Button
      label="Новый рецепт"
      icon="add"
      fullWidth
      onPress={() => openRecipeForm()}
    />
  ) : undefined

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      footer={footer}
    >
      {isFormOpen ? null : (
        <SegmentedControl<LibraryTab>
          options={[
            { value: 'foods', label: 'Продукты' },
            { value: 'recipes', label: 'Рецепты' },
            { value: 'mealTemplates', label: 'Приёмы' },
          ]}
          value={activeTab}
          onChange={(tab) => {
            setActiveTab(tab)
            setFoodSearch('')
            setRecipeSearch('')
          }}
        />
      )}

      {foodFormVisible
        ? renderFoodForm()
        : recipeFormVisible
          ? renderRecipeForm()
          : activeTab === 'foods'
            ? renderFoodsTab()
            : activeTab === 'recipes'
              ? renderRecipesTab()
              : renderTemplatesTab()}
    </Sheet>
  )
}

const useStyles = makeStyles((theme) => ({
  flex: {
    flex: 1,
  },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
  },
  list: {
    gap: 0,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    paddingVertical: 10,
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
  recipeSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: theme.spacing.xs,
  },
  ingredientsList: {
    gap: theme.spacing.sm,
  },
  ingredientRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    borderWidth: 1,
    padding: theme.spacing.sm,
    paddingLeft: theme.spacing.md,
  },
  amountInput: {
    width: 86,
    minWidth: 86,
  },
  pickerBox: {
    borderWidth: 1,
    padding: theme.spacing.md,
    gap: theme.spacing.sm,
  },
  pickerList: {
    maxHeight: 220,
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    borderWidth: 1,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.sm,
  },
  previewCard: {
    gap: theme.spacing.sm,
    padding: theme.spacing.md,
  },
  templateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    paddingVertical: 10,
  },
  templateIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
}))
