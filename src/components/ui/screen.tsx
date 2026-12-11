// Базовый экран: безопасные отступы, фон темы и прокрутка.

import type { ReactElement, ReactNode } from 'react'
import type { StyleProp, ViewStyle } from 'react-native'
import { ScrollView, StyleSheet, View } from 'react-native'
import {
  SafeAreaView,
  type Edge,
} from 'react-native-safe-area-context'

import { useTheme } from '@/theme'

type ScreenProps = {
  children: ReactNode
  scroll?: boolean
  padded?: boolean
  edges?: Edge[]
  contentContainerStyle?: StyleProp<ViewStyle>
  refreshControl?: ReactElement
}

export function Screen({
  children,
  scroll = true,
  padded = true,
  edges = ['top'],
  contentContainerStyle,
  refreshControl,
}: ScreenProps) {
  const theme = useTheme()

  const padding: ViewStyle = padded
    ? {
        paddingHorizontal: theme.spacing.xl,
        paddingTop: theme.spacing.md,
        paddingBottom: theme.spacing.huge,
      }
    : {}

  return (
    <SafeAreaView
      edges={edges}
      style={[styles.container, { backgroundColor: theme.colors.background }]}
    >
      {scroll ? (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[padding, contentContainerStyle]}
          keyboardShouldPersistTaps="handled"
          refreshControl={refreshControl}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.flex, padding, contentContainerStyle]}>
          {children}
        </View>
      )}
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
})
