// Профиль пользователя.

import { api } from '@/lib/api-client'

export type ProfileSex = 'male' | 'female' | null

export type ProfileGoal =
  | 'muscle_gain'
  | 'weight_loss'
  | 'maintenance'
  | 'productivity'
  | 'custom'

export type CoachProfile = {
  age: number | null
  height: number | null
  weight: number | null
  sex: ProfileSex | null
  goal: ProfileGoal
  custom_goal: string | null
  timezone: string
  avatar_url: string | null
}

export type SaveProfileData = {
  age: number | null
  height: number | null
  weight: number | null
  sex: ProfileSex | null
  goal: ProfileGoal
  custom_goal?: string | null
  timezone?: string
}

export type AvatarAsset = {
  uri: string
  fileName?: string | null
  mimeType?: string | null
  file?: File | null
}

export async function getProfile(): Promise<CoachProfile> {
  return api.get<CoachProfile>('/users/profile')
}

export async function saveProfile(
  profile: SaveProfileData,
): Promise<CoachProfile> {
  const result = await api.post<{
    message: string
    profile: CoachProfile
  }>('/users/profile', {
    ...profile,
    timezone: profile.timezone ?? 'Europe/Moscow',
    custom_goal: profile.custom_goal ?? null,
  })

  return result.profile
}

export async function uploadAvatar(
  asset: AvatarAsset,
): Promise<string> {
  const formData = new FormData()

  if (asset.file) {
    // Web: ImagePicker отдаёт готовый File.
    formData.append('file', asset.file)
  } else {
    formData.append('file', {
      uri: asset.uri,
      name: asset.fileName || 'avatar.jpg',
      type: asset.mimeType || 'image/jpeg',
    } as unknown as Blob)
  }

  const result = await api.post<{
    message: string
    avatar_url: string
  }>('/users/profile/avatar', formData, { timeoutMs: 60_000 })

  return result.avatar_url
}

export async function deleteAvatar(): Promise<void> {
  await api.delete<{ message: string }>('/users/profile/avatar')
}
