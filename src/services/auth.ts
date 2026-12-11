
import * as SecureStore from 'expo-secure-store'
import { Platform } from 'react-native'

import { API_BASE_URL } from '@/config/api'

const TOKEN_KEY = 'coach_access_token'

export type CoachUser = {
  id: number
  nickname: string
  email: string
}

type RegisterResponse = {
  message: string
  user: CoachUser
}

type LoginResponse = {
  message: string
  access_token: string
  token_type: string
  user: CoachUser
}

type ProfileResponse = {
  message: string
  user: CoachUser
}

// Универсальное сохранение токена.
async function saveToken(token: string): Promise<void> {
  if (Platform.OS === 'web') {
    localStorage.setItem(TOKEN_KEY, token)
  } else {
    await SecureStore.setItemAsync(TOKEN_KEY, token)
  }
}

// Получение токена.
async function readToken(): Promise<string | null> {
  if (Platform.OS === 'web') {
    return localStorage.getItem(TOKEN_KEY)
  }

  return SecureStore.getItemAsync(TOKEN_KEY)
}

// Удаление токена.
async function removeToken(): Promise<void> {
  if (Platform.OS === 'web') {
    localStorage.removeItem(TOKEN_KEY)
  } else {
    await SecureStore.deleteItemAsync(TOKEN_KEY)
  }
}

// Универсальная функция запросов к Backend.
async function apiRequest<T>(
  path: string,
  options: {
    method?: string
    body?: unknown
    token?: string
  } = {}
): Promise<T> {
  let response: Response

  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: options.method ?? 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(options.token
          ? { Authorization: `Bearer ${options.token}` }
          : {}),
      },
      ...(options.body !== undefined
        ? { body: JSON.stringify(options.body) }
        : {}),
    })
  } catch {
    throw new Error(
      'Не удалось подключиться к серверу Coach. Проверь подключение к Wi-Fi и работу Backend.'
    )
  }

  const data = await response.json().catch(() => null)

  if (!response.ok) {
    let message = 'Произошла ошибка сервера.'

    if (typeof data?.detail === 'string') {
      message = data.detail
    } else if (Array.isArray(data?.detail)) {
      message = data.detail
        .map((item: { msg?: string }) => item.msg ?? '')
        .filter(Boolean)
        .join('\n')
    }

    throw new Error(message)
  }

  return data as T
}

// Регистрация.
export async function register(
  nickname: string,
  email: string,
  password: string,
  confirmPassword: string
): Promise<RegisterResponse> {
  return apiRequest<RegisterResponse>('/auth/register', {
    method: 'POST',
    body: {
      nickname: nickname.trim(),
      email: email.trim().toLowerCase(),
      password,
      confirm_password: confirmPassword,
    },
  })
}

// Вход.
export async function login(
  email: string,
  password: string
): Promise<CoachUser> {
  const result = await apiRequest<LoginResponse>('/auth/login', {
    method: 'POST',
    body: {
      email: email.trim().toLowerCase(),
      password,
    },
  })

  await saveToken(result.access_token)

  return result.user
}

// Получение сохранённого токена.
export async function getAccessToken(): Promise<string | null> {
  return readToken()
}

// Проверка авторизации.
export async function getCurrentUser(): Promise<CoachUser | null> {
  const token = await getAccessToken()

  if (!token) {
    return null
  }

  try {
    const result = await apiRequest<ProfileResponse>('/auth/me', {
      method: 'GET',
      token,
    })

    return result.user
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === 'Could not validate credentials'
    ) {
      await logout()
      return null
    }

    throw error
  }
}

// Выход.
export async function logout(): Promise<void> {
  await removeToken()
}
