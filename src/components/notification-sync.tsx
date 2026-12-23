// Фоновый компонент уведомлений: синхронизирует настройки с сервером,
// регистрирует push-устройство, держит локальный запасной вариант
// и открывает нужный экран по нажатию на уведомление. Ничего не рисует.

import AsyncStorage from '@react-native-async-storage/async-storage'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import * as Notifications from 'expo-notifications'
import { useRouter } from 'expo-router'
import { useEffect, useRef } from 'react'

import { addDays, todayApiDate } from '@/lib/dates'
import {
  getNotificationRoute,
  isAnyNotificationEnabled,
} from '@/lib/notifications'
import { queryKeys } from '@/lib/query-keys'
import { getCalendarEvents } from '@/services/calendar'
import {
  LEGACY_ENABLED_KEY,
  clearWorkoutReminders,
  ensurePushRegistration,
  getNotificationSettings,
  hasNotificationPermission,
  isPushSupported,
  syncWorkoutReminders,
  updateNotificationSettings,
} from '@/services/notifications'

export function NotificationSync() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const today = todayApiDate()
  const until = addDays(today, 30)
  const hasMigratedLegacy = useRef(false)

  const settingsQuery = useQuery({
    queryKey: queryKeys.notifications.settings,
    queryFn: getNotificationSettings,
    staleTime: 60_000,
    retry: 1,
  })

  const eventsQuery = useQuery({
    queryKey: queryKeys.calendar.range(today, until),
    queryFn: () => getCalendarEvents(today, until),
    staleTime: 60_000,
  })

  const settings = settingsQuery.data
  const events = eventsQuery.data

  // Переносим старый локальный переключатель в настройки сервера.
  useEffect(() => {
    if (!settings || hasMigratedLegacy.current) {
      return
    }

    hasMigratedLegacy.current = true
    let cancelled = false

    async function migrateLegacyToggle() {
      try {
        const legacyValue = await AsyncStorage.getItem(LEGACY_ENABLED_KEY)

        if (legacyValue === null) {
          return
        }

        if (legacyValue === 'true' && !settings?.workouts_enabled) {
          const updated = await updateNotificationSettings({
            workouts_enabled: true,
          })

          if (!cancelled) {
            queryClient.setQueryData(
              queryKeys.notifications.settings,
              updated,
            )
          }
        }

        await AsyncStorage.removeItem(LEGACY_ENABLED_KEY)
      } catch {
        // Если сети нет, попробуем перенести настройку при следующем запуске.
      }
    }

    void migrateLegacyToggle()

    return () => {
      cancelled = true
    }
  }, [settings, queryClient])

  // Регистрируем устройство для push или включаем локальные напоминания.
  useEffect(() => {
    if (!settings) {
      return
    }

    let cancelled = false

    async function syncNotifications() {
      if (!isPushSupported()) {
        return
      }

      if (!isAnyNotificationEnabled(settings!)) {
        await clearWorkoutReminders()
        return
      }

      const allowed = await hasNotificationPermission()

      if (cancelled) {
        return
      }

      if (!allowed) {
        await clearWorkoutReminders()
        return
      }

      const token = await ensurePushRegistration()

      if (cancelled) {
        return
      }

      if (token) {
        // Сервер сам пришлёт push — локальные дубли не нужны.
        await clearWorkoutReminders()
        return
      }

      if (events) {
        await syncWorkoutReminders(
          events,
          settings!.workouts_enabled,
          settings!.workout_reminder_hour,
        )
      }
    }

    void syncNotifications().catch(() => {
      // Уведомления не критичны для работы приложения.
    })

    return () => {
      cancelled = true
    }
  }, [settings, events])

  // Переходим на нужный экран при нажатии на push-уведомление.
  useEffect(() => {
    if (!isPushSupported()) {
      return
    }

    let mounted = true
    const handledResponses = new Set<string>()

    function handleResponse(response: Notifications.NotificationResponse | null) {
      if (!response) {
        return
      }

      const identifier = response.notification.request.identifier

      if (handledResponses.has(identifier)) {
        return
      }

      handledResponses.add(identifier)

      const route = getNotificationRoute(
        response.notification.request.content.data,
      )

      if (route) {
        router.push(route)
      }
    }

    const subscription =
      Notifications.addNotificationResponseReceivedListener(handleResponse)

    Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (!mounted) {
          return
        }

        handleResponse(response)

        if (response) {
          void Notifications.clearLastNotificationResponseAsync().catch(
            () => undefined,
          )
        }
      })
      .catch(() => undefined)

    return () => {
      mounted = false
      subscription.remove()
    }
  }, [router])

  return null
}
