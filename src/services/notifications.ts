// Уведомления Coach: push через сервер и локальный запасной вариант.
//
// Основной режим — серверные push-напоминания через Expo Push API:
// приложение регистрирует токен устройства, а backend присылает
// напоминания о тренировках, воде и приёмах пищи по расписанию.
// Если получить push-токен не удалось (например, сборка без Firebase),
// локальные напоминания о тренировках продолжают работать как раньше.
// На web нативные уведомления не поддерживаются, всё аккуратно пропускаем.

import AsyncStorage from '@react-native-async-storage/async-storage'
import Constants from 'expo-constants'
import * as Device from 'expo-device'
import * as Notifications from 'expo-notifications'
import {
  AndroidImportance,
  IosAuthorizationStatus,
} from 'expo-notifications'
import { Platform } from 'react-native'

import { api } from '@/lib/api-client'
import { parseApiDate, todayApiDate } from '@/lib/dates'
import type {
  NotificationSettings,
  NotificationSettingsUpdate,
} from '@/lib/notifications'
import type { CalendarEvent } from '@/services/calendar'

// Ключ старой версии с одним переключателем — переносим его в настройки сервера.
export const LEGACY_ENABLED_KEY = 'coach_notifications_enabled'
const PUSH_TOKEN_KEY = 'coach_push_token'

const CHANNEL_IDS = {
  workouts: 'workouts',
  water: 'water',
  meals: 'meals',
} as const

const LOCAL_REMINDER_HOUR = 9
const LOCAL_REMINDER_MINUTE = 0

type RegisterDevicePayload = {
  token: string
  platform: 'android' | 'ios' | 'web'
  device_name: string
  app_version: string
}

export type TestPushResult = {
  message: string
  sent: number
  failed: number
}

// Кэш в памяти: не дёргаем Expo и backend на каждую перерисовку.
let cachedPushToken: string | null | undefined
let registeredToken: string | null = null
let registrationPromise: Promise<string | null> | null = null

function isSupported(): boolean {
  return Platform.OS !== 'web'
}

/** Поддерживает ли текущая платформа нативные push-уведомления. */
export function isPushSupported(): boolean {
  return isSupported()
}

function getProjectId(): string | null {
  const extra = Constants.expoConfig?.extra as
    | { eas?: { projectId?: string } }
    | undefined
  const fromConfig = extra?.eas?.projectId
  const fromEas = Constants.easConfig?.projectId

  if (typeof fromConfig === 'string' && fromConfig.length > 0) {
    return fromConfig
  }

  if (typeof fromEas === 'string' && fromEas.length > 0) {
    return fromEas
  }

  return null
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

  void ensureAndroidChannels().catch(() => {
    // Каналы создадим ещё раз при включении уведомлений.
  })
}

/** Создаём Android-каналы для каждого типа напоминаний. */
async function ensureAndroidChannels(): Promise<void> {
  if (Platform.OS !== 'android') {
    return
  }

  const channels = [
    { id: CHANNEL_IDS.workouts, name: 'Тренировки' },
    { id: CHANNEL_IDS.water, name: 'Вода' },
    { id: CHANNEL_IDS.meals, name: 'Питание' },
  ]

  for (const channel of channels) {
    await Notifications.setNotificationChannelAsync(channel.id, {
      name: channel.name,
      importance: AndroidImportance.DEFAULT,
      vibrationPattern: [0, 220, 120, 220],
      lightColor: '#A78BFA',
    })
  }
}

// ============================================
// API НАСТРОЕК И УСТРОЙСТВ
// ============================================

export function getNotificationSettings(): Promise<NotificationSettings> {
  return api.get<NotificationSettings>('/notifications/settings')
}

export function updateNotificationSettings(
  patch: NotificationSettingsUpdate,
): Promise<NotificationSettings> {
  return api.patch<NotificationSettings>('/notifications/settings', patch)
}

function registerDeviceApi(
  payload: RegisterDevicePayload,
): Promise<{ message: string; devices_count: number }> {
  return api.post<{ message: string; devices_count: number }>(
    '/notifications/devices',
    payload,
  )
}

function unregisterDeviceApi(token: string): Promise<{ removed: boolean }> {
  return api.delete<{ removed: boolean }>(
    `/notifications/devices?token=${encodeURIComponent(token)}`,
    { timeoutMs: 4000 },
  )
}

export function sendTestPushNotification(): Promise<TestPushResult> {
  return api.post<TestPushResult>('/notifications/test')
}

// ============================================
// РАЗРЕШЕНИЯ И ТОКЕН
// ============================================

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
    await ensureAndroidChannels()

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

/** Получаем Expo push-токен устройства (с кэшем на время сессии). */
async function getExpoPushToken(): Promise<string | null> {
  if (cachedPushToken !== undefined) {
    return cachedPushToken
  }

  try {
    const projectId = getProjectId()

    if (!projectId) {
      cachedPushToken = null
      return null
    }

    const token = await Notifications.getExpoPushTokenAsync({ projectId })
    cachedPushToken = token.data || null

    return cachedPushToken
  } catch (error) {
    if (__DEV__) {
      console.warn(
        '[push] не удалось получить Expo push-токен:',
        error instanceof Error ? error.message : String(error),
      )
    }

    cachedPushToken = null

    return null
  }
}

/**
 * Регистрирует устройство на backend.
 * Возвращает токен, если регистрация удалась, иначе null.
 */
export async function ensurePushRegistration(): Promise<string | null> {
  if (!isSupported()) {
    return null
  }

  if (registeredToken) {
    return registeredToken
  }

  if (registrationPromise) {
    return registrationPromise
  }

  registrationPromise = (async () => {
    const allowed = await hasNotificationPermission()

    if (!allowed) {
      return null
    }

    await ensureAndroidChannels()

    const token = await getExpoPushToken()

    if (!token) {
      return null
    }

    try {
      await registerDeviceApi({
        token,
        platform: Platform.OS === 'ios' ? 'ios' : 'android',
        device_name: Device.deviceName || Device.modelName || '',
        app_version: Constants.expoConfig?.version ?? '',
      })
      registeredToken = token
      await AsyncStorage.setItem(PUSH_TOKEN_KEY, token)

      return token
    } catch (error) {
      if (__DEV__) {
        console.warn(
          '[push] не удалось зарегистрировать устройство:',
          error instanceof Error ? error.message : String(error),
        )
      }

      return null
    }
  })().finally(() => {
    registrationPromise = null
  })

  return registrationPromise
}

/**
 * Отвязывает устройство от аккаунта (при выходе или выключении всех типов).
 * Ошибки сети не мешают выходу: при следующем входе токен перепривяжется.
 */
export async function unregisterPushDevice(): Promise<void> {
  let storedToken: string | null = null

  try {
    storedToken = await AsyncStorage.getItem(PUSH_TOKEN_KEY)
  } catch {
    storedToken = null
  }

  const token = storedToken ?? cachedPushToken ?? null

  registeredToken = null
  cachedPushToken = undefined

  if (!isSupported() || !token) {
    return
  }

  try {
    await unregisterDeviceApi(token)
    await AsyncStorage.removeItem(PUSH_TOKEN_KEY)
  } catch (error) {
    if (__DEV__) {
      console.warn(
        '[push] не удалось отвязать устройство:',
        error instanceof Error ? error.message : String(error),
      )
    }
  }
}

/** Сбрасываем локальное состояние push при выходе из аккаунта. */
export function resetPushRegistrationCache(): void {
  cachedPushToken = undefined
  registeredToken = null
  registrationPromise = null
}

// ============================================
// ЛОКАЛЬНЫЙ ЗАПАСНОЙ ВАРИАНТ ДЛЯ ТРЕНИРОВОК
// ============================================

/**
 * Пересобирает локальные напоминания о тренировках.
 * Используется, только если push-токен получить не удалось.
 */
export async function syncWorkoutReminders(
  events: CalendarEvent[],
  enabled: boolean,
  reminderHour: number = LOCAL_REMINDER_HOUR,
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

  await ensureAndroidChannels()

  const today = todayApiDate()
  const now = Date.now()

  for (const event of events) {
    if (event.scheduled_date < today || event.is_completed === 1) {
      continue
    }

    const date = parseApiDate(event.scheduled_date)
    date.setHours(reminderHour, LOCAL_REMINDER_MINUTE, 0, 0)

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
            screen: 'calendar',
          },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date,
          channelId: CHANNEL_IDS.workouts,
        },
      })
    } catch {
      // Одно напоминание не должно ломать остальные.
    }
  }
}

/** Убираем все локальные напоминания Coach. */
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
