// Тренировочные программы, дни и упражнения.

import { api } from '@/lib/api-client'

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

export type ProgramTemplateLevel = 'beginner' | 'intermediate' | 'advanced'

export type ProgramTemplateExercise = {
  name: string
  muscle_group: MuscleGroup
  sets: number
  reps: string
  rest_seconds: number
}

export type ProgramTemplateDay = {
  name: string
  exercises: ProgramTemplateExercise[]
}

export type ProgramTemplate = {
  id: string
  title: string
  description: string
  level: ProgramTemplateLevel
  days_per_week: number
  days: ProgramTemplateDay[]
}

export type AppliedProgramTemplate = WorkoutProgram & {
  template_id: string
  days_count: number
  exercises_count: number
}

export type DayPayload = {
  name: string
  day_order?: number
}

export type ExercisePayload = {
  name: string
  muscle_group?: MuscleGroup
  sets: number
  reps: string
  weight: number | null
  rest_seconds: number
  exercise_order?: number
}

export async function getProgramTemplates(): Promise<ProgramTemplate[]> {
  return api.get<ProgramTemplate[]>('/training/program-templates')
}

export async function applyProgramTemplate(
  templateId: string,
  payload: { name?: string } = {},
): Promise<AppliedProgramTemplate> {
  return api.post<AppliedProgramTemplate>(
    `/training/program-templates/${encodeURIComponent(templateId)}/apply`,
    payload,
  )
}

export async function getWorkoutPrograms(): Promise<WorkoutProgram[]> {
  return api.get<WorkoutProgram[]>('/training/programs')
}

export async function createWorkoutProgram(
  payload: ProgramPayload,
): Promise<WorkoutProgram> {
  return api.post<WorkoutProgram>('/training/programs', payload)
}

export async function updateWorkoutProgram(
  programId: number,
  payload: ProgramPayload,
): Promise<WorkoutProgram> {
  return api.patch<WorkoutProgram>(
    `/training/programs/${programId}`,
    payload,
  )
}

export async function deleteWorkoutProgram(
  programId: number,
): Promise<void> {
  await api.delete(`/training/programs/${programId}`)
}

export async function getWorkoutDays(
  programId: number,
): Promise<WorkoutDay[]> {
  return api.get<WorkoutDay[]>(`/training/programs/${programId}/days`)
}

export async function createWorkoutDay(
  programId: number,
  payload: DayPayload,
): Promise<WorkoutDay> {
  return api.post<WorkoutDay>(
    `/training/programs/${programId}/days`,
    payload,
  )
}

export async function updateWorkoutDay(
  dayId: number,
  payload: DayPayload,
): Promise<WorkoutDay> {
  return api.patch<WorkoutDay>(`/training/days/${dayId}`, payload)
}

export async function deleteWorkoutDay(dayId: number): Promise<void> {
  await api.delete(`/training/days/${dayId}`)
}

export async function getWorkoutExercises(
  dayId: number,
): Promise<WorkoutExercise[]> {
  return api.get<WorkoutExercise[]>(`/training/days/${dayId}/exercises`)
}

export async function createWorkoutExercise(
  dayId: number,
  payload: ExercisePayload,
): Promise<WorkoutExercise> {
  return api.post<WorkoutExercise>(
    `/training/days/${dayId}/exercises`,
    payload,
  )
}

export async function updateWorkoutExercise(
  exerciseId: number,
  payload: ExercisePayload,
): Promise<WorkoutExercise> {
  return api.patch<WorkoutExercise>(
    `/training/exercises/${exerciseId}`,
    payload,
  )
}

export async function deleteWorkoutExercise(
  exerciseId: number,
): Promise<void> {
  await api.delete(`/training/exercises/${exerciseId}`)
}
