// Тренировочные сессии: запуск, подходы, завершение, история.

import { api } from '@/lib/api-client'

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
  program_name?: string | null
  day_name?: string | null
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
}

export async function startWorkoutSession(
  programId: number,
  dayId: number,
): Promise<StartSessionResponse> {
  return api.post<StartSessionResponse>('/training/sessions/start', {
    program_id: programId,
    day_id: dayId,
  })
}

export async function getWorkoutSession(
  sessionId: number,
): Promise<WorkoutSessionDetails> {
  return api.get<WorkoutSessionDetails>(
    `/training/sessions/${sessionId}`,
  )
}

export async function getActiveWorkoutSession(): Promise<WorkoutHistoryItem | null> {
  return api.get<WorkoutHistoryItem | null>('/training/sessions/active')
}

export async function saveWorkoutSetDraft(
  setId: number,
  weight: number | null,
  reps: number | null,
): Promise<WorkoutSetResponse> {
  return api.patch<WorkoutSetResponse>(
    `/training/sets/${setId}/draft`,
    { weight, reps },
  )
}

export async function completeWorkoutSet(
  setId: number,
  weight: number,
  reps: number,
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

  return api.patch<WorkoutSetResponse>(
    `/training/sets/${setId}/complete?${query}`,
  )
}

export async function finishWorkoutSession(
  sessionId: number,
): Promise<FinishSessionResponse> {
  return api.patch<FinishSessionResponse>(
    `/training/sessions/${sessionId}/finish`,
  )
}

export async function getWorkoutHistory(
  dateFrom?: string,
  dateTo?: string,
): Promise<WorkoutHistoryItem[]> {
  const params = new URLSearchParams()

  if (dateFrom) {
    params.append('date_from', dateFrom)
  }

  if (dateTo) {
    params.append('date_to', dateTo)
  }

  const query = params.toString()

  return api.get<WorkoutHistoryItem[]>(
    `/training/sessions${query ? `?${query}` : ''}`,
  )
}

export async function getRecentWorkoutSessions(
  limit = 5,
): Promise<WorkoutHistoryItem[]> {
  const safeLimit = Math.min(20, Math.max(1, Math.floor(limit)))

  return api.get<WorkoutHistoryItem[]>(
    `/training/sessions/recent?limit=${safeLimit}`,
  )
}
