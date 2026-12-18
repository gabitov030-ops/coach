// Фото прогресса: приватная галерея по датам и сравнение «до/после».

import { Ionicons } from '@expo/vector-icons'
import {
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { Image } from 'expo-image'
import * as ImagePicker from 'expo-image-picker'
import { useRouter } from 'expo-router'
import { useMemo, useState } from 'react'
import {
  Platform,
  Pressable,
  RefreshControl,
  View,
} from 'react-native'

import { AuthorizedImage } from '@/components/authorized-image'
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
  TextField,
} from '@/components/ui'
import {
  addDays,
  daysBetween,
  parseApiDate,
  todayApiDate,
} from '@/lib/dates'
import { confirmAction, showMessage } from '@/lib/dialogs'
import { formatDate, formatDecimal, pluralize } from '@/lib/format'
import { formatSignedDelta } from '@/lib/measurements'
import {
  getPoseLabel,
  getWeightChangeBetween,
  getWeightOnDate,
  pickDefaultComparePair,
  PROGRESS_POSES,
  sortPhotosChronologically,
  type ProgressPhoto,
  type ProgressPose,
} from '@/lib/progress-photos'
import { queryKeys } from '@/lib/query-keys'
import { getMeasurements } from '@/services/measurements'
import {
  deleteProgressPhoto,
  getProgressPhotos,
  updateProgressPhoto,
  uploadProgressPhoto,
  type ProgressPhotoAsset,
} from '@/services/progress-photos'
import { makeStyles, useTheme } from '@/theme'

type PoseFilter = ProgressPose | 'all'

const POSE_FILTERS: { value: PoseFilter; label: string }[] = [
  { value: 'all', label: 'Все' },
  ...PROGRESS_POSES.map((pose) => ({
    value: pose.value as PoseFilter,
    label: pose.label,
  })),
]

function formatPhotoDate(value: string): string {
  return formatDate(value, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

function formatWeekday(value: string): string {
  const label = parseApiDate(value).toLocaleDateString('ru-RU', {
    weekday: 'long',
  })

  return label.charAt(0).toUpperCase() + label.slice(1)
}

function PoseSelector({
  value,
  onChange,
}: {
  value: ProgressPose
  onChange: (value: ProgressPose) => void
}) {
  const theme = useTheme()
  const styles = useStyles()

  return (
    <View style={styles.poseChoices}>
      {PROGRESS_POSES.map((option) => {
        const selected = value === option.value

        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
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
            accessibilityRole="button"
            accessibilityState={{ selected }}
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
  )
}

function DateStepper({
  value,
  today,
  onChange,
}: {
  value: string
  today: string
  onChange: (value: string) => void
}) {
  const theme = useTheme()
  const styles = useStyles()

  return (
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
        onPress={() => onChange(addDays(value, -1))}
        accessibilityLabel="Предыдущий день"
      />

      <View style={styles.dateCenter}>
        <AppText variant="bodyStrong">{formatWeekday(value)}</AppText>
        <AppText variant="caption" tone="muted">
          {formatPhotoDate(value)}
        </AppText>
      </View>

      <IconButton
        icon="chevron-forward"
        variant="ghost"
        size="sm"
        disabled={value >= today}
        onPress={() => onChange(addDays(value, 1))}
        accessibilityLabel="Следующий день"
      />
    </View>
  )
}

function ComparePanel({
  label,
  photo,
  weight,
  onPress,
}: {
  label: string
  photo: ProgressPhoto
  weight: number | null
  onPress: () => void
}) {
  const theme = useTheme()
  const styles = useStyles()

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}: фото от ${formatPhotoDate(
        photo.taken_date,
      )} Нажми, чтобы выбрать другое`}
      style={({ pressed }) => [
        styles.comparePanel,
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.compareImageWrap}>
        <AuthorizedImage
          path={photo.image_url}
          style={styles.compareImage}
          accessibilityLabel={`Фото ${label.toLowerCase()}`}
        />

        <View
          style={[
            styles.compareBadge,
            { backgroundColor: theme.colors.overlay },
          ]}
        >
          <AppText variant="overline" style={styles.overlayText}>
            {label}
          </AppText>
        </View>
      </View>

      <AppText variant="label" numberOfLines={1}>
        {formatPhotoDate(photo.taken_date)}
      </AppText>

      <AppText variant="caption" tone="muted" numberOfLines={1}>
        {getPoseLabel(photo.pose)}
        {weight !== null ? ` · ${formatDecimal(weight)} кг` : ''}
      </AppText>
    </Pressable>
  )
}

export default function ProgressPhotosScreen() {
  const theme = useTheme()
  const styles = useStyles()
  const router = useRouter()
  const queryClient = useQueryClient()
  const today = todayApiDate()

  const [refreshing, setRefreshing] = useState(false)
  const [filter, setFilter] = useState<PoseFilter>('all')

  // Сравнение: null означает пару по умолчанию (крайние фото).
  const [beforeId, setBeforeId] = useState<number | null>(null)
  const [afterId, setAfterId] = useState<number | null>(null)
  const [pickerSlot, setPickerSlot] = useState<'before' | 'after' | null>(
    null,
  )

  // Просмотр и редактирование выбранного фото в одной шторке.
  const [activePhotoId, setActivePhotoId] = useState<number | null>(null)
  const [activeMode, setActiveMode] = useState<'view' | 'edit'>('view')
  const [editDate, setEditDate] = useState(today)
  const [editPose, setEditPose] = useState<ProgressPose>('front')
  const [editNote, setEditNote] = useState('')
  const [editError, setEditError] = useState('')

  // Добавление фото: выбор источника, затем форма с превью.
  const [sourceVisible, setSourceVisible] = useState(false)
  const [draft, setDraft] = useState<ProgressPhotoAsset | null>(null)
  const [draftDate, setDraftDate] = useState(today)
  const [draftPose, setDraftPose] = useState<ProgressPose>('front')
  const [draftNote, setDraftNote] = useState('')
  const [formError, setFormError] = useState('')

  const photosQuery = useQuery({
    queryKey: queryKeys.progressPhotos.list,
    queryFn: getProgressPhotos,
  })

  // Замеры нужны, чтобы показать вес рядом с фото в сравнении.
  const measurementsQuery = useQuery({
    queryKey: queryKeys.measurements.list,
    queryFn: getMeasurements,
    staleTime: 60_000,
  })

  const photos = useMemo(() => photosQuery.data ?? [], [photosQuery.data])
  const measurements = measurementsQuery.data ?? []

  const filteredPhotos = useMemo(
    () =>
      filter === 'all'
        ? photos
        : photos.filter((photo) => photo.pose === filter),
    [filter, photos],
  )

  const defaultPair = useMemo(
    () => pickDefaultComparePair(filteredPhotos),
    [filteredPhotos],
  )

  const compareBefore =
    filteredPhotos.find((photo) => photo.id === beforeId) ??
    defaultPair?.before ??
    null
  const compareAfter =
    filteredPhotos.find((photo) => photo.id === afterId) ??
    defaultPair?.after ??
    null

  const activePhoto =
    photos.find((photo) => photo.id === activePhotoId) ?? null

  async function invalidatePhotos() {
    await queryClient.invalidateQueries({
      queryKey: queryKeys.progressPhotos.list,
    })
  }

  const uploadMutation = useMutation({
    mutationFn: async () => {
      if (!draft) {
        throw new Error('Сначала выбери фото.')
      }

      return uploadProgressPhoto({
        asset: draft,
        takenDate: draftDate,
        pose: draftPose,
        note: draftNote,
      })
    },
    onSuccess: async () => {
      setDraft(null)
      setFilter('all')
      setBeforeId(null)
      setAfterId(null)
      await invalidatePhotos()
    },
    onError: (error) => {
      setFormError(
        error instanceof Error ? error.message : 'Не удалось загрузить фото.',
      )
    },
  })

  const updateMutation = useMutation({
    mutationFn: async () => {
      if (activePhotoId === null) {
        throw new Error('Фото не выбрано.')
      }

      return updateProgressPhoto(activePhotoId, {
        taken_date: editDate,
        pose: editPose,
        note: editNote,
      })
    },
    onSuccess: async () => {
      setActivePhotoId(null)
      setActiveMode('view')
      await invalidatePhotos()
    },
    onError: (error) => {
      setEditError(
        error instanceof Error
          ? error.message
          : 'Не удалось сохранить изменения.',
      )
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (photoId: number) => deleteProgressPhoto(photoId),
    onSuccess: async (_, photoId) => {
      setActivePhotoId(null)
      setActiveMode('view')
      setBeforeId((current) => (current === photoId ? null : current))
      setAfterId((current) => (current === photoId ? null : current))
      await invalidatePhotos()
    },
    onError: (error) => {
      showMessage(
        'Не удалось удалить фото',
        error instanceof Error ? error.message : 'Попробуй ещё раз.',
      )
    },
  })

  async function pickPhoto(source: 'camera' | 'library') {
    setSourceVisible(false)

    try {
      if (source === 'camera') {
        const permission = await ImagePicker.requestCameraPermissionsAsync()

        if (!permission.granted) {
          showMessage(
            'Нужен доступ к камере',
            'Разреши доступ к камере в настройках устройства.',
          )
          return
        }
      } else if (Platform.OS !== 'web') {
        const permission =
          await ImagePicker.requestMediaLibraryPermissionsAsync()

        if (!permission.granted) {
          showMessage(
            'Нужен доступ к фото',
            'Разреши доступ к галерее в настройках устройства.',
          )
          return
        }
      }

      const options: ImagePicker.ImagePickerOptions = {
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [3, 4],
        quality: 0.7,
      }

      const result =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync(options)
          : await ImagePicker.launchImageLibraryAsync(options)

      if (result.canceled || !result.assets[0]) {
        return
      }

      const asset = result.assets[0]

      setDraft({
        uri: asset.uri,
        fileName: asset.fileName ?? null,
        mimeType: asset.mimeType ?? null,
        file: asset.file ?? null,
      })
      setDraftDate(today)
      setDraftPose('front')
      setDraftNote('')
      setFormError('')
    } catch (error) {
      showMessage(
        'Не удалось выбрать фото',
        error instanceof Error ? error.message : 'Попробуй ещё раз.',
      )
    }
  }

  function selectFilter(next: PoseFilter) {
    setFilter(next)
    setBeforeId(null)
    setAfterId(null)
  }

  function openViewer(photo: ProgressPhoto) {
    setActiveMode('view')
    setActivePhotoId(photo.id)
  }

  function startEdit(photo: ProgressPhoto) {
    setEditDate(photo.taken_date)
    setEditPose(photo.pose)
    setEditNote(photo.note ?? '')
    setEditError('')
    setActiveMode('edit')
  }

  function closePhotoSheet() {
    if (updateMutation.isPending || deleteMutation.isPending) {
      return
    }

    setActivePhotoId(null)
    setActiveMode('view')
  }

  function confirmDelete(photo: ProgressPhoto) {
    confirmAction({
      title: 'Удалить фото?',
      message: `Снимок от ${formatPhotoDate(
        photo.taken_date,
      ).toLowerCase()} исчезнет из галереи и сравнения.`,
      onConfirm: () => deleteMutation.mutate(photo.id),
    })
  }

  function chooseForCompare(photo: ProgressPhoto) {
    if (pickerSlot === 'before') {
      // Если выбрано фото, стоящее в «После», меняем снимки местами.
      if (compareAfter?.id === photo.id && compareBefore) {
        setAfterId(compareBefore.id)
      }
      setBeforeId(photo.id)
    } else if (pickerSlot === 'after') {
      if (compareBefore?.id === photo.id && compareAfter) {
        setBeforeId(compareAfter.id)
      }
      setAfterId(photo.id)
    }

    setPickerSlot(null)
  }

  async function handleRefresh() {
    setRefreshing(true)

    try {
      await Promise.all([photosQuery.refetch(), measurementsQuery.refetch()])
    } finally {
      setRefreshing(false)
    }
  }

  if (photosQuery.isPending) {
    return (
      <Screen scroll={false} edges={['top', 'bottom']}>
        <LoadingState title="Загружаем фото…" />
      </Screen>
    )
  }

  if (photosQuery.isError) {
    return (
      <Screen scroll={false} edges={['top', 'bottom']}>
        <ErrorState
          title="Не удалось загрузить фото"
          description={photosQuery.error?.message}
          onRetry={() => photosQuery.refetch()}
        />
      </Screen>
    )
  }

  const comparePair =
    compareBefore && compareAfter
      ? { before: compareBefore, after: compareAfter }
      : null
  const gapDays = comparePair
    ? Math.abs(
        daysBetween(
          comparePair.before.taken_date,
          comparePair.after.taken_date,
        ),
      )
    : 0
  const weightDelta = comparePair
    ? getWeightChangeBetween(
        measurements,
        comparePair.before.taken_date,
        comparePair.after.taken_date,
      )
    : null
  const samePose =
    comparePair !== null && comparePair.before.pose === comparePair.after.pose
  const count = filteredPhotos.length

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
          <AppText variant="title">Фото прогресса</AppText>
        </View>

        <IconButton
          icon="add"
          variant="soft"
          onPress={() => setSourceVisible(true)}
          accessibilityLabel="Добавить фото"
        />
      </View>

      {photos.length === 0 ? (
        <Card>
          <EmptyState
            icon="images-outline"
            title="Фотографий пока нет"
            description="Снимай себя в одном ракурсе при хорошем свете — так проще заметить изменения. Фото видит только ты."
            actionLabel="Добавить фото"
            onAction={() => setSourceVisible(true)}
          />
        </Card>
      ) : (
        <>
          <View style={styles.privacyNote}>
            <Ionicons
              name="lock-closed-outline"
              size={14}
              color={theme.colors.textMuted}
            />
            <AppText variant="caption" tone="muted" style={styles.flex}>
              Приватная галерея: снимки доступны только тебе.
            </AppText>
          </View>

          {comparePair ? (
            <Card style={styles.compareCard}>
              <View style={styles.compareHeader}>
                <View style={styles.flex}>
                  <AppText variant="heading">Сравнение «до и после»</AppText>
                  <AppText variant="caption" tone="muted">
                    {gapDays > 0
                      ? `${gapDays} ${pluralize(gapDays, [
                          'день',
                          'дня',
                          'дней',
                        ])} между фото`
                      : 'Фото за один день'}
                    {samePose
                      ? ` · ${getPoseLabel(comparePair.before.pose)}`
                      : ''}
                  </AppText>
                </View>

                {weightDelta !== null ? (
                  <Badge
                    label={`${formatSignedDelta(weightDelta)} кг`}
                    tone="neutral"
                  />
                ) : null}
              </View>

              <View style={styles.compareRow}>
                <ComparePanel
                  label="ДО"
                  photo={comparePair.before}
                  weight={getWeightOnDate(
                    measurements,
                    comparePair.before.taken_date,
                  )}
                  onPress={() => setPickerSlot('before')}
                />

                <ComparePanel
                  label="ПОСЛЕ"
                  photo={comparePair.after}
                  weight={getWeightOnDate(
                    measurements,
                    comparePair.after.taken_date,
                  )}
                  onPress={() => setPickerSlot('after')}
                />
              </View>

              <AppText variant="caption" tone="muted">
                Нажми на снимок, чтобы выбрать другое фото для сравнения.
              </AppText>
            </Card>
          ) : null}

          <View style={styles.section}>
            <View style={styles.poseChoices}>
              {POSE_FILTERS.map((option) => {
                const selected = filter === option.value

                return (
                  <Pressable
                    key={option.value}
                    onPress={() => selectFilter(option.value)}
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
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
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

            <SectionHeader
              title={
                filter === 'all'
                  ? 'Все фото'
                  : `Ракурс «${getPoseLabel(filter)}»`
              }
              subtitle={`${count} ${pluralize(count, [
                'снимок',
                'снимка',
                'снимков',
              ])}`}
            />

            {filteredPhotos.length === 0 ? (
              <Card>
                <EmptyState
                  compact
                  icon="images-outline"
                  title="В этом ракурсе пока нет фото"
                  description="Добавь снимок или выбери другой ракурс."
                />
              </Card>
            ) : (
              <View style={styles.grid}>
                {filteredPhotos.map((photo) => (
                  <Pressable
                    key={photo.id}
                    onPress={() => openViewer(photo)}
                    accessibilityRole="button"
                    accessibilityLabel={`Открыть фото от ${formatPhotoDate(
                      photo.taken_date,
                    )}`}
                    style={({ pressed }) => [
                      styles.tile,
                      {
                        backgroundColor: theme.colors.surface,
                        borderColor: theme.colors.border,
                        borderRadius: theme.radii.lg,
                      },
                      theme.shadows.card,
                      pressed && styles.pressed,
                    ]}
                  >
                    <View>
                      <AuthorizedImage
                        path={photo.image_url}
                        style={styles.tileImage}
                        accessibilityLabel={`Фото от ${formatPhotoDate(
                          photo.taken_date,
                        )}`}
                      />

                      <View
                        style={[
                          styles.tilePose,
                          { backgroundColor: theme.colors.overlay },
                        ]}
                      >
                        <AppText variant="caption" style={styles.overlayText}>
                          {getPoseLabel(photo.pose)}
                        </AppText>
                      </View>
                    </View>

                    <View style={styles.tileInfo}>
                      <AppText variant="label" numberOfLines={1}>
                        {formatPhotoDate(photo.taken_date)}
                      </AppText>

                      {photo.note ? (
                        <AppText variant="caption" tone="muted" numberOfLines={1}>
                          {photo.note}
                        </AppText>
                      ) : null}
                    </View>
                  </Pressable>
                ))}
              </View>
            )}
          </View>

          <Button
            label="Добавить фото"
            icon="add"
            fullWidth
            onPress={() => setSourceVisible(true)}
          />
        </>
      )}

      {/* Выбор источника фото */}
      <Sheet
        visible={sourceVisible}
        onClose={() => setSourceVisible(false)}
        title="Новое фото"
        subtitle="Фото прогресса видит только ты"
      >
        {Platform.OS !== 'web' ? (
          <Button
            label="Сделать фото"
            icon="camera-outline"
            fullWidth
            onPress={() => void pickPhoto('camera')}
          />
        ) : null}

        <Button
          label="Выбрать из галереи"
          icon="images-outline"
          variant={Platform.OS === 'web' ? 'primary' : 'soft'}
          fullWidth
          onPress={() => void pickPhoto('library')}
        />

        <AppText variant="caption" tone="muted">
          Совет: фотографируйся в одном ракурсе, при одном свете и в одно
          время дня — так изменения заметнее.
        </AppText>
      </Sheet>

      {/* Новое фото: превью, дата, ракурс и заметка */}
      <Sheet
        visible={draft !== null}
        onClose={() => {
          if (!uploadMutation.isPending) {
            setDraft(null)
          }
        }}
        title="Новое фото"
        subtitle="Укажи дату, ракурс и заметку"
        footer={
          <Button
            label="Загрузить фото"
            fullWidth
            loading={uploadMutation.isPending}
            onPress={() => {
              setFormError('')
              uploadMutation.mutate()
            }}
          />
        }
      >
        {draft ? (
          <>
            <Image
              source={{ uri: draft.uri }}
              style={styles.draftPreview}
              contentFit="cover"
              transition={150}
            />

            <DateStepper
              value={draftDate}
              today={today}
              onChange={setDraftDate}
            />

            <View style={styles.fieldBlock}>
              <AppText variant="overline" tone="secondary">
                РАКУРС
              </AppText>
              <PoseSelector value={draftPose} onChange={setDraftPose} />
            </View>

            <TextField
              label="Заметка"
              value={draftNote}
              onChangeText={setDraftNote}
              placeholder="Например: утром, натощак"
              maxLength={300}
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
          </>
        ) : null}
      </Sheet>

      {/* Просмотр и редактирование фото */}
      <Sheet
        visible={activePhoto !== null}
        onClose={closePhotoSheet}
        title={activeMode === 'view' ? 'Фото прогресса' : 'Изменить фото'}
        subtitle={
          activeMode === 'view'
            ? activePhoto
              ? `${formatPhotoDate(activePhoto.taken_date)} · ${getPoseLabel(
                  activePhoto.pose,
                )}`
              : undefined
            : 'Дата, ракурс и заметка'
        }
        footer={
          activePhoto ? (
            activeMode === 'view' ? (
              <View style={styles.viewerActions}>
                <Button
                  label="Изменить"
                  variant="soft"
                  icon="create-outline"
                  style={styles.flex}
                  onPress={() => startEdit(activePhoto)}
                />
                <Button
                  label="Удалить"
                  variant="danger"
                  icon="trash-outline"
                  style={styles.flex}
                  loading={deleteMutation.isPending}
                  onPress={() => confirmDelete(activePhoto)}
                />
              </View>
            ) : (
              <Button
                label="Сохранить изменения"
                fullWidth
                loading={updateMutation.isPending}
                onPress={() => {
                  setEditError('')
                  updateMutation.mutate()
                }}
              />
            )
          ) : undefined
        }
      >
        {activePhoto ? (
          activeMode === 'view' ? (
            <>
              <AuthorizedImage
                path={activePhoto.image_url}
                style={styles.viewerImage}
                contentFit="contain"
                accessibilityLabel={`Фото от ${formatPhotoDate(
                  activePhoto.taken_date,
                )}`}
              />

              <View style={styles.viewerMeta}>
                <Badge label={getPoseLabel(activePhoto.pose)} />
                <AppText variant="bodyStrong">
                  {formatPhotoDate(activePhoto.taken_date)}
                </AppText>
              </View>

              {activePhoto.note ? (
                <View
                  style={[
                    styles.noteBox,
                    {
                      backgroundColor: theme.colors.input,
                      borderColor: theme.colors.border,
                    },
                  ]}
                >
                  <AppText variant="caption" tone="secondary">
                    «{activePhoto.note}»
                  </AppText>
                </View>
              ) : null}

              <View style={styles.privacyNote}>
                <Ionicons
                  name="lock-closed-outline"
                  size={14}
                  color={theme.colors.textMuted}
                />
                <AppText variant="caption" tone="muted" style={styles.flex}>
                  Это фото видишь только ты.
                </AppText>
              </View>
            </>
          ) : (
            <>
              <AuthorizedImage
                path={activePhoto.image_url}
                style={styles.editPreview}
                contentFit="cover"
              />

              <DateStepper
                value={editDate}
                today={today}
                onChange={setEditDate}
              />

              <View style={styles.fieldBlock}>
                <AppText variant="overline" tone="secondary">
                  РАКУРС
                </AppText>
                <PoseSelector value={editPose} onChange={setEditPose} />
              </View>

              <TextField
                label="Заметка"
                value={editNote}
                onChangeText={setEditNote}
                placeholder="Например: утром, натощак"
                maxLength={300}
                multiline
              />

              {editError ? (
                <View
                  style={[
                    styles.formError,
                    { backgroundColor: theme.colors.dangerSoft },
                  ]}
                >
                  <AppText variant="caption" tone="danger">
                    {editError}
                  </AppText>
                </View>
              ) : null}
            </>
          )
        ) : null}
      </Sheet>

      {/* Выбор фото для сравнения */}
      <Sheet
        visible={pickerSlot !== null}
        onClose={() => setPickerSlot(null)}
        title={pickerSlot === 'before' ? 'Фото «До»' : 'Фото «После»'}
        subtitle="Выбери снимок для сравнения"
      >
        {pickerSlot ? (
          <View style={styles.pickerList}>
            {sortPhotosChronologically(filteredPhotos).map((photo) => {
              const selectedId =
                pickerSlot === 'before' ? compareBefore?.id : compareAfter?.id
              const selected = selectedId === photo.id

              return (
                <Pressable
                  key={photo.id}
                  onPress={() => chooseForCompare(photo)}
                  style={[
                    styles.pickerRow,
                    {
                      backgroundColor: selected
                        ? theme.colors.accentSoft
                        : theme.colors.input,
                      borderColor: selected
                        ? theme.colors.accent
                        : theme.colors.border,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`${formatPhotoDate(
                    photo.taken_date,
                  )}, ${getPoseLabel(photo.pose)}`}
                >
                  <AuthorizedImage
                    path={photo.image_url}
                    style={styles.pickerThumb}
                  />

                  <View style={styles.flex}>
                    <AppText variant="bodyStrong">
                      {formatPhotoDate(photo.taken_date)}
                    </AppText>
                    <AppText variant="caption" tone="muted" numberOfLines={1}>
                      {getPoseLabel(photo.pose)}
                      {photo.note ? ` · ${photo.note}` : ''}
                    </AppText>
                  </View>

                  {selected ? (
                    <Ionicons
                      name="checkmark-circle"
                      size={22}
                      color={theme.colors.accent}
                    />
                  ) : null}
                </Pressable>
              )
            })}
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
    marginBottom: theme.spacing.lg,
  },
  pressed: {
    opacity: 0.85,
  },
  privacyNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: theme.spacing.md,
    paddingHorizontal: theme.spacing.xs,
  },
  compareCard: {
    gap: theme.spacing.md,
    marginBottom: theme.spacing.xl,
  },
  compareHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  compareRow: {
    flexDirection: 'row',
    gap: theme.spacing.md,
  },
  comparePanel: {
    flex: 1,
    gap: 6,
  },
  compareImageWrap: {
    borderRadius: theme.radii.md,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surfaceElevated,
  },
  compareImage: {
    width: '100%',
    aspectRatio: 3 / 4,
  },
  compareBadge: {
    position: 'absolute',
    top: 8,
    left: 8,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: theme.radii.pill,
  },
  overlayText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  section: {
    gap: theme.spacing.md,
    marginBottom: theme.spacing.xl,
  },
  poseChoices: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.sm,
  },
  choice: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.md,
  },
  tile: {
    flexGrow: 1,
    flexBasis: '45%',
    minWidth: 140,
    maxWidth: '48.5%',
    borderWidth: 1,
    overflow: 'hidden',
  },
  tileImage: {
    width: '100%',
    aspectRatio: 3 / 4,
  },
  tilePose: {
    position: 'absolute',
    top: 8,
    left: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: theme.radii.pill,
  },
  tileInfo: {
    padding: theme.spacing.sm,
    gap: 2,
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
  fieldBlock: {
    gap: theme.spacing.sm,
  },
  draftPreview: {
    width: '68%',
    alignSelf: 'center',
    aspectRatio: 3 / 4,
    borderRadius: theme.radii.lg,
    backgroundColor: theme.colors.surfaceElevated,
  },
  editPreview: {
    width: '46%',
    alignSelf: 'center',
    aspectRatio: 3 / 4,
    borderRadius: theme.radii.lg,
    backgroundColor: theme.colors.surfaceElevated,
  },
  viewerImage: {
    width: '100%',
    aspectRatio: 3 / 4,
    borderRadius: theme.radii.lg,
    backgroundColor: theme.colors.surfaceElevated,
  },
  viewerMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  viewerActions: {
    flexDirection: 'row',
    gap: theme.spacing.md,
  },
  noteBox: {
    borderWidth: 1,
    borderRadius: theme.radii.md,
    padding: theme.spacing.md,
  },
  formError: {
    borderRadius: theme.radii.sm,
    padding: theme.spacing.md,
  },
  pickerList: {
    gap: theme.spacing.sm,
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    borderWidth: 1,
    borderRadius: theme.radii.md,
    padding: theme.spacing.sm,
  },
  pickerThumb: {
    width: 52,
    height: 68,
    borderRadius: theme.radii.sm,
    backgroundColor: theme.colors.surfaceElevated,
  },
}))
