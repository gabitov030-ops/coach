// Тесты встроенного офлайн-каталога штрихкодов.

import { describe, expect, it } from 'vitest'

import {
  BARCODE_CATALOG,
  findBarcodeProduct,
  findCatalogProduct,
  getBarcodeProductLabel,
  searchBarcodeProducts,
  searchCatalogProducts,
} from '../barcode-catalog'

describe('офлайн-каталог штрихкодов', () => {
  it('содержит корректные уникальные записи', () => {
    expect(BARCODE_CATALOG.length).toBeGreaterThanOrEqual(40)

    const barcodes = new Set<string>()

    for (const item of BARCODE_CATALOG) {
      expect(item.barcode).toMatch(/^\d{8,14}$/)
      expect(barcodes.has(item.barcode)).toBe(false)
      barcodes.add(item.barcode)
      expect(item.name.trim().length).toBeGreaterThan(0)
      expect(item.calories).toBeGreaterThanOrEqual(0)
      expect(item.calories).toBeLessThanOrEqual(900)
      expect(item.protein).toBeGreaterThanOrEqual(0)
      expect(item.protein).toBeLessThanOrEqual(100)
      expect(item.fat).toBeGreaterThanOrEqual(0)
      expect(item.fat).toBeLessThanOrEqual(100)
      expect(item.carbs).toBeGreaterThanOrEqual(0)
      expect(item.carbs).toBeLessThanOrEqual(100)
    }
  })

  it('находит продукт по штрихкоду', () => {
    const product = findCatalogProduct('4601916007082')

    expect(product?.name).toBe('Гречка')
    expect(product?.brand).toBe('Мистраль')
    expect(findCatalogProduct('0000000000000')).toBeUndefined()
  })

  it('отдаёт приоритет личному кэшу', () => {
    const cached = [
      {
        barcode: '4601916007082',
        name: 'Моя гречка',
        calories: 300,
        protein: 10,
        fat: 2,
        carbs: 60,
      },
      {
        barcode: '2000000000015',
        name: 'Личный продукт',
        calories: 150,
        protein: 5,
        fat: 5,
        carbs: 20,
      },
    ]

    expect(findBarcodeProduct('4601916007082', cached)?.name).toBe(
      'Моя гречка',
    )
    expect(findBarcodeProduct('2000000000015', cached)?.name).toBe(
      'Личный продукт',
    )
    expect(findBarcodeProduct('4600935030675', cached)?.name).toBe('Гречка')
  })

  it('ищет по названию, бренду и штрихкоду без дублей', () => {
    const cached = [
      {
        barcode: '4601916007082',
        name: 'Моя гречка',
        calories: 300,
        protein: 10,
        fat: 2,
        carbs: 60,
      },
      {
        barcode: '2000000000015',
        name: 'Личный продукт',
        calories: 150,
        protein: 5,
        fat: 5,
        carbs: 20,
      },
    ]

    expect(searchCatalogProducts('')).toHaveLength(BARCODE_CATALOG.length)
    expect(searchCatalogProducts('мистраль')).toHaveLength(1)
    expect(searchCatalogProducts('4601916007082')[0].name).toBe('Гречка')

    const found = searchBarcodeProducts('гречка', cached)
    expect(found[0].name).toBe('Моя гречка')
    expect(found.filter((item) => item.barcode === '4601916007082')).toHaveLength(1)

    const personal = searchBarcodeProducts('2000000000015', cached)
    expect(personal).toHaveLength(1)
    expect(personal[0].name).toBe('Личный продукт')
  })

  it('собирает подпись с брендом', () => {
    expect(
      getBarcodeProductLabel({
        barcode: '4601916007082',
        name: 'Гречка',
        brand: 'Мистраль',
        calories: 351,
        protein: 12,
        fat: 3.4,
        carbs: 64.2,
      }),
    ).toBe('Гречка · Мистраль')
    expect(
      getBarcodeProductLabel({
        barcode: '4860019002077',
        name: 'Боржоми',
        calories: 3.3,
        protein: 0,
        fat: 0,
        carbs: 0,
      }),
    ).toBe('Боржоми')
  })
})
