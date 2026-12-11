// Хранилище access-токена.
// На телефоне используем SecureStore, на web — localStorage.

import * as SecureStore from 'expo-secure-store'
import { Platform } from 'react-native'

const TOKEN_KEY = 'coach_access_token'

// Кэш в памяти, чтобы не читать SecureStore на каждый запрос.
let cachedToken: string | null | undefined

export async function getAccessToken(): Promise<string | null> {
  if (cachedToken !== undefined) {
    return cachedToken
  }

  try {
    cachedToken =
      Platform.OS === 'web'
        ? localStorage.getItem(TOKEN_KEY)
        : await SecureStore.getItemAsync(TOKEN_KEY)
  } catch {
    cachedToken = null
  }

  return cachedToken
}

export async function setAccessToken(token: string): Promise<void> {
  cachedToken = token

  if (Platform.OS === 'web') {
    localStorage.setItem(TOKEN_KEY, token)
    return
  }

  await SecureStore.setItemAsync(TOKEN_KEY, token)
}

export async function clearAccessToken(): Promise<void> {
  cachedToken = null

  if (Platform.OS === 'web') {
    localStorage.removeItem(TOKEN_KEY)
    return
  }

  await SecureStore.deleteItemAsync(TOKEN_KEY)
}
