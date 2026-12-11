
import { API_BASE_URL } from '@/config/api'
import { getAccessToken } from '@/services/auth'

// Допустимые значения пола.
export type ProfileSex = 'male' | 'female' | null

// Допустимые фитнес-цели из Backend сайта.
export type ProfileGoal =
  | 'muscle_gain'
  | 'weight_loss'
  | 'maintenance'
  | 'productivity'
  | 'custom'

// Данные профиля пользователя.
export type CoachProfile = {
  age: number | null
  height: number | null
  weight: number | null
  sex: ProfileSex
  goal: ProfileGoal
  custom_goal: string | null
  timezone: string
  avatar_url: string | null
}

// Данные для сохранения профиля.
export type SaveProfileData = {
  age: number | null
  height: number | null
  weight: number | null
  sex: ProfileSex
  goal: ProfileGoal
  custom_goal?: string | null
  timezone?: string
}

// Универсальная функция запросов профиля.
async function profileRequest<T>(
  method: 'GET' | 'POST',
  body?: SaveProfileData
): Promise<T> {
  const token = await getAccessToken()

  if (!token) {
    throw new Error('Необходимо войти в аккаунт Coach.')
  }

  let response: Response

  try {
    response = await fetch(`${API_BASE_URL}/users/profile`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
  } catch {
    throw new Error(
      'Не удалось подключиться к Coach. Проверь подключение к Wi-Fi и работу сервера.'
    )
  }

  const result = await response.json().catch(() => null)

  if (!response.ok) {
    if (response.status === 401) {
      throw new Error('Сессия истекла. Войди в аккаунт снова.')
    }

    const message =
      typeof result?.detail === 'string'
        ? result.detail
        : 'Не удалось обработать запрос профиля.'

    throw new Error(message)
  }

  return result as T
}

// Получение профиля текущего пользователя.
export async function getProfile(): Promise<CoachProfile> {
  return profileRequest<CoachProfile>('GET')
}

// Создание или обновление профиля.
export async function saveProfile(
  profile: SaveProfileData
): Promise<CoachProfile> {
  const result = await profileRequest<{
    message: string
    profile: CoachProfile
  }>('POST', {
    ...profile,
    timezone: profile.timezone ?? 'Europe/Moscow',
    custom_goal: profile.custom_goal ?? null,
  })

  return result.profile
}
