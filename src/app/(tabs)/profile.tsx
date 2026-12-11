
import { useEffect, useState } from 'react'

import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'

import { SafeAreaView } from 'react-native-safe-area-context'

import { useAuth } from '@/contexts/auth-context'

import {
  getProfile,
  saveProfile,
  type CoachProfile,
  type ProfileGoal,
  type ProfileSex,
} from '@/services/profile'

const COLORS = {
  background: '#0B0A10',
  card: '#15131D',
  purple: '#A78BFA',
  text: '#F5F3FA',
  secondary: '#9691A5',
  border: '#292433',
}

// Названия целей.
const GOALS: { value: ProfileGoal; label: string }[] = [
  { value: 'muscle_gain', label: 'Набор массы' },
  { value: 'weight_loss', label: 'Снижение веса' },
  { value: 'maintenance', label: 'Поддержание формы' },
  { value: 'productivity', label: 'Продуктивность' },
  { value: 'custom', label: 'Своя цель' },
]

// Перевод пола.
function getSexLabel(sex: ProfileSex) {
  if (sex === 'male') return 'Мужской'
  if (sex === 'female') return 'Женский'
  return 'Не указан'
}

// Перевод фитнес-цели.
function getGoalLabel(profile: CoachProfile) {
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

// Карточка параметра.
function ProfileParameter({
  title,
  value,
  unit,
}: {
  title: string
  value: string
  unit?: string
}) {
  return (
    <View style={styles.parameter}>
      <Text style={styles.parameterTitle}>{title}</Text>
      <Text style={styles.parameterValue}>
        {value}
        {unit && value !== 'Не указано' ? ` ${unit}` : ''}
      </Text>
    </View>
  )
}

// Кнопка выбора.
function ChoiceButton({
  label,
  selected,
  onPress,
}: {
  label: string
  selected: boolean
  onPress: () => void
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.choiceButton,
        selected && styles.choiceButtonSelected,
      ]}
    >
      <Text
        style={[
          styles.choiceText,
          selected && styles.choiceTextSelected,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  )
}

export default function ProfileScreen() {
  const { user, signOut } = useAuth()

  const [profile, setProfile] = useState<CoachProfile | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [profileError, setProfileError] = useState('')

  const [isEditorVisible, setIsEditorVisible] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [formError, setFormError] = useState('')

  // Поля редактирования.
  const [age, setAge] = useState('')
  const [height, setHeight] = useState('')
  const [weight, setWeight] = useState('')
  const [sex, setSex] = useState<ProfileSex>(null)
  const [goal, setGoal] = useState<ProfileGoal>('muscle_gain')
  const [customGoal, setCustomGoal] = useState('')

  const [isSigningOut, setIsSigningOut] = useState(false)

  // Загружаем данные пользователя.
  async function loadProfile() {
    try {
      setIsLoading(true)
      setProfileError('')

      const data = await getProfile()
      setProfile(data)
    } catch (error) {
      setProfileError(
        error instanceof Error
          ? error.message
          : 'Не удалось загрузить профиль.'
      )
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    void loadProfile()
  }, [])

  // Открываем редактор и заполняем его текущими данными.
  function openEditor() {
    setAge(profile?.age != null ? String(profile.age) : '')
    setHeight(profile?.height != null ? String(profile.height) : '')
    setWeight(profile?.weight != null ? String(profile.weight) : '')

    setSex(profile?.sex ?? null)
    setGoal(profile?.goal ?? 'muscle_gain')
    setCustomGoal(profile?.custom_goal ?? '')

    setFormError('')
    setIsEditorVisible(true)
  }

  // Преобразуем введённые числа.
  function parseNumber(value: string): number | null {
    if (!value.trim()) return null

    const number = Number(value.trim().replace(',', '.'))

    if (!Number.isFinite(number)) {
      throw new Error('Проверь введённые числовые значения.')
    }

    return number
  }

  // Сохраняем профиль в общей базе Coach.
  async function handleSaveProfile() {
    if (isSaving) return

    try {
      setFormError('')

      const ageNumber = parseNumber(age)
      const heightNumber = parseNumber(height)
      const weightNumber = parseNumber(weight)

      if (
        ageNumber !== null &&
        (!Number.isInteger(ageNumber) ||
          ageNumber < 14 ||
          ageNumber > 100)
      ) {
        throw new Error('Возраст должен быть от 14 до 100 лет.')
      }

      if (
        heightNumber !== null &&
        (heightNumber <= 0 || heightNumber > 250)
      ) {
        throw new Error('Рост должен быть больше 0 и не более 250 см.')
      }

      if (
        weightNumber !== null &&
        (weightNumber <= 0 || weightNumber > 500)
      ) {
        throw new Error('Вес должен быть больше 0 и не более 500 кг.')
      }

      if (
        goal === 'custom' &&
        !customGoal.trim()
      ) {
        throw new Error('Укажи свою фитнес-цель.')
      }

      setIsSaving(true)

      const updatedProfile = await saveProfile({
        age: ageNumber,
        height: heightNumber,
        weight: weightNumber,
        sex,
        goal,
        custom_goal:
          goal === 'custom' ? customGoal.trim() : null,
        timezone: profile?.timezone ?? 'Europe/Moscow',
      })

      setProfile(updatedProfile)
      setIsEditorVisible(false)

      Alert.alert(
        'Профиль обновлён',
        'Твои данные успешно сохранены в Coach.'
      )
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : 'Не удалось сохранить профиль.'
      )
    } finally {
      setIsSaving(false)
    }
  }

  // Выход из аккаунта.
  function handleSignOut() {
    Alert.alert(
      'Выйти из аккаунта?',
      'После выхода потребуется снова войти в Coach.',
      [
        {
          text: 'Отмена',
          style: 'cancel',
        },
        {
          text: 'Выйти',
          style: 'destructive',
          onPress: async () => {
            try {
              setIsSigningOut(true)
              await signOut()
            } catch (error) {
              Alert.alert(
                'Ошибка',
                error instanceof Error
                  ? error.message
                  : 'Не удалось выйти из аккаунта.'
              )
            } finally {
              setIsSigningOut(false)
            }
          },
        },
      ]
    )
  }

  const avatarLetter =
    user?.nickname?.trim().charAt(0).toUpperCase() || 'C'

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.tag}>COACH • PERSONAL</Text>

        <Text style={styles.title}>Профиль</Text>

        <Text style={styles.subtitle}>
          Твои данные и персональные настройки.
        </Text>

        {/* Аккаунт */}
        <View style={styles.profileCard}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>
              {avatarLetter}
            </Text>
          </View>

          <View style={styles.profileInfo}>
            <Text style={styles.profileName}>
              {user?.nickname || 'Пользователь Coach'}
            </Text>

            <Text style={styles.profileEmail}>
              {user?.email || 'Email не указан'}
            </Text>

            <View style={styles.statusBadge}>
              <View style={styles.statusDot} />
              <Text style={styles.statusText}>
                Аккаунт активен
              </Text>
            </View>
          </View>
        </View>

        {/* Личные данные */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Личные данные</Text>

          {isLoading && (
            <ActivityIndicator size="small" color={COLORS.purple} />
          )}
        </View>

        {!!profileError && (
          <View style={styles.errorCard}>
            <Text style={styles.errorText}>{profileError}</Text>

            <Pressable onPress={loadProfile}>
              <Text style={styles.retryText}>Повторить загрузку</Text>
            </Pressable>
          </View>
        )}

        <View style={styles.parametersCard}>
          <ProfileParameter
            title="Возраст"
            value={
              profile?.age != null
                ? String(profile.age)
                : isLoading ? 'Загрузка...' : 'Не указано'
            }
            unit="лет"
          />

          <ProfileParameter
            title="Рост"
            value={
              profile?.height != null
                ? String(profile.height)
                : isLoading ? 'Загрузка...' : 'Не указано'
            }
            unit="см"
          />

          <ProfileParameter
            title="Вес"
            value={
              profile?.weight != null
                ? String(profile.weight)
                : isLoading ? 'Загрузка...' : 'Не указано'
            }
            unit="кг"
          />

          <ProfileParameter
            title="Пол"
            value={
              profile
                ? getSexLabel(profile.sex)
                : isLoading ? 'Загрузка...' : 'Не указан'
            }
          />
        </View>

        <Pressable
          style={styles.editButton}
          onPress={openEditor}
        >
          <Text style={styles.editButtonText}>
            ✎  Редактировать профиль
          </Text>
        </Pressable>

        {/* Цель */}
        <Text style={styles.sectionTitle}>Моя цель</Text>

        <View style={styles.goalCard}>
          <View style={styles.goalIcon}>
            <Text style={styles.goalIconText}>✦</Text>
          </View>

          <View style={styles.goalInfo}>
            <Text style={styles.goalTitle}>
              {profile
                ? getGoalLabel(profile)
                : isLoading ? 'Загрузка цели...' : 'Цель не указана'}
            </Text>

            <Text style={styles.goalDescription}>
              Твоя основная фитнес-цель в Coach.
            </Text>
          </View>
        </View>

        {/* Настройки */}
        <Text style={styles.sectionTitle}>Настройки</Text>

        <View style={styles.settingsCard}>
          <View style={styles.settingRow}>
            <View style={styles.settingIcon}>
              <Text style={styles.settingIconText}>⚙</Text>
            </View>

            <View style={styles.settingInfo}>
              <Text style={styles.settingTitle}>
                Настройки приложения
              </Text>
              <Text style={styles.settingDescription}>
                Персонализация и параметры
              </Text>
            </View>

            <Text style={styles.settingArrow}>›</Text>
          </View>

          <View style={styles.settingRow}>
            <View style={styles.settingIcon}>
              <Text style={styles.settingIconText}>◈</Text>
            </View>

            <View style={styles.settingInfo}>
              <Text style={styles.settingTitle}>
                Безопасность аккаунта
              </Text>
              <Text style={styles.settingDescription}>
                Пароль и защита данных
              </Text>
            </View>

            <Text style={styles.settingArrow}>›</Text>
          </View>

          <View style={[styles.settingRow, styles.lastRow]}>
            <View style={styles.settingIcon}>
              <Text style={styles.settingIconText}>ⓘ</Text>
            </View>

            <View style={styles.settingInfo}>
              <Text style={styles.settingTitle}>О приложении</Text>
              <Text style={styles.settingDescription}>
                COACH MOBILE · Version 1.0
              </Text>
            </View>

            <Text style={styles.settingArrow}>›</Text>
          </View>
        </View>

        {/* Выход */}
        <Pressable
          style={styles.logoutButton}
          onPress={handleSignOut}
          disabled={isSigningOut}
        >
          {isSigningOut ? (
            <ActivityIndicator color="#FF7D91" />
          ) : (
            <Text style={styles.logoutText}>
              ↪  Выйти из аккаунта
            </Text>
          )}
        </Pressable>

        <View style={styles.footer}>
          <Text style={styles.footerBrand}>COACH</Text>
          <Text style={styles.footerDescription}>
            BUILD YOUR BEST SELF
          </Text>
        </View>
      </ScrollView>

      {/* Окно редактирования профиля */}
      <Modal
        visible={isEditorVisible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setIsEditorVisible(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalContainer}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={styles.modalContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTag}>COACH • SETTINGS</Text>
                <Text style={styles.modalTitle}>
                  Редактирование
                </Text>
              </View>

              <Pressable
                style={styles.closeButton}
                onPress={() => setIsEditorVisible(false)}
              >
                <Text style={styles.closeButtonText}>×</Text>
              </Pressable>
            </View>

            {/* Возраст */}
            <Text style={styles.inputLabel}>ВОЗРАСТ</Text>
            <TextInput
              style={styles.input}
              value={age}
              onChangeText={setAge}
              placeholder="Например, 24"
              placeholderTextColor="#777789"
              keyboardType="number-pad"
              maxLength={3}
            />

            {/* Рост */}
            <Text style={styles.inputLabel}>РОСТ (СМ)</Text>
            <TextInput
              style={styles.input}
              value={height}
              onChangeText={setHeight}
              placeholder="Например, 178"
              placeholderTextColor="#777789"
              keyboardType="decimal-pad"
              maxLength={6}
            />

            {/* Вес */}
            <Text style={styles.inputLabel}>ВЕС (КГ)</Text>
            <TextInput
              style={styles.input}
              value={weight}
              onChangeText={setWeight}
              placeholder="Например, 72"
              placeholderTextColor="#777789"
              keyboardType="decimal-pad"
              maxLength={6}
            />

            {/* Пол */}
            <Text style={styles.inputLabel}>ПОЛ</Text>
            <View style={styles.choices}>
              <ChoiceButton
                label="Мужской"
                selected={sex === 'male'}
                onPress={() => setSex('male')}
              />

              <ChoiceButton
                label="Женский"
                selected={sex === 'female'}
                onPress={() => setSex('female')}
              />

              <ChoiceButton
                label="Не указан"
                selected={sex === null}
                onPress={() => setSex(null)}
              />
            </View>

            {/* Цель */}
            <Text style={styles.inputLabel}>ФИТНЕС-ЦЕЛЬ</Text>
            <View style={styles.choices}>
              {GOALS.map((item) => (
                <ChoiceButton
                  key={item.value}
                  label={item.label}
                  selected={goal === item.value}
                  onPress={() => setGoal(item.value)}
                />
              ))}
            </View>

            {goal === 'custom' && (
              <>
                <Text style={styles.inputLabel}>МОЯ ЦЕЛЬ</Text>
                <TextInput
                  style={[styles.input, styles.customGoalInput]}
                  value={customGoal}
                  onChangeText={setCustomGoal}
                  placeholder="Напиши свою цель"
                  placeholderTextColor="#777789"
                  multiline
                  maxLength={300}
                />
              </>
            )}

            {!!formError && (
              <View style={styles.formError}>
                <Text style={styles.errorText}>
                  {formError}
                </Text>
              </View>
            )}

            <Pressable
              style={[
                styles.saveButton,
                isSaving && styles.disabledButton,
              ]}
              onPress={handleSaveProfile}
              disabled={isSaving}
            >
              {isSaving ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.saveButtonText}>
                  СОХРАНИТЬ ИЗМЕНЕНИЯ
                </Text>
              )}
            </Pressable>

            <Pressable
              style={styles.cancelButton}
              onPress={() => setIsEditorVisible(false)}
              disabled={isSaving}
            >
              <Text style={styles.cancelButtonText}>Отмена</Text>
            </Pressable>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },

  content: {
    padding: 20,
    paddingBottom: 35,
  },

  tag: {
    color: COLORS.purple,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.5,
    marginTop: 12,
  },

  title: {
    color: COLORS.text,
    fontSize: 32,
    fontWeight: '900',
    marginTop: 10,
  },

  subtitle: {
    color: COLORS.secondary,
    fontSize: 13,
    lineHeight: 20,
    marginTop: 8,
  },

  profileCard: {
    backgroundColor: COLORS.card,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 19,
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 27,
    gap: 15,
  },

  avatar: {
    width: 65,
    height: 65,
    borderRadius: 21,
    backgroundColor: '#302343',
    borderWidth: 1,
    borderColor: '#51406F',
    alignItems: 'center',
    justifyContent: 'center',
  },

  avatarText: {
    color: COLORS.purple,
    fontSize: 34,
    fontWeight: '900',
  },

  profileInfo: {
    flex: 1,
  },

  profileName: {
    color: COLORS.text,
    fontSize: 17,
    fontWeight: '800',
  },

  profileEmail: {
    color: COLORS.secondary,
    fontSize: 11,
    marginTop: 5,
  },

  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
  },

  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.purple,
  },

  statusText: {
    color: COLORS.purple,
    fontSize: 9,
    fontWeight: '700',
  },

  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 29,
    marginBottom: 13,
  },

  sectionTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '800',
    marginTop: 29,
    marginBottom: 13,
  },

  parametersCard: {
    backgroundColor: COLORS.card,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 17,
  },

  parameter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 17,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },

  parameterTitle: {
    color: COLORS.secondary,
    fontSize: 12,
    fontWeight: '600',
  },

  parameterValue: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '800',
  },

  editButton: {
    height: 48,
    backgroundColor: '#211B30',
    borderWidth: 1,
    borderColor: '#45345F',
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 13,
  },

  editButtonText: {
    color: '#C4A8FF',
    fontSize: 12,
    fontWeight: '800',
  },

  errorCard: {
    backgroundColor: '#351D2A',
    borderRadius: 14,
    padding: 15,
    marginBottom: 14,
  },

  errorText: {
    color: '#FF8DAD',
    fontSize: 12,
    lineHeight: 19,
  },

  retryText: {
    color: '#D5B8FF',
    fontSize: 12,
    fontWeight: '800',
    marginTop: 10,
  },

  goalCard: {
    backgroundColor: '#191425',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#35264B',
    padding: 17,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
  },

  goalIcon: {
    width: 43,
    height: 43,
    borderRadius: 13,
    backgroundColor: '#302343',
    justifyContent: 'center',
    alignItems: 'center',
  },

  goalIconText: {
    color: COLORS.purple,
    fontSize: 22,
  },

  goalInfo: {
    flex: 1,
  },

  goalTitle: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '800',
  },

  goalDescription: {
    color: COLORS.secondary,
    fontSize: 10,
    lineHeight: 17,
    marginTop: 5,
  },

  settingsCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 17,
    paddingHorizontal: 15,
  },

  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 17,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    gap: 12,
  },

  lastRow: {
    borderBottomWidth: 0,
  },

  settingIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: '#292039',
    justifyContent: 'center',
    alignItems: 'center',
  },

  settingIconText: {
    color: COLORS.purple,
    fontSize: 17,
  },

  settingInfo: {
    flex: 1,
  },

  settingTitle: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '700',
  },

  settingDescription: {
    color: COLORS.secondary,
    fontSize: 9,
    marginTop: 5,
  },

  settingArrow: {
    color: COLORS.secondary,
    fontSize: 24,
  },

  logoutButton: {
    height: 55,
    borderRadius: 15,
    backgroundColor: '#241820',
    borderWidth: 1,
    borderColor: '#492B37',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 25,
  },

  logoutText: {
    color: '#FF7D91',
    fontSize: 13,
    fontWeight: '800',
  },

  footer: {
    alignItems: 'center',
    marginTop: 32,
    gap: 6,
  },

  footerBrand: {
    color: COLORS.purple,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 3,
  },

  footerDescription: {
    color: '#514B60',
    fontSize: 8,
    letterSpacing: 1.5,
  },

  // Стили окна редактирования.
  modalContainer: {
    flex: 1,
    backgroundColor: COLORS.background,
  },

  modalContent: {
    padding: 24,
    paddingBottom: 45,
  },

  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 30,
  },

  modalTag: {
    color: COLORS.purple,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.5,
  },

  modalTitle: {
    color: COLORS.text,
    fontSize: 25,
    fontWeight: '900',
    marginTop: 8,
  },

  closeButton: {
    width: 38,
    height: 38,
    borderRadius: 13,
    backgroundColor: COLORS.card,
    alignItems: 'center',
    justifyContent: 'center',
  },

  closeButtonText: {
    color: COLORS.text,
    fontSize: 27,
    lineHeight: 30,
  },

  inputLabel: {
    color: COLORS.secondary,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginBottom: 9,
    marginTop: 18,
  },

  input: {
    height: 53,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 13,
    paddingHorizontal: 16,
    color: COLORS.text,
    fontSize: 15,
  },

  choices: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 9,
  },

  choiceButton: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
  },

  choiceButtonSelected: {
    backgroundColor: '#302343',
    borderColor: COLORS.purple,
  },

  choiceText: {
    color: COLORS.secondary,
    fontSize: 11,
    fontWeight: '700',
  },

  choiceTextSelected: {
    color: '#D7C2FF',
  },

  customGoalInput: {
    minHeight: 85,
    paddingTop: 14,
    textAlignVertical: 'top',
  },

  formError: {
    backgroundColor: '#351D2A',
    borderRadius: 12,
    padding: 13,
    marginTop: 20,
  },

  saveButton: {
    height: 55,
    borderRadius: 14,
    backgroundColor: COLORS.purple,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 28,
  },

  disabledButton: {
    opacity: 0.6,
  },

  saveButtonText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 1,
  },

  cancelButton: {
    alignItems: 'center',
    padding: 17,
  },

  cancelButtonText: {
    color: COLORS.secondary,
    fontSize: 13,
    fontWeight: '700',
  },
})
