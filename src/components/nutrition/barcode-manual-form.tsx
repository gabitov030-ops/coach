// Ручной ввод штрихкода: работает на web и при отказе от камеры.

import { useState } from 'react'
import { View } from 'react-native'

import { AppText, Button, TextField } from '@/components/ui'
import {
  normalizeBarcode,
  sanitizeBarcodeInput,
  validateBarcode,
} from '@/lib/nutrition'

type BarcodeManualFormProps = {
  onSubmit: (barcode: string) => void
  submitLabel?: string
}

export function BarcodeManualForm({
  onSubmit,
  submitLabel = 'Найти продукт',
}: BarcodeManualFormProps) {
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)

  function handleSubmit() {
    const normalized = normalizeBarcode(code)
    const validationError = normalized
      ? validateBarcode(normalized)
      : 'Введи штрихкод с упаковки.'

    if (validationError) {
      setError(validationError)
      return
    }

    setError(null)
    onSubmit(normalized)
  }

  return (
    <View style={{ gap: 12 }}>
      <TextField
        label="Штрихкод вручную"
        value={code}
        onChangeText={(value) => {
          setCode(sanitizeBarcodeInput(value))
          setError(null)
        }}
        placeholder="Например: 4601916007082"
        keyboardType="numeric"
        maxLength={14}
        error={error ?? undefined}
        hint={error ? undefined : '8–14 цифр под штрихкодом на упаковке'}
        rightIcon="barcode-outline"
        onSubmitEditing={handleSubmit}
        returnKeyType="search"
      />

      <Button
        label={submitLabel}
        icon="search"
        fullWidth
        onPress={handleSubmit}
      />
    </View>
  )
}

// Небольшая подсказка для экранных читалок и текстовых блоков.
export function BarcodeHint({ text }: { text: string }) {
  return (
    <AppText variant="caption" tone="muted">
      {text}
    </AppText>
  )
}
