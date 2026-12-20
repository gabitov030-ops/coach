// Панель сканера штрихкодов (Android/iOS): камера expo-camera и ручной ввод.

import { Ionicons } from '@expo/vector-icons'
import { CameraView, useCameraPermissions } from 'expo-camera'
import { useEffect, useRef, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { AppText, Button } from '@/components/ui'
import { normalizeBarcode, validateBarcode } from '@/lib/nutrition'
import { useTheme } from '@/theme'

import { BarcodeManualForm } from './barcode-manual-form'

export type BarcodeScannerPanelProps = {
  onDetected: (barcode: string) => void
  onCancel: () => void
}

const SCAN_TYPES = ['ean13', 'ean8', 'upc_a', 'upc_e'] as const

export function BarcodeScannerPanel({
  onDetected,
  onCancel,
}: BarcodeScannerPanelProps) {
  const theme = useTheme()
  const [permission, requestPermission] = useCameraPermissions()
  const [handled, setHandled] = useState(false)
  const requestedOnce = useRef(false)

  // Спрашиваем доступ сразу при открытии сканера, но только один раз.
  useEffect(() => {
    if (
      permission &&
      !permission.granted &&
      permission.canAskAgain &&
      !requestedOnce.current
    ) {
      requestedOnce.current = true
      void requestPermission()
    }
  }, [permission, requestPermission])

  function handleScanned(data: string) {
    if (handled) {
      return
    }

    const normalized = normalizeBarcode(data)

    if (!normalized || validateBarcode(normalized)) {
      return
    }

    setHandled(true)
    onDetected(normalized)
  }

  const canScan = Boolean(permission?.granted)

  return (
    <View style={styles.container}>
      <Pressable onPress={onCancel} hitSlop={8} style={styles.backRow}>
        <Ionicons
          name="arrow-back"
          size={16}
          color={theme.colors.textSecondary}
        />
        <AppText variant="label" tone="secondary">
          Вернуться к выбору
        </AppText>
      </Pressable>

      {canScan ? (
        <View
          style={[
            styles.cameraFrame,
            {
              borderColor: theme.colors.border,
              backgroundColor: theme.colors.input,
            },
          ]}
        >
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: [...SCAN_TYPES] }}
            onBarcodeScanned={({ data }) => handleScanned(data)}
          />

          <View pointerEvents="none" style={styles.overlay}>
            <View
              style={[
                styles.scanBox,
                { borderColor: theme.colors.accent },
              ]}
            />
            <AppText variant="caption" tone="secondary" style={styles.hint}>
              Наведи камеру на штрихкод упаковки
            </AppText>
          </View>
        </View>
      ) : (
        <View
          style={[
            styles.permissionBox,
            {
              backgroundColor: theme.colors.input,
              borderColor: theme.colors.border,
              borderRadius: theme.radii.lg,
            },
          ]}
        >
          <Ionicons
            name="camera-outline"
            size={28}
            color={theme.colors.accent}
          />
          <AppText variant="bodyStrong">Нужен доступ к камере</AppText>
          <AppText variant="caption" tone="muted" style={styles.center}>
            {permission && !permission.canAskAgain
              ? 'Камера запрещена в настройках устройства. Штрихкод можно ввести вручную ниже.'
              : 'Разреши камеру, чтобы сканировать штрихкоды, или введи код вручную ниже.'}
          </AppText>

          {permission?.canAskAgain !== false ? (
            <Button
              label="Разрешить камеру"
              icon="camera-outline"
              variant="soft"
              onPress={() => void requestPermission()}
            />
          ) : null}
        </View>
      )}

      <View style={styles.dividerRow}>
        <View
          style={[styles.dividerLine, { backgroundColor: theme.colors.border }]}
        />
        <AppText variant="caption" tone="muted">
          или введи вручную
        </AppText>
        <View
          style={[styles.dividerLine, { backgroundColor: theme.colors.border }]}
        />
      </View>

      <BarcodeManualForm onSubmit={handleScanned} />
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    gap: 14,
  },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
  },
  cameraFrame: {
    height: 260,
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
  },
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    padding: 16,
  },
  scanBox: {
    width: 230,
    height: 130,
    borderWidth: 2,
    borderRadius: 14,
    backgroundColor: 'rgba(0, 0, 0, 0.12)',
  },
  hint: {
    textAlign: 'center',
  },
  permissionBox: {
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    padding: 20,
  },
  center: {
    textAlign: 'center',
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  dividerLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
  },
})
