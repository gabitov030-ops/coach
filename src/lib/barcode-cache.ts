// Личный кэш штрихкодов в AsyncStorage.
//
// Сюда попадают отсканированные продукты из офлайн-каталога и продукты,
// которые пользователь создал сам с штрихкодом. Кэш живёт на устройстве
// и доступен без сети.

import AsyncStorage from '@react-native-async-storage/async-storage'

import type { BarcodeProduct } from '@/lib/barcode-catalog'

const BARCODE_CACHE_KEY = 'coach.barcode.products.v1'
const BARCODE_CACHE_LIMIT = 200

function isBarcodeProduct(value: unknown): value is BarcodeProduct {
  if (!value || typeof value !== 'object') {
    return false
  }

  const item = value as Record<string, unknown>

  return (
    typeof item.barcode === 'string' &&
    item.barcode.length >= 8 &&
    typeof item.name === 'string' &&
    item.name.trim().length > 0 &&
    typeof item.calories === 'number' &&
    typeof item.protein === 'number' &&
    typeof item.fat === 'number' &&
    typeof item.carbs === 'number'
  )
}

// Читаем личный кэш. Повреждённые данные молча игнорируем.
export async function getCachedBarcodeProducts(): Promise<BarcodeProduct[]> {
  try {
    const raw = await AsyncStorage.getItem(BARCODE_CACHE_KEY)

    if (!raw) {
      return []
    }

    const parsed: unknown = JSON.parse(raw)

    if (!Array.isArray(parsed)) {
      return []
    }

    return parsed.filter(isBarcodeProduct)
  } catch {
    return []
  }
}

async function writeCache(items: BarcodeProduct[]): Promise<void> {
  try {
    await AsyncStorage.setItem(
      BARCODE_CACHE_KEY,
      JSON.stringify(items.slice(0, BARCODE_CACHE_LIMIT)),
    )
  } catch {
    // Без хранилища сканер всё равно работает со встроенным каталогом.
  }
}

// Запоминаем продукт по штрихкоду: свежие записи идут в начало кэша.
export async function rememberBarcodeProduct(
  product: BarcodeProduct,
): Promise<void> {
  const barcode = product.barcode.trim()

  if (!barcode) {
    return
  }

  const cached = await getCachedBarcodeProducts()
  const rest = cached.filter((item) => item.barcode !== barcode)
  const next: BarcodeProduct = {
    barcode,
    name: product.name.trim(),
    brand: product.brand?.trim() || undefined,
    calories: product.calories,
    protein: product.protein,
    fat: product.fat,
    carbs: product.carbs,
  }

  await writeCache([next, ...rest])
}

// Убираем продукт из личного кэша (например, после удаления из библиотеки).
export async function forgetBarcodeProduct(barcode: string): Promise<void> {
  const cached = await getCachedBarcodeProducts()
  const next = cached.filter((item) => item.barcode !== barcode)

  if (next.length !== cached.length) {
    await writeCache(next)
  }
}
