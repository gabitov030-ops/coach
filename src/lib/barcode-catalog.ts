// Офлайн-каталог популярных штрихкодов.
//
// Данные взяты из Open Food Facts (значения КБЖУ на 100 г продукта).
// Каталог встроен в приложение и работает без интернета; если продукта
// нет в каталоге, его можно создать вручную — он попадёт в личный кэш.

export type BarcodeProduct = {
  barcode: string
  name: string
  brand?: string
  calories: number
  protein: number
  fat: number
  carbs: number
}

export const BARCODE_CATALOG: BarcodeProduct[] = [
  // Крупы и гарниры
  {
    barcode: '4601916007082',
    name: 'Гречка',
    brand: 'Мистраль',
    calories: 351,
    protein: 12,
    fat: 3.4,
    carbs: 64.2,
  },
  {
    barcode: '4600935030675',
    name: 'Гречка',
    brand: 'Prosto',
    calories: 336,
    protein: 12.8,
    fat: 3.2,
    carbs: 64,
  },
  {
    barcode: '4607016243276',
    name: 'Гречка экстра',
    brand: 'Увелка',
    calories: 358,
    protein: 13,
    fat: 2,
    carbs: 72,
  },
  {
    barcode: '4600935200283',
    name: 'Гречка отварная',
    brand: 'Националь',
    calories: 110,
    protein: 4.3,
    fat: 1.2,
    carbs: 21,
  },
  // Молочные продукты
  {
    barcode: '4690502001238',
    name: 'Кефир 1%',
    brand: 'Простоквашино',
    calories: 38,
    protein: 3.2,
    fat: 1,
    carbs: 4,
  },
  {
    barcode: '4600653108205',
    name: 'Кефир 1%',
    brand: 'Село Зелёное',
    calories: 37,
    protein: 3,
    fat: 1,
    carbs: 4,
  },
  {
    barcode: '4607091302455',
    name: 'Кефир 2,5%',
    brand: 'Фермерское подворье',
    calories: 51,
    protein: 3,
    fat: 2.5,
    carbs: 4,
  },
  {
    barcode: '4607053473803',
    name: 'Кефир 3,2%',
    brand: 'Простоквашино',
    calories: 57,
    protein: 3,
    fat: 3.2,
    carbs: 4,
  },
  {
    barcode: '4810268031793',
    name: 'Греческий йогурт 2%',
    brand: 'Teos',
    calories: 66.8,
    protein: 8,
    fat: 2,
    carbs: 4.2,
  },
  {
    barcode: '4600605033951',
    name: 'Греческий густой йогурт',
    brand: 'Простоквашино',
    calories: 64,
    protein: 8.7,
    fat: 2,
    carbs: 2.8,
  },
  {
    barcode: '4600605033043',
    name: 'АктиБио с пробиотиками и злаками',
    brand: 'АктиБио',
    calories: 70,
    protein: 3,
    fat: 1.6,
    carbs: 11,
  },
  {
    barcode: '4690228107290',
    name: 'Йогурт клубника-земляника',
    brand: 'Чудо',
    calories: 94.4,
    protein: 3.3,
    fat: 2,
    carbs: 15.8,
  },
  {
    barcode: '4810268030383',
    name: 'Греческий йогурт с черникой',
    brand: 'Teos',
    calories: 91.2,
    protein: 7,
    fat: 2,
    carbs: 11.3,
  },
  // Сыры
  {
    barcode: '4607004890154',
    name: 'Плавленый сыр',
    brand: 'Hochland',
    calories: 290.6,
    protein: 9.8,
    fat: 25.8,
    carbs: 4.8,
  },
  {
    barcode: '4607004891694',
    name: 'Творожный сыр сливочный',
    brand: 'Hochland',
    calories: 238,
    protein: 6.1,
    fat: 22.2,
    carbs: 3.5,
  },
  {
    barcode: '4810268035265',
    name: 'Сыр Российский',
    brand: 'Брест-Литовск',
    calories: 340.5,
    protein: 21,
    fat: 28.5,
    carbs: 0,
  },
  {
    barcode: '4607004890680',
    name: 'Творожный сыр с зеленью',
    brand: 'Almette',
    calories: 275,
    protein: 6.3,
    fat: 26.3,
    carbs: 3.2,
  },
  {
    barcode: '4607004890086',
    name: 'Плавленый сыр',
    brand: 'Hochland',
    calories: 283,
    protein: 14.6,
    fat: 23,
    carbs: 4.3,
  },
  {
    barcode: '4810268043994',
    name: 'Сыр мягкий Фета',
    brand: 'Савушкин',
    calories: 187.6,
    protein: 11.5,
    fat: 14.8,
    carbs: 2.1,
  },
  {
    barcode: '4607004892608',
    name: 'Сыр плавленый',
    brand: 'Фетакса',
    calories: 214,
    protein: 12,
    fat: 17.5,
    carbs: 2.3,
  },
  // Рыбные консервы
  {
    barcode: '4607175484466',
    name: 'Тунец натуральный филе',
    brand: 'Вкусные консервы',
    calories: 101,
    protein: 23,
    fat: 1,
    carbs: 0,
  },
  {
    barcode: '4680328048272',
    name: 'Тунец натуральный',
    brand: 'Северная гавань',
    calories: 101,
    protein: 23,
    fat: 1,
    carbs: 0,
  },
  {
    barcode: '4607175485869',
    name: 'Тунец кусочки',
    brand: 'Вкусные консервы',
    calories: 132,
    protein: 28,
    fat: 1,
    carbs: 0,
  },
  {
    barcode: '4607175484480',
    name: 'Тунец бланшированный в масле',
    brand: 'Вкусные консервы',
    calories: 232,
    protein: 22,
    fat: 16,
    carbs: 0,
  },
  // Напитки
  {
    barcode: '4860019002077',
    name: 'Боржоми',
    calories: 3.3,
    protein: 0,
    fat: 0,
    carbs: 0,
  },
  {
    barcode: '4650075427750',
    name: 'Кола',
    brand: 'Добрый',
    calories: 42,
    protein: 0,
    fat: 0,
    carbs: 10.6,
  },
  {
    barcode: '4650075429761',
    name: 'Кола без сахара',
    brand: 'Добрый',
    calories: 0.3,
    protein: 0,
    fat: 0,
    carbs: 0.1,
  },
  {
    barcode: '4602441009909',
    name: 'Кола',
    brand: 'Черноголовка',
    calories: 38,
    protein: 0,
    fat: 0,
    carbs: 9.4,
  },
  {
    barcode: '4607042434877',
    name: 'Яблочный сок',
    brand: 'Добрый',
    calories: 42,
    protein: 0,
    fat: 0,
    carbs: 10.5,
  },
  {
    barcode: '4607042439216',
    name: 'Яблочный сок',
    brand: 'Rich',
    calories: 48,
    protein: 0,
    fat: 0,
    carbs: 10.5,
  },
  // Батончики и снеки
  {
    barcode: '5000159439480',
    name: 'Snickers лесной орех',
    brand: 'Snickers',
    calories: 506.2,
    protein: 8.1,
    fat: 27.9,
    carbs: 56,
  },
  {
    barcode: '7622210357915',
    name: 'Батончик Big Picnic',
    brand: 'Alpen Gold',
    calories: 481,
    protein: 7.2,
    fat: 24,
    carbs: 57,
  },
  {
    barcode: '7622210245502',
    name: 'Батончик Picnic грецкий орех',
    brand: 'Alpen Gold',
    calories: 495,
    protein: 6.2,
    fat: 26,
    carbs: 57,
  },
  {
    barcode: '4607109843741',
    name: 'Батончик Чио Рио',
    brand: 'KDV',
    calories: 510,
    protein: 3.5,
    fat: 29,
    carbs: 59,
  },
  {
    barcode: '4610169567113',
    name: 'Батончик Малиновый чизкейк',
    brand: 'Bombbar',
    calories: 288.3,
    protein: 33.3,
    fat: 7.2,
    carbs: 5.8,
  },
  {
    barcode: '4680046729934',
    name: 'Snaqer арахис и карамель',
    brand: 'Snaq Fabriq',
    calories: 456,
    protein: 20,
    fat: 32,
    carbs: 8,
  },
  {
    barcode: '4606038051555',
    name: 'Арахис жареный солёный',
    brand: 'Красная цена',
    calories: 590,
    protein: 28.3,
    fat: 48.7,
    carbs: 9.9,
  },
  {
    barcode: '4631162064096',
    name: 'Двойной арахис',
    brand: 'Rock it with protein',
    calories: 463,
    protein: 20.1,
    fat: 29.3,
    carbs: 29.8,
  },
  // Бакалея и полуфабрикаты
  {
    barcode: '4607035892370',
    name: 'Томатная паста',
    brand: 'Помидорка',
    calories: 90,
    protein: 5,
    fat: 0.5,
    carbs: 16,
  },
  {
    barcode: '4650068343869',
    name: 'Пельмени с отборной говядиной',
    brand: 'Caesar',
    calories: 220,
    protein: 8,
    fat: 9,
    carbs: 28,
  },
  {
    barcode: '4607111037022',
    name: 'Пельмени Мясорубские',
    brand: 'Стародворье',
    calories: 280,
    protein: 12,
    fat: 12,
    carbs: 30,
  },
  {
    barcode: '4607064764655',
    name: 'Пельмени Татарские',
    brand: 'Котлетарь',
    calories: 145,
    protein: 7.3,
    fat: 3.9,
    carbs: 20.1,
  },
  {
    barcode: '2100100515737',
    name: 'Пельмени с мраморной говядиной и свининой',
    brand: 'ВкусВилл',
    calories: 221.2,
    protein: 12.7,
    fat: 6,
    carbs: 29.1,
  },
  {
    barcode: '4620036881235',
    name: 'Пельмени из баранины Крутогорские',
    brand: 'Крутогорские',
    calories: 240,
    protein: 12,
    fat: 11,
    carbs: 22,
  },
  {
    barcode: '4640106725337',
    name: 'Пельмени классические',
    brand: 'Мираторг',
    calories: 320,
    protein: 10,
    fat: 18,
    carbs: 29,
  },
  {
    barcode: '4607005660022',
    name: 'Пельмени Сибирские',
    brand: 'Мириталь',
    calories: 200.5,
    protein: 10.5,
    fat: 4.1,
    carbs: 30.4,
  },
  {
    barcode: '4601203008297',
    name: 'Пельмени с картофелем и жареным луком',
    brand: 'Талосто',
    calories: 195,
    protein: 5,
    fat: 3,
    carbs: 36.5,
  },
  // Сахар и сладости
  {
    barcode: '4610020700017',
    name: 'Сахар белый',
    brand: 'Продимекс',
    calories: 400,
    protein: 0,
    fat: 0,
    carbs: 100,
  },
  {
    barcode: '4607046121155',
    name: 'Сахар тростниковый Demerara Gold',
    brand: 'Брауни',
    calories: 392,
    protein: 0,
    fat: 0,
    carbs: 98,
  },
  {
    barcode: '4607061494722',
    name: 'Ванильный сахар',
    brand: 'Dr. Bakers',
    calories: 398,
    protein: 0,
    fat: 0,
    carbs: 99.5,
  },
  {
    barcode: '4680002313542',
    name: 'Сахар органический кокосовый',
    brand: 'Fit Feel',
    calories: 380,
    protein: 1,
    fat: 0.4,
    carbs: 93,
  },
  {
    barcode: '2010002022571',
    name: 'Мёд натуральный Разнотравье',
    brand: 'Моя цена',
    calories: 320,
    protein: 0,
    fat: 0,
    carbs: 80,
  },
  {
    barcode: '4627093200283',
    name: 'Таёжный мёд',
    brand: 'Медовая семья',
    calories: 328,
    protein: 0,
    fat: 0,
    carbs: 82,
  },
  {
    barcode: '4602551071261',
    name: 'Цветочный мёд',
    calories: 315,
    protein: 0,
    fat: 0,
    carbs: 82,
  },
  // Овсянка, рис и макароны
  {
    barcode: '4602112502333',
    name: 'Геркулес Монастырский',
    brand: 'Русский продукт',
    calories: 360,
    protein: 12,
    fat: 6,
    carbs: 62,
  },
  {
    barcode: '4600819311050',
    name: 'Хлопья овсяные',
    brand: 'Ясно солнышко',
    calories: 360,
    protein: 13,
    fat: 6.5,
    carbs: 58,
  },
  {
    barcode: '4607016245973',
    name: 'Хлопья овсяные быстрые',
    brand: 'Увелка',
    calories: 370,
    protein: 12,
    fat: 6,
    carbs: 65,
  },
  {
    barcode: '4600935000012',
    name: 'Рис отборный',
    brand: 'Националь',
    calories: 330,
    protein: 7.5,
    fat: 0.5,
    carbs: 74,
  },
  {
    barcode: '4606038061967',
    name: 'Рис басмати',
    brand: 'Global Village',
    calories: 340,
    protein: 9.5,
    fat: 0.2,
    carbs: 75,
  },
  {
    barcode: '4607072717056',
    name: 'Рис пропаренный',
    brand: 'Агро-Альянс',
    calories: 350,
    protein: 6.5,
    fat: 1,
    carbs: 79,
  },
  {
    barcode: '4607001850038',
    name: 'Спагетти тонкие № 2',
    brand: 'Шебекинские',
    calories: 350,
    protein: 13,
    fat: 1.5,
    carbs: 72,
  },
  {
    barcode: '4601780006976',
    name: 'Паутинка',
    brand: 'Макфа',
    calories: 342,
    protein: 12,
    fat: 1.3,
    carbs: 70.5,
  },
  // Творог и молоко
  {
    barcode: '4600605029343',
    name: 'Творог 2%',
    brand: 'Простоквашино',
    calories: 99,
    protein: 17,
    fat: 2,
    carbs: 3.3,
  },
  {
    barcode: '4600605029312',
    name: 'Творог 5%',
    brand: 'Простоквашино',
    calories: 117,
    protein: 15,
    fat: 5,
    carbs: 3,
  },
  {
    barcode: '4810268016806',
    name: 'Творог «Мягкий нежный» 0,1%',
    brand: 'Савушкин',
    calories: 44.9,
    protein: 10,
    fat: 0.1,
    carbs: 1,
  },
  {
    barcode: '4640017350536',
    name: 'Молоко 3,2%',
    brand: 'Село Зелёное',
    calories: 60,
    protein: 3,
    fat: 3.2,
    carbs: 4.7,
  },
  {
    barcode: '4690228010323',
    name: 'Молоко 2,5%',
    brand: 'Домик в деревне',
    calories: 53,
    protein: 3,
    fat: 2.5,
    carbs: 4.7,
  },
  {
    barcode: '4601662000016',
    name: 'Молоко 3,5%',
    brand: 'Parmalat',
    calories: 62,
    protein: 3,
    fat: 3.5,
    carbs: 4.7,
  },
  // Хлеб и выпечка
  {
    barcode: '4601347004179',
    name: 'Хлеб бородинский с кориандром',
    brand: 'Коломенский',
    calories: 200,
    protein: 7,
    fat: 1.5,
    carbs: 40,
  },
  {
    barcode: '4601347002212',
    name: 'Батон нарезной',
    brand: 'Коломенское',
    calories: 260,
    protein: 7.5,
    fat: 3,
    carbs: 51,
  },
  {
    barcode: '4601347009624',
    name: 'Хлеб ржаной',
    brand: 'Коломенский',
    calories: 230,
    protein: 6,
    fat: 1,
    carbs: 50,
  },
  {
    barcode: '4607096572396',
    name: 'Хлебцы тонкие ржаные',
    brand: 'Щедрые',
    calories: 323,
    protein: 12,
    fat: 3,
    carbs: 62,
  },
  // Сладкое и снеки
  {
    barcode: '7622210457745',
    name: 'Печенье «Юбилейное» традиционное',
    brand: 'Mondelēz',
    calories: 467,
    protein: 7.5,
    fat: 18,
    carbs: 67,
  },
  {
    barcode: '7622210457554',
    name: 'Печенье «Юбилейное» молочное',
    brand: 'Большевик',
    calories: 460,
    protein: 8.1,
    fat: 17.5,
    carbs: 66.5,
  },
  {
    barcode: '7622210309358',
    name: 'Печенье Oreo Original',
    brand: 'Oreo',
    calories: 472,
    protein: 5.5,
    fat: 19,
    carbs: 69,
  },
  {
    barcode: '4011100977952',
    name: 'Твикс',
    brand: 'Mars',
    calories: 494,
    protein: 4.4,
    fat: 24,
    carbs: 64.4,
  },
  {
    barcode: '4680046721273',
    name: 'Протеиновое печенье «Кокос»',
    brand: 'Bombbar',
    calories: 269,
    protein: 25,
    fat: 12.3,
    carbs: 8.3,
  },
  {
    barcode: '4601512005291',
    name: 'Сок апельсиновый с мякотью',
    brand: 'J7',
    calories: 35,
    protein: 0,
    fat: 0,
    carbs: 9,
  },
  // Масло, соусы и готовые блюда
  {
    barcode: '4810268024177',
    name: 'Масло сливочное 82,5%',
    brand: 'Брест-Литовск',
    calories: 747.7,
    protein: 0.5,
    fat: 82.5,
    carbs: 0.8,
  },
  {
    barcode: '4605523002669',
    name: 'Масло сливочное крестьянское',
    brand: 'Вятушка',
    calories: 662,
    protein: 1,
    fat: 72.5,
    carbs: 1.4,
  },
  {
    barcode: '4607014780551',
    name: 'Масло подсолнечное рафинированное',
    brand: 'Благо',
    calories: 899,
    protein: 0,
    fat: 99.9,
    carbs: 0,
  },
  {
    barcode: '4607083550482',
    name: 'Масло подсолнечное «Олейна»',
    brand: 'Bunge',
    calories: 899,
    protein: 0,
    fat: 99.9,
    carbs: 0,
  },
  {
    barcode: '4610262160501',
    name: 'Куриная грудка гриль',
    brand: 'Cook Chart',
    calories: 126.2,
    protein: 12.9,
    fat: 5.4,
    carbs: 6.5,
  },
  // Мясное и колбасы
  {
    barcode: '4607958076048',
    name: 'Сосиски молочные',
    brand: 'Папа может',
    calories: 169,
    protein: 11,
    fat: 12,
    carbs: 3,
  },
  {
    barcode: '4607091385748',
    name: 'Сосиски «Вязанка Сливочные»',
    brand: 'Стародворские колбасы',
    calories: 190,
    protein: 12,
    fat: 16,
    carbs: 0,
  },
  {
    barcode: '4610121636062',
    name: 'Сосиски сливочные из индейки',
    brand: 'Индилайт',
    calories: 190,
    protein: 12,
    fat: 16,
    carbs: 0,
  },
  {
    barcode: '4610121634945',
    name: 'Ветчина из грудки индейки',
    brand: 'Индилайт',
    calories: 80,
    protein: 12,
    fat: 2,
    carbs: 4,
  },
  {
    barcode: '4680115881433',
    name: 'Ветчина «Вязанка» филейская столичная',
    brand: 'Вязанка',
    calories: 100,
    protein: 12,
    fat: 6,
    carbs: 0,
  },
  // Мороженое
  {
    barcode: '4630012980364',
    name: 'Пломбир в вафельном стаканчике',
    brand: 'Чистая линия',
    calories: 220,
    protein: 4.3,
    fat: 11.7,
    carbs: 23.4,
  },
  {
    barcode: '4602358003670',
    name: 'Пломбир шоколадный',
    brand: 'Коровка из Кореновки',
    calories: 260,
    protein: 4.5,
    fat: 15,
    carbs: 26,
  },
  {
    barcode: '4620021193114',
    name: 'Мороженое Oreo с кусочками печенья',
    brand: 'Froneri',
    calories: 300,
    protein: 4.5,
    fat: 11,
    carbs: 47,
  },
  // Кофе и спортивное питание
  {
    barcode: '4600680000640',
    name: 'Nescafé Gold',
    brand: 'Nescafé',
    calories: 63,
    protein: 7,
    fat: 0.2,
    carbs: 9,
  },
  {
    barcode: '4670025410076',
    name: 'Сывороточный протеин',
    brand: 'Первый Русский Протеин',
    calories: 430,
    protein: 80,
    fat: 9,
    carbs: 7,
  },
  {
    barcode: '4627157357632',
    name: 'Протеин',
    brand: 'Primekraft',
    calories: 402,
    protein: 76.9,
    fat: 6.7,
    carbs: 8.5,
  },
  {
    barcode: '4673754386032',
    name: 'Whey protein',
    brand: 'Biocube',
    calories: 357,
    protein: 70,
    fat: 3.4,
    carbs: 11.7,
  },
]

const catalogByBarcode = new Map(
  BARCODE_CATALOG.map((item) => [item.barcode, item]),
)

// Ищем продукт встроенного каталога по точному штрихкоду.
export function findCatalogProduct(
  barcode: string,
): BarcodeProduct | undefined {
  return catalogByBarcode.get(barcode.trim())
}

// Поиск по встроенному каталогу: название, бренд или штрихкод.
export function searchCatalogProducts(query: string): BarcodeProduct[] {
  const text = query.trim().toLowerCase()

  if (!text) {
    return BARCODE_CATALOG
  }

  return BARCODE_CATALOG.filter(
    (item) =>
      item.barcode.includes(text) ||
      item.name.toLowerCase().includes(text) ||
      (item.brand?.toLowerCase().includes(text) ?? false),
  )
}

// Подпись продукта для списков: «Гречка · Мистраль».
export function getBarcodeProductLabel(item: BarcodeProduct): string {
  return item.brand ? `${item.name} · ${item.brand}` : item.name
}

// Ищем продукт по штрихкоду: сначала в личном кэше, затем во встроенном.
export function findBarcodeProduct(
  barcode: string,
  cached: BarcodeProduct[],
): BarcodeProduct | undefined {
  const code = barcode.trim()

  return (
    cached.find((item) => item.barcode === code) ??
    findCatalogProduct(code)
  )
}

// Поиск по названию, бренду или штрихкоду: личный кэш важнее каталога.
export function searchBarcodeProducts(
  query: string,
  cached: BarcodeProduct[],
): BarcodeProduct[] {
  const text = query.trim().toLowerCase()
  const seen = new Set<string>()
  const result: BarcodeProduct[] = []

  const matches = (item: BarcodeProduct) =>
    !text ||
    item.barcode.includes(text) ||
    item.name.toLowerCase().includes(text) ||
    (item.brand?.toLowerCase().includes(text) ?? false)

  for (const item of [...cached, ...BARCODE_CATALOG]) {
    if (seen.has(item.barcode) || !matches(item)) {
      continue
    }

    seen.add(item.barcode)
    result.push(item)
  }

  return result
}
