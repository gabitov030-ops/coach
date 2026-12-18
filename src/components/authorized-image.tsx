// Изображение с защищённого endpoint: добавляет access-токен к запросу.
// На web expo-image сам скачивает картинку с заголовком через fetch.

import { Image, type ImageContentFit, type ImageStyle } from 'expo-image'
import { useEffect, useState } from 'react'
import type { StyleProp } from 'react-native'

import { resolveMediaUrl } from '@/config/api'
import { getAccessToken } from '@/lib/token-storage'
import { useTheme } from '@/theme'

type AuthorizedImageProps = {
  /** Путь вида /users/progress-photos/1/image. */
  path: string
  style?: StyleProp<ImageStyle>
  contentFit?: ImageContentFit
  transition?: number
  accessibilityLabel?: string
}

export function AuthorizedImage({
  path,
  style,
  contentFit = 'cover',
  transition = 180,
  accessibilityLabel,
}: AuthorizedImageProps) {
  const theme = useTheme()
  const [token, setToken] = useState<string | null | undefined>(undefined)
  const uri = resolveMediaUrl(path)

  useEffect(() => {
    let active = true

    getAccessToken()
      .then((value) => {
        if (active) {
          setToken(value)
        }
      })
      .catch(() => {
        if (active) {
          setToken(null)
        }
      })

    return () => {
      active = false
    }
  }, [])

  const ready = Boolean(uri) && token !== undefined

  return (
    <Image
      source={
        ready
          ? {
              uri: uri as string,
              headers: token
                ? { Authorization: `Bearer ${token}` }
                : undefined,
            }
          : null
      }
      style={[
        style,
        ready ? null : { backgroundColor: theme.colors.surfaceElevated },
      ]}
      contentFit={contentFit}
      transition={transition}
      accessibilityLabel={accessibilityLabel}
    />
  )
}
