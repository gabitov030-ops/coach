// Авторизация Coach.

import { api } from '@/lib/api-client'
import {
  clearAccessToken,
  getAccessToken,
  setAccessToken,
} from '@/lib/token-storage'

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

type MeResponse = {
  message: string
  user: CoachUser
}

export async function register(
  nickname: string,
  email: string,
  password: string,
  confirmPassword: string,
): Promise<CoachUser> {
  const result = await api.post<RegisterResponse>(
    '/auth/register',
    {
      nickname: nickname.trim(),
      email: email.trim().toLowerCase(),
      password,
      confirm_password: confirmPassword,
    },
    { auth: false },
  )

  return result.user
}

export async function login(
  email: string,
  password: string,
): Promise<CoachUser> {
  const result = await api.post<LoginResponse>(
    '/auth/login',
    {
      email: email.trim().toLowerCase(),
      password,
    },
    { auth: false },
  )

  await setAccessToken(result.access_token)

  return result.user
}

/** Восстанавливает пользователя по сохранённому токену. */
export async function getCurrentUser(): Promise<CoachUser | null> {
  const token = await getAccessToken()

  if (!token) {
    return null
  }

  try {
    const result = await api.get<MeResponse>('/auth/me')

    return result.user
  } catch (error) {
    // Истёкший токен уже очищен клиентом — просто просим войти заново.
    if (error instanceof Error && error.name === 'ApiError') {
      return null
    }

    throw error
  }
}

export async function logout(): Promise<void> {
  await clearAccessToken()
}

export async function changePassword(payload: {
  currentPassword: string
  newPassword: string
  confirmPassword: string
}): Promise<void> {
  await api.patch<{ message: string }>('/auth/password', {
    current_password: payload.currentPassword,
    new_password: payload.newPassword,
    confirm_password: payload.confirmPassword,
  })
}

export async function deleteAccount(password: string): Promise<void> {
  await api.post<{ message: string }>('/auth/account/delete', {
    password,
  })
}
