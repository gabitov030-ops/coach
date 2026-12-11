
import { useEffect, useState } from 'react'

import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'

import { SafeAreaView } from 'react-native-safe-area-context'
import { router, useLocalSearchParams } from 'expo-router'

import {
  completeWorkoutSet,
  finishWorkoutSession,
  getWorkoutSession,
  saveWorkoutSetDraft,
  type WorkoutSessionDetails,
  type SessionExercise,
  type WorkoutSet,
} from '@/services/sessions'

const COLORS = {
  background: '#0B0A10',
  card: '#15131D',
  purple: '#A78BFA',
  text: '#F5F3FA',
  secondary: '#9691A5',
  border: '#292433',
  green: '#70D6A0',
  red: '#FF7D91',
}

type SetInput = {
  weight: string
  reps: string
}

// Перевод секунд в формат MM:SS.
function formatTime(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  const remainingSeconds = seconds % 60

  return `${String(minutes).padStart(2, '0')}:${String(
    remainingSeconds
  ).padStart(2, '0')}`
}

// Продолжительность тренировки в формате HH:MM:SS.
function formatDuration(seconds: number) {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const rest = seconds % 60

  return [
    String(hours).padStart(2, '0'),
    String(minutes).padStart(2, '0'),
    String(rest).padStart(2, '0'),
  ].join(':')
}

function isSetCompleted(set: WorkoutSet) {
  return set.is_completed === true || set.is_completed === 1
}

// Основной экран активной тренировки.
export default function ActiveWorkoutScreen() {
  const { sessionId: rawSessionId } =
    useLocalSearchParams<{ sessionId?: string }>()

  const sessionId = Number(rawSessionId)

  const [data, setData] =
    useState<WorkoutSessionDetails | null>(null)

  const [inputs, setInputs] =
    useState<Record<number, SetInput>>({})

  const [isLoading, setIsLoading] = useState(true)
  const [isFinishing, setIsFinishing] = useState(false)
  const [savingSetId, setSavingSetId] = useState<number | null>(null)
  const [autosaveStatus, setAutosaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')

  const [error, setError] = useState('')
  const [actionError, setActionError] = useState('')

  // Таймер продолжительности тренировки.
  const [now, setNow] = useState(Date.now())

  // Таймер отдыха.
  const [restUntil, setRestUntil] = useState<number | null>(null)

  // Загружаем тренировку с сервера.
  useEffect(() => {
    let isMounted = true

    async function loadWorkout() {
      if (!Number.isInteger(sessionId) || sessionId <= 0) {
        setError('Не найден номер тренировочной сессии.')
        setIsLoading(false)
        return
      }

      try {
        setIsLoading(true)
        setError('')

        const result = await getWorkoutSession(sessionId)

        if (!isMounted) return

        setData(result)

        // Заполняем поля фактических подходов.
        const initialInputs: Record<number, SetInput> = {}

        result.exercises.forEach((exercise) => {
          exercise.sets.forEach((set) => {
            const plannedReps =
              exercise.planned_reps.match(/\d+/)?.[0] ?? ''

            initialInputs[set.id] = {
              weight:
                set.weight != null
                  ? String(set.weight)
                  : exercise.planned_weight != null
                    ? String(exercise.planned_weight)
                    : '',

              reps:
                set.reps != null
                  ? String(set.reps)
                  : plannedReps,
            }
          })
        })

        setInputs(initialInputs)
      } catch (err) {
        if (isMounted) {
          setError(
            err instanceof Error
              ? err.message
              : 'Не удалось загрузить тренировку.'
          )
        }
      } finally {
        if (isMounted) {
          setIsLoading(false)
        }
      }
    }

    void loadWorkout()

    return () => {
      isMounted = false
    }
  }, [sessionId])

  // Обновляем часы каждую секунду.
  useEffect(() => {
    if (!data) return

    const interval = setInterval(() => {
      setNow(Date.now())
    }, 1000)

    return () => clearInterval(interval)
  }, [data])

  // Автоматически сохраняем введённые значения подходов на сервер.
  // Небольшая задержка не отправляет запрос на каждую нажатую клавишу.
  useEffect(() => {
    if (!data || isLoading) return

    const timeout = setTimeout(async () => {
      const pending = data.exercises.flatMap((exercise) =>
        exercise.sets
          .filter((set) => !isSetCompleted(set))
          .map((set) => ({ set, input: inputs[set.id] }))
          .filter(({ input }) => Boolean(input))
      )

      if (pending.length === 0) return

      try {
        setAutosaveStatus('saving')
        for (const { set, input } of pending) {
          const weight = parseWeight(input!.weight)
          const reps = parseReps(input!.reps)
          // Пустые поля не отправляем, чтобы не затирать сохранённые значения.
          if (weight === null && reps === null) continue
          await saveWorkoutSetDraft(set.id, weight, reps)
        }
        setAutosaveStatus('saved')
      } catch (err) {
        setAutosaveStatus('error')
        setActionError(
          err instanceof Error ? err.message : 'Не удалось автоматически сохранить подход.'
        )
      }
    }, 800)

    return () => clearTimeout(timeout)
  }, [data, inputs, isLoading])

  // Продолжительность тренировки.
  const startedAt = data
    ? new Date(
        data.session.started_at.replace(' ', 'T')
      ).getTime()
    : now

  const duration = Math.max(
    0,
    Math.floor((now - startedAt) / 1000)
  )

  // Статистика подходов.
  const totalSets =
    data?.exercises.reduce(
      (total, exercise) => total + exercise.sets.length,
      0
    ) ?? 0

  const completedSets =
    data?.exercises.reduce(
      (total, exercise) =>
        total +
        exercise.sets.filter(isSetCompleted).length,
      0
    ) ?? 0

  const progress =
    totalSets > 0
      ? Math.round((completedSets / totalSets) * 100)
      : 0

  // Оставшееся время отдыха.
  const restRemaining = restUntil
    ? Math.max(0, Math.ceil((restUntil - now) / 1000))
    : 0

  // Изменение полей подхода.
  function updateInput(
    setId: number,
    field: keyof SetInput,
    value: string
  ) {
    setInputs((previous) => ({
      ...previous,
      [setId]: {
        weight: previous[setId]?.weight ?? '',
        reps: previous[setId]?.reps ?? '',
        [field]: value,
      },
    }))
  }

  // Копируем вес и повторения из предыдущего подхода этого упражнения.
  function copyPreviousSet(exercise: SessionExercise, set: WorkoutSet) {
    const currentIndex = exercise.sets.findIndex((item) => item.id === set.id)
    if (currentIndex <= 0) return

    const previousSet = exercise.sets[currentIndex - 1]
    const previousInput = inputs[previousSet.id]
    setInputs((current) => ({
      ...current,
      [set.id]: {
        weight: previousInput?.weight ?? (previousSet.weight != null ? String(previousSet.weight) : ''),
        reps: previousInput?.reps ?? (previousSet.reps != null ? String(previousSet.reps) : ''),
      },
    }))
  }

  // Проверка введённого веса.
  function parseWeight(value: string): number | null {
    if (!value.trim()) return null

    const parsed = Number(value.trim().replace(',', '.'))

    if (!Number.isFinite(parsed) || parsed < 0) {
      throw new Error('Введи корректный вес. Минимальное значение — 0.')
    }

    return parsed
  }

  // Проверка количества повторений.
  function parseReps(value: string): number | null {
    if (!value.trim()) return null

    const parsed = Number(value.trim())

    if (!Number.isInteger(parsed) || parsed < 1) {
      throw new Error('Количество повторений должно быть целым числом от 1.')
    }

    return parsed
  }

  // Сохранение черновика подхода.
  async function handleSaveDraft(set: WorkoutSet) {
    if (savingSetId !== null) return

    try {
      setActionError('')
      setSavingSetId(set.id)

      const input = inputs[set.id] ?? {
        weight: '',
        reps: '',
      }

      const weight = parseWeight(input.weight)
      const reps = parseReps(input.reps)

      await saveWorkoutSetDraft(set.id, weight, reps)

      Alert.alert(
        'Сохранено',
        'Данные подхода сохранены. Его можно завершить позже.'
      )
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Не удалось сохранить подход.'
      )
    } finally {
      setSavingSetId(null)
    }
  }

  // Отметка подхода выполненным.
  async function handleCompleteSet(
    exercise: SessionExercise,
    set: WorkoutSet
  ) {
    if (savingSetId !== null || isSetCompleted(set)) return

    try {
      setActionError('')
      setSavingSetId(set.id)

      const input = inputs[set.id] ?? {
        weight: '',
        reps: '',
      }

      const weight = parseWeight(input.weight)
      const reps = parseReps(input.reps)

      if (weight === null) {
        throw new Error(
          'Укажи вес. Для упражнений без отягощения введи 0.'
        )
      }

      if (reps === null) {
        throw new Error('Укажи количество выполненных повторений.')
      }

      await completeWorkoutSet(set.id, weight, reps)

      // Обновляем состояние после ответа сервера.
      setData((previous) => {
        if (!previous) return previous

        return {
          ...previous,
          exercises: previous.exercises.map((item) => ({
            ...item,
            sets: item.sets.map((currentSet) =>
              currentSet.id === set.id
                ? {
                    ...currentSet,
                    weight,
                    reps,
                    is_completed: 1,
                  }
                : currentSet
            ),
          })),
        }
      })

      // Запускаем отдых после выполненного подхода.
      if (exercise.rest_seconds > 0) {
        setRestUntil(
          Date.now() + exercise.rest_seconds * 1000
        )
      }
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Не удалось отметить подход.'
      )
    } finally {
      setSavingSetId(null)
    }
  }

  // Завершение тренировки.
  function handleFinish() {
    if (isFinishing || !data) return

    Alert.alert(
      'Завершить тренировку?',
      `Выполнено ${completedSets} из ${totalSets} подходов. Тренировка будет сохранена в историю.`,
      [
        {
          text: 'Продолжить',
          style: 'cancel',
        },
        {
          text: 'Завершить',
          onPress: () => {
            void confirmFinish()
          },
        },
      ]
    )
  }

  async function confirmFinish() {
    if (!data || isFinishing) return

    try {
      setIsFinishing(true)
      setActionError('')

      const result = await finishWorkoutSession(
        data.session.id
      )

      Alert.alert(
        'Тренировка завершена!',
        `Время: ${result.duration_formatted}\nВыполнено подходов: ${completedSets} из ${totalSets}`,
        [
          {
            text: 'Отлично',
            onPress: () => router.replace('/workouts'),
          },
        ]
      )
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Не удалось завершить тренировку.'
      )
    } finally {
      setIsFinishing(false)
    }
  }

  // Состояние загрузки.
  if (isLoading) {
    return (
      <SafeAreaView style={styles.centered}>
        <ActivityIndicator size="large" color={COLORS.purple} />
        <Text style={styles.loadingText}>
          Загружаем тренировку...
        </Text>
      </SafeAreaView>
    )
  }

  // Ошибка загрузки.
  if (error || !data) {
    return (
      <SafeAreaView style={styles.centered}>
        <Text style={styles.errorTitle}>
          Не удалось открыть тренировку
        </Text>

        <Text style={styles.errorText}>
          {error || 'Данные тренировки не найдены.'}
        </Text>

        <Pressable
          style={styles.backButton}
          onPress={() => router.replace('/workouts')}
        >
          <Text style={styles.backButtonText}>
            Вернуться к тренировкам
          </Text>
        </Pressable>
      </SafeAreaView>
    )
  }

  return (
    <SafeAreaView
      style={styles.container}
      edges={['top']}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Заголовок */}
        <Text style={styles.tag}>COACH • ACTIVE SESSION</Text>

        <Text style={styles.title}>
          Тренировка
        </Text>

        <Text style={styles.subtitle}>
          Сосредоточься на каждом подходе.
        </Text>

        <Text style={{ color: autosaveStatus === 'error' ? COLORS.red : COLORS.secondary, fontSize: 11, marginTop: 7 }}>
          {autosaveStatus === 'saving' ? 'Сохраняем изменения…' : autosaveStatus === 'saved' ? '✓ Изменения автоматически сохранены' : autosaveStatus === 'error' ? 'Не удалось сохранить автоматически' : 'Автосохранение включено'}
        </Text>

        {/* Таймер тренировки */}
        <View style={styles.timerCard}>
          <Text style={styles.timerLabel}>
            ВРЕМЯ ТРЕНИРОВКИ
          </Text>

          <Text style={styles.timerValue}>
            {formatDuration(duration)}
          </Text>

          <View style={styles.progressHeader}>
            <Text style={styles.progressLabel}>
              Выполнено подходов
            </Text>

            <Text style={styles.progressValue}>
              {completedSets}/{totalSets}
            </Text>
          </View>

          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                { width: `${progress}%` },
              ]}
            />
          </View>
        </View>

        {/* Таймер отдыха */}
        {restUntil !== null && restRemaining > 0 && (
          <View style={styles.restCard}>
            <View style={styles.restInfo}>
              <Text style={styles.restLabel}>
                ВРЕМЯ ОТДЫХА
              </Text>

              <Text style={styles.restValue}>
                {formatTime(restRemaining)}
              </Text>
            </View>

            <Pressable
              style={styles.skipRestButton}
              onPress={() => setRestUntil(null)}
            >
              <Text style={styles.skipRestText}>
                Пропустить
              </Text>
            </Pressable>
          </View>
        )}

        {/* Ошибка действия */}
        {!!actionError && (
          <View style={styles.actionErrorCard}>
            <Text style={styles.actionErrorText}>
              {actionError}
            </Text>
          </View>
        )}

        {/* Список упражнений */}
        <Text style={styles.sectionTitle}>
          Упражнения
        </Text>

        {data.exercises.map((exercise, exerciseIndex) => {
          const exerciseCompleted = exercise.sets.filter(
            isSetCompleted
          ).length

          return (
            <View
              key={exercise.id}
              style={styles.exerciseCard}
            >
              <View style={styles.exerciseHeader}>
                <View style={styles.exerciseNumber}>
                  <Text style={styles.exerciseNumberText}>
                    {exerciseIndex + 1}
                  </Text>
                </View>

                <View style={styles.exerciseInfo}>
                  <Text style={styles.exerciseTitle}>
                    {exercise.name}
                  </Text>

                  <Text style={styles.exerciseSubtitle}>
                    {exerciseCompleted}/{exercise.sets.length} подходов выполнено
                  </Text>
                </View>
              </View>

              <View style={styles.setsHeader}>
                <Text style={styles.setColumn}>ПОДХОД</Text>
                <Text style={styles.setColumn}>ВЕС, КГ</Text>
                <Text style={styles.setColumn}>ПОВТОРЫ</Text>
              </View>

              {exercise.sets.map((set) => {
                const input = inputs[set.id] ?? {
                  weight: '',
                  reps: '',
                }

                const completed = isSetCompleted(set)
                const isSaving = savingSetId === set.id

                return (
                  <View
                    key={set.id}
                    style={[
                      styles.setRow,
                      completed && styles.completedSetRow,
                    ]}
                  >
                    <View style={styles.setNumber}>
                      <Text style={styles.setNumberText}>
                        {set.set_number}
                      </Text>
                    </View>

                    <TextInput
                      style={[
                        styles.setInput,
                        completed && styles.completedInput,
                      ]}
                      value={input.weight}
                      onChangeText={(value) =>
                        updateInput(set.id, 'weight', value)
                      }
                      keyboardType="decimal-pad"
                      placeholder="0"
                      placeholderTextColor="#777789"
                      editable={!completed && !isSaving}
                    />

                    <TextInput
                      style={[
                        styles.setInput,
                        completed && styles.completedInput,
                      ]}
                      value={input.reps}
                      onChangeText={(value) =>
                        updateInput(set.id, 'reps', value)
                      }
                      keyboardType="number-pad"
                      placeholder={exercise.planned_reps}
                      placeholderTextColor="#777789"
                      editable={!completed && !isSaving}
                    />

                    {!completed && set.set_number > 1 && (
                      <Pressable
                        onPress={() => copyPreviousSet(exercise, set)}
                        style={{ backgroundColor: '#292434', paddingHorizontal: 7, paddingVertical: 6, borderRadius: 7 }}
                      >
                        <Text style={{ color: '#C9B6F2', fontSize: 9, fontWeight: '800' }}>Копия</Text>
                      </Pressable>
                    )}

                    <View style={styles.setStatus}>
                      {completed ? (
                        <Text style={styles.completedIcon}>✓</Text>
                      ) : (
                        <Text style={styles.pendingIcon}>○</Text>
                      )}
                    </View>

                    {!completed && (
                      <View style={styles.setActions}>
                        <Pressable
                          style={styles.draftButton}
                          disabled={isSaving}
                          onPress={() =>
                            handleSaveDraft(set)
                          }
                        >
                          <Text style={styles.draftButtonText}>
                            Сохранить
                          </Text>
                        </Pressable>

                        <Pressable
                          style={styles.completeButton}
                          disabled={isSaving}
                          onPress={() =>
                            handleCompleteSet(exercise, set)
                          }
                        >
                          {isSaving ? (
                            <ActivityIndicator
                              size="small"
                              color="#FFFFFF"
                            />
                          ) : (
                            <Text style={styles.completeButtonText}>
                              Выполнено
                            </Text>
                          )}
                        </Pressable>
                      </View>
                    )}
                  </View>
                )
              })}

              <Text style={styles.restHint}>
                Отдых между подходами: {exercise.rest_seconds} сек.
              </Text>
            </View>
          )
        })}

        {/* Завершить тренировку */}
        <Pressable
          style={[
            styles.finishButton,
            isFinishing && styles.disabledButton,
          ]}
          onPress={handleFinish}
          disabled={isFinishing}
        >
          {isFinishing ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.finishButtonText}>
              ЗАВЕРШИТЬ ТРЕНИРОВКУ
            </Text>
          )}
        </Pressable>

        <Text style={styles.footerText}>
          Все выполненные подходы сохраняются в Coach.
        </Text>
      </ScrollView>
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
    paddingBottom: 45,
  },

  centered: {
    flex: 1,
    backgroundColor: COLORS.background,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 25,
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
    fontSize: 30,
    fontWeight: '900',
    marginTop: 10,
  },

  subtitle: {
    color: COLORS.secondary,
    fontSize: 12,
    marginTop: 7,
  },

  timerCard: {
    backgroundColor: COLORS.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 20,
    marginTop: 25,
  },

  timerLabel: {
    color: COLORS.secondary,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.5,
  },

  timerValue: {
    color: COLORS.text,
    fontSize: 39,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    marginTop: 9,
  },

  progressHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 20,
    marginBottom: 9,
  },

  progressLabel: {
    color: COLORS.secondary,
    fontSize: 11,
  },

  progressValue: {
    color: COLORS.purple,
    fontSize: 11,
    fontWeight: '900',
  },

  progressTrack: {
    height: 7,
    backgroundColor: '#302B39',
    borderRadius: 5,
    overflow: 'hidden',
  },

  progressFill: {
    height: '100%',
    backgroundColor: COLORS.purple,
    borderRadius: 5,
  },

  restCard: {
    backgroundColor: '#211B30',
    borderWidth: 1,
    borderColor: '#45345F',
    borderRadius: 17,
    padding: 17,
    marginTop: 15,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },

  restInfo: {
    gap: 5,
  },

  restLabel: {
    color: '#B9A5E8',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.3,
  },

  restValue: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },

  skipRestButton: {
    backgroundColor: '#3A2D51',
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderRadius: 11,
  },

  skipRestText: {
    color: '#D5C4FF',
    fontSize: 10,
    fontWeight: '800',
  },

  actionErrorCard: {
    backgroundColor: '#351D2A',
    borderRadius: 13,
    padding: 14,
    marginTop: 15,
  },

  actionErrorText: {
    color: '#FF8DAD',
    fontSize: 12,
    lineHeight: 18,
  },

  sectionTitle: {
    color: COLORS.text,
    fontSize: 19,
    fontWeight: '900',
    marginTop: 29,
    marginBottom: 15,
  },

  exerciseCard: {
    backgroundColor: COLORS.card,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    marginBottom: 15,
  },

  exerciseHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },

  exerciseNumber: {
    width: 43,
    height: 43,
    borderRadius: 13,
    backgroundColor: '#302343',
    alignItems: 'center',
    justifyContent: 'center',
  },

  exerciseNumberText: {
    color: COLORS.purple,
    fontSize: 17,
    fontWeight: '900',
  },

  exerciseInfo: {
    flex: 1,
  },

  exerciseTitle: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '900',
  },

  exerciseSubtitle: {
    color: COLORS.secondary,
    fontSize: 10,
    marginTop: 5,
  },

  setsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 22,
    marginBottom: 9,
  },

  setColumn: {
    flex: 1,
    color: COLORS.secondary,
    fontSize: 8,
    fontWeight: '800',
    textAlign: 'center',
  },

  setRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 9,
    gap: 5,
  },

  completedSetRow: {
    opacity: 0.75,
  },

  setNumber: {
    flex: 1,
    alignItems: 'center',
  },

  setNumberText: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '900',
  },

  setInput: {
    flex: 1,
    height: 42,
    backgroundColor: '#211F2A',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#36313F',
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '800',
    textAlign: 'center',
    paddingHorizontal: 3,
  },

  completedInput: {
    borderColor: '#315D47',
    backgroundColor: '#1A2921',
  },

  setStatus: {
    width: 22,
    alignItems: 'center',
  },

  completedIcon: {
    color: COLORS.green,
    fontSize: 18,
    fontWeight: '900',
  },

  pendingIcon: {
    color: '#777789',
    fontSize: 19,
  },

  setActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginLeft: 2,
  },

  draftButton: {
    backgroundColor: '#302B39',
    paddingHorizontal: 9,
    paddingVertical: 9,
    borderRadius: 9,
  },

  draftButtonText: {
    color: '#D4CBDD',
    fontSize: 9,
    fontWeight: '800',
  },

  completeButton: {
    backgroundColor: '#35264B',
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 9,
    minWidth: 76,
    alignItems: 'center',
  },

  completeButtonText: {
    color: '#D7C2FF',
    fontSize: 9,
    fontWeight: '900',
  },

  restHint: {
    color: COLORS.secondary,
    fontSize: 10,
    marginTop: 9,
  },

  finishButton: {
    height: 57,
    backgroundColor: COLORS.purple,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },

  disabledButton: {
    opacity: 0.6,
  },

  finishButtonText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 1,
  },

  loadingText: {
    color: COLORS.secondary,
    fontSize: 13,
    marginTop: 17,
  },

  errorTitle: {
    color: COLORS.text,
    fontSize: 19,
    fontWeight: '900',
    textAlign: 'center',
  },

  errorText: {
    color: COLORS.secondary,
    fontSize: 12,
    lineHeight: 19,
    marginTop: 10,
    textAlign: 'center',
  },

  backButton: {
    backgroundColor: '#302343',
    borderRadius: 12,
    paddingHorizontal: 20,
    paddingVertical: 13,
    marginTop: 24,
  },

  backButtonText: {
    color: '#D7C2FF',
    fontSize: 12,
    fontWeight: '800',
  },

  footerText: {
    color: COLORS.secondary,
    fontSize: 10,
    textAlign: 'center',
    marginTop: 20,
  },
})
