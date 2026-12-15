// Календарь тренировок: планирование, перенос и запуск занятий.

import { Ionicons } from '@expo/vector-icons'
import {
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { useMemo, useState } from 'react'
import {
  Pressable,
  RefreshControl,
  ScrollView,
  View,
} from 'react-native'

import {
  AppText,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  IconButton,
  LoadingState,
  Screen,
  Sheet,
  TextField,
} from '@/components/ui'
import {
  addDays,
  getMonthGrid,
  getMonthRange,
  parseApiDate,
  todayApiDate,
  toApiDate,
} from '@/lib/dates'
import {
  formatDate,
  formatWeekdayDate,
  pluralize,
} from '@/lib/format'
import { confirmAction, showMessage } from '@/lib/dialogs'
import { queryKeys } from '@/lib/query-keys'
import {
  createCalendarEvent,
  deleteCalendarEvent,
  getCalendarEvents,
  updateCalendarEvent,
  type CalendarEvent,
} from '@/services/calendar'
import { startWorkoutSession } from '@/services/sessions'
import {
  getWorkoutDays,
  getWorkoutPrograms,
} from '@/services/workouts'
import { makeStyles, useTheme } from '@/theme'

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']

export default function CalendarScreen() {
  const theme = useTheme()
  const styles = useStyles()
  const router = useRouter()
  const queryClient = useQueryClient()

  const today = todayApiDate()
  const now = new Date()

  const [visibleMonth, setVisibleMonth] = useState({
    year: now.getFullYear(),
    month: now.getMonth(),
  })
  const [selectedDate, setSelectedDate] = useState(today)
  const [refreshing, setRefreshing] = useState(false)

  const [sheetVisible, setSheetVisible] = useState(false)
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null)
  const [formProgramId, setFormProgramId] = useState<number | null>(null)
  const [formDayId, setFormDayId] = useState<number | null>(null)
  const [formDate, setFormDate] = useState(today)
  const [formNote, setFormNote] = useState('')

  const monthRange = useMemo(
    () => getMonthRange(visibleMonth.year, visibleMonth.month),
    [visibleMonth],
  )

  const eventsQuery = useQuery({
    queryKey: queryKeys.calendar.range(monthRange.from, monthRange.to),
    queryFn: () => getCalendarEvents(monthRange.from, monthRange.to),
  })

  const programsQuery = useQuery({
    queryKey: queryKeys.programs.list,
    queryFn: getWorkoutPrograms,
  })

  const daysQuery = useQuery({
    queryKey: queryKeys.programs.days(formProgramId ?? 0),
    queryFn: () => getWorkoutDays(formProgramId as number),
    enabled: formProgramId !== null,
  })

  const events = useMemo(
    () => eventsQuery.data ?? [],
    [eventsQuery.data],
  )
  const programs = programsQuery.data ?? []
  const days = daysQuery.data ?? []

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>()

    for (const event of events) {
      const list = map.get(event.scheduled_date) ?? []
      list.push(event)
      map.set(event.scheduled_date, list)
    }

    return map
  }, [events])

  const selectedEvents = eventsByDate.get(selectedDate) ?? []

  const startMutation = useMutation({
    mutationFn: (event: CalendarEvent) =>
      startWorkoutSession(event.program_id, event.day_id),
    onSuccess: (result) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.sessions.active,
      })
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
    },
  })

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!formProgramId || !formDayId) {
        throw new Error('Выбери программу и тренировочный день.')
      }

      if (editingEvent) {
        return updateCalendarEvent(editingEvent.id, {
          program_id: formProgramId,
          day_id: formDayId,
          scheduled_date: formDate,
          note: formNote.trim(),
        })
      }

      return createCalendarEvent({
        program_id: formProgramId,
        day_id: formDayId,
        scheduled_date: formDate,
        note: formNote.trim(),
      })
    },
    onSuccess: async (saved) => {
      setSheetVisible(false)
      setSelectedDate(saved.scheduled_date)

      await queryClient.invalidateQueries({
        queryKey: ['calendar'],
      })
    },
    onError: (error) => {
      showMessage(
        'Не удалось сохранить',
        error instanceof Error ? error.message : 'Попробуй ещё раз.',
      )
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (eventId: number) => deleteCalendarEvent(eventId),
    onSuccess: async () => {
      setSheetVisible(false)
      await queryClient.invalidateQueries({ queryKey: ['calendar'] })
    },
    onError: (error) => {
      showMessage(
        'Не удалось удалить',
        error instanceof Error ? error.message : 'Попробуй ещё раз.',
      )
    },
  })

  const grid = useMemo(
    () => getMonthGrid(visibleMonth.year, visibleMonth.month),
    [visibleMonth],
  )

  function changeMonth(direction: -1 | 1) {
    const next = new Date(
      visibleMonth.year,
      visibleMonth.month + direction,
      1,
    )

    setVisibleMonth({
      year: next.getFullYear(),
      month: next.getMonth(),
    })

    // Если выбранная дата вне нового месяца, выбираем его первое число.
    const selected = parseApiDate(selectedDate)

    if (
      selected.getFullYear() !== next.getFullYear() ||
      selected.getMonth() !== next.getMonth()
    ) {
      setSelectedDate(toApiDate(next))
    }
  }

  function openCreateSheet() {
    const firstProgram = programs[0] ?? null

    setEditingEvent(null)
    setFormProgramId(firstProgram?.id ?? null)
    setFormDayId(null)
    setFormDate(selectedDate)
    setFormNote('')
    setSheetVisible(true)
  }

  function openEditSheet(event: CalendarEvent) {
    setEditingEvent(event)
    setFormProgramId(event.program_id)
    setFormDayId(event.day_id)
    setFormDate(event.scheduled_date)
    setFormNote(event.note)
    setSheetVisible(true)
  }

  function selectProgram(programId: number) {
    setFormProgramId(programId)
    setFormDayId(null)
  }

  function confirmDelete(event: CalendarEvent) {
    confirmAction({
      title: 'Удалить из календаря?',
      message: `${event.day_name ?? 'Тренировка'} · ${formatDate(
        event.scheduled_date,
      )}`,
      onConfirm: () => deleteMutation.mutate(event.id),
    })
  }

  async function handleRefresh() {
    setRefreshing(true)

    try {
      await queryClient.invalidateQueries({ queryKey: ['calendar'] })
    } finally {
      setRefreshing(false)
    }
  }

  const dateOptions = useMemo(() => {
    const options: string[] = []
    let cursor = today

    for (let index = 0; index < 14; index += 1) {
      options.push(cursor)
      cursor = addDays(cursor, 1)
    }

    if (!options.includes(formDate)) {
      options.unshift(formDate)
    }

    return options
  }, [today, formDate])

  return (
    <Screen
      edges={['top', 'bottom']}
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
        <IconButton
          icon="chevron-back"
          onPress={() => router.back()}
          accessibilityLabel="Назад"
        />

        <View style={styles.headerText}>
          <AppText variant="heading">Календарь</AppText>
          <AppText variant="caption" tone="muted">
            Планируй тренировки заранее
          </AppText>
        </View>

        <IconButton
          icon="add"
          variant="soft"
          onPress={openCreateSheet}
          accessibilityLabel="Запланировать тренировку"
        />
      </View>

      <Card style={styles.calendarCard}>
        <View style={styles.monthRow}>
          <Pressable onPress={() => changeMonth(-1)} hitSlop={10}>
            <Ionicons
              name="chevron-back"
              size={20}
              color={theme.colors.text}
            />
          </Pressable>

          <AppText variant="subtitle">
            {new Date(
              visibleMonth.year,
              visibleMonth.month,
              1,
            ).toLocaleDateString('ru-RU', {
              month: 'long',
              year: 'numeric',
            })}
          </AppText>

          <Pressable onPress={() => changeMonth(1)} hitSlop={10}>
            <Ionicons
              name="chevron-forward"
              size={20}
              color={theme.colors.text}
            />
          </Pressable>
        </View>

        <View style={styles.weekHeader}>
          {WEEKDAYS.map((weekday) => (
            <View key={weekday} style={styles.dayCell}>
              <AppText variant="caption" tone="muted">
                {weekday}
              </AppText>
            </View>
          ))}
        </View>

        {grid.map((week, weekIndex) => (
          <View key={weekIndex} style={styles.weekRow}>
            {week.map((day) => {
              const apiDate = toApiDate(day)
              const isCurrentMonth =
                day.getMonth() === visibleMonth.month
              const isToday = apiDate === today
              const isSelected = apiDate === selectedDate
              const dayEvents = eventsByDate.get(apiDate) ?? []
              const hasCompleted = dayEvents.some(
                (event) => event.is_completed === 1,
              )

              return (
                <Pressable
                  key={apiDate}
                  style={styles.dayCell}
                  onPress={() => setSelectedDate(apiDate)}
                >
                  <View
                    style={[
                      styles.dayNumber,
                      isSelected && {
                        backgroundColor: theme.colors.accent,
                      },
                      !isSelected &&
                        isToday && {
                          borderWidth: 1,
                          borderColor: theme.colors.accent,
                        },
                    ]}
                  >
                    <AppText
                      variant="caption"
                      style={{
                        color: isSelected
                          ? theme.colors.onAccent
                          : isCurrentMonth
                            ? theme.colors.text
                            : theme.colors.textMuted,
                        fontWeight: isToday ? '700' : '500',
                      }}
                    >
                      {day.getDate()}
                    </AppText>
                  </View>

                  <View style={styles.dots}>
                    {dayEvents.length > 0 ? (
                      <View
                        style={[
                          styles.dot,
                          {
                            backgroundColor: hasCompleted
                              ? theme.colors.success
                              : theme.colors.accent,
                          },
                        ]}
                      />
                    ) : null}
                  </View>
                </Pressable>
              )
            })}
          </View>
        ))}
      </Card>

      <View style={styles.selectedHeader}>
        <View>
          <AppText variant="subtitle">
            {formatWeekdayDate(selectedDate)}
          </AppText>
          <AppText variant="caption" tone="muted">
            {selectedEvents.length === 0
              ? 'Нет запланированных тренировок'
              : `${selectedEvents.length} ${pluralize(
                  selectedEvents.length,
                  ['тренировка', 'тренировки', 'тренировок'],
                )}`}
          </AppText>
        </View>

        <Button
          label="Запланировать"
          variant="soft"
          size="sm"
          icon="add"
          onPress={openCreateSheet}
        />
      </View>

      {eventsQuery.isPending ? (
        <Card>
          <LoadingState compact />
        </Card>
      ) : eventsQuery.isError ? (
        <Card>
          <ErrorState
            compact
            title="Не удалось загрузить календарь"
            description="Проверь подключение и попробуй снова."
            onRetry={() => void eventsQuery.refetch()}
          />
        </Card>
      ) : selectedEvents.length === 0 ? (
        <Card>
          <EmptyState
            compact
            icon="calendar-outline"
            title="День свободен"
            description="Запланируй тренировку, чтобы не забыть о ней."
            actionLabel="Запланировать"
            onAction={openCreateSheet}
          />
        </Card>
      ) : (
        <View style={styles.eventsList}>
          {selectedEvents.map((event) => (
            <Card key={event.id} style={styles.eventCard}>
              <Pressable onPress={() => openEditSheet(event)}>
                <View style={styles.eventTop}>
                  <View style={styles.flex}>
                    <AppText variant="bodyStrong" numberOfLines={1}>
                      {event.day_name ?? 'Тренировка'}
                    </AppText>

                    <AppText variant="caption" tone="muted" numberOfLines={1}>
                      {event.program_name ?? 'Программа'}
                    </AppText>
                  </View>

                  {event.is_completed === 1 ? (
                    <Badge label="Выполнено" tone="success" />
                  ) : (
                    <Badge label="Запланировано" tone="accent" />
                  )}
                </View>

                {event.note ? (
                  <AppText variant="caption" tone="secondary">
                    {event.note}
                  </AppText>
                ) : null}
              </Pressable>

              <View style={styles.eventActions}>
                <Button
                  label="Начать"
                  size="sm"
                  icon="play"
                  loading={
                    startMutation.isPending &&
                    startMutation.variables?.id === event.id
                  }
                  onPress={() => startMutation.mutate(event)}
                />

                <Button
                  label="Изменить"
                  size="sm"
                  variant="secondary"
                  onPress={() => openEditSheet(event)}
                />

                <IconButton
                  icon="trash-outline"
                  size="sm"
                  variant="danger"
                  onPress={() => confirmDelete(event)}
                  accessibilityLabel="Удалить"
                />
              </View>
            </Card>
          ))}
        </View>
      )}

      <Sheet
        visible={sheetVisible}
        onClose={() => setSheetVisible(false)}
        title={
          editingEvent ? 'Изменить тренировку' : 'Запланировать тренировку'
        }
        subtitle="Выбери программу, день и дату"
        footer={
          <View style={styles.sheetFooter}>
            {editingEvent ? (
              <IconButton
                icon="trash-outline"
                variant="danger"
                onPress={() => confirmDelete(editingEvent)}
                accessibilityLabel="Удалить"
              />
            ) : null}

            <Button
              label={editingEvent ? 'Сохранить' : 'Запланировать'}
              fullWidth
              loading={saveMutation.isPending}
              onPress={() => saveMutation.mutate()}
              style={styles.flex}
            />
          </View>
        }
      >
        {programsQuery.isPending ? (
          <LoadingState compact title="Загружаем программы…" />
        ) : programs.length === 0 ? (
          <EmptyState
            compact
            icon="barbell-outline"
            title="Нет программ"
            description="Сначала создай программу и тренировочный день."
            actionLabel="К тренировкам"
            onAction={() => {
              setSheetVisible(false)
              router.push('/workouts')
            }}
          />
        ) : (
          <>
            <View style={styles.fieldBlock}>
              <AppText variant="overline" tone="secondary">
                ПРОГРАММА
              </AppText>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipsRow}
              >
                {programs.map((program) => {
                  const isSelected = program.id === formProgramId

                  return (
                    <Pressable
                      key={program.id}
                      onPress={() => selectProgram(program.id)}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: isSelected
                            ? theme.colors.accentSoft
                            : theme.colors.input,
                          borderColor: isSelected
                            ? theme.colors.accent
                            : theme.colors.border,
                          borderRadius: theme.radii.pill,
                        },
                      ]}
                    >
                      <AppText
                        variant="label"
                        tone={isSelected ? 'accent' : 'secondary'}
                      >
                        {program.name}
                      </AppText>
                    </Pressable>
                  )
                })}
              </ScrollView>
            </View>

            <View style={styles.fieldBlock}>
              <AppText variant="overline" tone="secondary">
                ТРЕНИРОВОЧНЫЙ ДЕНЬ
              </AppText>

              {daysQuery.isPending && formProgramId ? (
                <LoadingState compact title="Загружаем дни…" />
              ) : days.length === 0 ? (
                <AppText variant="caption" tone="muted">
                  В этой программе пока нет дней.
                </AppText>
              ) : (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.chipsRow}
                >
                  {days.map((day) => {
                    const isSelected = day.id === formDayId

                    return (
                      <Pressable
                        key={day.id}
                        onPress={() => setFormDayId(day.id)}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: isSelected
                              ? theme.colors.accentSoft
                              : theme.colors.input,
                            borderColor: isSelected
                              ? theme.colors.accent
                              : theme.colors.border,
                            borderRadius: theme.radii.pill,
                          },
                        ]}
                      >
                        <AppText
                          variant="label"
                          tone={isSelected ? 'accent' : 'secondary'}
                        >
                          {day.name}
                        </AppText>
                      </Pressable>
                    )
                  })}
                </ScrollView>
              )}
            </View>

            <View style={styles.fieldBlock}>
              <AppText variant="overline" tone="secondary">
                ДАТА
              </AppText>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipsRow}
              >
                {dateOptions.map((option) => {
                  const isSelected = option === formDate

                  return (
                    <Pressable
                      key={option}
                      onPress={() => setFormDate(option)}
                      style={[
                        styles.dateChip,
                        {
                          backgroundColor: isSelected
                            ? theme.colors.accentSoft
                            : theme.colors.input,
                          borderColor: isSelected
                            ? theme.colors.accent
                            : theme.colors.border,
                          borderRadius: theme.radii.md,
                        },
                      ]}
                    >
                      <AppText
                        variant="caption"
                        tone={isSelected ? 'accent' : 'muted'}
                      >
                        {parseApiDate(option)
                          .toLocaleDateString('ru-RU', {
                            weekday: 'short',
                          })
                          .toUpperCase()}
                      </AppText>

                      <AppText
                        variant="bodyStrong"
                        tone={isSelected ? 'accent' : 'default'}
                      >
                        {parseApiDate(option).getDate()}
                      </AppText>
                    </Pressable>
                  )
                })}
              </ScrollView>
            </View>

            <TextField
              label="Заметка"
              value={formNote}
              onChangeText={setFormNote}
              placeholder="Например: тяжёлый день, не забыть разминку"
              multiline
              maxLength={300}
            />
          </>
        )}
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
  headerText: {
    flex: 1,
    gap: 2,
  },
  flex: {
    flex: 1,
  },
  calendarCard: {
    gap: theme.spacing.sm,
    marginBottom: theme.spacing.xl,
  },
  monthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: theme.spacing.xs,
    paddingBottom: theme.spacing.xs,
  },
  weekHeader: {
    flexDirection: 'row',
  },
  weekRow: {
    flexDirection: 'row',
  },
  dayCell: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 3,
    gap: 2,
  },
  dayNumber: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dots: {
    height: 6,
    flexDirection: 'row',
    gap: 3,
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 3,
  },
  selectedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.md,
    marginBottom: theme.spacing.md,
  },
  eventsList: {
    gap: theme.spacing.md,
  },
  eventCard: {
    gap: theme.spacing.md,
  },
  eventTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: theme.spacing.md,
  },
  eventActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  sheetFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  fieldBlock: {
    gap: theme.spacing.sm,
  },
  chipsRow: {
    gap: theme.spacing.sm,
    paddingRight: theme.spacing.md,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderWidth: 1,
  },
  dateChip: {
    minWidth: 56,
    alignItems: 'center',
    gap: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderWidth: 1,
  },
}))
