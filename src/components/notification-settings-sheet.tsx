// Шторка настроек push-уведомлений в профиле.
// Переключатели по типам: тренировки, вода и приёмы пищи.

import { Ionicons } from '@expo/vector-icons'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { StyleSheet, Switch, View } from 'react-native'

import {
  AppText,
  Button,
  Divider,
  ErrorState,
  LoadingState,
  Sheet,
} from '@/components/ui'
import { showMessage } from '@/lib/dialogs'
import {
  formatMealSchedule,
  formatWaterSchedule,
  formatWorkoutSchedule,
  isAnyNotificationEnabled,
  type NotificationSettings,
} from '@/lib/notifications'
import { queryKeys } from '@/lib/query-keys'
import {
  ensurePushRegistration,
  getNotificationSettings,
  hasNotificationPermission,
  isPushSupported,
  requestNotificationPermission,
  sendTestPushNotification,
  unregisterPushDevice,
  updateNotificationSettings,
} from '@/services/notifications'
import { useTheme } from '@/theme'

type ToggleKey = 'workouts_enabled' | 'water_enabled' | 'meals_enabled'

type NotificationSettingsSheetProps = {
  visible: boolean
  onClose: () => void
}

type SettingRow = {
  key: ToggleKey
  title: string
  subtitle: string
  icon: keyof typeof Ionicons.glyphMap
}

function getSettingRows(settings: NotificationSettings): SettingRow[] {
  return [
    {
      key: 'workouts_enabled',
      title: 'Тренировки',
      subtitle: formatWorkoutSchedule(settings),
      icon: 'barbell-outline',
    },
    {
      key: 'water_enabled',
      title: 'Вода',
      subtitle: `${formatWaterSchedule(settings)}, если цель по воде не достигнута`,
      icon: 'water-outline',
    },
    {
      key: 'meals_enabled',
      title: 'Питание',
      subtitle: formatMealSchedule(settings),
      icon: 'restaurant-outline',
    },
  ]
}

export function NotificationSettingsSheet({
  visible,
  onClose,
}: NotificationSettingsSheetProps) {
  const theme = useTheme()
  const queryClient = useQueryClient()
  const pushSupported = isPushSupported()
  const [savingKey, setSavingKey] = useState<ToggleKey | null>(null)
  const [sendingTest, setSendingTest] = useState(false)

  const settingsQuery = useQuery({
    queryKey: queryKeys.notifications.settings,
    queryFn: getNotificationSettings,
    enabled: visible,
    staleTime: 60_000,
    retry: 1,
  })

  // При открытии шторки уточняем, выдано ли разрешение на уведомления.
  const permissionQuery = useQuery({
    queryKey: queryKeys.notifications.permission,
    queryFn: hasNotificationPermission,
    enabled: visible,
    staleTime: 0,
  })

  const settings = settingsQuery.data
  const permissionGranted = permissionQuery.data ?? false
  const checkingPermission = permissionQuery.isFetching

  async function refreshSettings() {
    try {
      const fresh = await getNotificationSettings()
      queryClient.setQueryData(queryKeys.notifications.settings, fresh)
    } catch {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.notifications.settings,
      })
    }
  }

  async function handleToggle(key: ToggleKey, next: boolean) {
    if (!settings || savingKey) {
      return
    }

    if (next) {
      const allowed = await requestNotificationPermission()
      queryClient.setQueryData(queryKeys.notifications.permission, allowed)

      if (!allowed) {
        showMessage(
          'Уведомления запрещены',
          'Разреши уведомления Coach в настройках устройства.',
        )
        return
      }
    }

    setSavingKey(key)

    try {
      const updated = await updateNotificationSettings({ [key]: next })
      queryClient.setQueryData(queryKeys.notifications.settings, updated)

      if (isAnyNotificationEnabled(updated)) {
        if (next && pushSupported) {
          const token = await ensurePushRegistration()

          if (token) {
            await refreshSettings()
          } else if (key !== 'workouts_enabled') {
            showMessage(
              'Push пока недоступен',
              'Не удалось зарегистрировать устройство для push. Напоминания о тренировках продолжат работать локально.',
            )
          }
        }
      } else {
        // Все типы выключены — отвязываем устройство от аккаунта.
        await unregisterPushDevice()
        await refreshSettings()
      }
    } catch (error) {
      showMessage(
        'Не удалось сохранить настройки',
        error instanceof Error ? error.message : 'Попробуй ещё раз.',
      )
    } finally {
      setSavingKey(null)
    }
  }

  async function handleTestPush() {
    setSendingTest(true)

    try {
      const result = await sendTestPushNotification()

      if (result.sent > 0) {
        showMessage(
          'Проверка отправлена',
          'Уведомление уже в пути. Если его нет, проверь настройки уведомлений Coach на устройстве.',
        )
      } else {
        showMessage(
          'Не удалось доставить',
          'Устройство не приняло уведомление. Попробуй включить уведомления заново.',
        )
      }
    } catch (error) {
      showMessage(
        'Не удалось отправить',
        error instanceof Error ? error.message : 'Попробуй ещё раз.',
      )
    } finally {
      setSendingTest(false)
    }
  }

  const anyEnabled = settings ? isAnyNotificationEnabled(settings) : false
  const devicesCount = settings?.devices_count ?? 0

  let statusText = 'Приходят, даже когда приложение закрыто.'

  if (!pushSupported) {
    statusText =
      'На web push-уведомления недоступны — открой Coach на телефоне.'
  } else if (checkingPermission) {
    statusText = 'Проверяем разрешение на уведомления…'
  } else if (!permissionGranted) {
    statusText =
      'Разрешение на уведомления не выдано. Включи любой тип — Coach попросит его.'
  } else if (anyEnabled && devicesCount > 0) {
    statusText = `Push подключён · устройств: ${devicesCount}`
  } else if (anyEnabled) {
    statusText =
      'Устройство ещё не подключено к push. Проверь интернет и разрешение.'
  }

  const canSendTest =
    pushSupported &&
    anyEnabled &&
    devicesCount > 0 &&
    !sendingTest &&
    savingKey === null

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Уведомления"
      subtitle="Push-напоминания от Coach"
    >
      {settingsQuery.isPending ? (
        <LoadingState compact title="Загружаем настройки…" />
      ) : settingsQuery.isError ? (
        <ErrorState
          compact
          title="Настройки недоступны"
          description={settingsQuery.error?.message}
          onRetry={() => settingsQuery.refetch()}
        />
      ) : settings ? (
        <View style={styles.content}>
          <View
            style={[
              styles.card,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderColor: theme.colors.border,
              },
            ]}
          >
            {getSettingRows(settings).map((row, index) => (
              <View key={row.key}>
                {index > 0 ? <Divider /> : null}

                <View style={styles.switchRow}>
                  <View
                    style={[
                      styles.icon,
                      { backgroundColor: theme.colors.accentSoft },
                    ]}
                  >
                    <Ionicons
                      name={row.icon}
                      size={18}
                      color={theme.colors.accent}
                    />
                  </View>

                  <View style={styles.flex}>
                    <AppText variant="bodyStrong">{row.title}</AppText>
                    <AppText variant="caption" tone="muted">
                      {row.subtitle}
                    </AppText>
                  </View>

                  <Switch
                    value={settings[row.key]}
                    onValueChange={(next) => {
                      void handleToggle(row.key, next)
                    }}
                    disabled={!pushSupported || savingKey !== null}
                    trackColor={{
                      true: theme.colors.accent,
                      false: theme.colors.borderStrong,
                    }}
                    thumbColor={theme.colors.surface}
                  />
                </View>
              </View>
            ))}
          </View>

          <AppText variant="caption" tone="muted">
            {statusText}
          </AppText>

          <Button
            label="Проверить уведомление"
            variant="soft"
            icon="paper-plane-outline"
            fullWidth
            loading={sendingTest}
            disabled={!canSendTest}
            onPress={() => {
              void handleTestPush()
            }}
          />
        </View>
      ) : null}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  content: {
    gap: 14,
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 12,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
  },
  icon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flex: {
    flex: 1,
    gap: 2,
  },
})
