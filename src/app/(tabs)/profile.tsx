// Профиль Coach: данные, аватар, тема, безопасность и управление аккаунтом.

import { Ionicons } from '@expo/vector-icons'
import {
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { Image } from 'expo-image'
import * as ImagePicker from 'expo-image-picker'
import Constants from 'expo-constants'
import { useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import {
  Pressable,
  RefreshControl,
  Switch,
  View,
} from 'react-native'

import {
  AppText,
  Badge,
  Button,
  Card,
  Divider,
  ErrorState,
  IconButton,
  ListRow,
  LoadingState,
  Screen,
  SectionHeader,
  SegmentedControl,
  Sheet,
  TextField,
} from '@/components/ui'
import { resolveMediaUrl } from '@/config/api'
import { useAuth } from '@/contexts/auth-context'
import { addDays, todayApiDate } from '@/lib/dates'
import { confirmAction, showMessage } from '@/lib/dialogs'
import { getInitial, formatDecimal, formatRelativeDate } from '@/lib/format'
import {
  DEFAULT_WEEKLY_GOAL,
  WEEKLY_GOAL_OPTIONS,
  formatWeeklyGoalTarget,
} from '@/lib/weekly-goal'
import {
  formatSignedDelta,
  getFieldDelta,
  getLatestPoint,
} from '@/lib/measurements'
import { queryKeys } from '@/lib/query-keys'
import {
  changePassword,
  deleteAccount,
} from '@/services/auth'
import { getCalendarEvents } from '@/services/calendar'
import { getMeasurements } from '@/services/measurements'
import { getProgressPhotos } from '@/services/progress-photos'
import {
  getNotificationsEnabled,
  requestNotificationPermission,
  setNotificationsEnabled,
  syncWorkoutReminders,
} from '@/services/notifications'
import {
  deleteAvatar,
  getProfile,
  saveProfile,
  uploadAvatar,
  type AvatarAsset,
  type CoachProfile,
  type ProfileGoal,
  type ProfileSex,
} from '@/services/profile'
import { makeStyles, useTheme, useThemeSettings } from '@/theme'
import type { ThemeMode } from '@/theme'

const GOALS: { value: ProfileGoal; label: string }[] = [
  { value: 'muscle_gain', label: 'Набор массы' },
  { value: 'weight_loss', label: 'Снижение веса' },
  { value: 'maintenance', label: 'Поддержание формы' },
  { value: 'productivity', label: 'Продуктивность' },
  { value: 'custom', label: 'Своя цель' },
]

function getGoalLabel(profile: CoachProfile): string {
  switch (profile.goal) {
    case 'muscle_gain':
      return 'Набор мышечной массы'
    case 'weight_loss':
      return 'Снижение веса'
    case 'maintenance':
      return 'Поддержание формы'
    case 'productivity':
      return 'Продуктивность'
    case 'custom':
      return profile.custom_goal || 'Своя цель'
    default:
      return 'Не указана'
  }
}

function getSexLabel(sex: ProfileSex): string {
  if (sex === 'male') {
    return 'Мужской'
  }

  if (sex === 'female') {
    return 'Женский'
  }

  return 'Не указан'
}

function parseNumber(value: string): number | null {
  if (!value.trim()) {
    return null
  }

  const parsed = Number(value.trim().replace(',', '.'))

  if (!Number.isFinite(parsed)) {
    throw new Error('Проверь числовые значения.')
  }

  return parsed
}

export default function ProfileScreen() {
  const theme = useTheme()
  const styles = useStyles()
  const router = useRouter()
  const queryClient = useQueryClient()
  const { user, signOut } = useAuth()
  const { mode, setMode } = useThemeSettings()

  const today = todayApiDate()

  const profileQuery = useQuery({
    queryKey: queryKeys.profile.details,
    queryFn: getProfile,
  })

  const remindersQuery = useQuery({
    queryKey: queryKeys.calendar.range(today, addDays(today, 30)),
    queryFn: () => getCalendarEvents(today, addDays(today, 30)),
    staleTime: 60_000,
  })

  const measurementsQuery = useQuery({
    queryKey: queryKeys.measurements.list,
    queryFn: getMeasurements,
    staleTime: 60_000,
  })

  const progressPhotosQuery = useQuery({
    queryKey: queryKeys.progressPhotos.list,
    queryFn: getProgressPhotos,
    staleTime: 60_000,
  })

  const measurements = measurementsQuery.data ?? []
  const latestWeight = getLatestPoint(measurements, 'weight')
  const weightDelta = getFieldDelta(measurements, 'weight')
  const progressPhotoCount = progressPhotosQuery.data?.length ?? 0

  const profile = profileQuery.data

  // Редактор профиля.
  const [editorVisible, setEditorVisible] = useState(false)
  const [age, setAge] = useState('')
  const [height, setHeight] = useState('')
  const [weight, setWeight] = useState('')
  const [sex, setSex] = useState<ProfileSex>(null)
  const [goal, setGoal] = useState<ProfileGoal>('muscle_gain')
  const [customGoal, setCustomGoal] = useState('')
  const [weeklyGoal, setWeeklyGoal] = useState<number>(DEFAULT_WEEKLY_GOAL)
  const [formError, setFormError] = useState('')

  // Смена пароля.
  const [passwordVisible, setPasswordVisible] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')

  // Удаление аккаунта.
  const [deleteVisible, setDeleteVisible] = useState(false)
  const [deletePassword, setDeletePassword] = useState('')

  const [notificationsOn, setNotificationsOn] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [refreshing, setRefreshing] = useState(false)

  useEffect(() => {
    let mounted = true

    getNotificationsEnabled()
      .then((enabled) => {
        if (mounted) {
          setNotificationsOn(enabled)
        }
      })
      .catch(() => {
        // Настройка не критична.
      })

    return () => {
      mounted = false
    }
  }, [])

  const avatarUrl = resolveMediaUrl(profile?.avatar_url)

  const saveProfileMutation = useMutation({
    mutationFn: async () => {
      const ageNumber = parseNumber(age)
      const heightNumber = parseNumber(height)
      const weightNumber = parseNumber(weight)

      if (
        ageNumber !== null &&
        (!Number.isInteger(ageNumber) || ageNumber < 14 || ageNumber > 100)
      ) {
        throw new Error('Возраст должен быть от 14 до 100 лет.')
      }

      if (
        heightNumber !== null &&
        (heightNumber <= 0 || heightNumber > 250)
      ) {
        throw new Error('Рост должен быть от 0 до 250 см.')
      }

      if (
        weightNumber !== null &&
        (weightNumber <= 0 || weightNumber > 500)
      ) {
        throw new Error('Вес должен быть от 0 до 500 кг.')
      }

      if (goal === 'custom' && !customGoal.trim()) {
        throw new Error('Опиши свою цель.')
      }

      return saveProfile({
        age: ageNumber,
        height: heightNumber,
        weight: weightNumber,
        sex,
        goal,
        custom_goal: goal === 'custom' ? customGoal.trim() : null,
        weekly_workout_goal: weeklyGoal,
        timezone: profile?.timezone ?? 'Europe/Moscow',
      })
    },
    onSuccess: async () => {
      setEditorVisible(false)
      await queryClient.invalidateQueries({
        queryKey: queryKeys.profile.details,
      })
      // Цель недели показывается на главной и в достижениях.
      await queryClient.invalidateQueries({
        queryKey: queryKeys.motivation.overview,
      })
    },
    onError: (error) => {
      setFormError(
        error instanceof Error ? error.message : 'Не удалось сохранить.',
      )
    },
  })

  const uploadAvatarMutation = useMutation({
    mutationFn: (asset: AvatarAsset) => uploadAvatar(asset),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.profile.details,
      })
    },
    onError: (error) => {
      showMessage(
        'Не удалось загрузить фото',
        error instanceof Error ? error.message : 'Попробуй другое изображение.',
      )
    },
  })

  const deleteAvatarMutation = useMutation({
    mutationFn: deleteAvatar,
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.profile.details,
      })
    },
    onError: (error) => {
      showMessage(
        'Не удалось удалить фото',
        error instanceof Error ? error.message : 'Попробуй ещё раз.',
      )
    },
  })

  const passwordMutation = useMutation({
    mutationFn: async () => {
      if (newPassword.length < 8) {
        throw new Error('Новый пароль должен содержать минимум 8 символов.')
      }

      if (newPassword !== confirmPassword) {
        throw new Error('Пароли не совпадают.')
      }

      await changePassword({
        currentPassword,
        newPassword,
        confirmPassword,
      })
    },
    onSuccess: () => {
      setPasswordVisible(false)
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      showMessage('Готово', 'Пароль обновлён.')
    },
    onError: (error) => {
      showMessage(
        'Не удалось сменить пароль',
        error instanceof Error ? error.message : 'Попробуй ещё раз.',
      )
    },
  })

  const deleteAccountMutation = useMutation({
    mutationFn: () => deleteAccount(deletePassword),
    onSuccess: async () => {
      setDeleteVisible(false)
      await signOut()
    },
    onError: (error) => {
      showMessage(
        'Не удалось удалить аккаунт',
        error instanceof Error ? error.message : 'Проверь пароль.',
      )
    },
  })

  function openEditor() {
    setAge(profile?.age != null ? String(profile.age) : '')
    setHeight(profile?.height != null ? String(profile.height) : '')
    setWeight(profile?.weight != null ? String(profile.weight) : '')
    setSex(profile?.sex ?? null)
    setGoal(profile?.goal ?? 'muscle_gain')
    setCustomGoal(profile?.custom_goal ?? '')
    setWeeklyGoal(profile?.weekly_workout_goal ?? DEFAULT_WEEKLY_GOAL)
    setFormError('')
    setEditorVisible(true)
  }

  async function pickAvatar() {
    try {
      const permission =
        await ImagePicker.requestMediaLibraryPermissionsAsync()

      if (!permission.granted) {
        showMessage(
          'Нужен доступ к фото',
          'Разреши доступ к галерее в настройках устройства.',
        )
        return
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      })

      if (result.canceled || !result.assets[0]) {
        return
      }

      const asset = result.assets[0]

      uploadAvatarMutation.mutate({
        uri: asset.uri,
        fileName: asset.fileName ?? 'avatar.jpg',
        mimeType: asset.mimeType ?? 'image/jpeg',
        file: asset.file ?? null,
      })
    } catch (error) {
      showMessage(
        'Не удалось выбрать фото',
        error instanceof Error ? error.message : 'Попробуй ещё раз.',
      )
    }
  }

  function confirmDeleteAvatar() {
    confirmAction({
      title: 'Удалить фото профиля?',
      message: 'Можно будет загрузить новое.',
      onConfirm: () => deleteAvatarMutation.mutate(),
    })
  }

  async function handleToggleNotifications(next: boolean) {
    if (next) {
      const allowed = await requestNotificationPermission()

      if (!allowed) {
        showMessage(
          'Уведомления запрещены',
          'Разреши уведомления Coach в настройках устройства.',
        )
        return
      }
    }

    setNotificationsOn(next)
    await setNotificationsEnabled(next)
    await syncWorkoutReminders(remindersQuery.data ?? [], next)
  }

  async function handleSignOut() {
    confirmAction({
      title: 'Выйти из аккаунта?',
      message: 'Потребуется снова войти в Coach.',
      confirmLabel: 'Выйти',
      onConfirm: async () => {
        setSigningOut(true)
        try {
          await signOut()
        } finally {
          setSigningOut(false)
        }
      },
    })
  }

  function confirmDeleteAccount() {
    if (!deletePassword) {
      showMessage('Введи пароль', 'Пароль нужен для подтверждения удаления.')
      return
    }

    confirmAction({
      title: 'Удалить аккаунт навсегда?',
      message:
        'Исчезнут профиль, тренировки, питание и календарь. Это действие нельзя отменить.',
      onConfirm: () => deleteAccountMutation.mutate(),
    })
  }

  async function handleRefresh() {
    setRefreshing(true)

    try {
      await queryClient.invalidateQueries()
    } finally {
      setRefreshing(false)
    }
  }

  const nickname = user?.nickname || 'Пользователь Coach'
  const appVersion = Constants.expoConfig?.version ?? '1.0.0'

  return (
    <Screen
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={handleRefresh}
          tintColor={theme.colors.accent}
          colors={[theme.colors.accent]}
        />
      }
    >
      <View style={styles.header}>
        <View style={styles.flex}>
          <AppText variant="overline" tone="accent">
            COACH • PERSONAL
          </AppText>
          <AppText variant="display">Профиль</AppText>
        </View>

        <IconButton
          icon="create-outline"
          variant="soft"
          onPress={openEditor}
          accessibilityLabel="Редактировать профиль"
        />
      </View>

      <Card style={styles.profileCard}>
        <View style={styles.avatarWrapper}>
          <View
            style={[
              styles.avatar,
              {
                backgroundColor: theme.colors.accentSoft,
                borderColor: theme.colors.border,
              },
            ]}
          >
            {avatarUrl ? (
              <Image
                source={{ uri: avatarUrl }}
                style={styles.avatarImage}
                contentFit="cover"
                transition={200}
              />
            ) : (
              <AppText variant="display" tone="accent">
                {getInitial(nickname)}
              </AppText>
            )}
          </View>

          <Pressable
            onPress={pickAvatar}
            disabled={uploadAvatarMutation.isPending}
            style={[
              styles.avatarEdit,
              {
                backgroundColor: theme.colors.accent,
                borderColor: theme.colors.background,
              },
            ]}
          >
            {uploadAvatarMutation.isPending ? (
              <Ionicons
                name="hourglass-outline"
                size={14}
                color={theme.colors.onAccent}
              />
            ) : (
              <Ionicons
                name="camera"
                size={14}
                color={theme.colors.onAccent}
              />
            )}
          </Pressable>
        </View>

        <View style={styles.profileInfo}>
          <AppText variant="title" numberOfLines={1}>
            {nickname}
          </AppText>

          <AppText variant="caption" tone="muted" numberOfLines={1}>
            {user?.email || 'Email не указан'}
          </AppText>

          <Badge label="Аккаунт активен" tone="success" />
        </View>

        <View style={styles.avatarActions}>
          <Button
            label="Сменить фото"
            variant="soft"
            size="sm"
            icon="image-outline"
            loading={uploadAvatarMutation.isPending}
            onPress={pickAvatar}
          />

          {profile?.avatar_url ? (
            <Button
              label="Удалить фото"
              variant="ghost"
              size="sm"
              icon="trash-outline"
              loading={deleteAvatarMutation.isPending}
              onPress={confirmDeleteAvatar}
            />
          ) : null}
        </View>
      </Card>

      {profileQuery.isPending ? (
        <Card>
          <LoadingState compact title="Загружаем профиль…" />
        </Card>
      ) : profileQuery.isError ? (
        <Card>
          <ErrorState
            compact
            title="Профиль недоступен"
            description={profileQuery.error?.message}
            onRetry={() => profileQuery.refetch()}
          />
        </Card>
      ) : profile ? (
        <>
          <View style={styles.section}>
            <SectionHeader
              title="Личные данные"
              actionLabel="Изменить"
              onActionPress={openEditor}
            />

            <Card padding="sm">
              {[
                {
                  label: 'Возраст',
                  value:
                    profile.age != null ? `${profile.age} лет` : 'Не указан',
                },
                {
                  label: 'Рост',
                  value:
                    profile.height != null
                      ? `${profile.height} см`
                      : 'Не указан',
                },
                {
                  label: 'Вес',
                  value:
                    profile.weight != null
                      ? `${profile.weight} кг`
                      : 'Не указан',
                },
                {
                  label: 'Пол',
                  value: getSexLabel(profile.sex),
                },
                {
                  label: 'Часовой пояс',
                  value: profile.timezone || 'Не указан',
                },
              ].map((item, index) => (
                <View key={item.label}>
                  {index > 0 ? <Divider /> : null}
                  <View style={styles.parameterRow}>
                    <AppText variant="body" tone="secondary">
                      {item.label}
                    </AppText>
                    <AppText variant="bodyStrong">{item.value}</AppText>
                  </View>
                </View>
              ))}
            </Card>
          </View>

          <View style={styles.section}>
            <SectionHeader title="Моя цель" />

            <Card variant="accent">
              <View style={styles.goalRow}>
                <View
                  style={[
                    styles.goalIcon,
                    { backgroundColor: theme.colors.accentSoft },
                  ]}
                >
                  <Ionicons
                    name="flag-outline"
                    size={20}
                    color={theme.colors.accent}
                  />
                </View>

                <View style={styles.flex}>
                  <AppText variant="bodyStrong">
                    {getGoalLabel(profile)}
                  </AppText>
                  <AppText variant="caption" tone="muted">
                    {formatWeeklyGoalTarget(
                      profile.weekly_workout_goal ?? DEFAULT_WEEKLY_GOAL,
                    )}
                  </AppText>
                </View>
              </View>
            </Card>
          </View>
        </>
      ) : null}

      <View style={styles.section}>
        <SectionHeader title="Вес и замеры" />

        <Card padding="sm">
          <ListRow
            icon="scale-outline"
            title={
              latestWeight
                ? `${formatDecimal(latestWeight.value)} кг`
                : 'Добавить первый замер'
            }
            subtitle={
              latestWeight
                ? `Последний замер · ${formatRelativeDate(latestWeight.date)}`
                : 'Вес, обхваты и динамика формы'
            }
            right={
              weightDelta !== null ? (
                <Badge
                  label={`${formatSignedDelta(weightDelta)} кг`}
                  tone="neutral"
                />
              ) : undefined
            }
            onPress={() => router.push('/measurements')}
          />

          <Divider />

          <ListRow
            icon="images-outline"
            title="Фото прогресса"
            subtitle={
              progressPhotoCount > 0
                ? `${progressPhotoCount} фото · приватная галерея`
                : 'Приватная галерея «до и после»'
            }
            onPress={() => router.push('/progress-photos')}
          />
        </Card>
      </View>

      <View style={styles.section}>
        <SectionHeader title="Мотивация" />

        <Card padding="sm">
          <ListRow
            icon="flame-outline"
            title="Достижения"
            subtitle="Серия недель и личные награды"
            onPress={() => router.push('/achievements')}
          />
        </Card>
      </View>

      <View style={styles.section}>
        <SectionHeader title="Внешний вид" />

        <Card style={styles.themeCard}>
          <SegmentedControl<ThemeMode>
            options={[
              { value: 'system', label: 'Система' },
              { value: 'light', label: 'Светлая' },
              { value: 'dark', label: 'Тёмная' },
            ]}
            value={mode}
            onChange={setMode}
          />

          <AppText variant="caption" tone="muted">
            Тема применяется сразу на всех экранах и сохраняется между
            запусками.
          </AppText>
        </Card>
      </View>

      <View style={styles.section}>
        <SectionHeader title="Настройки" />

        <Card padding="sm">
          <View style={styles.switchRow}>
            <View
              style={[
                styles.settingIcon,
                { backgroundColor: theme.colors.accentSoft },
              ]}
            >
              <Ionicons
                name="notifications-outline"
                size={18}
                color={theme.colors.accent}
              />
            </View>

            <View style={styles.flex}>
              <AppText variant="bodyStrong">Напоминания о тренировках</AppText>
              <AppText variant="caption" tone="muted">
                Локальное уведомление в 09:00 в день занятия
              </AppText>
            </View>

            <Switch
              value={notificationsOn}
              onValueChange={handleToggleNotifications}
              trackColor={{
                true: theme.colors.accent,
                false: theme.colors.borderStrong,
              }}
              thumbColor={theme.colors.surface}
            />
          </View>

          <Divider />

          <ListRow
            icon="lock-closed-outline"
            title="Сменить пароль"
            subtitle="Регулярно обновляй пароль"
            onPress={() => setPasswordVisible(true)}
          />

          <Divider />

          <ListRow
            icon="archive-outline"
            title="Экспорт и бэкап"
            subtitle="Скачать данные или восстановить из архива"
            onPress={() => router.push('/backup')}
          />

          <Divider />

          <ListRow
            icon="information-circle-outline"
            title="О приложении"
            subtitle={`COACH MOBILE · версия ${appVersion}`}
            onPress={() =>
              showMessage(
                'COACH',
                `Train smarter. Become better.\n\nВерсия ${appVersion}`,
              )
            }
          />
        </Card>
      </View>

      <View style={styles.section}>
        <SectionHeader title="Аккаунт" />

        <Card padding="sm">
          <ListRow
            icon="log-out-outline"
            title={signingOut ? 'Выходим…' : 'Выйти из аккаунта'}
            subtitle="Потребуется снова войти"
            onPress={handleSignOut}
            showChevron={false}
          />

          <Divider />

          <ListRow
            icon="trash-outline"
            title="Удалить аккаунт"
            subtitle="Все данные будут удалены безвозвратно"
            tone="danger"
            onPress={() => {
              setDeletePassword('')
              setDeleteVisible(true)
            }}
          />
        </Card>
      </View>

      <View style={styles.footer}>
        <AppText variant="overline" tone="accent">
          COACH
        </AppText>
        <AppText variant="caption" tone="muted">
          BUILD YOUR BEST SELF
        </AppText>
      </View>

      {/* Редактор профиля */}
      <Sheet
        visible={editorVisible}
        onClose={() => setEditorVisible(false)}
        title="Личные данные"
        subtitle="Эти параметры помогают точнее считать нагрузку"
        footer={
          <Button
            label="Сохранить"
            fullWidth
            loading={saveProfileMutation.isPending}
            onPress={() => {
              setFormError('')
              saveProfileMutation.mutate()
            }}
          />
        }
      >
        <View style={styles.formGrid}>
          <View style={styles.flex}>
            <TextField
              label="Возраст"
              value={age}
              onChangeText={setAge}
              keyboardType="number-pad"
              placeholder="24"
              maxLength={3}
            />
          </View>

          <View style={styles.flex}>
            <TextField
              label="Рост, см"
              value={height}
              onChangeText={setHeight}
              keyboardType="decimal-pad"
              placeholder="178"
              maxLength={6}
            />
          </View>

          <View style={styles.flex}>
            <TextField
              label="Вес, кг"
              value={weight}
              onChangeText={setWeight}
              keyboardType="decimal-pad"
              placeholder="72"
              maxLength={6}
            />
          </View>
        </View>

        <View style={styles.fieldBlock}>
          <AppText variant="overline" tone="secondary">
            ПОЛ
          </AppText>

          <View style={styles.choices}>
            {[
              { value: 'male' as const, label: 'Мужской' },
              { value: 'female' as const, label: 'Женский' },
              { value: null, label: 'Не указан' },
            ].map((option) => {
              const selected = sex === option.value

              return (
                <Pressable
                  key={option.label}
                  onPress={() => setSex(option.value)}
                  style={[
                    styles.choice,
                    {
                      backgroundColor: selected
                        ? theme.colors.accentSoft
                        : theme.colors.input,
                      borderColor: selected
                        ? theme.colors.accent
                        : theme.colors.border,
                      borderRadius: theme.radii.pill,
                    },
                  ]}
                >
                  <AppText
                    variant="label"
                    tone={selected ? 'accent' : 'secondary'}
                  >
                    {option.label}
                  </AppText>
                </Pressable>
              )
            })}
          </View>
        </View>

        <View style={styles.fieldBlock}>
          <AppText variant="overline" tone="secondary">
            ФИТНЕС-ЦЕЛЬ
          </AppText>

          <View style={styles.choices}>
            {GOALS.map((option) => {
              const selected = goal === option.value

              return (
                <Pressable
                  key={option.value}
                  onPress={() => setGoal(option.value)}
                  style={[
                    styles.choice,
                    {
                      backgroundColor: selected
                        ? theme.colors.accentSoft
                        : theme.colors.input,
                      borderColor: selected
                        ? theme.colors.accent
                        : theme.colors.border,
                      borderRadius: theme.radii.pill,
                    },
                  ]}
                >
                  <AppText
                    variant="label"
                    tone={selected ? 'accent' : 'secondary'}
                  >
                    {option.label}
                  </AppText>
                </Pressable>
              )
            })}
          </View>
        </View>

        {goal === 'custom' ? (
          <TextField
            label="Своя цель"
            value={customGoal}
            onChangeText={setCustomGoal}
            placeholder="Например: подтянуться 15 раз"
            multiline
            maxLength={200}
          />
        ) : null}

        <View style={styles.fieldBlock}>
          <AppText variant="overline" tone="secondary">
            ТРЕНИРОВОК В НЕДЕЛЮ
          </AppText>

          <View style={styles.choices}>
            {WEEKLY_GOAL_OPTIONS.map((option) => {
              const selected = weeklyGoal === option

              return (
                <Pressable
                  key={option}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => setWeeklyGoal(option)}
                  style={[
                    styles.choice,
                    styles.goalNumberChoice,
                    {
                      backgroundColor: selected
                        ? theme.colors.accentSoft
                        : theme.colors.input,
                      borderColor: selected
                        ? theme.colors.accent
                        : theme.colors.border,
                      borderRadius: theme.radii.pill,
                    },
                  ]}
                >
                  <AppText
                    variant="label"
                    tone={selected ? 'accent' : 'secondary'}
                  >
                    {option}
                  </AppText>
                </Pressable>
              )
            })}
          </View>

          <AppText variant="caption" tone="muted">
            {formatWeeklyGoalTarget(weeklyGoal)} — прогресс виден на главной и
            в достижениях.
          </AppText>
        </View>

        {formError ? (
          <View
            style={[
              styles.formError,
              { backgroundColor: theme.colors.dangerSoft },
            ]}
          >
            <AppText variant="caption" tone="danger">
              {formError}
            </AppText>
          </View>
        ) : null}
      </Sheet>

      {/* Смена пароля */}
      <Sheet
        visible={passwordVisible}
        onClose={() => setPasswordVisible(false)}
        title="Смена пароля"
        subtitle="Минимум 8 символов"
        footer={
          <Button
            label="Обновить пароль"
            fullWidth
            loading={passwordMutation.isPending}
            onPress={() => passwordMutation.mutate()}
          />
        }
      >
        <TextField
          label="Текущий пароль"
          value={currentPassword}
          onChangeText={setCurrentPassword}
          placeholder="Текущий пароль"
          secureTextEntry
          autoCapitalize="none"
        />
        <TextField
          label="Новый пароль"
          value={newPassword}
          onChangeText={setNewPassword}
          placeholder="Минимум 8 символов"
          secureTextEntry
          autoCapitalize="none"
          autoComplete="new-password"
        />
        <TextField
          label="Повтори новый пароль"
          value={confirmPassword}
          onChangeText={setConfirmPassword}
          placeholder="Ещё раз"
          secureTextEntry
          autoCapitalize="none"
          autoComplete="new-password"
        />
      </Sheet>

      {/* Удаление аккаунта */}
      <Sheet
        visible={deleteVisible}
        onClose={() => setDeleteVisible(false)}
        title="Удаление аккаунта"
        subtitle="Действие необратимо"
        footer={
          <Button
            label="Удалить аккаунт навсегда"
            variant="danger"
            fullWidth
            loading={deleteAccountMutation.isPending}
            onPress={confirmDeleteAccount}
          />
        }
      >
        <View
          style={[
            styles.warningBox,
            { backgroundColor: theme.colors.dangerSoft },
          ]}
        >
          <Ionicons
            name="warning-outline"
            size={20}
            color={theme.colors.danger}
          />
          <AppText variant="caption" tone="danger" style={styles.flex}>
            Будут удалены профиль, программы, история тренировок, питание и
            календарь. Восстановить данные не получится.
          </AppText>
        </View>

        <TextField
          label="Пароль"
          value={deletePassword}
          onChangeText={setDeletePassword}
          placeholder="Подтверди паролем"
          secureTextEntry
          autoCapitalize="none"
        />
      </Sheet>
    </Screen>
  )
}

const useStyles = makeStyles((theme) => ({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    marginBottom: theme.spacing.xl,
  },
  flex: {
    flex: 1,
  },
  profileCard: {
    gap: theme.spacing.lg,
    marginBottom: theme.spacing.xl,
  },
  avatarWrapper: {
    alignSelf: 'center',
  },
  avatar: {
    width: 92,
    height: 92,
    borderRadius: 30,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarEdit: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
  },
  profileInfo: {
    alignItems: 'center',
    gap: 6,
  },
  avatarActions: {
    flexDirection: 'row',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: theme.spacing.sm,
  },
  section: {
    gap: theme.spacing.md,
    marginBottom: theme.spacing.xl,
  },
  parameterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.md,
    paddingVertical: 13,
    paddingHorizontal: theme.spacing.sm,
  },
  goalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  goalIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  themeCard: {
    gap: theme.spacing.md,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    paddingVertical: 10,
    paddingHorizontal: theme.spacing.sm,
  },
  settingIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: {
    alignItems: 'center',
    gap: 4,
    marginTop: theme.spacing.md,
  },
  fieldBlock: {
    gap: theme.spacing.sm,
  },
  choices: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.sm,
  },
  choice: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
  },
  goalNumberChoice: {
    minWidth: 44,
    alignItems: 'center',
  },
  formGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.md,
  },
  formError: {
    borderRadius: theme.radii.sm,
    padding: theme.spacing.md,
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: theme.spacing.sm,
    borderRadius: theme.radii.md,
    padding: theme.spacing.md,
  },
}))
