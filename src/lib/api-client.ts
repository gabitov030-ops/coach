// Единый HTTP-клиент Coach.
// Все сервисы ходят через него: он добавляет токен, обрабатывает 401,
// таймауты и приводит сообщения об ошибках к понятному виду.

import { Platform } from 'react-native'

import type * as ExpoFileSystem from 'expo-file-system/legacy'

import { API_BASE_URL } from '@/config/api'

import { clearAccessToken, getAccessToken } from './token-storage'

export class ApiError extends Error {
  status: number
  details: unknown

  constructor(message: string, status = 0, details: unknown = null) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.details = details
  }
}

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export type ApiRequestOptions = {
  method?: HttpMethod
  body?: unknown
  headers?: Record<string, string>
  /** Добавлять ли access-токен. Для /auth/login и /auth/register — false. */
  auth?: boolean
  timeoutMs?: number
  signal?: AbortSignal
}

// Обработчик истёкшей сессии. Регистрируется из AuthProvider.
let unauthorizedHandler: (() => void) | null = null

export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler
}

const NETWORK_ERROR_MESSAGE =
  'Не удалось подключиться к серверу Coach. Проверь Wi-Fi и запущен ли backend.'
const TIMEOUT_ERROR_MESSAGE =
  'Сервер Coach не ответил вовремя. Попробуй ещё раз.'

function extractErrorMessage(data: unknown, status: number): string {
  if (typeof data === 'string' && data.trim().length > 0) {
    return data
  }

  if (data && typeof data === 'object' && 'detail' in data) {
    const detail = (data as { detail: unknown }).detail

    if (typeof detail === 'string' && detail.trim().length > 0) {
      return translateServerMessage(detail)
    }

    if (Array.isArray(detail)) {
      const messages = detail
        .map((item) => {
          if (typeof item === 'string') {
            return item
          }

          if (item && typeof item === 'object' && 'msg' in item) {
            return String((item as { msg: unknown }).msg)
          }

          return ''
        })
        .filter(Boolean)

      if (messages.length > 0) {
        return messages.join('\n')
      }
    }
  }

  if (status === 401) {
    return 'Сессия истекла. Войди в аккаунт снова.'
  }

  if (status === 403) {
    return 'Недостаточно прав для этого действия.'
  }

  if (status === 404) {
    return 'Данные не найдены.'
  }

  if (status === 409) {
    return 'Такая запись уже существует.'
  }

  if (status === 422) {
    return 'Проверь правильность заполнения полей.'
  }

  if (status >= 500) {
    return 'Сервер Coach временно недоступен. Попробуй позже.'
  }

  return `Не удалось выполнить запрос (${status}).`
}

// Самые частые английские сообщения backend переводим на русский.
function translateServerMessage(message: string): string {
  const normalized = message.trim()

  const dictionary: Record<string, string> = {
    'Could not validate credentials':
      'Сессия истекла. Войди в аккаунт снова.',
    'Incorrect email or password': 'Неверный email или пароль.',
    'Invalid email or password': 'Неверный email или пароль.',
    'Email already registered':
      'Пользователь с таким email уже зарегистрирован.',
    'Nickname or email already exists':
      'Такой никнейм или email уже заняты.',
    'User not found': 'Пользователь не найден.',
    'Current password is incorrect': 'Текущий пароль указан неверно.',
    'New password must be different':
      'Новый пароль должен отличаться от текущего.',
    'Passwords do not match': 'Пароли не совпадают.',
    'Food not found': 'Продукт не найден.',
    'Nutrition entry not found': 'Запись дневника не найдена.',
    'Calendar event not found': 'Запланированная тренировка не найдена.',
    'Workout day not found': 'Тренировочный день не найден.',
    'Workout session not found': 'Тренировка не найдена.',
    'No fields to update': 'Нет данных для сохранения.',
    'Date must be in YYYY-MM-DD format':
      'Дата должна быть в формате ГГГГ-ММ-ДД.',
  }

  return dictionary[normalized] ?? normalized
}

function combineSignals(
  controller: AbortController,
  externalSignal?: AbortSignal,
) {
  if (!externalSignal) {
    return () => undefined
  }

  const abort = () => controller.abort()

  if (externalSignal.aborted) {
    abort()
    return () => undefined
  }

  externalSignal.addEventListener('abort', abort)

  return () => externalSignal.removeEventListener('abort', abort)
}

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const {
    method = 'GET',
    body,
    headers = {},
    auth = true,
    timeoutMs = 20_000,
    signal,
  } = options

  const token = auth ? await getAccessToken() : null
  const isFormData =
    typeof FormData !== 'undefined' && body instanceof FormData

  const controller = new AbortController()
  const removeExternalListener = combineSignals(controller, signal)
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs)

  let response: Response

  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined && !isFormData
          ? { 'Content-Type': 'application/json' }
          : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body:
        body === undefined
          ? undefined
          : isFormData
            ? (body as FormData)
            : JSON.stringify(body),
      signal: controller.signal,
    })
  } catch (error) {
    if (controller.signal.aborted && !signal?.aborted) {
      throw new ApiError(TIMEOUT_ERROR_MESSAGE, 0)
    }

    if (signal?.aborted) {
      throw new ApiError('Запрос отменён.', 0)
    }

    // В разработке показываем исходную причину — без неё нативные
    // ошибки загрузки файлов выглядят как «проверь Wi-Fi».
    if (__DEV__) {
      console.warn(
        '[api] network error',
        method,
        path,
        error instanceof Error ? error.message : String(error),
      )
    }

    throw new ApiError(NETWORK_ERROR_MESSAGE, 0, error)
  } finally {
    clearTimeout(timeoutId)
    removeExternalListener()
  }

  // Истёкший токен сразу очищаем, чтобы приложение вернулось на экран входа.
  if (response.status === 401 && auth) {
    await clearAccessToken()
    unauthorizedHandler?.()
  }

  const contentType = response.headers.get('content-type') ?? ''
  let data: unknown = null

  if (response.status !== 204) {
    if (contentType.includes('application/json')) {
      data = await response.json().catch(() => null)
    } else {
      const text = await response.text().catch(() => '')
      data = text.length > 0 ? text : null
    }
  }

  if (!response.ok) {
    throw new ApiError(
      extractErrorMessage(data, response.status),
      response.status,
      data,
    )
  }

  return data as T
}

export type ApiUploadFile = {
  uri: string
  name?: string | null
  mimeType?: string | null
  file?: Blob | null
}

// Загрузка файла. На телефоне используем нативный uploadAsync:
// обычный fetch с FormData на iOS иногда не может прочитать выбранный файл.
// На web остаётся FormData с File из image picker.
export async function apiUploadFile<T>(
  path: string,
  upload: ApiUploadFile,
  options: {
    timeoutMs?: number
    /** Дополнительные текстовые поля multipart-формы. */
    fields?: Record<string, string>
  } = {},
): Promise<T> {
  if (Platform.OS === 'web') {
    const formData = new FormData()

    for (const [key, value] of Object.entries(options.fields ?? {})) {
      formData.append(key, value)
    }

    if (upload.file) {
      formData.append('file', upload.file)
    } else {
      formData.append('file', {
        uri: upload.uri,
        name: upload.name || 'avatar.jpg',
        type: upload.mimeType || 'image/jpeg',
      } as unknown as Blob)
    }

    return apiRequest<T>(path, {
      method: 'POST',
      body: formData,
      timeoutMs: options.timeoutMs ?? 60_000,
    })
  }

  const token = await getAccessToken()

  // На web модуль не нужен, поэтому импортируем его только на телефоне:
  // статический импорт ломает web-рендер в Expo Router.
  const FileSystem: typeof ExpoFileSystem = await import(
    'expo-file-system/legacy'
  )

  let result: Awaited<ReturnType<typeof ExpoFileSystem.uploadAsync>>

  try {
    result = await FileSystem.uploadAsync(
      `${API_BASE_URL}${path}`,
      upload.uri,
      {
        httpMethod: 'POST',
        uploadType: FileSystem.FileSystemUploadType.MULTIPART,
        fieldName: 'file',
        mimeType: upload.mimeType || 'image/jpeg',
        parameters: options.fields,
        headers: {
          Accept: 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      },
    )
  } catch (error) {
    if (__DEV__) {
      console.warn(
        '[api] upload error',
        path,
        error instanceof Error ? error.message : String(error),
      )
    }

    throw new ApiError(NETWORK_ERROR_MESSAGE, 0, error)
  }

  if (result.status === 401 && token) {
    await clearAccessToken()
    unauthorizedHandler?.()
  }

  let data: unknown = null

  if (result.body.length > 0) {
    try {
      data = JSON.parse(result.body)
    } catch {
      data = result.body
    }
  }

  if (result.status < 200 || result.status >= 300) {
    throw new ApiError(
      extractErrorMessage(data, result.status),
      result.status,
      data,
    )
  }

  return data as T
}

// Имя файла из заголовка Content-Disposition. Сервер присылает простой
// ASCII-вариант filename="...", но поддерживаем и filename*=UTF-8''....
function parseContentDispositionFileName(
  header: string | null | undefined,
): string | null {
  if (!header) {
    return null
  }

  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(header)

  if (encoded?.[1]) {
    try {
      return decodeURIComponent(encoded[1].trim().replace(/^"|"$/g, ''))
    } catch {
      // Ниже попробуем обычный filename.
    }
  }

  const plain = /filename="?([^";]+)"?/i.exec(header)

  if (!plain?.[1]) {
    return null
  }

  return plain[1].trim().replace(/[\\/:*?"<>|]/g, '_')
}

function getHeaderValue(
  headers: Record<string, string>,
  name: string,
): string | null {
  const target = name.toLowerCase()

  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === target) {
      return value
    }
  }

  return null
}

export type ApiDownloadedFile = {
  fileName: string
  /** Заполнено на web: содержимое файла для скачивания через ссылку. */
  webBlob?: Blob
  /** Заполнено на телефоне: локальный file:// URI для системного шаринга. */
  nativeUri?: string
}

// Скачивание файла с авторизацией (экспорт бэкапа, CSV).
// На web возвращаем Blob, на телефоне сохраняем во временную папку.
export async function apiDownloadFile(
  path: string,
  options: {
    fallbackFileName: string
    timeoutMs?: number
    accept?: string
  },
): Promise<ApiDownloadedFile> {
  const { fallbackFileName, timeoutMs = 120_000, accept = '*/*' } = options
  const token = await getAccessToken()
  const headers: Record<string, string> = {
    Accept: accept,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  }

  if (Platform.OS === 'web') {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs)
    let response: Response

    try {
      response = await fetch(`${API_BASE_URL}${path}`, {
        method: 'GET',
        headers,
        signal: controller.signal,
      })
    } catch (error) {
      if (controller.signal.aborted) {
        throw new ApiError(TIMEOUT_ERROR_MESSAGE, 0, error)
      }

      throw new ApiError(NETWORK_ERROR_MESSAGE, 0, error)
    } finally {
      clearTimeout(timeoutId)
    }

    if (response.status === 401 && token) {
      await clearAccessToken()
      unauthorizedHandler?.()
    }

    if (!response.ok) {
      const contentType = response.headers.get('content-type') ?? ''
      let data: unknown = null

      if (contentType.includes('application/json')) {
        data = await response.json().catch(() => null)
      } else {
        const text = await response.text().catch(() => '')
        data = text.length > 0 ? text : null
      }

      throw new ApiError(
        extractErrorMessage(data, response.status),
        response.status,
        data,
      )
    }

    const headerName = parseContentDispositionFileName(
      response.headers.get('content-disposition'),
    )

    return {
      fileName: headerName || fallbackFileName,
      webBlob: await response.blob(),
    }
  }

  // На web модуль не нужен, поэтому импортируем его только на телефоне.
  const FileSystem: typeof ExpoFileSystem = await import(
    'expo-file-system/legacy'
  )

  const directory = FileSystem.cacheDirectory

  if (!directory) {
    throw new ApiError('Недоступна временная папка устройства.', 0)
  }

  const localName = fallbackFileName.replace(/[\\/:*?"<>|]/g, '_')
  const fileUri = `${directory}${localName}`

  await FileSystem.deleteAsync(fileUri, { idempotent: true }).catch(
    () => undefined,
  )

  let timer: ReturnType<typeof setTimeout> | undefined

  try {
    const result = await Promise.race([
      FileSystem.downloadAsync(`${API_BASE_URL}${path}`, fileUri, {
        headers,
      }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new ApiError(TIMEOUT_ERROR_MESSAGE, 0)),
          timeoutMs,
        )
      }),
    ])

    if (result.status === 401 && token) {
      await clearAccessToken()
      unauthorizedHandler?.()
    }

    if (result.status < 200 || result.status >= 300) {
      let data: unknown = null

      try {
        const body = await FileSystem.readAsStringAsync(result.uri, {
          encoding: FileSystem.EncodingType.UTF8,
        })

        if (body.length > 0) {
          try {
            data = JSON.parse(body)
          } catch {
            data = body
          }
        }
      } catch {
        data = null
      }

      await FileSystem.deleteAsync(result.uri, {
        idempotent: true,
      }).catch(() => undefined)

      throw new ApiError(
        extractErrorMessage(data, result.status),
        result.status,
        data,
      )
    }

    // Имя из Content-Disposition может не совпадать с локальным файлом,
    // поэтому на телефоне ориентируемся на реальное имя сохранённого файла.
    const headerName = getHeaderValue(
      result.headers ?? {},
      'content-disposition',
    )
    const parsed = parseContentDispositionFileName(headerName)

    return {
      fileName: parsed || localName,
      nativeUri: result.uri,
    }
  } catch (error) {
    if (error instanceof ApiError) {
      throw error
    }

    if (__DEV__) {
      console.warn(
        '[api] download error',
        path,
        error instanceof Error ? error.message : String(error),
      )
    }

    await FileSystem.deleteAsync(fileUri, { idempotent: true }).catch(
      () => undefined,
    )

    throw new ApiError(NETWORK_ERROR_MESSAGE, 0, error)
  } finally {
    if (timer) {
      clearTimeout(timer)
    }
  }
}

export const api = {
  get: <T>(path: string, options?: Omit<ApiRequestOptions, 'method' | 'body'>) =>
    apiRequest<T>(path, { ...options, method: 'GET' }),

  post: <T>(
    path: string,
    body?: unknown,
    options?: Omit<ApiRequestOptions, 'method' | 'body'>,
  ) => apiRequest<T>(path, { ...options, method: 'POST', body }),

  put: <T>(
    path: string,
    body?: unknown,
    options?: Omit<ApiRequestOptions, 'method' | 'body'>,
  ) => apiRequest<T>(path, { ...options, method: 'PUT', body }),

  patch: <T>(
    path: string,
    body?: unknown,
    options?: Omit<ApiRequestOptions, 'method' | 'body'>,
  ) => apiRequest<T>(path, { ...options, method: 'PATCH', body }),

  delete: <T>(
    path: string,
    options?: Omit<ApiRequestOptions, 'method' | 'body'>,
  ) => apiRequest<T>(path, { ...options, method: 'DELETE' }),

  uploadFile: <T>(
    path: string,
    upload: ApiUploadFile,
    options?: {
      timeoutMs?: number
      fields?: Record<string, string>
    },
  ) => apiUploadFile<T>(path, upload, options),

  downloadFile: (
    path: string,
    options: {
      fallbackFileName: string
      timeoutMs?: number
      accept?: string
    },
  ) => apiDownloadFile(path, options),
}
