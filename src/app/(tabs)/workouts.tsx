import { useCallback, useState } from 'react'

import {
  ActivityIndicator,
  Alert,
  Modal,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'

import { SafeAreaView } from 'react-native-safe-area-context'
import { router, useFocusEffect } from 'expo-router'

import {
  getWorkoutPrograms,
  getWorkoutDays,
  getWorkoutExercises,
  createWorkoutProgram,
  updateWorkoutProgram,
  deleteWorkoutProgram,
  createWorkoutDay,
  updateWorkoutDay,
  deleteWorkoutDay,
  createWorkoutExercise,
  updateWorkoutExercise,
  deleteWorkoutExercise,
  type WorkoutProgram,
  type WorkoutDay,
  type WorkoutExercise,
  type ExercisePayload,
} from '@/services/workouts'

import {
  getActiveWorkoutSession,
  startWorkoutSession,
  type WorkoutHistoryItem,
} from '@/services/sessions'

const COLORS = {
  background: '#0B0A10',
  card: '#15131D',
  purple: '#A78BFA',
  text: '#F5F3FA',
  secondary: '#9691A5',
  border: '#292433',
  danger: '#F87171',
  green: '#70D6A0',
}

const MUSCLE_GROUPS: Record<string, string> = {
  chest: 'Грудь',
  back: 'Спина',
  shoulders: 'Плечи',
  biceps: 'Бицепс',
  triceps: 'Трицепс',
  legs: 'Ноги',
  other: 'Другое',
}

// ============================================
// КОМПОНЕНТЫ КАРТОЧЕК
// ============================================

function ActionButton({
  title,
  onPress,
  secondary = false,
  danger = false,
  disabled = false,
}: {
  title: string
  onPress: () => void
  secondary?: boolean
  danger?: boolean
  disabled?: boolean
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.actionButton,
        secondary && styles.secondaryButton,
        danger && styles.dangerButton,
        disabled && styles.disabledButton,
        pressed && !disabled && styles.pressed,
      ]}
    >
      <Text
        style={[
          styles.actionButtonText,
          secondary && styles.secondaryButtonText,
          danger && styles.dangerButtonText,
        ]}
      >
        {title}
      </Text>
    </Pressable>
  )
}

function ProgramCard({
  program,
  onOpen,
  onEdit,
  onDelete,
}: {
  program: WorkoutProgram
  onOpen: () => void
  onEdit: () => void
  onDelete: () => void
}) {
  return (
    <View style={styles.programCard}>
      <Pressable onPress={onOpen} style={styles.programMain}>
        <View style={styles.programIcon}>
          <Text style={styles.programIconText}>▤</Text>
        </View>

        <View style={styles.programInfo}>
          <Text style={styles.programTitle}>
            {program.name}
          </Text>

          <Text style={styles.programDescription}>
            {program.description || 'Тренировочная программа'}
          </Text>
        </View>

        <Text style={styles.arrow}>›</Text>
      </Pressable>

      <View style={styles.cardActions}>
        <ActionButton title="Изменить" onPress={onEdit} secondary />
        <ActionButton title="Удалить" onPress={onDelete} danger />
      </View>
    </View>
  )
}

function DayCard({
  day,
  onOpen,
  onEdit,
  onDelete,
}: {
  day: WorkoutDay
  onOpen: () => void
  onEdit: () => void
  onDelete: () => void
}) {
  return (
    <View style={styles.dayCard}>
      <Pressable onPress={onOpen} style={styles.dayMain}>
        <View style={styles.dayNumber}>
          <Text style={styles.dayNumberText}>
            {day.day_order}
          </Text>
        </View>

        <View style={styles.dayInfo}>
          <Text style={styles.dayTitle}>{day.name}</Text>
          <Text style={styles.dayDescription}>
            Тренировочный день
          </Text>
        </View>

        <Text style={styles.arrow}>›</Text>
      </Pressable>

      <View style={styles.cardActions}>
        <ActionButton title="Изменить" onPress={onEdit} secondary />
        <ActionButton title="Удалить" onPress={onDelete} danger />
      </View>
    </View>
  )
}

function ExerciseCard({
  exercise,
  index,
  onEdit,
  onDelete,
}: {
  exercise: WorkoutExercise
  index: number
  onEdit: () => void
  onDelete: () => void
}) {
  return (
    <View style={styles.exerciseCard}>
      <View style={styles.exerciseHeader}>
        <View style={styles.exerciseNumber}>
          <Text style={styles.exerciseNumberText}>
            {index + 1}
          </Text>
        </View>

        <View style={styles.exerciseInfo}>
          <Text style={styles.exerciseTitle}>
            {exercise.name}
          </Text>

          <Text style={styles.exerciseMuscle}>
            {MUSCLE_GROUPS[exercise.muscle_group] || 'Упражнение'}
          </Text>
        </View>
      </View>

      <View style={styles.exerciseDivider} />

      <View style={styles.exerciseParameters}>
        <Parameter label="ПОДХОДЫ" value={String(exercise.sets)} />
        <Parameter label="ПОВТОРЕНИЯ" value={exercise.reps} />
        <Parameter
          label="ВЕС"
          value={exercise.weight != null ? `${exercise.weight} кг` : '—'}
        />
        <Parameter
          label="ОТДЫХ"
          value={
            exercise.rest_seconds >= 60 &&
            exercise.rest_seconds % 60 === 0
              ? `${exercise.rest_seconds / 60} мин`
              : `${exercise.rest_seconds} сек`
          }
        />
      </View>

      <View style={styles.cardActions}>
        <ActionButton title="Изменить" onPress={onEdit} secondary />
        <ActionButton title="Удалить" onPress={onDelete} danger />
      </View>
    </View>
  )
}

function Parameter({
  label,
  value,
}: {
  label: string
  value: string
}) {
  return (
    <View style={styles.parameter}>
      <Text style={styles.parameterLabel}>{label}</Text>
      <Text style={styles.parameterValue}>{value}</Text>
    </View>
  )
}

function ActiveSessionCard({
  session,
  onPress,
}: {
  session: WorkoutHistoryItem
  onPress: () => void
}) {
  return (
    <View style={styles.activeSessionCard}>
      <View style={styles.activeBadge}>
        <View style={styles.activeDot} />

        <Text style={styles.activeBadgeText}>
          ТРЕНИРОВКА НЕ ЗАВЕРШЕНА
        </Text>
      </View>

      <Text style={styles.activeSessionTitle}>
        {session.day_name || 'Тренировка'}
      </Text>

      <Text style={styles.activeSessionDescription}>
        {session.program_name || 'Твоя программа'}
      </Text>

      <ActionButton
        title="ПРОДОЛЖИТЬ ТРЕНИРОВКУ"
        onPress={onPress}
      />
    </View>
  )
}

// ============================================
// ФОРМА
// ============================================

function FormModal({
  visible,
  title,
  onClose,
  onSave,
  saving,
  children,
}: {
  visible: boolean
  title: string
  onClose: () => void
  onSave: () => void
  saving: boolean
  children: React.ReactNode
}) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.keyboardAvoidingView}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.modalScrollContent}
            >
              <Text style={styles.modalTitle}>{title}</Text>

              {children}

              <View style={styles.modalActions}>
                <ActionButton
                  title="Отмена"
                  onPress={onClose}
                  secondary
                  disabled={saving}
                />

                <ActionButton
                  title={saving ? 'Сохранение...' : 'Сохранить'}
                  onPress={onSave}
                  disabled={saving}
                />
              </View>
            </ScrollView>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  keyboardType,
  multiline = false,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  keyboardType?: 'default' | 'numeric' | 'decimal-pad'
  multiline?: boolean
}) {
  return (
    <View style={styles.fieldContainer}>
      <Text style={styles.fieldLabel}>{label}</Text>

      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor="#6F687D"
        keyboardType={keyboardType || 'default'}
        multiline={multiline}
        style={[
          styles.input,
          multiline && styles.multilineInput,
        ]}
      />
    </View>
  )
}

// ============================================
// ОСНОВНОЙ ЭКРАН
// ============================================

export default function WorkoutsScreen() {
  const [programs, setPrograms] = useState<WorkoutProgram[]>([])
  const [days, setDays] = useState<WorkoutDay[]>([])
  const [exercises, setExercises] = useState<WorkoutExercise[]>([])

  const [selectedProgram, setSelectedProgram] =
    useState<WorkoutProgram | null>(null)

  const [selectedDay, setSelectedDay] =
    useState<WorkoutDay | null>(null)

  const [activeSession, setActiveSession] =
    useState<WorkoutHistoryItem | null>(null)

  const [isLoading, setIsLoading] = useState(true)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [isStarting, setIsStarting] = useState(false)

  const [error, setError] = useState('')
  const [activeSessionError, setActiveSessionError] = useState('')

  // Форма программы.
  const [programModal, setProgramModal] = useState(false)
  const [editingProgram, setEditingProgram] =
    useState<WorkoutProgram | null>(null)
  const [programName, setProgramName] = useState('')
  const [programDescription, setProgramDescription] = useState('')

  // Форма дня.
  const [dayModal, setDayModal] = useState(false)
  const [editingDay, setEditingDay] = useState<WorkoutDay | null>(null)
  const [dayName, setDayName] = useState('')

  // Форма упражнения.
  const [exerciseModal, setExerciseModal] = useState(false)
  const [editingExercise, setEditingExercise] =
    useState<WorkoutExercise | null>(null)

  const [exerciseName, setExerciseName] = useState('')
  const [exerciseSets, setExerciseSets] = useState('3')
  const [exerciseReps, setExerciseReps] = useState('8-12')
  const [exerciseWeight, setExerciseWeight] = useState('')
  const [exerciseRest, setExerciseRest] = useState('120')

  // Загружаем программы и активную тренировку.
  const loadPrograms = useCallback(async (refresh = false) => {
    if (refresh) {
      setIsRefreshing(true)
    } else {
      setIsLoading(true)
    }

    setError('')
    setActiveSessionError('')

    try {
      const data = await getWorkoutPrograms()
      setPrograms(data)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Не удалось загрузить программы.'
      )
    }

    try {
      const active = await getActiveWorkoutSession()
      setActiveSession(active)
    } catch (err) {
      setActiveSessionError(
        err instanceof Error
          ? err.message
          : 'Не удалось проверить активную тренировку.'
      )
    }

    setIsLoading(false)
    setIsRefreshing(false)
  }, [])

  useFocusEffect(
    useCallback(() => {
      void loadPrograms()
    }, [loadPrograms])
  )

  // ============================================
  // ОТКРЫТИЕ ПРОГРАММЫ И ДНЯ
  // ============================================

  async function openProgram(program: WorkoutProgram) {
    setSelectedProgram(program)
    setSelectedDay(null)
    setDays([])
    setExercises([])
    setError('')

    try {
      setIsLoading(true)
      const data = await getWorkoutDays(program.id)
      setDays(data)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Не удалось загрузить дни.'
      )
    } finally {
      setIsLoading(false)
    }
  }

  async function openDay(day: WorkoutDay) {
    setSelectedDay(day)
    setError('')

    try {
      setIsLoading(true)
      const data = await getWorkoutExercises(day.id)
      setExercises(data)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Не удалось загрузить упражнения.'
      )
    } finally {
      setIsLoading(false)
    }
  }

  // ============================================
  // ПРОГРАММЫ: СОЗДАНИЕ / РЕДАКТИРОВАНИЕ
  // ============================================

  function openProgramForm(program?: WorkoutProgram) {
    setEditingProgram(program || null)
    setProgramName(program?.name || '')
    setProgramDescription(program?.description || '')
    setProgramModal(true)
    setError('')
  }

  async function saveProgram() {
    const name = programName.trim()

    if (!name) {
      setError('Введите название программы.')
      return
    }

    setIsSaving(true)
    setError('')

    try {
      const payload = {
        name,
        description: programDescription.trim() || null,
      }

      if (editingProgram) {
        await updateWorkoutProgram(editingProgram.id, payload)
      } else {
        await createWorkoutProgram(payload)
      }

      setProgramModal(false)
      await loadPrograms(true)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Не удалось сохранить программу.'
      )
    } finally {
      setIsSaving(false)
    }
  }

  function confirmDeleteProgram(program: WorkoutProgram) {
    Alert.alert(
      'Удалить программу?',
      `Будет удалена программа «${program.name}» и её тренировочные дни.`,
      [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Удалить',
          style: 'destructive',
          onPress: async () => {
            try {
              setIsLoading(true)
              await deleteWorkoutProgram(program.id)

              if (selectedProgram?.id === program.id) {
                setSelectedProgram(null)
                setSelectedDay(null)
                setDays([])
                setExercises([])
              }

              await loadPrograms(true)
            } catch (err) {
              setError(
                err instanceof Error
                  ? err.message
                  : 'Не удалось удалить программу.'
              )
            } finally {
              setIsLoading(false)
            }
          },
        },
      ]
    )
  }

  // ============================================
  // ДНИ: СОЗДАНИЕ / РЕДАКТИРОВАНИЕ
  // ============================================

  function openDayForm(day?: WorkoutDay) {
    setEditingDay(day || null)
    setDayName(day?.name || '')
    setDayModal(true)
    setError('')
  }

  async function saveDay() {
    const name = dayName.trim()

    if (!name || !selectedProgram) {
      setError('Введите название тренировочного дня.')
      return
    }

    setIsSaving(true)
    setError('')

    try {
      if (editingDay) {
        await updateWorkoutDay(editingDay.id, { name })
      } else {
        await createWorkoutDay(selectedProgram.id, {
          name,
          day_order: days.length + 1,
        })
      }

      setDayModal(false)
      const updatedDays = await getWorkoutDays(selectedProgram.id)
      setDays(updatedDays)

      if (selectedDay && editingDay) {
        setSelectedDay(
          updatedDays.find((item) => item.id === editingDay.id) || null
        )
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Не удалось сохранить день.'
      )
    } finally {
      setIsSaving(false)
    }
  }

  function confirmDeleteDay(day: WorkoutDay) {
    Alert.alert(
      'Удалить тренировочный день?',
      `Удалить «${day.name}» и все упражнения внутри?`,
      [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Удалить',
          style: 'destructive',
          onPress: async () => {
            try {
              setIsLoading(true)
              await deleteWorkoutDay(day.id)

              const updated = await getWorkoutDays(
                selectedProgram!.id
              )

              setDays(updated)

              if (selectedDay?.id === day.id) {
                setSelectedDay(null)
                setExercises([])
              }
            } catch (err) {
              setError(
                err instanceof Error
                  ? err.message
                  : 'Не удалось удалить день.'
              )
            } finally {
              setIsLoading(false)
            }
          },
        },
      ]
    )
  }

  // ============================================
  // УПРАЖНЕНИЯ: СОЗДАНИЕ / РЕДАКТИРОВАНИЕ
  // ============================================

  function openExerciseForm(exercise?: WorkoutExercise) {
    setEditingExercise(exercise || null)
    setExerciseName(exercise?.name || '')
    setExerciseSets(String(exercise?.sets ?? 3))
    setExerciseReps(exercise?.reps || '8-12')
    setExerciseWeight(
      exercise?.weight != null
        ? String(exercise.weight)
        : ''
    )
    setExerciseRest(String(exercise?.rest_seconds ?? 120))
    setExerciseModal(true)
    setError('')
  }

  async function saveExercise() {
    if (!selectedDay) return

    const name = exerciseName.trim()
    const sets = Number(exerciseSets)
    const rest = Number(exerciseRest)
    const reps = exerciseReps.trim()

    if (!name) {
      setError('Введите название упражнения.')
      return
    }

    if (!Number.isInteger(sets) || sets < 1 || sets > 20) {
      setError('Количество подходов должно быть от 1 до 20.')
      return
    }

    if (!reps) {
      setError('Введите количество повторений.')
      return
    }

    if (!Number.isInteger(rest) || rest < 0 || rest > 600) {
      setError('Отдых должен быть от 0 до 600 секунд.')
      return
    }

    const parsedWeight =
      exerciseWeight.trim() === ''
        ? null
        : Number(exerciseWeight)

    if (
      parsedWeight !== null &&
      (!Number.isFinite(parsedWeight) || parsedWeight < 0)
    ) {
      setError('Вес должен быть неотрицательным числом.')
      return
    }

    const payload: ExercisePayload = {
      name,
      sets,
      reps,
      weight: parsedWeight,
      rest_seconds: rest,
    }

    setIsSaving(true)
    setError('')

    try {
      if (editingExercise) {
        await updateWorkoutExercise(
          editingExercise.id,
          payload
        )
      } else {
        await createWorkoutExercise(
          selectedDay.id,
          payload
        )
      }

      setExerciseModal(false)
      const updated = await getWorkoutExercises(selectedDay.id)
      setExercises(updated)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Не удалось сохранить упражнение.'
      )
    } finally {
      setIsSaving(false)
    }
  }

  function confirmDeleteExercise(exercise: WorkoutExercise) {
    Alert.alert(
      'Удалить упражнение?',
      `Удалить «${exercise.name}» из программы? История выполненных тренировок сохраняется.`,
      [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Удалить',
          style: 'destructive',
          onPress: async () => {
            try {
              setIsLoading(true)
              await deleteWorkoutExercise(exercise.id)

              const updated = await getWorkoutExercises(
                selectedDay!.id
              )

              setExercises(updated)
            } catch (err) {
              setError(
                err instanceof Error
                  ? err.message
                  : 'Не удалось удалить упражнение.'
              )
            } finally {
              setIsLoading(false)
            }
          },
        },
      ]
    )
  }

  // ============================================
  // ЗАПУСК / ВОЗОБНОВЛЕНИЕ ТРЕНИРОВКИ
  // ============================================

  async function handleStartWorkout() {
    if (!selectedProgram || !selectedDay || isStarting) {
      return
    }

    try {
      setIsStarting(true)
      setError('')

      const result = await startWorkoutSession(
        selectedProgram.id,
        selectedDay.id
      )

      router.push({
        pathname: '/active-workout',
        params: {
          sessionId: String(result.session_id),
        },
      })
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Не удалось запустить тренировку.'
      )

      try {
        const active = await getActiveWorkoutSession()
        setActiveSession(active)
      } catch {
        // Основная ошибка уже отображается.
      }
    } finally {
      setIsStarting(false)
    }
  }

  function resumeWorkout(session: WorkoutHistoryItem) {
    router.push({
      pathname: '/active-workout',
      params: {
        sessionId: String(session.id),
      },
    })
  }

  // ============================================
  // НАВИГАЦИЯ
  // ============================================

  function goBack() {
    setError('')

    if (selectedDay) {
      setSelectedDay(null)
      setExercises([])
      return
    }

    if (selectedProgram) {
      setSelectedProgram(null)
      setDays([])
      return
    }
  }

  async function refreshCurrent() {
    if (selectedDay) {
      await openDay(selectedDay)
    } else if (selectedProgram) {
      await openProgram(selectedProgram)
    } else {
      await loadPrograms(true)
    }
  }

  const pageTitle = selectedDay
    ? selectedDay.name
    : selectedProgram
      ? selectedProgram.name
      : 'Тренировки'

  const pageSubtitle = selectedDay
    ? 'Упражнения и параметры выполнения'
    : selectedProgram
      ? 'Выбери тренировочный день'
      : 'Твои программы и тренировочный процесс'

  // ============================================
  // ИНТЕРФЕЙС
  // ============================================

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={refreshCurrent}
            tintColor={COLORS.purple}
          />
        }
      >
        <Text style={styles.tag}>COACH • TRAINING</Text>

        <View style={styles.header}>
          <Text style={styles.title}>{pageTitle}</Text>
          <Text style={styles.subtitle}>{pageSubtitle}</Text>
        </View>

        {/* Активная тренировка */}
        {activeSession && !selectedProgram && (
          <ActiveSessionCard
            session={activeSession}
            onPress={() => resumeWorkout(activeSession)}
          />
        )}

        {!!activeSessionError && (
          <View style={styles.warningCard}>
            <Text style={styles.warningText}>
              {activeSessionError}
            </Text>
          </View>
        )}

        {/* Навигация назад */}
        {(selectedProgram || selectedDay) && (
          <Pressable
            onPress={goBack}
            style={styles.backButton}
          >
            <Text style={styles.backButtonText}>
              ‹  Назад
            </Text>
          </Pressable>
        )}

        {/* Ошибка */}
        {!!error && (
          <View style={styles.errorCard}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}

        {/* Загрузка */}
        {isLoading && (
          <View style={styles.loadingContainer}>
            <ActivityIndicator
              size="large"
              color={COLORS.purple}
            />

            <Text style={styles.loadingText}>
              Загружаем тренировки...
            </Text>
          </View>
        )}

        {/* ====================================
            ПРОГРАММЫ
        ==================================== */}

        {!isLoading && !selectedProgram && (
          <View>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>
                Мои программы
              </Text>

              <Pressable
                onPress={() => openProgramForm()}
                style={styles.addButton}
              >
                <Text style={styles.addButtonText}>
                  + Создать
                </Text>
              </Pressable>
            </View>

            {programs.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyIcon}>▤</Text>

                <Text style={styles.emptyTitle}>
                  Пока нет программ
                </Text>

                <Text style={styles.emptyDescription}>
                  Создай первую тренировочную программу прямо здесь.
                </Text>

                <ActionButton
                  title="+ Создать программу"
                  onPress={() => openProgramForm()}
                />
              </View>
            ) : (
              programs.map((program) => (
                <ProgramCard
                  key={program.id}
                  program={program}
                  onOpen={() => openProgram(program)}
                  onEdit={() => openProgramForm(program)}
                  onDelete={() => confirmDeleteProgram(program)}
                />
              ))
            )}
          </View>
        )}

        {/* ====================================
            ДНИ
        ==================================== */}

        {!isLoading && selectedProgram && !selectedDay && (
          <View>
            <View style={styles.infoCard}>
              <Text style={styles.infoTitle}>
                {selectedProgram.name}
              </Text>

              {!!selectedProgram.description && (
                <Text style={styles.infoDescription}>
                  {selectedProgram.description}
                </Text>
              )}
            </View>

            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>
                Тренировочные дни
              </Text>

              <Pressable
                onPress={() => openDayForm()}
                style={styles.addButton}
              >
                <Text style={styles.addButtonText}>
                  + Добавить
                </Text>
              </Pressable>
            </View>

            {days.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyIcon}>◷</Text>

                <Text style={styles.emptyTitle}>
                  Пока нет тренировочных дней
                </Text>

                <Text style={styles.emptyDescription}>
                  Добавь первый день в свою программу.
                </Text>

                <ActionButton
                  title="+ Добавить день"
                  onPress={() => openDayForm()}
                />
              </View>
            ) : (
              days.map((day) => (
                <DayCard
                  key={day.id}
                  day={day}
                  onOpen={() => openDay(day)}
                  onEdit={() => openDayForm(day)}
                  onDelete={() => confirmDeleteDay(day)}
                />
              ))
            )}
          </View>
        )}

        {/* ====================================
            УПРАЖНЕНИЯ
        ==================================== */}

        {!isLoading && selectedDay && (
          <View>
            <View style={styles.infoCard}>
              <Text style={styles.infoTitle}>
                {selectedDay.name}
              </Text>

              <Text style={styles.infoDescription}>
                Упражнения и план выполнения.
              </Text>
            </View>

            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>
                Упражнения
              </Text>

              <Pressable
                onPress={() => openExerciseForm()}
                style={styles.addButton}
              >
                <Text style={styles.addButtonText}>
                  + Добавить
                </Text>
              </Pressable>
            </View>

            {exercises.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyIcon}>✦</Text>

                <Text style={styles.emptyTitle}>
                  Упражнений пока нет
                </Text>

                <Text style={styles.emptyDescription}>
                  Добавь упражнения в этот день.
                </Text>

                <ActionButton
                  title="+ Добавить упражнение"
                  onPress={() => openExerciseForm()}
                />
              </View>
            ) : (
              <>
                {exercises.map((exercise, index) => (
                  <ExerciseCard
                    key={exercise.id}
                    exercise={exercise}
                    index={index}
                    onEdit={() => openExerciseForm(exercise)}
                    onDelete={() =>
                      confirmDeleteExercise(exercise)
                    }
                  />
                ))}

                <View style={styles.startWorkoutCard}>
                  <Text style={styles.startWorkoutTitle}>
                    Готов к тренировке?
                  </Text>

                  <Text style={styles.startWorkoutDescription}>
                    Начни занятие, записывай результаты подходов
                    и следи за временем отдыха.
                  </Text>

                  <Pressable
                    style={[
                      styles.startButton,
                      isStarting && styles.disabledButton,
                    ]}
                    onPress={handleStartWorkout}
                    disabled={isStarting}
                  >
                    {isStarting ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <Text style={styles.startButtonText}>
                        ▶  НАЧАТЬ ТРЕНИРОВКУ
                      </Text>
                    )}
                  </Pressable>
                </View>
              </>
            )}
          </View>
        )}

        {!isLoading && (
          <View style={styles.footer}>
            <Text style={styles.footerBrand}>COACH</Text>
            <Text style={styles.footerDescription}>
              BUILD YOUR BEST SELF
            </Text>
          </View>
        )}
      </ScrollView>

      {/* ====================================
          ФОРМА ПРОГРАММЫ
      ==================================== */}

      <FormModal
        visible={programModal}
        title={
          editingProgram
            ? 'Редактировать программу'
            : 'Новая программа'
        }
        onClose={() => setProgramModal(false)}
        onSave={saveProgram}
        saving={isSaving}
      >
        <Field
          label="Название программы"
          value={programName}
          onChange={setProgramName}
          placeholder="Например: Upper / Lower"
        />

        <Field
          label="Описание"
          value={programDescription}
          onChange={setProgramDescription}
          placeholder="Описание программы"
          multiline
        />
      </FormModal>

      {/* ====================================
          ФОРМА ДНЯ
      ==================================== */}

      <FormModal
        visible={dayModal}
        title={editingDay ? 'Редактировать день' : 'Новый день'}
        onClose={() => setDayModal(false)}
        onSave={saveDay}
        saving={isSaving}
      >
        <Field
          label="Название дня"
          value={dayName}
          onChange={setDayName}
          placeholder="Например: Грудь и спина"
        />
      </FormModal>

      {/* ====================================
          ФОРМА УПРАЖНЕНИЯ
      ==================================== */}

      <FormModal
        visible={exerciseModal}
        title={
          editingExercise
            ? 'Редактировать упражнение'
            : 'Новое упражнение'
        }
        onClose={() => setExerciseModal(false)}
        onSave={saveExercise}
        saving={isSaving}
      >
        <Field
          label="Название упражнения"
          value={exerciseName}
          onChange={setExerciseName}
          placeholder="Например: Жим лёжа"
        />

        <Field
          label="Количество подходов"
          value={exerciseSets}
          onChange={setExerciseSets}
          keyboardType="numeric"
          placeholder="3"
        />

        <Field
          label="Повторения"
          value={exerciseReps}
          onChange={setExerciseReps}
          placeholder="8-12"
        />

        <Field
          label="Рабочий вес (кг)"
          value={exerciseWeight}
          onChange={setExerciseWeight}
          keyboardType="decimal-pad"
          placeholder="Необязательно"
        />

        <Field
          label="Отдых (секунды)"
          value={exerciseRest}
          onChange={setExerciseRest}
          keyboardType="numeric"
          placeholder="120"
        />
      </FormModal>
    </SafeAreaView>
  )
}

// ============================================
// СТИЛИ
// ============================================

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },

  content: {
    padding: 20,
    paddingBottom: 40,
  },

  tag: {
    color: COLORS.purple,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.5,
    marginTop: 12,
  },

  header: {
    marginTop: 10,
    marginBottom: 22,
  },

  title: {
    color: COLORS.text,
    fontSize: 30,
    fontWeight: '900',
  },

  subtitle: {
    color: COLORS.secondary,
    fontSize: 12,
    lineHeight: 19,
    marginTop: 7,
  },

  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 15,
    marginTop: 10,
    gap: 10,
  },

  sectionTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '800',
  },

  addButton: {
    backgroundColor: '#302343',
    borderWidth: 1,
    borderColor: '#45345F',
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 10,
  },

  addButtonText: {
    color: '#C4A8FF',
    fontSize: 11,
    fontWeight: '900',
  },

  programCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 18,
    padding: 15,
    marginBottom: 12,
  },

  programMain: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
  },

  programIcon: {
    width: 49,
    height: 49,
    borderRadius: 15,
    backgroundColor: '#302343',
    justifyContent: 'center',
    alignItems: 'center',
  },

  programIconText: {
    color: COLORS.purple,
    fontSize: 24,
  },

  programInfo: {
    flex: 1,
  },

  programTitle: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: '800',
  },

  programDescription: {
    color: COLORS.secondary,
    fontSize: 11,
    marginTop: 6,
  },

  arrow: {
    color: COLORS.secondary,
    fontSize: 27,
  },

  dayCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 17,
    padding: 15,
    marginBottom: 12,
  },

  dayMain: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
  },

  dayNumber: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: '#302343',
    alignItems: 'center',
    justifyContent: 'center',
  },

  dayNumberText: {
    color: COLORS.purple,
    fontSize: 18,
    fontWeight: '900',
  },

  dayInfo: {
    flex: 1,
  },

  dayTitle: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '800',
  },

  dayDescription: {
    color: COLORS.secondary,
    fontSize: 10,
    marginTop: 5,
  },

  cardActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 14,
  },

  actionButton: {
    flex: 1,
    minHeight: 42,
    backgroundColor: COLORS.purple,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 10,
  },

  actionButtonText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '900',
    textAlign: 'center',
  },

  secondaryButton: {
    backgroundColor: '#211B30',
    borderWidth: 1,
    borderColor: '#45345F',
  },

  secondaryButtonText: {
    color: '#C4A8FF',
  },

  dangerButton: {
    backgroundColor: '#301C25',
    borderWidth: 1,
    borderColor: '#6A303E',
  },

  dangerButtonText: {
    color: '#FCA5A5',
  },

  disabledButton: {
    opacity: 0.5,
  },

  pressed: {
    opacity: 0.75,
  },

  exerciseCard: {
    backgroundColor: COLORS.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    marginBottom: 12,
  },

  exerciseHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },

  exerciseNumber: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#302343',
    alignItems: 'center',
    justifyContent: 'center',
  },

  exerciseNumberText: {
    color: COLORS.purple,
    fontSize: 15,
    fontWeight: '900',
  },

  exerciseInfo: {
    flex: 1,
  },

  exerciseTitle: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '800',
  },

  exerciseMuscle: {
    color: COLORS.secondary,
    fontSize: 10,
    marginTop: 5,
  },

  exerciseDivider: {
    height: 1,
    backgroundColor: COLORS.border,
    marginVertical: 15,
  },

  exerciseParameters: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 10,
  },

  parameter: {
    minWidth: '20%',
    flex: 1,
  },

  parameterLabel: {
    color: COLORS.secondary,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.6,
  },

  parameterValue: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: '900',
    marginTop: 6,
  },

  infoCard: {
    backgroundColor: '#191425',
    borderWidth: 1,
    borderColor: '#35264B',
    borderRadius: 17,
    padding: 17,
    marginBottom: 20,
  },

  infoTitle: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '900',
  },

  infoDescription: {
    color: COLORS.secondary,
    fontSize: 11,
    lineHeight: 18,
    marginTop: 7,
  },

  emptyCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 18,
    padding: 22,
    alignItems: 'center',
    marginBottom: 15,
  },

  emptyIcon: {
    color: COLORS.purple,
    fontSize: 34,
  },

  emptyTitle: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: '900',
    textAlign: 'center',
    marginTop: 12,
  },

  emptyDescription: {
    color: COLORS.secondary,
    fontSize: 11,
    lineHeight: 18,
    textAlign: 'center',
    marginTop: 8,
    marginBottom: 15,
  },

  activeSessionCard: {
    backgroundColor: '#191425',
    borderWidth: 1,
    borderColor: '#594276',
    borderRadius: 19,
    padding: 18,
    marginBottom: 23,
  },

  activeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },

  activeDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: COLORS.green,
  },

  activeBadgeText: {
    color: '#A8D9BE',
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1,
  },

  activeSessionTitle: {
    color: COLORS.text,
    fontSize: 20,
    fontWeight: '900',
    marginTop: 17,
  },

  activeSessionDescription: {
    color: COLORS.secondary,
    fontSize: 12,
    marginTop: 6,
    marginBottom: 15,
  },

  startWorkoutCard: {
    backgroundColor: '#191425',
    borderWidth: 1,
    borderColor: '#45345F',
    borderRadius: 19,
    padding: 20,
    marginTop: 10,
  },

  startWorkoutTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '900',
  },

  startWorkoutDescription: {
    color: COLORS.secondary,
    fontSize: 11,
    lineHeight: 18,
    marginTop: 8,
    marginBottom: 18,
  },

  startButton: {
    minHeight: 52,
    backgroundColor: COLORS.purple,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 12,
  },

  startButtonText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
    textAlign: 'center',
  },

  backButton: {
    alignSelf: 'flex-start',
    backgroundColor: '#211B30',
    borderWidth: 1,
    borderColor: '#45345F',
    borderRadius: 12,
    paddingHorizontal: 15,
    paddingVertical: 10,
    marginBottom: 20,
  },

  backButtonText: {
    color: '#C4A8FF',
    fontSize: 12,
    fontWeight: '800',
  },

  errorCard: {
    backgroundColor: '#301C25',
    borderWidth: 1,
    borderColor: '#6A303E',
    borderRadius: 12,
    padding: 14,
    marginBottom: 15,
  },

  errorText: {
    color: '#FCA5A5',
    fontSize: 12,
    lineHeight: 18,
  },

  warningCard: {
    backgroundColor: '#302B39',
    borderRadius: 12,
    padding: 13,
    marginBottom: 18,
  },

  warningText: {
    color: '#D5C4FF',
    fontSize: 11,
    lineHeight: 17,
  },

  loadingContainer: {
    padding: 40,
    alignItems: 'center',
  },

  loadingText: {
    color: COLORS.secondary,
    fontSize: 12,
    marginTop: 15,
  },

  footer: {
    alignItems: 'center',
    marginTop: 35,
    paddingVertical: 20,
  },

  footerBrand: {
    color: COLORS.purple,
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 3,
  },

  footerDescription: {
    color: COLORS.secondary,
    fontSize: 8,
    letterSpacing: 2,
    marginTop: 6,
  },

  keyboardAvoidingView: {
    flex: 1,
  },

  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'flex-end',
  },

  modalCard: {
    backgroundColor: '#15131D',
    borderWidth: 1,
    borderColor: '#35264B',
    borderTopLeftRadius: 25,
    borderTopRightRadius: 25,
    padding: 22,
    paddingBottom: 35,
    maxHeight: '90%',
  },

  modalScrollContent: {
    flexGrow: 1,
    paddingBottom: 8,
  },

  modalTitle: {
    color: COLORS.text,
    fontSize: 21,
    fontWeight: '900',
    marginBottom: 22,
  },

  fieldContainer: {
    marginBottom: 17,
  },

  fieldLabel: {
    color: COLORS.secondary,
    fontSize: 11,
    fontWeight: '800',
    marginBottom: 8,
  },

  input: {
    backgroundColor: '#0F0D15',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 13,
    color: COLORS.text,
    fontSize: 14,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },

  multilineInput: {
    minHeight: 90,
    textAlignVertical: 'top',
  },

  modalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
  },
})