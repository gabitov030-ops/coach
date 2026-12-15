// Экран активной тренировки: подходы, отдых, автосохранение и завершение.

import { Ionicons } from '@expo/vector-icons'
import { useQueryClient } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useState } from 'react'
import {
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native'

import {
  AppText,
  Badge,
  Button,
  Card,
  ErrorState,
  IconButton,
  LoadingState,
  ProgressBar,
  Screen,
} from '@/components/ui'
import { parseServerDateTime } from '@/lib/dates'
import { confirmAction, showMessage } from '@/lib/dialogs'
import { formatClock } from '@/lib/format'
import {
  completeWorkoutSet,
  finishWorkoutSession,
  getWorkoutSession,
  saveWorkoutSetDraft,
  type WorkoutSessionDetails,
  type SessionExercise,
  type WorkoutSet,
} from '@/services/sessions'
import { makeStyles, useTheme } from '@/theme'

type SetInput = {
  weight: string
  reps: string
}

function formatLongDuration(seconds: number): string {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const rest = seconds % 60

  return [
    String(hours).padStart(2, '0'),
    String(minutes).padStart(2, '0'),
    String(rest).padStart(2, '0'),
  ].join(':')
}

function isSetCompleted(set: WorkoutSet): boolean {
  return set.is_completed === true || set.is_completed === 1
}

export default function ActiveWorkoutScreen() {
  const theme = useTheme()
  const styles = useStyles()
  const queryClient = useQueryClient()
  const { sessionId: rawSessionId } = useLocalSearchParams<{
    sessionId?: string
  }>()

  const sessionId = Number(rawSessionId)

  const [data, setData] = useState<WorkoutSessionDetails | null>(null)
  const [inputs, setInputs] = useState<Record<number, SetInput>>({})
  const [isLoading, setIsLoading] = useState(true)
  const [isFinishing, setIsFinishing] = useState(false)
  const [savingSetId, setSavingSetId] = useState<number | null>(null)
  const [autosaveStatus, setAutosaveStatus] = useState<
    'idle' | 'saving' | 'saved' | 'error'
  >('idle')
  const [error, setError] = useState('')
  const [actionError, setActionError] = useState('')

  // Часы для таймера тренировки и отдыха.
  const [now, setNow] = useState(Date.now())
  const [restUntil, setRestUntil] = useState<number | null>(null)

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

        if (!isMounted) {
          return
        }

        setData(result)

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
                set.reps != null ? String(set.reps) : plannedReps,
            }
          })
        })

        setInputs(initialInputs)
      } catch (err) {
        if (isMounted) {
          setError(
            err instanceof Error
              ? err.message
              : 'Не удалось загрузить тренировку.',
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

  useEffect(() => {
    if (!data) {
      return
    }

    const interval = setInterval(() => setNow(Date.now()), 1000)

    return () => clearInterval(interval)
  }, [data])

  // Автосохранение черновиков с задержкой.
  useEffect(() => {
    if (!data || isLoading) {
      return
    }

    const timeout = setTimeout(async () => {
      const pending = data.exercises.flatMap((exercise) =>
        exercise.sets
          .filter((set) => !isSetCompleted(set))
          .map((set) => ({ set, input: inputs[set.id] }))
          .filter(({ input }) => Boolean(input)),
      )

      if (pending.length === 0) {
        return
      }

      try {
        setAutosaveStatus('saving')

        for (const { set, input } of pending) {
          const weight = parseWeight(input!.weight)
          const reps = parseReps(input!.reps)

          if (weight === null && reps === null) {
            continue
          }

          await saveWorkoutSetDraft(set.id, weight, reps)
        }

        setAutosaveStatus('saved')
      } catch (err) {
        setAutosaveStatus('error')
        setActionError(
          err instanceof Error
            ? err.message
            : 'Не удалось автоматически сохранить подход.',
        )
      }
    }, 800)

    return () => clearTimeout(timeout)
  }, [data, inputs, isLoading])

  const startedAt = data
    ? parseServerDateTime(data.session.started_at).getTime()
    : now

  const duration = Math.max(0, Math.floor((now - startedAt) / 1000))

  const totalSets =
    data?.exercises.reduce(
      (total, exercise) => total + exercise.sets.length,
      0,
    ) ?? 0

  const completedSets =
    data?.exercises.reduce(
      (total, exercise) =>
        total + exercise.sets.filter(isSetCompleted).length,
      0,
    ) ?? 0

  const progress = totalSets > 0 ? completedSets / totalSets : 0

  const restRemaining = restUntil
    ? Math.max(0, Math.ceil((restUntil - now) / 1000))
    : 0

  function updateInput(
    setId: number,
    field: keyof SetInput,
    value: string,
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

  function copyPreviousSet(exercise: SessionExercise, set: WorkoutSet) {
    const currentIndex = exercise.sets.findIndex(
      (item) => item.id === set.id,
    )

    if (currentIndex <= 0) {
      return
    }

    const previousSet = exercise.sets[currentIndex - 1]
    const previousInput = inputs[previousSet.id]

    setInputs((current) => ({
      ...current,
      [set.id]: {
        weight:
          previousInput?.weight ??
          (previousSet.weight != null ? String(previousSet.weight) : ''),
        reps:
          previousInput?.reps ??
          (previousSet.reps != null ? String(previousSet.reps) : ''),
      },
    }))
  }

  function parseWeight(value: string): number | null {
    if (!value.trim()) {
      return null
    }

    const parsed = Number(value.trim().replace(',', '.'))

    if (!Number.isFinite(parsed) || parsed < 0) {
      throw new Error('Введи корректный вес. Минимум — 0.')
    }

    return parsed
  }

  function parseReps(value: string): number | null {
    if (!value.trim()) {
      return null
    }

    const parsed = Number(value.trim())

    if (!Number.isInteger(parsed) || parsed < 1) {
      throw new Error('Повторения — целое число от 1.')
    }

    return parsed
  }

  async function handleSaveDraft(set: WorkoutSet) {
    if (savingSetId !== null) {
      return
    }

    try {
      setActionError('')
      setSavingSetId(set.id)

      const input = inputs[set.id] ?? { weight: '', reps: '' }
      const weight = parseWeight(input.weight)
      const reps = parseReps(input.reps)

      await saveWorkoutSetDraft(set.id, weight, reps)
      setAutosaveStatus('saved')
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Не удалось сохранить подход.',
      )
    } finally {
      setSavingSetId(null)
    }
  }

  async function handleCompleteSet(
    exercise: SessionExercise,
    set: WorkoutSet,
  ) {
    if (savingSetId !== null || isSetCompleted(set)) {
      return
    }

    try {
      setActionError('')
      setSavingSetId(set.id)

      const input = inputs[set.id] ?? { weight: '', reps: '' }
      const weight = parseWeight(input.weight)
      const reps = parseReps(input.reps)

      if (weight === null) {
        throw new Error(
          'Укажи вес. Для упражнений без отягощения введи 0.',
        )
      }

      if (reps === null) {
        throw new Error('Укажи количество повторений.')
      }

      await completeWorkoutSet(set.id, weight, reps)

      setData((previous) => {
        if (!previous) {
          return previous
        }

        return {
          ...previous,
          exercises: previous.exercises.map((item) => ({
            ...item,
            sets: item.sets.map((currentSet) =>
              currentSet.id === set.id
                ? { ...currentSet, weight, reps, is_completed: 1 }
                : currentSet,
            ),
          })),
        }
      })

      if (exercise.rest_seconds > 0) {
        setRestUntil(Date.now() + exercise.rest_seconds * 1000)
      }
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Не удалось отметить подход.',
      )
    } finally {
      setSavingSetId(null)
    }
  }

  function handleFinish() {
    if (isFinishing || !data) {
      return
    }

    confirmAction({
      title: 'Завершить тренировку?',
      message: `Выполнено ${completedSets} из ${totalSets} подходов. Тренировка сохранится в историю.`,
      confirmLabel: 'Завершить',
      cancelLabel: 'Продолжить',
      destructive: false,
      onConfirm: () => confirmFinish(),
    })
  }

  async function confirmFinish() {
    if (!data || isFinishing) {
      return
    }

    try {
      setIsFinishing(true)
      setActionError('')

      const result = await finishWorkoutSession(data.session.id)

      // После завершения обновляем все производные данные, иначе
      // главная, статистика и календарь какое-то время показывают старые цифры.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['statistics'] }),
        queryClient.invalidateQueries({ queryKey: ['sessions'] }),
        queryClient.invalidateQueries({ queryKey: ['calendar'] }),
      ])

      // Возвращаемся к тренировкам сразу, не дожидаясь нажатия в алерте.
      router.replace('/workouts')

      showMessage(
        'Тренировка завершена!',
        `Время: ${result.duration_formatted}\nПодходов: ${completedSets} из ${totalSets}`,
      )
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Не удалось завершить тренировку.',
      )
    } finally {
      setIsFinishing(false)
    }
  }

  if (isLoading) {
    return (
      <Screen scroll={false} edges={['top', 'bottom']}>
        <LoadingState title="Загружаем тренировку…" />
      </Screen>
    )
  }

  if (error || !data) {
    return (
      <Screen scroll={false} edges={['top', 'bottom']}>
        <ErrorState
          title="Не удалось открыть тренировку"
          description={error || 'Данные тренировки не найдены.'}
          onRetry={() => router.replace('/workouts')}
        />
      </Screen>
    )
  }

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={styles.header}>
        <IconButton
          icon="chevron-back"
          variant="ghost"
          onPress={() => router.back()}
          accessibilityLabel="Назад"
        />

        <View style={styles.flex}>
          <AppText variant="overline" tone="accent">
            COACH • ACTIVE SESSION
          </AppText>
          <AppText variant="title">Тренировка</AppText>
        </View>

        <Badge
          label={`${completedSets}/${totalSets}`}
          tone={completedSets === totalSets ? 'success' : 'accent'}
        />
      </View>

      <AppText variant="caption" tone="muted" style={styles.autosave}>
        {autosaveStatus === 'saving'
          ? 'Сохраняем изменения…'
          : autosaveStatus === 'saved'
            ? 'Изменения автоматически сохранены'
            : autosaveStatus === 'error'
              ? 'Не удалось сохранить автоматически'
              : 'Автосохранение включено'}
      </AppText>

      <Card style={styles.timerCard}>
        <View style={styles.timerRow}>
          <View>
            <AppText variant="overline" tone="muted">
              ВРЕМЯ ТРЕНИРОВКИ
            </AppText>
            <AppText style={styles.timerValue}>
              {formatLongDuration(duration)}
            </AppText>
          </View>

          <View style={styles.timerIcon}>
            <Ionicons
              name="stopwatch-outline"
              size={22}
              color={theme.colors.accent}
            />
          </View>
        </View>

        <View style={styles.progressHeader}>
          <AppText variant="caption" tone="secondary">
            Выполнено подходов
          </AppText>
          <AppText variant="caption" tone="accent">
            {completedSets} / {totalSets}
          </AppText>
        </View>

        <ProgressBar value={progress} height={8} />
      </Card>

      {restUntil !== null && restRemaining > 0 ? (
        <Card variant="accent" style={styles.restCard}>
          <View style={styles.restInfo}>
            <AppText variant="overline" tone="accent">
              ВРЕМЯ ОТДЫХА
            </AppText>
            <AppText style={styles.restValue}>
              {formatClock(restRemaining)}
            </AppText>
          </View>

          <Button
            label="Пропустить"
            variant="soft"
            size="sm"
            onPress={() => setRestUntil(null)}
          />
        </Card>
      ) : null}

      {actionError ? (
        <Card style={styles.errorCard}>
          <View style={styles.errorRow}>
            <Ionicons
              name="alert-circle-outline"
              size={18}
              color={theme.colors.danger}
            />
            <AppText variant="caption" tone="danger" style={styles.flex}>
              {actionError}
            </AppText>
          </View>
        </Card>
      ) : null}

      <View style={styles.section}>
        <AppText variant="heading">Упражнения</AppText>

        {data.exercises.map((exercise, exerciseIndex) => {
          const exerciseCompleted = exercise.sets.filter(
            isSetCompleted,
          ).length

          return (
            <Card key={exercise.id} style={styles.exerciseCard}>
              <View style={styles.exerciseHeader}>
                <View
                  style={[
                    styles.exerciseNumber,
                    { backgroundColor: theme.colors.accentSoft },
                  ]}
                >
                  <AppText variant="bodyStrong" tone="accent">
                    {exerciseIndex + 1}
                  </AppText>
                </View>

                <View style={styles.flex}>
                  <AppText variant="bodyStrong">{exercise.name}</AppText>
                  <AppText variant="caption" tone="muted">
                    {exerciseCompleted}/{exercise.sets.length} подходов ·{' '}
                    {exercise.planned_reps} повторов
                  </AppText>
                </View>

                {exerciseCompleted === exercise.sets.length ? (
                  <Ionicons
                    name="checkmark-circle"
                    size={20}
                    color={theme.colors.success}
                  />
                ) : null}
              </View>

              <View style={styles.setsHeader}>
                <AppText
                  variant="overline"
                  tone="muted"
                  style={styles.setNumberColumn}
                >
                  №
                </AppText>
                <AppText
                  variant="overline"
                  tone="muted"
                  style={styles.inputColumn}
                >
                  ВЕС
                </AppText>
                <AppText
                  variant="overline"
                  tone="muted"
                  style={styles.inputColumn}
                >
                  ПОВТОРЫ
                </AppText>
                <View style={styles.actionColumn} />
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
                      completed && {
                        backgroundColor: theme.colors.successSoft,
                        borderRadius: theme.radii.sm,
                      },
                    ]}
                  >
                    <AppText
                      variant="label"
                      tone={completed ? 'success' : 'secondary'}
                      style={styles.setNumberColumn}
                    >
                      {set.set_number}
                    </AppText>

                    <TextInput
                      value={input.weight}
                      onChangeText={(value) =>
                        updateInput(set.id, 'weight', value)
                      }
                      keyboardType="decimal-pad"
                      placeholder="0"
                      placeholderTextColor={theme.colors.textMuted}
                      editable={!completed && !isSaving}
                      style={[
                        styles.setInput,
                        {
                          backgroundColor: completed
                            ? 'transparent'
                            : theme.colors.input,
                          borderColor: theme.colors.border,
                          color: completed
                            ? theme.colors.success
                            : theme.colors.text,
                        },
                      ]}
                    />

                    <TextInput
                      value={input.reps}
                      onChangeText={(value) =>
                        updateInput(set.id, 'reps', value)
                      }
                      keyboardType="number-pad"
                      placeholder={exercise.planned_reps}
                      placeholderTextColor={theme.colors.textMuted}
                      editable={!completed && !isSaving}
                      style={[
                        styles.setInput,
                        {
                          backgroundColor: completed
                            ? 'transparent'
                            : theme.colors.input,
                          borderColor: theme.colors.border,
                          color: completed
                            ? theme.colors.success
                            : theme.colors.text,
                        },
                      ]}
                    />

                    <View style={styles.actionColumn}>
                      {completed ? (
                        <Ionicons
                          name="checkmark"
                          size={20}
                          color={theme.colors.success}
                        />
                      ) : (
                        <Pressable
                          onPress={() =>
                            handleCompleteSet(exercise, set)
                          }
                          disabled={isSaving}
                          hitSlop={8}
                          style={[
                            styles.checkButton,
                            { backgroundColor: theme.colors.accent },
                          ]}
                        >
                          {isSaving ? (
                            <Ionicons
                              name="ellipsis-horizontal"
                              size={16}
                              color={theme.colors.onAccent}
                            />
                          ) : (
                            <Ionicons
                              name="checkmark"
                              size={18}
                              color={theme.colors.onAccent}
                            />
                          )}
                        </Pressable>
                      )}
                    </View>

                    {!completed && set.set_number > 1 ? (
                      <Pressable
                        onPress={() => copyPreviousSet(exercise, set)}
                        hitSlop={6}
                        style={styles.copyButton}
                      >
                        <Ionicons
                          name="copy-outline"
                          size={13}
                          color={theme.colors.textMuted}
                        />
                      </Pressable>
                    ) : null}
                  </View>
                )
              })}

              <View style={styles.exerciseFooter}>
                <AppText variant="caption" tone="muted">
                  Отдых {exercise.rest_seconds} сек
                </AppText>

                <Pressable
                  onPress={() =>
                    handleSaveDraft(
                      exercise.sets.find(
                        (set) => !isSetCompleted(set),
                      ) ?? exercise.sets[0],
                    )
                  }
                  hitSlop={6}
                >
                  <AppText variant="caption" tone="secondary">
                    Сохранить черновик
                  </AppText>
                </Pressable>
              </View>
            </Card>
          )
        })}
      </View>

      <Button
        label="Завершить тренировку"
        icon="flag-outline"
        size="lg"
        fullWidth
        loading={isFinishing}
        onPress={handleFinish}
      />

      <AppText
        variant="caption"
        tone="muted"
        align="center"
        style={styles.footerText}
      >
        Все выполненные подходы сохраняются в Coach.
      </AppText>
    </Screen>
  )
}

const useStyles = makeStyles((theme) => ({
  flex: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    marginBottom: theme.spacing.sm,
  },
  autosave: {
    marginBottom: theme.spacing.md,
  },
  timerCard: {
    gap: theme.spacing.md,
    marginBottom: theme.spacing.lg,
    backgroundColor: theme.colors.surface,
  },
  timerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  timerValue: {
    fontSize: 42,
    fontWeight: '800',
    letterSpacing: -1,
    color: theme.colors.text,
    fontVariant: ['tabular-nums'],
  },
  timerIcon: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.accentSoft,
  },
  progressHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  restCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: theme.spacing.lg,
  },
  restInfo: {
    gap: 2,
  },
  restValue: {
    fontSize: 30,
    fontWeight: '800',
    color: theme.colors.accent,
    fontVariant: ['tabular-nums'],
  },
  errorCard: {
    marginBottom: theme.spacing.md,
    borderColor: theme.colors.danger,
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  section: {
    gap: theme.spacing.md,
    marginBottom: theme.spacing.xl,
  },
  exerciseCard: {
    gap: theme.spacing.md,
  },
  exerciseHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  exerciseNumber: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  setsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    paddingHorizontal: theme.spacing.xs,
  },
  setNumberColumn: {
    width: 22,
    textAlign: 'center',
  },
  inputColumn: {
    flex: 1,
    textAlign: 'center',
  },
  actionColumn: {
    width: 32,
    alignItems: 'center',
  },
  setRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    paddingVertical: 3,
    paddingHorizontal: theme.spacing.xs,
  },
  setInput: {
    flex: 1,
    height: 44,
    borderWidth: 1,
    borderRadius: theme.radii.sm,
    textAlign: 'center',
    fontSize: 15,
    fontWeight: '700',
    paddingHorizontal: 4,
  },
  checkButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copyButton: {
    position: 'absolute',
    right: -2,
    top: -12,
    padding: 4,
  },
  exerciseFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.colors.border,
    paddingTop: theme.spacing.sm,
  },
  footerText: {
    marginTop: theme.spacing.md,
  },
}))
