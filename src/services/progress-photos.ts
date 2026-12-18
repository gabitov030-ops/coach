// Фото прогресса: приватная галерея пользователя.

import { api } from '@/lib/api-client'
import type {
  ProgressPhoto,
  ProgressPhotoUpdate,
  ProgressPose,
} from '@/lib/progress-photos'

export type ProgressPhotoAsset = {
  uri: string
  fileName?: string | null
  mimeType?: string | null
  file?: File | null
}

export type UploadProgressPhotoInput = {
  asset: ProgressPhotoAsset
  takenDate: string
  pose: ProgressPose
  note?: string
}

export async function getProgressPhotos(): Promise<ProgressPhoto[]> {
  return api.get<ProgressPhoto[]>('/users/progress-photos')
}

export async function uploadProgressPhoto({
  asset,
  takenDate,
  pose,
  note = '',
}: UploadProgressPhotoInput): Promise<ProgressPhoto> {
  return api.uploadFile<ProgressPhoto>(
    '/users/progress-photos',
    {
      uri: asset.uri,
      name: asset.fileName || 'progress.jpg',
      mimeType: asset.mimeType || 'image/jpeg',
      file: asset.file ?? null,
    },
    {
      timeoutMs: 90_000,
      fields: {
        taken_date: takenDate,
        pose,
        note: note.trim(),
      },
    },
  )
}

export async function updateProgressPhoto(
  photoId: number,
  update: ProgressPhotoUpdate,
): Promise<ProgressPhoto> {
  return api.patch<ProgressPhoto>(
    `/users/progress-photos/${photoId}`,
    update,
  )
}

export async function deleteProgressPhoto(photoId: number): Promise<void> {
  await api.delete<{ message: string }>(
    `/users/progress-photos/${photoId}`,
  )
}
