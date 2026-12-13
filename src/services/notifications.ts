// Уведомления Coach.
//
// В v1 используем локальные напоминания о запланированных тренировках:
// они работают без отдельного push-сервера и не требуют dev build.
// Разрешение спрашиваем только когда пользователь включает уведомления.
// На web и в средах без нативных уведомлений всё аккуратно пропускаем.

import AsyncStorage from '@react-native-async-storage/async-storage'
import * as Notifications from 'expo-notifications'
import {
  AndroidImportance,
  IosAuthorizationStatus,
} from 'expo-notifications'
import { Platform } from 'react-native'

import { parseApiDate, todayApiDate } from '@/lib/dates'
import type { CalendarEvent } from '@/services/calendar'

const ENABLED_KEY = 'coach_notifications_enabled'
const CHANNEL_ID = 'workouts'
const REMINDER_HOUR = 9
const REMINDER_MINUTE = 0

function isSupported(): boolean {
  return Platform.OS !== 'web'
}

/** Настраиваем поведение уведомлений при открытом приложении. */
export function configureNotifications(): void {
  if (!isSupported()) {
    return
  }

  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: false,
        shouldSetBadge: false,
      }),
    })
  } catch {
    // Без нативного модуля уведомления просто не работают.
  }
}

/** Создаём Android-канал для напоминаний. */
async function ensureAndroidChannel(): Promise<void> {
  if (Platform.OS !== 'android') {
    return
  }

  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: 'Тренировки',
    importance: AndroidImportance.DEFAULT,
    vibrationPattern: [0, 220, 120, 220],
    lightColor: '#A78BFA',
  })
}

/** Включены ли напоминания у пользователя. */
export async function getNotificationsEnabled(): Promise<boolean> {
  const value = await AsyncStorage.getItem(ENABLED_KEY)

  return value === 'true'
}

/** Сохраняем выбор пользователя. */
export async function setNotificationsEnabled(
  enabled: boolean,
): Promise<void> {
  await AsyncStorage.setItem(ENABLED_KEY, String(enabled))
}

/** Проверяем, выдано ли разрешение на уведомления. */
export async function hasNotificationPermission(): Promise<boolean> {
  if (!isSupported()) {
    return false
  }

  try {
    const settings = await Notifications.getPermissionsAsync()

    return (
      settings.granted ||
      settings.ios?.status === IosAuthorizationStatus.PROVISIONAL
    )
  } catch {
    return false
  }
}

/** Запрашиваем разрешение. Возвращает true, если уведомления разрешены. */
export async function requestNotificationPermission(): Promise<boolean> {
  if (!isSupported()) {
    return false
  }

  try {
    await ensureAndroidChannel()

    const settings = await Notifications.getPermissionsAsync()

    if (settings.granted) {
      return true
    }

    if (!settings.canAskAgain) {
      return false
    }

    const requested = await Notifications.requestPermissionsAsync({
      ios: {
        allowAlert: true,
        allowBadge: false,
        allowSound: true,
      },
    })

    return requested.granted
  } catch {
    return false
  }
}

/**
 * Пересобирает локальные напоминания о тренировках.
 * Вызывать после изменения календаря или настроек уведомлений.
 */
export async function syncWorkoutReminders(
  events: CalendarEvent[],
  enabled: boolean,
): Promise<void> {
  if (!isSupported()) {
    return
  }

  try {
    await Notifications.cancelAllScheduledNotificationsAsync()
  } catch {
    return
  }

  if (!enabled) {
    return
  }

  const allowed = await hasNotificationPermission()

  if (!allowed) {
    return
  }

  await ensureAndroidChannel()

  const today = todayApiDate()
  const now = Date.now()

  for (const event of events) {
    if (event.scheduled_date < today || event.is_completed === 1) {
      continue
    }

    const date = parseApiDate(event.scheduled_date)
    date.setHours(REMINDER_HOUR, REMINDER_MINUTE, 0, 0)

    // Если время напоминания уже прошло, не планируем его на сегодня.
    if (date.getTime() <= now) {
      continue
    }

    try {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: 'Тренировка сегодня',
          body: `${event.day_name ?? 'Тренировка'}${
            event.program_name ? ` · ${event.program_name}` : ''
          }. Не забудь разминку!`,
          data: {
            eventId: event.id,
            programId: event.program_id,
            dayId: event.day_id,
          },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date,
          channelId: CHANNEL_ID,
        },
      })
    } catch {
      // Одно напоминание не должно ломать остальные.
    }
  }
}

/** Убираем все напоминания Coach. */
export async function clearWorkoutReminders(): Promise<void> {
  if (!isSupported()) {
    return
  }

  try {
    await Notifications.cancelAllScheduledNotificationsAsync()
  } catch {
    // Ничего не поделать — уведомлений и так нет.
  }
}
