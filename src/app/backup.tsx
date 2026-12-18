// Экспорт и бэкап Coach: скачивание ZIP/CSV и восстановление из архива.

import { Ionicons } from '@expo/vector-icons'
import {
  useMutation,
  useQueryClient,
} from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import {
  Platform,
  Pressable,
  View,
} from 'react-native'

import {
  AppText,
  Badge,
  Button,
  Card,
  Divider,
  IconButton,
  ListRow,
  Screen,
  SectionHeader,
  SegmentedControl,
  Sheet,
} from '@/components/ui'
import {
  formatFileSize,
  getImportSummary,
  IMPORT_MODES,
  validateBackupFile,
  type BackupDataset,
  type ImportBackupResult,
  type ImportMode,
} from '@/lib/backup'
import { confirmAction, showMessage } from '@/lib/dialogs'
import {
  exportBackup,
  exportBackupCsv,
  importBackup,
  type BackupFileAsset,
} from '@/services/backup'
import { makeStyles, useTheme } from '@/theme'

type ExportKind = 'backup' | BackupDataset

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message
    ? error.message
    : fallback
}

export default function BackupScreen() {
  const theme = useTheme()
  const styles = useStyles()
  const router = useRouter()
  const queryClient = useQueryClient()

  const [exporting, setExporting] = useState<ExportKind | null>(null)
  const [exportedFile, setExportedFile] = useState<string | null>(null)

  const [pickedFile, setPickedFile] = useState<BackupFileAsset | null>(null)
  const [mode, setMode] = useState<ImportMode>('merge')
  const [importError, setImportError] = useState('')
  const [importResult, setImportResult] = useState<ImportBackupResult | null>(
    null,
  )

  const modeInfo = IMPORT_MODES.find((item) => item.value === mode)
  const summary = importResult ? getImportSummary(importResult) : null

  // Освобождаем blob-ссылку на web при смене файла и уходе с экрана.
  useEffect(() => {
    return () => {
      if (Platform.OS === 'web' && pickedFile?.uri.startsWith('blob:')) {
        URL.revokeObjectURL(pickedFile.uri)
      }
    }
  }, [pickedFile])

  function resetPickedFile() {
    if (Platform.OS === 'web' && pickedFile?.uri.startsWith('blob:')) {
      URL.revokeObjectURL(pickedFile.uri)
    }

    setPickedFile(null)
    setImportError('')
  }

  async function handleExport(kind: ExportKind) {
    if (exporting !== null) {
      return
    }

    setExporting(kind)
    setExportedFile(null)

    try {
      const result =
        kind === 'backup'
          ? await exportBackup()
          : await exportBackupCsv(kind)

      setExportedFile(result.fileName)
    } catch (error) {
      showMessage(
        'Не удалось скачать файл',
        getErrorMessage(error, 'Попробуй ещё раз.'),
      )
    } finally {
      setExporting(null)
    }
  }

  const importMutation = useMutation({
    mutationFn: async () => {
      if (!pickedFile) {
        throw new Error('Сначала выбери ZIP-архив бэкапа.')
      }

      return importBackup(pickedFile, mode)
    },
    onSuccess: async (result) => {
      resetPickedFile()
      setImportError('')
      setImportResult(result)

      // После импорта меняются все разделы — обновляем кэш запросов.
      await queryClient.invalidateQueries()
    },
    onError: (error) => {
      setImportError(
        getErrorMessage(
          error,
          'Не удалось импортировать бэкап. Проверь файл и попробуй ещё раз.',
        ),
      )
    },
  })

  async function handlePickFile() {
    if (importMutation.isPending) {
      return
    }

    try {
      const DocumentPicker = await import('expo-document-picker')
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/zip', 'application/x-zip-compressed'],
        copyToCacheDirectory: true,
        multiple: false,
        base64: false,
      })

      if (result.canceled || !result.assets?.[0]) {
        return
      }

      const asset = result.assets[0]
      const validationError = validateBackupFile({
        name: asset.name,
        size: asset.size,
      })

      if (validationError) {
        showMessage('Неподходящий файл', validationError)
        return
      }

      if (
        Platform.OS === 'web' &&
        pickedFile?.uri.startsWith('blob:') &&
        pickedFile.uri !== asset.uri
      ) {
        URL.revokeObjectURL(pickedFile.uri)
      }

      setPickedFile({
        uri: asset.uri,
        name: asset.name || 'coach-backup.zip',
        mimeType: asset.mimeType ?? 'application/zip',
        size: asset.size ?? null,
        file: asset.file ?? null,
      })
      setImportError('')
      setExportedFile(null)
    } catch (error) {
      showMessage(
        'Не удалось выбрать файл',
        getErrorMessage(error, 'Попробуй ещё раз.'),
      )
    }
  }

  function handleImport() {
    if (!pickedFile || importMutation.isPending) {
      return
    }

    setImportError('')

    if (mode === 'replace') {
      confirmAction({
        title: 'Заменить все данные?',
        message:
          'Текущие программы, тренировки, замеры, питание, календарь и фото будут удалены и заменены данными из архива. Логин и пароль сохранятся.',
        confirmLabel: 'Заменить данные',
        onConfirm: () => importMutation.mutate(),
      })
      return
    }

    confirmAction({
      title: 'Добавить данные из бэкапа?',
      message:
        'Программы и история тренировок добавятся к текущим. Замеры с уже занятыми датами, существующий аватар и цели по КБЖУ останутся прежними.',
      confirmLabel: 'Импортировать',
      destructive: false,
      onConfirm: () => importMutation.mutate(),
    })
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
            COACH • DATA
          </AppText>
          <AppText variant="title">Экспорт и бэкап</AppText>
        </View>
      </View>

      <View
        style={[
          styles.noteBanner,
          {
            backgroundColor: theme.colors.accentSoft,
            borderColor: theme.colors.accent,
          },
        ]}
      >
        <Ionicons
          name="shield-checkmark-outline"
          size={18}
          color={theme.colors.accent}
        />
        <AppText variant="caption" tone="secondary" style={styles.flex}>
          Бэкап хранит профиль, программы, тренировки, замеры, питание и
          приватные фото. Файл сохраняется только у тебя.
        </AppText>
      </View>

      {/* Скачивание данных */}
      <View style={styles.section}>
        <SectionHeader
          title="Скачать данные"
          subtitle="ZIP для восстановления и CSV для таблиц"
        />

        <Card style={styles.card}>
          <View style={styles.exportIntro}>
            <View
              style={[
                styles.exportIcon,
                { backgroundColor: theme.colors.accentSoft },
              ]}
            >
              <Ionicons
                name="archive-outline"
                size={22}
                color={theme.colors.accent}
              />
            </View>

            <View style={styles.flex}>
              <AppText variant="bodyStrong">Полный бэкап (ZIP)</AppText>
              <AppText variant="caption" tone="muted">
                JSON с данными аккаунта, аватар и фото прогресса внутри одного
                архива. Из него можно восстановить данные на этом же сервере.
              </AppText>
            </View>
          </View>

          <Button
            label={
              Platform.OS === 'web'
                ? 'Скачать бэкап (ZIP)'
                : 'Сохранить бэкап (ZIP)'
            }
            icon="download-outline"
            fullWidth
            loading={exporting === 'backup'}
            disabled={exporting !== null}
            onPress={() => void handleExport('backup')}
          />

          <Divider />

          <View style={styles.csvBlock}>
            <AppText variant="overline" tone="secondary">
              ТАБЛИЦЫ CSV
            </AppText>
            <AppText variant="caption" tone="muted">
              Открываются в Excel и Google Таблицах: разделитель «;»,
              кириллица не ломается.
            </AppText>

            <View style={styles.csvRow}>
              <Button
                label="Тренировки"
                icon="barbell-outline"
                variant="soft"
                size="sm"
                style={styles.flex}
                loading={exporting === 'workouts'}
                disabled={exporting !== null}
                onPress={() => void handleExport('workouts')}
              />
              <Button
                label="Замеры тела"
                icon="scale-outline"
                variant="soft"
                size="sm"
                style={styles.flex}
                loading={exporting === 'measurements'}
                disabled={exporting !== null}
                onPress={() => void handleExport('measurements')}
              />
            </View>
          </View>

          {exportedFile ? (
            <View
              style={[
                styles.successBox,
                { backgroundColor: theme.colors.successSoft },
              ]}
            >
              <Ionicons
                name="checkmark-circle-outline"
                size={18}
                color={theme.colors.success}
              />
              <View style={styles.flex}>
                <AppText variant="caption" tone="success">
                  {Platform.OS === 'web'
                    ? 'Файл скачан'
                    : 'Файл готов'}
                </AppText>
                <AppText variant="caption" tone="muted">
                  {exportedFile}
                </AppText>
              </View>
            </View>
          ) : null}
        </Card>
      </View>

      {/* Восстановление из архива */}
      <View style={styles.section}>
        <SectionHeader
          title="Восстановить из бэкапа"
          subtitle="ZIP-архив, скачанный в Coach"
        />

        <Card style={styles.card}>
          {pickedFile ? (
            <View
              style={[
                styles.fileBox,
                {
                  backgroundColor: theme.colors.input,
                  borderColor: theme.colors.border,
                },
              ]}
            >
              <View
                style={[
                  styles.fileIcon,
                  { backgroundColor: theme.colors.accentSoft },
                ]}
              >
                <Ionicons
                  name="document-attach-outline"
                  size={20}
                  color={theme.colors.accent}
                />
              </View>

              <View style={styles.flex}>
                <AppText variant="bodyStrong" numberOfLines={1}>
                  {pickedFile.name}
                </AppText>
                <AppText variant="caption" tone="muted">
                  {[
                    formatFileSize(pickedFile.size),
                    'ZIP-архив Coach',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </AppText>
              </View>

              <IconButton
                icon="close"
                variant="ghost"
                size="sm"
                disabled={importMutation.isPending}
                onPress={resetPickedFile}
                accessibilityLabel="Убрать выбранный файл"
              />
            </View>
          ) : (
            <Pressable
              onPress={() => void handlePickFile()}
              disabled={importMutation.isPending}
              accessibilityRole="button"
              accessibilityLabel="Выбрать ZIP-архив бэкапа"
              style={({ pressed }) => [
                styles.pickBox,
                {
                  backgroundColor: theme.colors.input,
                  borderColor: theme.colors.borderStrong,
                },
                pressed && styles.pressed,
              ]}
            >
              <View
                style={[
                  styles.pickIcon,
                  { backgroundColor: theme.colors.accentSoft },
                ]}
              >
                <Ionicons
                  name="cloud-upload-outline"
                  size={26}
                  color={theme.colors.accent}
                />
              </View>

              <AppText variant="bodyStrong" align="center">
                Выбрать ZIP-архив
              </AppText>
              <AppText variant="caption" tone="muted" align="center">
                Нажми, чтобы открыть файлы устройства
              </AppText>
            </Pressable>
          )}

          <View style={styles.modeBlock}>
            <AppText variant="overline" tone="secondary">
              РЕЖИМ ИМПОРТА
            </AppText>

            <SegmentedControl<ImportMode>
              options={[
                { value: 'merge', label: 'Добавить' },
                { value: 'replace', label: 'Заменить' },
              ]}
              value={mode}
              onChange={(nextMode) => {
                if (importMutation.isPending) {
                  return
                }

                setMode(nextMode)
                setImportError('')
              }}
            />

            <View
              style={[
                styles.modeNote,
                {
                  backgroundColor:
                    mode === 'replace'
                      ? theme.colors.dangerSoft
                      : theme.colors.input,
                  borderColor:
                    mode === 'replace'
                      ? theme.colors.danger
                      : theme.colors.border,
                },
              ]}
            >
              <Ionicons
                name={
                  mode === 'replace'
                    ? 'warning-outline'
                    : 'git-merge-outline'
                }
                size={16}
                color={
                  mode === 'replace'
                    ? theme.colors.danger
                    : theme.colors.textSecondary
                }
                style={styles.modeIcon}
              />
              <AppText
                variant="caption"
                tone={mode === 'replace' ? 'danger' : 'secondary'}
                style={styles.flex}
              >
                {modeInfo?.description}
              </AppText>
            </View>
          </View>

          {importError ? (
            <View
              style={[
                styles.errorBox,
                { backgroundColor: theme.colors.dangerSoft },
              ]}
            >
              <Ionicons
                name="alert-circle-outline"
                size={18}
                color={theme.colors.danger}
              />
              <AppText variant="caption" tone="danger" style={styles.flex}>
                {importError}
              </AppText>
            </View>
          ) : null}

          <Button
            label={
              mode === 'replace'
                ? 'Заменить данные из бэкапа'
                : 'Добавить данные из бэкапа'
            }
            icon="cloud-upload-outline"
            variant={mode === 'replace' ? 'danger' : 'primary'}
            fullWidth
            loading={importMutation.isPending}
            disabled={!pickedFile || exporting !== null}
            onPress={handleImport}
          />

          <AppText variant="caption" tone="muted">
            Email, пароль и активная сессия не меняются. Перед заменой
            приложение попросит подтверждение.
          </AppText>
        </Card>
      </View>

      {/* Состав архива */}
      <View style={styles.section}>
        <SectionHeader title="Что внутри бэкапа" />

        <Card padding="sm">
          <ListRow
            icon="person-outline"
            title="Профиль и настройки"
            subtitle="Личные данные, цель, часовой пояс, аватар"
          />
          <Divider />
          <ListRow
            icon="barbell-outline"
            title="Тренировки"
            subtitle="Программы, дни, упражнения, история и подходы"
          />
          <Divider />
          <ListRow
            icon="calendar-outline"
            title="Календарь и замеры"
            subtitle="Запланированные тренировки, вес и обхваты"
          />
          <Divider />
          <ListRow
            icon="restaurant-outline"
            title="Питание"
            subtitle="Продукты, цели КБЖУ и дневник"
          />
          <Divider />
          <ListRow
            icon="images-outline"
            title="Фото прогресса"
            subtitle="Приватные снимки и заметки к ним"
          />
          <Divider />
          <ListRow
            icon="key-outline"
            title="Без пароля и токенов"
            subtitle="Пароль и токены в архив не попадают"
          />
        </Card>
      </View>

      {/* Итог импорта */}
      <Sheet
        visible={importResult !== null && summary !== null}
        onClose={() => setImportResult(null)}
        title="Импорт завершён"
        subtitle={
          importResult?.mode === 'replace'
            ? 'Данные аккаунта заменены данными из бэкапа'
            : 'Данные бэкапа добавлены к текущим'
        }
        footer={
          <Button
            label="Готово"
            fullWidth
            onPress={() => setImportResult(null)}
          />
        }
      >
        {importResult && summary ? (
          <>
            <View
              style={[
                styles.resultBanner,
                { backgroundColor: theme.colors.successSoft },
              ]}
            >
              <Ionicons
                name="checkmark-circle-outline"
                size={20}
                color={theme.colors.success}
              />
              <AppText variant="caption" tone="success" style={styles.flex}>
                {importResult.message}
              </AppText>
            </View>

            <View style={styles.resultBlock}>
              <AppText variant="overline" tone="secondary">
                ДОБАВЛЕНО
              </AppText>

              {summary.added.length === 0 ? (
                <AppText variant="caption" tone="muted">
                  Новых записей нет — в архиве не было данных, которых ещё нет
                  в аккаунте.
                </AppText>
              ) : (
                <View
                  style={[
                    styles.resultList,
                    {
                      backgroundColor: theme.colors.input,
                      borderColor: theme.colors.border,
                    },
                  ]}
                >
                  {summary.added.map((line, index) => (
                    <View key={line.key}>
                      {index > 0 ? <Divider /> : null}
                      <View style={styles.resultRow}>
                        <AppText
                          variant="body"
                          tone="secondary"
                          style={styles.flex}
                        >
                          {line.label}
                        </AppText>
                        <Badge label={`+${line.count}`} tone="success" />
                      </View>
                    </View>
                  ))}
                </View>
              )}
            </View>

            {summary.skipped.length > 0 ? (
              <View style={styles.resultBlock}>
                <AppText variant="overline" tone="secondary">
                  ПРОПУЩЕНО
                </AppText>

                <View
                  style={[
                    styles.resultList,
                    {
                      backgroundColor: theme.colors.input,
                      borderColor: theme.colors.border,
                    },
                  ]}
                >
                  {summary.skipped.map((line, index) => (
                    <View key={line.key}>
                      {index > 0 ? <Divider /> : null}
                      <View style={styles.resultRow}>
                        <AppText
                          variant="body"
                          tone="secondary"
                          style={styles.flex}
                        >
                          {line.label}
                        </AppText>
                        <Badge label={`${line.count}`} tone="neutral" />
                      </View>
                    </View>
                  ))}
                </View>

                <AppText variant="caption" tone="muted">
                  Пропущенные записи не затёрли твои текущие данные.
                </AppText>
              </View>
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
  pressed: {
    opacity: 0.85,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    marginBottom: theme.spacing.lg,
  },
  noteBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: theme.spacing.sm,
    borderWidth: 1,
    borderRadius: theme.radii.md,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.xl,
  },
  section: {
    gap: theme.spacing.md,
    marginBottom: theme.spacing.xl,
  },
  card: {
    gap: theme.spacing.md,
  },
  exportIntro: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: theme.spacing.md,
  },
  exportIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  csvBlock: {
    gap: theme.spacing.sm,
  },
  csvRow: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
  },
  successBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    borderRadius: theme.radii.md,
    padding: theme.spacing.md,
  },
  fileBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    borderWidth: 1,
    borderRadius: theme.radii.md,
    padding: theme.spacing.sm,
  },
  fileIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickBox: {
    alignItems: 'center',
    gap: theme.spacing.sm,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: theme.radii.md,
    paddingVertical: theme.spacing.xl,
    paddingHorizontal: theme.spacing.md,
  },
  pickIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  modeBlock: {
    gap: theme.spacing.sm,
  },
  modeNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: theme.spacing.sm,
    borderWidth: 1,
    borderRadius: theme.radii.md,
    padding: theme.spacing.md,
  },
  modeIcon: {
    marginTop: 1,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: theme.spacing.sm,
    borderRadius: theme.radii.md,
    padding: theme.spacing.md,
  },
  resultBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    borderRadius: theme.radii.md,
    padding: theme.spacing.md,
  },
  resultBlock: {
    gap: theme.spacing.sm,
  },
  resultList: {
    borderWidth: 1,
    borderRadius: theme.radii.md,
    paddingHorizontal: theme.spacing.md,
  },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    paddingVertical: 11,
  },
}))
