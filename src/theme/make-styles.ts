// Хелпер для стилей, зависящих от темы.
// Позволяет описывать StyleSheet рядом с компонентом и пересоздавать его
// только при смене палитры.

import { useMemo } from 'react'
import {
  StyleSheet,
  type ImageStyle,
  type TextStyle,
  type ViewStyle,
} from 'react-native'

import { useTheme } from './theme-provider'
import type { AppTheme } from './tokens'

type NamedStyles = Record<string, ViewStyle | TextStyle | ImageStyle>

export function makeStyles<T extends NamedStyles>(
  factory: (theme: AppTheme) => T,
) {
  return function useStyles(): T {
    const theme = useTheme()

    return useMemo(() => StyleSheet.create(factory(theme)), [theme])
  }
}
