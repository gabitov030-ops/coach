import { API_BASE_URL } from '@/config/api'
import { getAccessToken } from '@/services/auth'

// Группы мышц для отображения в мобильном интерфейсе.
export type MuscleGroup =
  | 'chest'
  | 'back'
  | 'shoulders'
  | 'biceps'
  | 'triceps'
  | 'legs'
  | 'other'

export type WorkoutProgram = {
  id: number
  name: string
  description: string | null
  created_at: string
}

export type WorkoutDay = {
  id: number
  name: string
  day_order: number
}

export type WorkoutExercise = {
  id: number
  name: string
  muscle_group: MuscleGroup
  sets: number
  reps: string
  weight: number | null
  rest_seconds: number
  exercise_order: number
}

export type ProgramPayload = {
  name: string
  description?: string | null
}

export type DayPayload = {
  name: string
  day_order?: number
}

export type ExercisePayload = {
  name: string
  sets: number
  reps: string
  weight: number | null
  rest_seconds: number
  exercise_order?: number
}

// Универсальный запрос к API тренировок.
async function workoutRequest<T>(
  path: string,
  method: string = 'GET',
  body?: unknown
): Promise<T> {
  const token = await getAccessToken()

  if (!token) {
    throw new Error('Необходимо войти в аккаунт Coach.')
  }

  let response: Response

  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      ...(body !== undefined
        ? { body: JSON.stringify(body) }
        : {}),
    })
  } catch {
    throw new Error(
      'Не удалось подключиться к Coach. Проверь интернет и работу сервера.'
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
        : 'Не удалось выполнить запрос тренировок.'

    throw new Error(message)
  }

  return result as T
}

// ============================================
// ПРОГРАММЫ
// ============================================

export async function getWorkoutPrograms(): Promise<WorkoutProgram[]> {
  return workoutRequest<WorkoutProgram[]>('/training/programs')
}

export async function createWorkoutProgram(
  payload: ProgramPayload
) {
  return workoutRequest(
    '/training/programs',
    'POST',
    payload
  )
}

export async function updateWorkoutProgram(
  programId: number,
  payload: ProgramPayload
) {
  return workoutRequest(
    `/training/programs/${programId}`,
    'PATCH',
    payload
  )
}

export async function deleteWorkoutProgram(
  programId: number
) {
  return workoutRequest(
    `/training/programs/${programId}`,
    'DELETE'
  )
}

// ============================================
// ТРЕНИРОВОЧНЫЕ ДНИ
// ============================================

export async function getWorkoutDays(
  programId: number
): Promise<WorkoutDay[]> {
  return workoutRequest<WorkoutDay[]>(
    `/training/programs/${programId}/days`
  )
}

export async function createWorkoutDay(
  programId: number,
  payload: DayPayload
) {
  return workoutRequest(
    `/training/programs/${programId}/days`,
    'POST',
    payload
  )
}

export async function updateWorkoutDay(
  dayId: number,
  payload: DayPayload
) {
  return workoutRequest(
    `/training/days/${dayId}`,
    'PATCH',
    payload
  )
}

export async function deleteWorkoutDay(dayId: number) {
  return workoutRequest(
    `/training/days/${dayId}`,
    'DELETE'
  )
}

// ============================================
// УПРАЖНЕНИЯ
// ============================================

export async function getWorkoutExercises(
  dayId: number
): Promise<WorkoutExercise[]> {
  const data = await workoutRequest<any[]>(
    `/training/days/${dayId}/exercises`
  )

  // API Backend пока не хранит muscle_group.
  // Используем "other" как значение по умолчанию.
  return data.map((exercise) => ({
    ...exercise,
    muscle_group: exercise.muscle_group || 'other',
  }))
}

export async function createWorkoutExercise(
  dayId: number,
  payload: ExercisePayload
) {
  return workoutRequest(
    `/training/days/${dayId}/exercises`,
    'POST',
    payload
  )
}

export async function updateWorkoutExercise(
  exerciseId: number,
  payload: ExercisePayload
) {
  return workoutRequest(
    `/training/exercises/${exerciseId}`,
    'PATCH',
    payload
  )
}

export async function deleteWorkoutExercise(
  exerciseId: number
) {
  return workoutRequest(
    `/training/exercises/${exerciseId}`,
    'DELETE'
  )
}