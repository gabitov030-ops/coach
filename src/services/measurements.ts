// Дневник веса и замеров тела.

import { api } from '@/lib/api-client'
import type {
  BodyMeasurement,
  MeasurementInput,
} from '@/lib/measurements'

export async function getMeasurements(): Promise<BodyMeasurement[]> {
  return api.get<BodyMeasurement[]>('/users/measurements')
}

export async function createMeasurement(
  input: MeasurementInput,
): Promise<BodyMeasurement> {
  return api.post<BodyMeasurement>('/users/measurements', input)
}

export async function updateMeasurement(
  measurementId: number,
  input: MeasurementInput,
): Promise<BodyMeasurement> {
  return api.patch<BodyMeasurement>(
    `/users/measurements/${measurementId}`,
    input,
  )
}

export async function deleteMeasurement(measurementId: number): Promise<void> {
  await api.delete<{ message: string }>(
    `/users/measurements/${measurementId}`,
  )
}
