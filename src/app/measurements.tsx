// Вес и замеры тела: динамика, график и дневник замеров.

import {
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { useState } from 'react'
import {
  Pressable,
  RefreshControl,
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
  SectionHeader,
  Sheet,
  StatTile,
  TextField,
} from '@/components/ui'
import { addDays, parseApiDate, todayApiDate } from '@/lib/dates'
import { confirmAction, showMessage } from '@/lib/dialogs'
import { formatDecimal, formatRelativeDate, pluralize } from '@/lib/format'
import {
  buildWeightChart,
  formatDeltaWithUnit,
  formatMeasurementValue,
  formatSignedDelta,
  getFilledFields,
  getFieldDelta,
  getLatestPoint,
  getMeasurementSeries,
  MEASUREMENT_FIELDS,
  MEASUREMENT_LIMITS,
  type BodyMeasurement,
  type MeasurementField,
  type MeasurementInput,
  type WeightChart,
} from '@/lib/measurements'
import { queryKeys } from '@/lib/query-keys'
import {
  createMeasurement,
  deleteMeasurement,
  getMeasurements,
  updateMeasurement,
} from '@/services/measurements'
import { makeStyles, useTheme } from '@/theme'

type FieldValues = Record<MeasurementField, string>

const EMPTY_FIELDS: FieldValues = {
  weight: '',
  chest: '',
  waist: '',
  hips: '',
  neck: '',
  arm: '',
  thigh: '',
}

// Подсказки-примеры для пустых полей формы.
const FIELD_PLACEHOLDERS: Record<MeasurementField, string> = {
  weight: '80,5',
  chest: '102',
  waist: '84',
  hips: '98',
  neck: '39',
  arm: '38',
  thigh: '58',
}

// Поля обхватов для плиток под весом: показываем первые два с данными.
const BODY_FIELDS: MeasurementField[] = [
  'waist',
  'chest',
  'hips',
  'arm',
  'neck',
  'thigh',
]

function formatWeekday(value: string): string {
  const label = parseApiDate(value).toLocaleDateString('ru-RU', {
    weekday: 'long',
  })

  return label.charAt(0).toUpperCase() + label.slice(1)
}

// 2026-12-17 → "17.12" для подписи столбца графика.
function formatDayMonth(value: string): string {
  const date = parseApiDate(value)

  return `${String(date.getDate()).padStart(2, '0')}.${String(
    date.getMonth() + 1,
  ).padStart(2, '0')}`
}

function valuesFromMeasurement(
  measurement: BodyMeasurement,
): FieldValues {
  const values = { ...EMPTY_FIELDS }

  for (const meta of MEASUREMENT_FIELDS) {
    const value = measurement[meta.key]
    values[meta.key] = value !== null ? formatDecimal(value) : ''
  }

  return values
}

function buildInput(
  fields: FieldValues,
  measuredDate: string,
  note: string,
): MeasurementInput {
  const input: MeasurementInput = {
    measured_date: measuredDate,
    weight: null,
    chest: null,
    waist: null,
    hips: null,
    neck: null,
    arm: null,
    thigh: null,
    note: note.trim(),
  }

  let hasValue = false

  for (const meta of MEASUREMENT_FIELDS) {
    const raw = fields[meta.key].trim()

    if (!raw) {
      continue
    }

    const value = Number(raw.replace(',', '.'))

    if (!Number.isFinite(value)) {
      throw new Error(`«${meta.label}»: введи число.`)
    }

    const { min, max } = MEASUREMENT_LIMITS[meta.key]

    if (value < min || value > max) {
      throw new Error(
        `«${meta.label}»: допустимо от ${min} до ${max} ${meta.unit}.`,
      )
    }

    input[meta.key] = Math.round(value * 10) / 10
    hasValue = true
  }

  if (!hasValue) {
    throw new Error('Укажи хотя бы один показатель: вес или обхват.')
  }

  return input
}

function WeightChartCard({ chart }: { chart: WeightChart }) {
  const theme = useTheme()
  const styles = useStyles()

  return (
    <Card style={styles.chartCard}>
      <View style={styles.chartHeader}>
        <View style={styles.flex}>
          <AppText variant="heading">Динамика веса</AppText>
          <AppText variant="caption" tone="muted">
            {chart.points.length}{' '}
            {pluralize(chart.points.length, [
              'взвешивание',
              'взвешивания',
              'взвешиваний',
            ])}{' '}
            на графике
          </AppText>
        </View>

        {chart.change !== null ? (
          <Badge
            label={formatDeltaWithUnit(chart.change, 'кг')}
            tone="neutral"
          />
        ) : null}
      </View>

      {chart.points.length < 2 ? (
        <EmptyState
          compact
          icon="trending-up-outline"
          title="Нужен ещё один замер"
          description="График появится после второго взвешивания."
        />
      ) : (
        <View style={styles.chart}>
          {chart.points.map((point) => (
            <View key={point.id} style={styles.chartColumn}>
              <AppText
                style={styles.chartValue}
                tone="secondary"
                numberOfLines={1}
              >
                {formatDecimal(point.value)}
              </AppText>

              <View style={styles.chartBarArea}>
                <View
                  style={[
                    styles.chartBar,
                    {
                      height: Math.round(point.ratio * 100),
                      backgroundColor:
                        point.id === chart.points[chart.points.length - 1].id
                          ? theme.colors.accentStrong
                          : theme.colors.accent,
                    },
                  ]}
                />
              </View>

              <AppText
                style={styles.chartLabel}
                tone="muted"
                numberOfLines={1}
              >
                {formatDayMonth(point.date)}
              </AppText>
            </View>
          ))}
        </View>
      )}
    </Card>
  )
}

function MeasurementCard({
  measurement,
  onEdit,
  onDelete,
}: {
  measurement: BodyMeasurement
  onEdit: () => void
  onDelete: () => void
}) {
  const theme = useTheme()
  const styles = useStyles()
  const filled = getFilledFields(measurement)

  return (
    <Card padding="sm">
      <View style={styles.measurementHeader}>
        {/* Кнопки действий рядом с нажатием, а не внутри него: в web нельзя вкладывать button в button. */}
        <Pressable
          onPress={onEdit}
          accessibilityRole="button"
          accessibilityLabel="Открыть замер"
          style={styles.measurementTitle}
        >
          <AppText variant="bodyStrong">
            {formatRelativeDate(measurement.measured_date)}
          </AppText>
          <AppText variant="caption" tone="muted">
            {formatWeekday(measurement.measured_date)}
          </AppText>
        </Pressable>

        <IconButton
          icon="create-outline"
          variant="ghost"
          size="sm"
          onPress={onEdit}
          accessibilityLabel="Изменить замер"
        />

        <IconButton
          icon="trash-outline"
          variant="ghost"
          size="sm"
          onPress={onDelete}
          accessibilityLabel="Удалить замер"
        />
      </View>

      <View style={styles.chips}>
        {filled.map((meta) => (
          <View
            key={meta.key}
            style={[
              styles.chip,
              {
                backgroundColor: theme.colors.input,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <AppText variant="caption" tone="muted">
              {meta.label}
            </AppText>
            <AppText variant="label">
              {formatMeasurementValue(measurement[meta.key], meta.key)}
            </AppText>
          </View>
        ))}
      </View>

      {measurement.note ? (
        <AppText variant="caption" tone="secondary">
          «{measurement.note}»
        </AppText>
      ) : null}
    </Card>
  )
}

export default function MeasurementsScreen() {
  const theme = useTheme()
  const styles = useStyles()
  const router = useRouter()
  const queryClient = useQueryClient()
  const today = todayApiDate()

  const [refreshing, setRefreshing] = useState(false)

  // Форма замера: добавление и редактирование в одной шторке.
  const [formVisible, setFormVisible] = useState(false)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [formDate, setFormDate] = useState(today)
  const [fields, setFields] = useState<FieldValues>({ ...EMPTY_FIELDS })
  const [note, setNote] = useState('')
  const [formError, setFormError] = useState('')

  const measurementsQuery = useQuery({
    queryKey: queryKeys.measurements.list,
    queryFn: getMeasurements,
  })

  const items = measurementsQuery.data ?? []

  async function invalidateData() {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: queryKeys.measurements.list,
      }),
      // Вес последнего замера синхронизируется с профилем на сервере.
      queryClient.invalidateQueries({
        queryKey: queryKeys.profile.details,
      }),
    ])
  }

  const saveMutation = useMutation({
    mutationFn: async () => {
      const input = buildInput(fields, formDate, note)

      return editingId !== null
        ? updateMeasurement(editingId, input)
        : createMeasurement(input)
    },
    onSuccess: async () => {
      setFormVisible(false)
      await invalidateData()
    },
    onError: (error) => {
      setFormError(
        error instanceof Error ? error.message : 'Не удалось сохранить замер.',
      )
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (measurementId: number) => deleteMeasurement(measurementId),
    onSuccess: invalidateData,
    onError: (error) => {
      showMessage(
        'Не удалось удалить замер',
        error instanceof Error ? error.message : 'Попробуй ещё раз.',
      )
    },
  })

  function openAdd() {
    setEditingId(null)
    setFormDate(today)
    setFields({ ...EMPTY_FIELDS })
    setNote('')
    setFormError('')
    setFormVisible(true)
  }

  function openEdit(measurement: BodyMeasurement) {
    setEditingId(measurement.id)
    setFormDate(measurement.measured_date)
    setFields(valuesFromMeasurement(measurement))
    setNote(measurement.note ?? '')
    setFormError('')
    setFormVisible(true)
  }

  function confirmDelete(measurement: BodyMeasurement) {
    confirmAction({
      title: 'Удалить замер?',
      message: `Замер от ${formatRelativeDate(
        measurement.measured_date,
      ).toLowerCase()} исчезнет из истории и графика.`,
      onConfirm: () => deleteMutation.mutate(measurement.id),
    })
  }

  function setFieldValue(field: MeasurementField, value: string) {
    setFields((current) => ({ ...current, [field]: value }))
  }

  async function handleRefresh() {
    setRefreshing(true)

    try {
      await measurementsQuery.refetch()
    } finally {
      setRefreshing(false)
    }
  }

  if (measurementsQuery.isPending) {
    return (
      <Screen scroll={false} edges={['top', 'bottom']}>
        <LoadingState title="Загружаем замеры…" />
      </Screen>
    )
  }

  if (measurementsQuery.isError) {
    return (
      <Screen scroll={false} edges={['top', 'bottom']}>
        <ErrorState
          title="Не удалось загрузить замеры"
          description={measurementsQuery.error?.message}
          onRetry={() => measurementsQuery.refetch()}
        />
      </Screen>
    )
  }

  const latestWeight = getLatestPoint(items, 'weight')
  const weightDelta30 = getFieldDelta(items, 'weight', {
    days: 30,
    today,
  })
  const weightChart = buildWeightChart(items)
  const totalWeight = getMeasurementSeries(items, 'weight').length
  const bodyTiles = BODY_FIELDS.map((field) => ({
    field,
    point: getLatestPoint(items, field),
    delta: getFieldDelta(items, field),
  }))
    .filter(
      (
        tile,
      ): tile is {
        field: MeasurementField
        point: NonNullable<typeof tile.point>
        delta: number | null
      } => tile.point !== null,
    )
    .slice(0, 2)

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
          variant="ghost"
          onPress={() => router.back()}
          accessibilityLabel="Назад"
        />

        <View style={styles.flex}>
          <AppText variant="overline" tone="accent">
            COACH • BODY
          </AppText>
          <AppText variant="title">Вес и замеры</AppText>
        </View>

        <IconButton
          icon="add"
          variant="soft"
          onPress={openAdd}
          accessibilityLabel="Добавить замер"
        />
      </View>

      {items.length === 0 ? (
        <Card>
          <EmptyState
            icon="body-outline"
            title="Замеров пока нет"
            description="Записывай вес и обхваты, чтобы видеть динамику формы и прогресс на пути к цели."
            actionLabel="Добавить замер"
            onAction={openAdd}
          />
        </Card>
      ) : (
        <>
          <View style={styles.statsRow}>
            <StatTile
              label="Текущий вес"
              value={
                latestWeight ? formatDecimal(latestWeight.value) : '—'
              }
              unit={latestWeight ? 'кг' : undefined}
              icon="scale-outline"
              hint={
                latestWeight
                  ? formatRelativeDate(latestWeight.date)
                  : 'нет замеров'
              }
            />

            <StatTile
              label="За 30 дней"
              value={
                weightDelta30 === null
                  ? '—'
                  : formatSignedDelta(weightDelta30)
              }
              unit={weightDelta30 === null ? undefined : 'кг'}
              icon="trending-up-outline"
              tone={weightDelta30 === null ? 'accent' : 'info'}
              hint={
                weightDelta30 === null
                  ? 'нужно 2 замера веса'
                  : 'к первому за 30 дней'
              }
            />
          </View>

          {bodyTiles.length > 0 ? (
            <View style={styles.statsRow}>
              {bodyTiles.map(({ field, point, delta }) => {
                const meta = MEASUREMENT_FIELDS.find(
                  (item) => item.key === field,
                )

                return (
                  <StatTile
                    key={field}
                    label={meta?.label ?? field}
                    value={formatDecimal(point.value)}
                    unit={meta?.unit}
                    icon="resize-outline"
                    tone="success"
                    hint={
                      delta === null
                        ? formatRelativeDate(point.date)
                        : `${formatDeltaWithUnit(
                            delta,
                            meta?.unit ?? '',
                          )} к прошлому`
                    }
                  />
                )
              })}
            </View>
          ) : null}

          {weightChart ? <WeightChartCard chart={weightChart} /> : null}

          <Button
            label="Записать замер"
            icon="add"
            fullWidth
            onPress={openAdd}
          />

          <View style={styles.section}>
            <SectionHeader
              title="История замеров"
              subtitle={
                totalWeight > 0
                  ? `${items.length} ${pluralize(items.length, [
                      'запись',
                      'записи',
                      'записей',
                    ])} · ${totalWeight} ${pluralize(totalWeight, [
                      'взвешивание',
                      'взвешивания',
                      'взвешиваний',
                    ])}`
                  : `${items.length} ${pluralize(items.length, [
                      'запись',
                      'записи',
                      'записей',
                    ])}`
              }
            />

            <View style={styles.list}>
              {items.map((measurement) => (
                <MeasurementCard
                  key={measurement.id}
                  measurement={measurement}
                  onEdit={() => openEdit(measurement)}
                  onDelete={() => confirmDelete(measurement)}
                />
              ))}
            </View>
          </View>
        </>
      )}

      {/* Форма замера */}
      <Sheet
        visible={formVisible}
        onClose={() => setFormVisible(false)}
        title={editingId !== null ? 'Изменить замер' : 'Новый замер'}
        subtitle="Заполни то, что измерил: вес и обхваты в сантиметрах"
        footer={
          <Button
            label={editingId !== null ? 'Сохранить изменения' : 'Добавить замер'}
            fullWidth
            loading={saveMutation.isPending}
            onPress={() => {
              setFormError('')
              saveMutation.mutate()
            }}
          />
        }
      >
        <View
          style={[
            styles.datePicker,
            {
              backgroundColor: theme.colors.input,
              borderColor: theme.colors.border,
            },
          ]}
        >
          <IconButton
            icon="chevron-back"
            variant="ghost"
            size="sm"
            onPress={() => setFormDate(addDays(formDate, -1))}
            accessibilityLabel="Предыдущий день"
          />

          <View style={styles.dateCenter}>
            <AppText variant="bodyStrong">
              {formatRelativeDate(formDate)}
            </AppText>
            <AppText variant="caption" tone="muted">
              {formatWeekday(formDate)}
            </AppText>
          </View>

          <IconButton
            icon="chevron-forward"
            variant="ghost"
            size="sm"
            disabled={formDate >= today}
            onPress={() => setFormDate(addDays(formDate, 1))}
            accessibilityLabel="Следующий день"
          />
        </View>

        <View style={styles.formGrid}>
          {MEASUREMENT_FIELDS.map((meta) => (
            <View key={meta.key} style={styles.formCell}>
              <TextField
                label={`${meta.label}, ${meta.unit}`}
                value={fields[meta.key]}
                onChangeText={(value) => setFieldValue(meta.key, value)}
                placeholder={FIELD_PLACEHOLDERS[meta.key]}
                keyboardType="decimal-pad"
                maxLength={6}
                hint={meta.hint}
              />
            </View>
          ))}
        </View>

        <TextField
          label="Заметка"
          value={note}
          onChangeText={setNote}
          placeholder="Например: утром, после отпуска"
          maxLength={200}
          multiline
        />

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
    gap: theme.spacing.md,
    marginBottom: theme.spacing.xl,
  },
  statsRow: {
    flexDirection: 'row',
    gap: theme.spacing.md,
    marginBottom: theme.spacing.md,
  },
  chartCard: {
    gap: theme.spacing.md,
    marginBottom: theme.spacing.lg,
  },
  chartHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  chart: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    height: 156,
    gap: 6,
    marginTop: theme.spacing.sm,
  },
  chartColumn: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
  },
  chartValue: {
    fontSize: 10,
    fontWeight: '600',
  },
  chartBarArea: {
    width: '100%',
    height: 104,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  chartBar: {
    width: '62%',
    maxWidth: 26,
    minHeight: 6,
    borderRadius: 8,
  },
  chartLabel: {
    fontSize: 9,
    fontWeight: '600',
  },
  section: {
    gap: theme.spacing.md,
    marginTop: theme.spacing.xl,
  },
  list: {
    gap: theme.spacing.md,
  },
  measurementHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
    marginBottom: theme.spacing.sm,
    paddingRight: theme.spacing.xs,
  },
  measurementTitle: {
    flex: 1,
    paddingLeft: theme.spacing.sm,
    paddingVertical: 2,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.sm,
    marginBottom: theme.spacing.sm,
  },
  chip: {
    borderWidth: 1,
    borderRadius: theme.radii.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
    gap: 1,
    minWidth: 76,
  },
  datePicker: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: theme.radii.md,
    padding: theme.spacing.sm,
    gap: theme.spacing.sm,
  },
  dateCenter: {
    alignItems: 'center',
    gap: 1,
  },
  formGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.md,
  },
  formCell: {
    flexGrow: 1,
    flexBasis: '45%',
    minWidth: 130,
  },
  formError: {
    borderRadius: theme.radii.sm,
    padding: theme.spacing.md,
  },
}))
