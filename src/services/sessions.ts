
import { API_BASE_URL } from '@/config/api'
import { getAccessToken } from '@/services/auth'

export type WorkoutSessionStatus = 'active' | 'completed'

export type StartSessionResponse = {
  message: string
  session_id: number
  status: WorkoutSessionStatus
}

export type WorkoutSet = {
  id: number
  set_number: number
  weight: number | null
  reps: number | null
  is_completed: number | boolean
}

export type SessionExercise = {
  id: number
  name: string
  muscle_group: string
  exercise_order: number
  planned_sets: number
  planned_reps: string
  planned_weight: number | null
  rest_seconds: number
  sets: WorkoutSet[]
}

export type WorkoutSession = {
  id: number
  program_id: number
  day_id: number
  started_at: string
  finished_at: string | null
  status: WorkoutSessionStatus
  duration_seconds: number
}

export type WorkoutSessionDetails = {
  session: WorkoutSession
  exercises: SessionExercise[]
}

export type WorkoutSetResponse = {
  message: string
  set_id: number
  weight: number | null
  reps: number | null
  is_completed: boolean
}

export type FinishSessionResponse = {
  message: string
  session_id: number
  status: 'completed'
  started_at: string
  finished_at: string
  duration_seconds: number
  duration_formatted: string
}

export type WorkoutHistoryItem = {
  id: number
  program_id: number
  day_id: number
  program_name: string | null
  day_name: string | null
  started_at: string
  finished_at: string | null
  status: WorkoutSessionStatus
  duration_seconds: number
  duration_formatted?: string
  exercise_count?: number
  completed_sets?: number
  exercises?: string[]
}

// Общая функция запросов к Backend Coach.
async function sessionRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH'
    body?: unknown
  } = {}
): Promise<T> {
  const token = await getAccessToken()

  if (!token) {
    throw new Error('Необходимо войти в аккаунт Coach.')
  }

  let response: Response

  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: options.method ?? 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      ...(options.body !== undefined
        ? { body: JSON.stringify(options.body) }
        : {}),
    })
  } catch {
    throw new Error(
      'Не удалось подключиться к Coach. Проверь Wi-Fi и работу сервера.'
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
        : 'Не удалось выполнить операцию с тренировкой.'

    throw new Error(message)
  }

  return result as T
}

// Запустить тренировку выбранного дня.
export async function startWorkoutSession(
  programId: number,
  dayId: number
): Promise<StartSessionResponse> {
  return sessionRequest<StartSessionResponse>(
    '/training/sessions/start',
    {
      method: 'POST',
      body: {
        program_id: programId,
        day_id: dayId,
      },
    }
  )
}

// Получить полную информацию о тренировке.
export async function getWorkoutSession(
  sessionId: number
): Promise<WorkoutSessionDetails> {
  return sessionRequest<WorkoutSessionDetails>(
    `/training/sessions/${sessionId}`
  )
}

// Сохранить черновик подхода.
export async function saveWorkoutSetDraft(
  setId: number,
  weight: number | null,
  reps: number | null
): Promise<WorkoutSetResponse> {
  return sessionRequest<WorkoutSetResponse>(
    `/training/sets/${setId}/draft`,
    {
      method: 'PATCH',
      body: {
        weight,
        reps,
      },
    }
  )
}

// Отметить подход выполненным.
export async function completeWorkoutSet(
  setId: number,
  weight: number,
  reps: number
): Promise<WorkoutSetResponse> {
  if (!Number.isFinite(weight) || weight < 0) {
    throw new Error('Вес должен быть не меньше 0.')
  }

  if (!Number.isInteger(reps) || reps < 1) {
    throw new Error('Количество повторений должно быть не меньше 1.')
  }

  const query =
    `weight=${encodeURIComponent(String(weight))}` +
    `&reps=${encodeURIComponent(String(reps))}`

  return sessionRequest<WorkoutSetResponse>(
    `/training/sets/${setId}/complete?${query}`,
    {
      method: 'PATCH',
    }
  )
}

// Завершить тренировку.
export async function finishWorkoutSession(
  sessionId: number
): Promise<FinishSessionResponse> {
  return sessionRequest<FinishSessionResponse>(
    `/training/sessions/${sessionId}/finish`,
    {
      method: 'PATCH',
    }
  )
}

// Получить историю тренировок.
export async function getWorkoutHistory(
  dateFrom?: string,
  dateTo?: string
): Promise<WorkoutHistoryItem[]> {
  const params: string[] = []

  if (dateFrom) {
    params.push(`date_from=${encodeURIComponent(dateFrom)}`)
  }

  if (dateTo) {
    params.push(`date_to=${encodeURIComponent(dateTo)}`)
  }

  const query = params.length > 0
    ? `?${params.join('&')}`
    : ''

  return sessionRequest<WorkoutHistoryItem[]>(
    `/training/sessions${query}`
  )
}

// Найти незавершённую тренировку пользователя.
export async function getActiveWorkoutSession():
Promise<WorkoutHistoryItem | null> {
  const history = await getWorkoutHistory()

  return (
    history.find((session) => session.status === 'active') ?? null
  )
}

// Получить последние завершённые тренировки.
export async function getRecentWorkoutSessions(
  limit = 5
): Promise<WorkoutHistoryItem[]> {
  const safeLimit = Math.min(20, Math.max(1, Math.floor(limit)))

  return sessionRequest<WorkoutHistoryItem[]>(
    `/training/sessions/recent?limit=${safeLimit}`
  )
}
