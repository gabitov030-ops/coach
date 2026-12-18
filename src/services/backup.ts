// Экспорт и импорт данных Coach: ZIP-бэкап, CSV и восстановление.

import { Platform } from 'react-native'

import { api, apiDownloadFile } from '@/lib/api-client'
import type {
  BackupDataset,
  ImportBackupResult,
  ImportMode,
} from '@/lib/backup'

export type BackupFileAsset = {
  uri: string
  name: string
  mimeType?: string | null
  size?: number | null
  file?: File | null
}

type SavedFile = {
  fileName: string
}

function localTimestamp(): string {
  const now = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')

  return [
    now.getFullYear(),
    pad(now.getMonth() + 1),
    pad(now.getDate()),
  ].join('') +
    '-' +
    [pad(now.getHours()), pad(now.getMinutes()), pad(now.getSeconds())].join(
      '',
    )
}

// На web сохраняем Blob через скрытую ссылку — браузер предложит папку.
async function saveOnWeb(blob: Blob, fileName: string): Promise<void> {
  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    throw new Error('Скачивание файлов недоступно в этом окружении.')
  }

  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')

  link.href = url
  link.download = fileName
  link.rel = 'noopener'
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  link.remove()

  setTimeout(() => URL.revokeObjectURL(url), 15_000)
}

// На телефоне отдаём скачанный файл в системное меню «Поделиться»:
// оттуда его можно сохранить в «Файлы», Drive, отправить себе и т. д.
async function shareOnNative(
  uri: string,
  mimeType: string,
  dialogTitle: string,
  uti: string,
): Promise<void> {
  const Sharing = await import('expo-sharing')

  if (!(await Sharing.isAvailableAsync())) {
    throw new Error(
      'На этом устройстве недоступно системное меню «Поделиться».',
    )
  }

  await Sharing.shareAsync(uri, {
    mimeType,
    dialogTitle,
    ...(Platform.OS === 'ios' ? { UTI: uti } : {}),
  })
}

async function downloadAndSave(
  path: string,
  fallbackFileName: string,
  mimeType: string,
  dialogTitle: string,
  uti: string,
): Promise<SavedFile> {
  const downloaded = await apiDownloadFile(path, {
    fallbackFileName,
    timeoutMs: 180_000,
    accept: `${mimeType}, application/json`,
  })

  if (Platform.OS === 'web') {
    if (!downloaded.webBlob) {
      throw new Error('Сервер не вернул файл.')
    }

    await saveOnWeb(downloaded.webBlob, downloaded.fileName)
  } else {
    if (!downloaded.nativeUri) {
      throw new Error('Не удалось сохранить файл на устройстве.')
    }

    await shareOnNative(
      downloaded.nativeUri,
      mimeType,
      dialogTitle,
      uti,
    )
  }

  return { fileName: downloaded.fileName }
}

// Скачиваем полный ZIP-бэкап: JSON с данными, аватар и фото прогресса.
export async function exportBackup(): Promise<SavedFile> {
  return downloadAndSave(
    '/users/export',
    `coach-backup-${localTimestamp()}.zip`,
    'application/zip',
    'Сохранить бэкап Coach',
    'public.zip-archive',
  )
}

// Скачиваем CSV для Excel/таблиц: тренировки или замеры тела.
export async function exportBackupCsv(
  dataset: BackupDataset,
): Promise<SavedFile> {
  const label = dataset === 'workouts' ? 'workouts' : 'measurements'
  const title =
    dataset === 'workouts'
      ? 'Сохранить тренировки (CSV)'
      : 'Сохранить замеры (CSV)'

  return downloadAndSave(
    `/users/export/csv?type=${dataset}`,
    `coach-${label}-${localTimestamp()}.csv`,
    'text/csv',
    title,
    'public.comma-separated-values-text',
  )
}

// Отправляем ZIP-бэкап на сервер: mode=merge добавит данные,
// mode=replace заменит данные аккаунта.
export async function importBackup(
  asset: BackupFileAsset,
  mode: ImportMode,
): Promise<ImportBackupResult> {
  return api.uploadFile<ImportBackupResult>(
    '/users/import',
    {
      uri: asset.uri,
      name: asset.name || 'coach-backup.zip',
      mimeType: asset.mimeType || 'application/zip',
      file: asset.file ?? null,
    },
    {
      timeoutMs: 300_000,
      fields: { mode },
    },
  )
}
