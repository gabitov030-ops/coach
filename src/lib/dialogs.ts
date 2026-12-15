// Диалоги Coach. На телефоне это нативные Alert, в web — браузерные,
// потому что Alert.alert в react-native-web ничего не показывает.

import { Alert, Platform } from 'react-native'

export function showMessage(title: string, message?: string) {
  const text = message ? `${title}\n\n${message}` : title

  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined') {
      window.alert(text)
    }
    return
  }

  Alert.alert(title, message)
}

type ConfirmOptions = {
  title: string
  message?: string
  confirmLabel?: string
  cancelLabel?: string
  destructive?: boolean
  onConfirm: () => void | Promise<void>
}

export function confirmAction({
  title,
  message,
  confirmLabel = 'Удалить',
  cancelLabel = 'Отмена',
  destructive = true,
  onConfirm,
}: ConfirmOptions) {
  if (Platform.OS === 'web') {
    const text = message ? `${title}\n\n${message}` : title

    if (typeof window === 'undefined' || window.confirm(text)) {
      void onConfirm()
    }
    return
  }

  Alert.alert(title, message, [
    { text: cancelLabel, style: 'cancel' },
    {
      text: confirmLabel,
      style: destructive ? 'destructive' : 'default',
      onPress: () => void onConfirm(),
    },
  ])
}
