// Полоса прогресса.

import { StyleSheet, View } from 'react-native'

import { useTheme } from '@/theme'

type ProgressBarProps = {
  value: number
  height?: number
  color?: string
  trackColor?: string
}

export function ProgressBar({
  value,
  height = 8,
  color,
  trackColor,
}: ProgressBarProps) {
  const theme = useTheme()
  const progress = Math.max(0, Math.min(1, value))

  return (
    <View
      style={[
        styles.track,
        {
          height,
          borderRadius: height / 2,
          backgroundColor: trackColor ?? theme.colors.input,
        },
      ]}
    >
      <View
        style={{
          width: `${progress * 100}%`,
          height: '100%',
          borderRadius: height / 2,
          backgroundColor: color ?? theme.colors.accent,
        }}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  track: {
    width: '100%',
    overflow: 'hidden',
  },
})
