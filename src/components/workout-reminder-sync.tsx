// Фоновый компонент: держит локальные напоминания в актуальном состоянии.
// Сам ничего не рисует.

import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'

import { addDays, todayApiDate } from '@/lib/dates'
import { queryKeys } from '@/lib/query-keys'
import { getCalendarEvents } from '@/services/calendar'
import {
  getNotificationsEnabled,
  syncWorkoutReminders,
} from '@/services/notifications'

export function WorkoutReminderSync() {
  const today = todayApiDate()
  const until = addDays(today, 30)

  const eventsQuery = useQuery({
    queryKey: queryKeys.calendar.range(today, until),
    queryFn: () => getCalendarEvents(today, until),
    staleTime: 60_000,
  })

  useEffect(() => {
    const events = eventsQuery.data

    if (!events) {
      return
    }

    let cancelled = false

    getNotificationsEnabled()
      .then((enabled) => {
        if (!cancelled) {
          return syncWorkoutReminders(events, enabled)
        }
      })
      .catch(() => {
        // Напоминания не критичны для работы приложения.
      })

    return () => {
      cancelled = true
    }
  }, [eventsQuery.data])

  return null
}
