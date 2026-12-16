// Кроссплатформенный шеринг: нативный Share и web Share API.
// Если браузер не умеет делиться, текст копируется в буфер обмена.

import { Platform, Share } from 'react-native'

export type ShareResult = 'shared' | 'copied' | 'cancelled' | 'failed'

async function copyToClipboard(message: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(message)
      return true
    } catch {
      // Ниже попробуем старый способ через скрытое поле.
    }
  }

  try {
    const textarea = document.createElement('textarea')
    textarea.value = message
    textarea.setAttribute('readonly', '')
    textarea.style.position = 'fixed'
    textarea.style.opacity = '0'
    document.body.appendChild(textarea)
    textarea.select()

    const copied = document.execCommand('copy')
    document.body.removeChild(textarea)

    return copied
  } catch {
    return false
  }
}

export async function shareText(
  title: string,
  message: string,
): Promise<ShareResult> {
  if (Platform.OS === 'web') {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title, text: message })
        return 'shared'
      } catch (error) {
        // Отмена выбора в системном окне — не ошибка.
        if (error instanceof Error && error.name === 'AbortError') {
          return 'cancelled'
        }

        // В desktop-браузерах Share API может быть недоступен:
        // в этом случае копируем текст.
      }
    }

    return (await copyToClipboard(message)) ? 'copied' : 'failed'
  }

  try {
    const result = await Share.share({ title, message })

    return result.action === Share.sharedAction ? 'shared' : 'cancelled'
  } catch {
    return 'failed'
  }
}
