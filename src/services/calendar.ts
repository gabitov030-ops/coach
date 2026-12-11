// Календарь запланированных тренировок.

import { api } from '@/lib/api-client'

export type CalendarEvent = {
  id: number
  program_id: number
  day_id: number
  scheduled_date: string
  note: string
  created_at: string
  program_name: string | null
  day_name: string | null
  is_completed: number
}

export type CalendarEventPayload = {
  program_id: number
  day_id: number
  scheduled_date: string
  note?: string
}

export function getCalendarEvents(
  dateFrom: string,
  dateTo: string,
): Promise<CalendarEvent[]> {
  return api.get<CalendarEvent[]>(
    `/training/calendar/events?date_from=${encodeURIComponent(dateFrom)}` +
      `&date_to=${encodeURIComponent(dateTo)}`,
  )
}

export function createCalendarEvent(
  payload: CalendarEventPayload,
): Promise<CalendarEvent> {
  return api.post<CalendarEvent>('/training/calendar/events', payload)
}

export function updateCalendarEvent(
  eventId: number,
  payload: Partial<CalendarEventPayload>,
): Promise<CalendarEvent> {
  return api.patch<CalendarEvent>(
    `/training/calendar/events/${eventId}`,
    payload,
  )
}

export function deleteCalendarEvent(eventId: number): Promise<void> {
  return api.delete(`/training/calendar/events/${eventId}`)
}
