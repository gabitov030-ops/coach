// Адрес backend Coach.
//
// Приоритет:
// 1. EXPO_PUBLIC_API_URL из .env — можно указать вручную.
// 2. В режиме разработки — IP компьютера, с которого запущен Metro.
// 3. localhost — для web и запасной вариант.

import Constants from 'expo-constants'
import { Platform } from 'react-native'

function getDevServerHost(): string | null {
  const hostUri = Constants.expoConfig?.hostUri
  const host = hostUri?.split(':')[0]

  return host && host.length > 0 ? host : null
}

function getDefaultBaseUrl(): string {
  if (Platform.OS === 'web') {
    return 'http://127.0.0.1:8000'
  }

  const devHost = getDevServerHost()

  if (devHost) {
    return `http://${devHost}:8000`
  }

  return 'http://127.0.0.1:8000'
}

const configuredUrl = process.env.EXPO_PUBLIC_API_URL?.trim()

export const API_BASE_URL = (
  configuredUrl && configuredUrl.length > 0
    ? configuredUrl
    : getDefaultBaseUrl()
).replace(/\/+$/, '')

// Превращает относительный адрес файла с backend в полный URL.
export function resolveMediaUrl(
  value: string | null | undefined,
): string | null {
  if (!value) {
    return null
  }

  if (/^https?:\/\//i.test(value)) {
    return value
  }

  return `${API_BASE_URL}${value.startsWith('/') ? '' : '/'}${value}`
}
