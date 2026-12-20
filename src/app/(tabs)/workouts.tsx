// Экран тренировок: программы, дни, упражнения и запуск занятия.

import { Ionicons } from '@expo/vector-icons'
import {
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { router } from 'expo-router'
import { useState } from 'react'
import {
  Pressable,
  RefreshControl,
  StyleSheet,
  View,
} from 'react-native'

import {
  AppText,
  Badge,
  Button,
  Card,
  Divider,
  EmptyState,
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
import { confirmAction, showMessage } from '@/lib/dialogs'
import { pluralize } from '@/lib/format'
import {
  estimateTemplateMinutes,
  filterTemplatesByLevel,
  formatTemplateDuration,
  formatTemplateExercisePlan,
  formatTemplateLevel,
  formatTemplateSummary,
  TEMPLATE_LEVEL_FILTERS,
  type TemplateLevelFilter,
} from '@/lib/program-templates'
import { queryKeys } from '@/lib/query-keys'
import {
  getActiveWorkoutSession,
  startWorkoutSession,
} from '@/services/sessions'
import {
  applyProgramTemplate,
  createWorkoutDay,
  createWorkoutExercise,
  createWorkoutProgram,
  deleteWorkoutDay,
  deleteWorkoutExercise,
  deleteWorkoutProgram,
  getProgramTemplates,
  getWorkoutDays,
  getWorkoutExercises,
  getWorkoutPrograms,
  updateWorkoutDay,
  updateWorkoutExercise,
  updateWorkoutProgram,
  type ExercisePayload,
  type MuscleGroup,
  type ProgramTemplate,
  type WorkoutDay,
  type WorkoutExercise,
  type WorkoutProgram,
} from '@/services/workouts'
import { makeStyles, useTheme } from '@/theme'

const MUSCLE_GROUPS: { value: MuscleGroup; label: string }[] = [
  { value: 'chest', label: 'Грудь' },
  { value: 'back', label: 'Спина' },
  { value: 'shoulders', label: 'Плечи' },
  { value: 'biceps', label: 'Бицепс' },
  { value: 'triceps', label: 'Трицепс' },
  { value: 'legs', label: 'Ноги' },
  { value: 'other', label: 'Другое' },
]

const MUSCLE_LABELS: Record<string, string> = MUSCLE_GROUPS.reduce(
  (acc, item) => ({ ...acc, [item.value]: item.label }),
  {},
)

function parseOptionalNumber(value: string): number | null {
  if (!value.trim()) {
    return null
  }

  const parsed = Number(value.trim().replace(',', '.'))

  if (!Number.isFinite(parsed)) {
    throw new Error('Проверь числовые значения.')
  }

  return parsed
}

function formatRest(seconds: number): string {
  if (seconds >= 60 && seconds % 60 === 0) {
    return `${seconds / 60} мин`
  }

  return `${seconds} сек`
}

export default function WorkoutsScreen() {
  const theme = useTheme()
  const styles = useStyles()
  const queryClient = useQueryClient()

  const [selectedProgramId, setSelectedProgramId] = useState<number | null>(
    null,
  )
  const [selectedDayId, setSelectedDayId] = useState<number | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  // Формы.
  const [programSheet, setProgramSheet] = useState(false)
  const [editingProgram, setEditingProgram] =
    useState<WorkoutProgram | null>(null)
  const [programName, setProgramName] = useState('')
  const [programDescription, setProgramDescription] = useState('')

  const [daySheet, setDaySheet] = useState(false)
  const [editingDay, setEditingDay] = useState<WorkoutDay | null>(null)
  const [dayName, setDayName] = useState('')

  const [exerciseSheet, setExerciseSheet] = useState(false)
  const [editingExercise, setEditingExercise] =
    useState<WorkoutExercise | null>(null)
  const [exerciseName, setExerciseName] = useState('')
  const [exerciseMuscle, setExerciseMuscle] =
    useState<MuscleGroup>('chest')
  const [exerciseSets, setExerciseSets] = useState('3')
  const [exerciseReps, setExerciseReps] = useState('8-12')
  const [exerciseWeight, setExerciseWeight] = useState('')
  const [exerciseRest, setExerciseRest] = useState('120')

  // Шаблоны программ.
  const [templateSheet, setTemplateSheet] = useState(false)
  const [templateLevel, setTemplateLevel] =
    useState<TemplateLevelFilter>('all')
  const [selectedTemplate, setSelectedTemplate] =
    useState<ProgramTemplate | null>(null)
  const [templateName, setTemplateName] = useState('')
  const [templateError, setTemplateError] = useState('')

  const [formError, setFormError] = useState('')

  const programsQuery = useQuery({
    queryKey: queryKeys.programs.list,
    queryFn: getWorkoutPrograms,
  })

  const templatesQuery = useQuery({
    queryKey: queryKeys.programTemplates.list,
    queryFn: getProgramTemplates,
  })

  const activeQuery = useQuery({
    queryKey: queryKeys.sessions.active,
    queryFn: getActiveWorkoutSession,
  })

  const daysQuery = useQuery({
    queryKey: queryKeys.programs.days(selectedProgramId ?? 0),
    queryFn: () => getWorkoutDays(selectedProgramId as number),
    enabled: selectedProgramId !== null,
  })

  const exercisesQuery = useQuery({
    queryKey: queryKeys.programs.exercises(selectedDayId ?? 0),
    queryFn: () => getWorkoutExercises(selectedDayId as number),
    enabled: selectedDayId !== null,
  })

  const programs = programsQuery.data ?? []
  const templates = templatesQuery.data ?? []
  const visibleTemplates = filterTemplatesByLevel(templates, templateLevel)
  const days = daysQuery.data ?? []
  const exercises = exercisesQuery.data ?? []

  const selectedProgram =
    programs.find((program) => program.id === selectedProgramId) ?? null
  const selectedDay =
    days.find((day) => day.id === selectedDayId) ?? null
  const activeSession = activeQuery.data ?? null

  const level = selectedDay
    ? 'exercises'
    : selectedProgram
      ? 'days'
      : 'programs'

  const title = selectedDay
    ? selectedDay.name
    : selectedProgram
      ? selectedProgram.name
      : 'Тренировки'

  const subtitle = selectedDay
    ? 'Упражнения и план выполнения'
    : selectedProgram
      ? 'Выбери тренировочный день'
      : 'Твои программы и тренировочный процесс'

  const saveProgramMutation = useMutation({
    mutationFn: async () => {
      const name = programName.trim()

      if (!name) {
        throw new Error('Введи название программы.')
      }

      const payload = {
        name,
        description: programDescription.trim() || null,
      }

      return editingProgram
        ? updateWorkoutProgram(editingProgram.id, payload)
        : createWorkoutProgram(payload)
    },
    onSuccess: async () => {
      setProgramSheet(false)
      await queryClient.invalidateQueries({
        queryKey: queryKeys.programs.list,
      })
    },
    onError: (error) => {
      setFormError(
        error instanceof Error
          ? error.message
          : 'Не удалось сохранить программу.',
      )
    },
  })

  const applyTemplateMutation = useMutation({
    mutationFn: async () => {
      if (!selectedTemplate) {
        throw new Error('Сначала выбери шаблон.')
      }

      const name = templateName.trim()

      if (!name) {
        throw new Error('Введи название программы.')
      }

      return applyProgramTemplate(selectedTemplate.id, { name })
    },
    onSuccess: async (created) => {
      setTemplateSheet(false)
      setSelectedTemplate(null)
      setSelectedDayId(null)

      // Сразу показываем новую программу в списке, не дожидаясь refetch.
      queryClient.setQueryData<WorkoutProgram[]>(
        queryKeys.programs.list,
        (current) => [
          {
            id: created.id,
            name: created.name,
            description: created.description,
            created_at: created.created_at,
          },
          ...(current ?? []).filter((program) => program.id !== created.id),
        ],
      )
      setSelectedProgramId(created.id)

      await queryClient.invalidateQueries({
        queryKey: queryKeys.programs.list,
      })
    },
    onError: (error) => {
      setTemplateError(
        error instanceof Error
          ? error.message
          : 'Не удалось добавить шаблон.',
      )
    },
  })

  const deleteProgramMutation = useMutation({
    mutationFn: (programId: number) => deleteWorkoutProgram(programId),
    onSuccess: async (_result, programId) => {
      if (selectedProgramId === programId) {
        setSelectedProgramId(null)
        setSelectedDayId(null)
      }

      await queryClient.invalidateQueries({
        queryKey: queryKeys.programs.list,
      })
      await queryClient.invalidateQueries({
        queryKey: queryKeys.calendar.all,
      })
    },
    onError: (error) => {
      showMessage(
        'Не удалось удалить программу',
        error instanceof Error ? error.message : 'Попробуй ещё раз.',
      )
    },
  })

  const saveDayMutation = useMutation({
    mutationFn: async () => {
      const name = dayName.trim()

      if (!name) {
        throw new Error('Введи название тренировочного дня.')
      }

      if (!selectedProgramId) {
        throw new Error('Сначала выбери программу.')
      }

      return editingDay
        ? updateWorkoutDay(editingDay.id, { name })
        : createWorkoutDay(selectedProgramId, {
            name,
            day_order: days.length + 1,
          })
    },
    onSuccess: async (day) => {
      setDaySheet(false)
      await queryClient.invalidateQueries({
        queryKey: queryKeys.programs.days(selectedProgramId ?? 0),
      })

      if (editingDay && selectedDayId === editingDay.id) {
        setSelectedDayId(day.id)
      }
    },
    onError: (error) => {
      setFormError(
        error instanceof Error
          ? error.message
          : 'Не удалось сохранить день.',
      )
    },
  })

  const deleteDayMutation = useMutation({
    mutationFn: (dayId: number) => deleteWorkoutDay(dayId),
    onSuccess: async (_result, dayId) => {
      if (selectedDayId === dayId) {
        setSelectedDayId(null)
      }

      await queryClient.invalidateQueries({
        queryKey: queryKeys.programs.days(selectedProgramId ?? 0),
      })
      await queryClient.invalidateQueries({
        queryKey: queryKeys.calendar.all,
      })
    },
    onError: (error) => {
      showMessage(
        'Не удалось удалить день',
        error instanceof Error ? error.message : 'Попробуй ещё раз.',
      )
    },
  })

  const saveExerciseMutation = useMutation({
    mutationFn: async () => {
      const name = exerciseName.trim()
      const reps = exerciseReps.trim()
      const sets = Number(exerciseSets)
      const rest = Number(exerciseRest)
      const weight = parseOptionalNumber(exerciseWeight)

      if (!name) {
        throw new Error('Введи название упражнения.')
      }

      if (!Number.isInteger(sets) || sets < 1 || sets > 20) {
        throw new Error('Подходов должно быть от 1 до 20.')
      }

      if (!reps) {
        throw new Error('Укажи количество повторений.')
      }

      if (!Number.isInteger(rest) || rest < 0 || rest > 600) {
        throw new Error('Отдых должен быть от 0 до 600 секунд.')
      }

      if (weight !== null && weight < 0) {
        throw new Error('Вес не может быть отрицательным.')
      }

      if (!selectedDayId) {
        throw new Error('Сначала выбери тренировочный день.')
      }

      const payload: ExercisePayload = {
        name,
        muscle_group: exerciseMuscle,
        sets,
        reps,
        weight,
        rest_seconds: rest,
      }

      return editingExercise
        ? updateWorkoutExercise(editingExercise.id, payload)
        : createWorkoutExercise(selectedDayId, payload)
    },
    onSuccess: async () => {
      setExerciseSheet(false)
      await queryClient.invalidateQueries({
        queryKey: queryKeys.programs.exercises(selectedDayId ?? 0),
      })
    },
    onError: (error) => {
      setFormError(
        error instanceof Error
          ? error.message
          : 'Не удалось сохранить упражнение.',
      )
    },
  })

  const deleteExerciseMutation = useMutation({
    mutationFn: (exerciseId: number) => deleteWorkoutExercise(exerciseId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.programs.exercises(selectedDayId ?? 0),
      })
    },
    onError: (error) => {
      showMessage(
        'Не удалось удалить упражнение',
        error instanceof Error ? error.message : 'Попробуй ещё раз.',
      )
    },
  })

  const startMutation = useMutation({
    mutationFn: () => {
      if (!selectedProgramId || !selectedDayId) {
        throw new Error('Выбери программу и день.')
      }

      return startWorkoutSession(selectedProgramId, selectedDayId)
    },
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.sessions.active })
      router.push({
        pathname: '/active-workout',
        params: { sessionId: String(result.session_id) },
      })
    },
    onError: (error) => {
      showMessage(
        'Не удалось начать тренировку',
        error instanceof Error ? error.message : 'Попробуй ещё раз.',
      )
      queryClient.invalidateQueries({ queryKey: queryKeys.sessions.active })
    },
  })

  function openProgramForm(program?: WorkoutProgram) {
    setEditingProgram(program ?? null)
    setProgramName(program?.name ?? '')
    setProgramDescription(program?.description ?? '')
    setFormError('')
    setProgramSheet(true)
  }

  function openDayForm(day?: WorkoutDay) {
    setEditingDay(day ?? null)
    setDayName(day?.name ?? '')
    setFormError('')
    setDaySheet(true)
  }

  function openExerciseForm(exercise?: WorkoutExercise) {
    setEditingExercise(exercise ?? null)
    setExerciseName(exercise?.name ?? '')
    setExerciseMuscle(exercise?.muscle_group ?? 'chest')
    setExerciseSets(String(exercise?.sets ?? 3))
    setExerciseReps(exercise?.reps ?? '8-12')
    setExerciseWeight(
      exercise?.weight != null ? String(exercise.weight) : '',
    )
    setExerciseRest(String(exercise?.rest_seconds ?? 120))
    setFormError('')
    setExerciseSheet(true)
  }

  function openTemplate(template: ProgramTemplate) {
    setSelectedTemplate(template)
    setTemplateName(template.title)
    setTemplateError('')
    setTemplateSheet(true)
  }

  function confirmDeleteProgram(program: WorkoutProgram) {
    confirmAction({
      title: 'Удалить программу?',
      message: `«${program.name}» и её тренировочные дни будут удалены.`,
      onConfirm: () => deleteProgramMutation.mutate(program.id),
    })
  }

  function confirmDeleteDay(day: WorkoutDay) {
    confirmAction({
      title: 'Удалить тренировочный день?',
      message: `«${day.name}» и все упражнения внутри будут удалены.`,
      onConfirm: () => deleteDayMutation.mutate(day.id),
    })
  }

  function confirmDeleteExercise(exercise: WorkoutExercise) {
    confirmAction({
      title: 'Удалить упражнение?',
      message: `«${exercise.name}» больше не будет в этом дне. История тренировок сохранится.`,
      onConfirm: () => deleteExerciseMutation.mutate(exercise.id),
    })
  }

  function goBack() {
    if (selectedDayId !== null) {
      setSelectedDayId(null)
      return
    }

    if (selectedProgramId !== null) {
      setSelectedProgramId(null)
      setSelectedDayId(null)
    }
  }

  async function handleRefresh() {
    setRefreshing(true)

    try {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.programs.list,
      })
      await queryClient.invalidateQueries({
        queryKey: queryKeys.programTemplates.list,
      })
      await queryClient.invalidateQueries({
        queryKey: queryKeys.sessions.active,
      })
    } finally {
      setRefreshing(false)
    }
  }

  const currentQuery = selectedDayId
    ? exercisesQuery
    : selectedProgramId
      ? daysQuery
      : programsQuery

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
            COACH • TRAINING
          </AppText>
          <AppText variant="display">{title}</AppText>
          <AppText variant="caption" tone="muted">
            {subtitle}
          </AppText>
        </View>

        {level === 'programs' ? (
          <IconButton
            icon="add"
            variant="soft"
            onPress={() => openProgramForm()}
            accessibilityLabel="Создать программу"
          />
        ) : (
          <IconButton
            icon="arrow-back"
            variant="soft"
            onPress={goBack}
            accessibilityLabel="Назад"
          />
        )}
      </View>

      {level === 'programs' && activeSession ? (
        <Card variant="accent" style={styles.activeCard}>
          <View style={styles.activeTop}>
            <Badge label="Тренировка в процессе" tone="warning" />
            <Ionicons
              name="pulse"
              size={18}
              color={theme.colors.warning}
            />
          </View>

          <View>
            <AppText variant="heading">
              {activeSession.day_name ?? 'Тренировка'}
            </AppText>
            <AppText variant="caption" tone="secondary">
              {activeSession.program_name ?? 'Твоя программа'}
            </AppText>
          </View>

          <Button
            label="Продолжить тренировку"
            icon="play"
            fullWidth
            onPress={() =>
              router.push({
                pathname: '/active-workout',
                params: { sessionId: String(activeSession.id) },
              })
            }
          />
        </Card>
      ) : null}

      {level === 'programs' ? (
        <>
        <View style={styles.section}>
          <SectionHeader
            title="Мои программы"
            subtitle={`${programs.length} ${
              programs.length === 1 ? 'программа' : 'программ'
            }`}
            actionLabel="Создать"
            onActionPress={() => openProgramForm()}
          />

          {programsQuery.isPending ? (
            <Card>
              <LoadingState compact title="Загружаем программы…" />
            </Card>
          ) : programsQuery.isError ? (
            <Card>
              <ErrorState
                compact
                title="Программы недоступны"
                description={programsQuery.error?.message}
                onRetry={() => programsQuery.refetch()}
              />
            </Card>
          ) : programs.length === 0 ? (
            <Card>
              <EmptyState
                icon="layers-outline"
                title="Пока нет программ"
                description="Создай первую программу и добавь тренировочные дни."
                actionLabel="Создать программу"
                onAction={() => openProgramForm()}
              />
            </Card>
          ) : (
            <Card padding="sm">
              {programs.map((program, index) => (
                <View key={program.id}>
                  {index > 0 ? <Divider /> : null}

                  <ListRow
                    icon="layers-outline"
                    title={program.name}
                    subtitle={
                      program.description || 'Тренировочная программа'
                    }
                    onPress={() => {
                      setSelectedProgramId(program.id)
                      setSelectedDayId(null)
                    }}
                    right={
                      <View style={styles.rowActions}>
                        <IconButton
                          icon="create-outline"
                          size="sm"
                          variant="ghost"
                          onPress={() => openProgramForm(program)}
                          accessibilityLabel="Изменить программу"
                        />
                        <IconButton
                          icon="trash-outline"
                          size="sm"
                          variant="ghost"
                          onPress={() => confirmDeleteProgram(program)}
                          accessibilityLabel="Удалить программу"
                        />
                      </View>
                    }
                  />
                </View>
              ))}
            </Card>
          )}
        </View>

        <View style={styles.section}>
          <SectionHeader
            title="Шаблоны программ"
            subtitle={
              templates.length > 0
                ? `${templates.length} ${pluralize(templates.length, [
                    'готовый план',
                    'готовых плана',
                    'готовых планов',
                  ])} — выбери и настрой под себя`
                : 'Готовый план — добавь и настрой под себя'
            }
          />

          {templatesQuery.isPending ? (
            <Card>
              <LoadingState compact title="Загружаем шаблоны…" />
            </Card>
          ) : templatesQuery.isError ? (
            <Card>
              <ErrorState
                compact
                title="Шаблоны недоступны"
                description={templatesQuery.error?.message}
                onRetry={() => templatesQuery.refetch()}
              />
            </Card>
          ) : (
            <>
              <View style={styles.templateFilter}>
                <SegmentedControl
                  options={TEMPLATE_LEVEL_FILTERS}
                  value={templateLevel}
                  onChange={setTemplateLevel}
                  scrollable
                />
              </View>

              {visibleTemplates.length === 0 ? (
                <Card>
                  <EmptyState
                    icon="albums-outline"
                    title="Нет шаблонов этого уровня"
                    description="Выбери другой уровень — или создай программу вручную."
                  />
                </Card>
              ) : (
                <Card padding="sm">
                  {visibleTemplates.map((template, index) => (
                    <View key={template.id}>
                      {index > 0 ? <Divider /> : null}

                      <ListRow
                        icon="albums-outline"
                        title={template.title}
                        subtitle={`${formatTemplateLevel(template.level)} · ${formatTemplateSummary(template)}`}
                        onPress={() => openTemplate(template)}
                        right={
                          <Badge
                            label={`≈ ${estimateTemplateMinutes(template)} мин`}
                            tone="neutral"
                          />
                        }
                      />
                    </View>
                  ))}
                </Card>
              )}

              <AppText variant="caption" tone="muted">
                Шаблон создаст отдельную программу: дни, упражнения и отдых
                можно менять под себя.
              </AppText>
            </>
          )}
        </View>
        </>
      ) : null}

      {level === 'days' && selectedProgram ? (
        <>
          <Card variant="outline" style={styles.infoCard}>
            <AppText variant="bodyStrong">
              {selectedProgram.name}
            </AppText>
            <AppText variant="caption" tone="muted">
              {selectedProgram.description ||
                'Тренировочная программа Coach'}
            </AppText>
          </Card>

          <View style={styles.section}>
            <SectionHeader
              title="Тренировочные дни"
              subtitle={`${days.length} в программе`}
              actionLabel="Добавить"
              onActionPress={() => openDayForm()}
            />

            {daysQuery.isPending ? (
              <Card>
                <LoadingState compact title="Загружаем дни…" />
              </Card>
            ) : daysQuery.isError ? (
              <Card>
                <ErrorState
                  compact
                  title="Дни недоступны"
                  description={daysQuery.error?.message}
                  onRetry={() => daysQuery.refetch()}
                />
              </Card>
            ) : days.length === 0 ? (
              <Card>
                <EmptyState
                  icon="calendar-outline"
                  title="Пока нет дней"
                  description="Добавь первый тренировочный день в программу."
                  actionLabel="Добавить день"
                  onAction={() => openDayForm()}
                />
              </Card>
            ) : (
              <Card padding="sm">
                {days.map((day, index) => (
                  <View key={day.id}>
                    {index > 0 ? <Divider /> : null}

                    <ListRow
                      icon="calendar-outline"
                      title={day.name}
                      subtitle={`День ${day.day_order}`}
                      onPress={() => setSelectedDayId(day.id)}
                      right={
                        <View style={styles.rowActions}>
                          <IconButton
                            icon="create-outline"
                            size="sm"
                            variant="ghost"
                            onPress={() => openDayForm(day)}
                            accessibilityLabel="Изменить день"
                          />
                          <IconButton
                            icon="trash-outline"
                            size="sm"
                            variant="ghost"
                            onPress={() => confirmDeleteDay(day)}
                            accessibilityLabel="Удалить день"
                          />
                        </View>
                      }
                    />
                  </View>
                ))}
              </Card>
            )}
          </View>
        </>
      ) : null}

      {level === 'exercises' && selectedDay ? (
        <>
          <Card variant="outline" style={styles.infoCard}>
            <AppText variant="bodyStrong">{selectedDay.name}</AppText>
            <AppText variant="caption" tone="muted">
              Упражнения и план выполнения
            </AppText>
          </Card>

          <View style={styles.section}>
            <SectionHeader
              title="Упражнения"
              subtitle={`${exercises.length} в дне`}
              actionLabel="Добавить"
              onActionPress={() => openExerciseForm()}
            />

            {exercisesQuery.isPending ? (
              <Card>
                <LoadingState compact title="Загружаем упражнения…" />
              </Card>
            ) : exercisesQuery.isError ? (
              <Card>
                <ErrorState
                  compact
                  title="Упражнения недоступны"
                  description={exercisesQuery.error?.message}
                  onRetry={() => exercisesQuery.refetch()}
                />
              </Card>
            ) : exercises.length === 0 ? (
              <Card>
                <EmptyState
                  icon="barbell-outline"
                  title="Упражнений пока нет"
                  description="Добавь упражнения, чтобы начать тренировку."
                  actionLabel="Добавить упражнение"
                  onAction={() => openExerciseForm()}
                />
              </Card>
            ) : (
              <>
                {exercises.map((exercise, index) => (
                  <Card key={exercise.id} style={styles.exerciseCard}>
                    <View style={styles.exerciseHeader}>
                      <View
                        style={[
                          styles.exerciseNumber,
                          { backgroundColor: theme.colors.accentSoft },
                        ]}
                      >
                        <AppText variant="bodyStrong" tone="accent">
                          {index + 1}
                        </AppText>
                      </View>

                      <View style={styles.flex}>
                        <AppText variant="bodyStrong">
                          {exercise.name}
                        </AppText>
                        <AppText variant="caption" tone="muted">
                          {MUSCLE_LABELS[exercise.muscle_group] ??
                            'Упражнение'}
                        </AppText>
                      </View>

                      <View style={styles.rowActions}>
                        <IconButton
                          icon="create-outline"
                          size="sm"
                          variant="ghost"
                          onPress={() => openExerciseForm(exercise)}
                          accessibilityLabel="Изменить упражнение"
                        />
                        <IconButton
                          icon="trash-outline"
                          size="sm"
                          variant="ghost"
                          onPress={() => confirmDeleteExercise(exercise)}
                          accessibilityLabel="Удалить упражнение"
                        />
                      </View>
                    </View>

                    <Divider />

                    <View style={styles.parameters}>
                      {[
                        {
                          label: 'ПОДХОДЫ',
                          value: String(exercise.sets),
                        },
                        { label: 'ПОВТОРЫ', value: exercise.reps },
                        {
                          label: 'ВЕС',
                          value:
                            exercise.weight != null
                              ? `${exercise.weight} кг`
                              : '—',
                        },
                        {
                          label: 'ОТДЫХ',
                          value: formatRest(exercise.rest_seconds),
                        },
                      ].map((item) => (
                        <View key={item.label} style={styles.parameter}>
                          <AppText variant="overline" tone="muted">
                            {item.label}
                          </AppText>
                          <AppText variant="bodyStrong">
                            {item.value}
                          </AppText>
                        </View>
                      ))}
                    </View>
                  </Card>
                ))}

                <Card variant="accent" style={styles.startCard}>
                  <View style={styles.startTop}>
                    <View
                      style={[
                        styles.startIcon,
                        { backgroundColor: theme.colors.accentSoft },
                      ]}
                    >
                      <Ionicons
                        name="flash-outline"
                        size={20}
                        color={theme.colors.accent}
                      />
                    </View>

                    <View style={styles.flex}>
                      <AppText variant="heading">Готов к работе?</AppText>
                      <AppText variant="caption" tone="secondary">
                        Записывай подходы и следи за отдыхом.
                      </AppText>
                    </View>
                  </View>

                  <Button
                    label="Начать тренировку"
                    icon="play"
                    size="lg"
                    fullWidth
                    loading={startMutation.isPending}
                    onPress={() => startMutation.mutate()}
                  />
                </Card>
              </>
            )}
          </View>
        </>
      ) : null}

      {currentQuery.isFetching && !currentQuery.isPending ? (
        <AppText variant="caption" tone="muted" align="center">
          Обновляем данные…
        </AppText>
      ) : null}

      <View style={styles.footer}>
        <AppText variant="overline" tone="accent">
          COACH
        </AppText>
        <AppText variant="caption" tone="muted">
          BUILD YOUR BEST SELF
        </AppText>
      </View>

      {/* Программа */}
      <Sheet
        visible={programSheet}
        onClose={() => setProgramSheet(false)}
        title={editingProgram ? 'Изменить программу' : 'Новая программа'}
        subtitle="Название и короткое описание"
        footer={
          <Button
            label="Сохранить"
            fullWidth
            loading={saveProgramMutation.isPending}
            onPress={() => {
              setFormError('')
              saveProgramMutation.mutate()
            }}
          />
        }
      >
        <TextField
          label="Название"
          value={programName}
          onChangeText={setProgramName}
          placeholder="Например: Upper / Lower"
          maxLength={80}
        />

        <TextField
          label="Описание"
          value={programDescription}
          onChangeText={setProgramDescription}
          placeholder="Кратко о программе"
          multiline
          maxLength={300}
        />

        {formError ? (
          <AppText variant="caption" tone="danger">
            {formError}
          </AppText>
        ) : null}
      </Sheet>

      {/* День */}
      <Sheet
        visible={daySheet}
        onClose={() => setDaySheet(false)}
        title={editingDay ? 'Изменить день' : 'Новый день'}
        subtitle={selectedProgram?.name}
        footer={
          <Button
            label="Сохранить"
            fullWidth
            loading={saveDayMutation.isPending}
            onPress={() => {
              setFormError('')
              saveDayMutation.mutate()
            }}
          />
        }
      >
        <TextField
          label="Название дня"
          value={dayName}
          onChangeText={setDayName}
          placeholder="Например: Грудь и трицепс"
          maxLength={80}
        />

        {formError ? (
          <AppText variant="caption" tone="danger">
            {formError}
          </AppText>
        ) : null}
      </Sheet>

      {/* Упражнение */}
      <Sheet
        visible={exerciseSheet}
        onClose={() => setExerciseSheet(false)}
        title={
          editingExercise ? 'Изменить упражнение' : 'Новое упражнение'
        }
        subtitle={selectedDay?.name}
        footer={
          <Button
            label="Сохранить"
            fullWidth
            loading={saveExerciseMutation.isPending}
            onPress={() => {
              setFormError('')
              saveExerciseMutation.mutate()
            }}
          />
        }
      >
        <TextField
          label="Название"
          value={exerciseName}
          onChangeText={setExerciseName}
          placeholder="Например: Жим лёжа"
          maxLength={100}
        />

        <View style={styles.fieldBlock}>
          <AppText variant="overline" tone="secondary">
            ГРУППА МЫШЦ
          </AppText>

          <View style={styles.chips}>
            {MUSCLE_GROUPS.map((option) => {
              const selected = exerciseMuscle === option.value

              return (
                <Pressable
                  key={option.value}
                  onPress={() => setExerciseMuscle(option.value)}
                  style={[
                    styles.chip,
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

        <View style={styles.formGrid}>
          <View style={styles.flex}>
            <TextField
              label="Подходы"
              value={exerciseSets}
              onChangeText={setExerciseSets}
              keyboardType="number-pad"
              placeholder="3"
              maxLength={2}
            />
          </View>

          <View style={styles.flex}>
            <TextField
              label="Повторения"
              value={exerciseReps}
              onChangeText={setExerciseReps}
              placeholder="8-12"
              maxLength={12}
            />
          </View>
        </View>

        <View style={styles.formGrid}>
          <View style={styles.flex}>
            <TextField
              label="Вес, кг"
              value={exerciseWeight}
              onChangeText={setExerciseWeight}
              keyboardType="decimal-pad"
              placeholder="Необязательно"
              maxLength={7}
            />
          </View>

          <View style={styles.flex}>
            <TextField
              label="Отдых, сек"
              value={exerciseRest}
              onChangeText={setExerciseRest}
              keyboardType="number-pad"
              placeholder="120"
              maxLength={3}
            />
          </View>
        </View>

        {formError ? (
          <AppText variant="caption" tone="danger">
            {formError}
          </AppText>
        ) : null}
      </Sheet>

      {/* Превью шаблона программы */}
      <Sheet
        visible={templateSheet}
        onClose={() => setTemplateSheet(false)}
        title={selectedTemplate?.title}
        subtitle={
          selectedTemplate
            ? `${formatTemplateLevel(selectedTemplate.level)} · ${formatTemplateDuration(selectedTemplate)}`
            : undefined
        }
        footer={
          <Button
            label="Добавить в мои программы"
            fullWidth
            loading={applyTemplateMutation.isPending}
            onPress={() => {
              setTemplateError('')
              applyTemplateMutation.mutate()
            }}
          />
        }
      >
        {selectedTemplate ? (
          <>
            <AppText variant="body" tone="secondary">
              {selectedTemplate.description}
            </AppText>

            <TextField
              label="Название программы"
              value={templateName}
              onChangeText={setTemplateName}
              placeholder="Например: Моя программа"
              maxLength={100}
            />

            <View style={styles.templateDays}>
              {selectedTemplate.days.map((day, dayIndex) => (
                <Card
                  key={`${day.name}-${dayIndex}`}
                  variant="outline"
                  style={styles.templateDayCard}
                >
                  <View style={styles.templateDayHeader}>
                    <AppText variant="bodyStrong">{day.name}</AppText>
                    <Badge
                      label={`${day.exercises.length} ${pluralize(
                        day.exercises.length,
                        ['упражнение', 'упражнения', 'упражнений'],
                      )}`}
                      tone="neutral"
                    />
                  </View>

                  {day.exercises.map((exercise, exerciseIndex) => (
                    <View
                      key={`${exercise.name}-${exerciseIndex}`}
                      style={[
                        styles.templateExercise,
                        {
                          borderTopColor: theme.colors.border,
                        },
                      ]}
                    >
                      <AppText variant="body">{exercise.name}</AppText>
                      <AppText variant="caption" tone="muted">
                        {formatTemplateExercisePlan(
                          exercise.sets,
                          exercise.reps,
                          exercise.rest_seconds,
                        )}
                      </AppText>
                    </View>
                  ))}
                </Card>
              ))}
            </View>

            {templateError ? (
              <AppText variant="caption" tone="danger">
                {templateError}
              </AppText>
            ) : null}
          </>
        ) : null}
      </Sheet>
    </Screen>
  )
}

const useStyles = makeStyles((theme) => ({
  flex: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: theme.spacing.md,
    marginBottom: theme.spacing.xl,
  },
  section: {
    gap: theme.spacing.md,
    marginBottom: theme.spacing.xl,
  },
  rowActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  activeCard: {
    gap: theme.spacing.md,
    marginBottom: theme.spacing.xl,
  },
  activeTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  infoCard: {
    gap: 4,
    marginBottom: theme.spacing.lg,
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
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  parameters: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.md,
  },
  parameter: {
    minWidth: 64,
    gap: 2,
  },
  startCard: {
    gap: theme.spacing.lg,
  },
  startTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  startIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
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
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.sm,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderWidth: 1,
  },
  formGrid: {
    flexDirection: 'row',
    gap: theme.spacing.md,
  },
  templateDays: {
    gap: theme.spacing.md,
  },
  templateFilter: {
    marginBottom: theme.spacing.xs,
  },
  templateDayCard: {
    gap: theme.spacing.sm,
  },
  templateDayHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.sm,
  },
  templateExercise: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: theme.spacing.sm,
    gap: 2,
  },
}))
