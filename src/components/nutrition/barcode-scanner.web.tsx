// Панель сканера на web: камера недоступна, остаётся ручной ввод.

import { Ionicons } from '@expo/vector-icons'
import { Pressable, View } from 'react-native'

import { AppText } from '@/components/ui'
import { useTheme } from '@/theme'

import { BarcodeManualForm } from './barcode-manual-form'

export type BarcodeScannerPanelProps = {
  onDetected: (barcode: string) => void
  onCancel: () => void
}

export function BarcodeScannerPanel({
  onDetected,
  onCancel,
}: BarcodeScannerPanelProps) {
  const theme = useTheme()

  return (
    <View style={{ gap: 14 }}>
      <Pressable
        onPress={onCancel}
        hitSlop={8}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          alignSelf: 'flex-start',
        }}
      >
        <Ionicons
          name="arrow-back"
          size={16}
          color={theme.colors.textSecondary}
        />
        <AppText variant="label" tone="secondary">
          Вернуться к выбору
        </AppText>
      </Pressable>

      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          padding: 14,
          borderWidth: 1,
          borderColor: theme.colors.border,
          borderRadius: theme.radii.lg,
          backgroundColor: theme.colors.input,
        }}
      >
        <Ionicons
          name="barcode-outline"
          size={22}
          color={theme.colors.accent}
        />
        <AppText variant="caption" tone="muted" style={{ flex: 1 }}>
          На компьютере сканер камеры недоступен — введи штрихкод с упаковки
          вручную. На телефоне откроется камера.
        </AppText>
      </View>

      <BarcodeManualForm onSubmit={onDetected} />
    </View>
  )
}
