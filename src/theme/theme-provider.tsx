// Провайдер темы Coach.
// Хранит выбранный режим (система / тёмная / светлая) и отдаёт токены экранам.

import AsyncStorage from '@react-native-async-storage/async-storage'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { useColorScheme } from 'react-native'

import {
  darkTheme,
  lightTheme,
  type AppTheme,
  type ResolvedThemeMode,
  type ThemeMode,
} from './tokens'

const STORAGE_KEY = 'coach_theme_mode'

type ThemeContextValue = {
  theme: AppTheme
  mode: ThemeMode
  resolvedMode: ResolvedThemeMode
  isReady: boolean
  setMode: (mode: ThemeMode) => void
  toggleTheme: () => void
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

function isThemeMode(value: string | null): value is ThemeMode {
  return value === 'light' || value === 'dark' || value === 'system'
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const systemScheme = useColorScheme()
  const [mode, setModeState] = useState<ThemeMode>('system')
  const [isReady, setIsReady] = useState(false)

  // Восстанавливаем выбор пользователя между запусками.
  useEffect(() => {
    let isMounted = true

    AsyncStorage.getItem(STORAGE_KEY)
      .then((savedMode) => {
        if (isMounted && isThemeMode(savedMode)) {
          setModeState(savedMode)
        }
      })
      .catch(() => {
        // Если настройку прочитать не удалось, остаёмся на системной теме.
      })
      .finally(() => {
        if (isMounted) {
          setIsReady(true)
        }
      })

    return () => {
      isMounted = false
    }
  }, [])

  const resolvedMode: ResolvedThemeMode =
    mode === 'system'
      ? systemScheme === 'light'
        ? 'light'
        : 'dark'
      : mode

  const theme = resolvedMode === 'light' ? lightTheme : darkTheme

  const setMode = useCallback((nextMode: ThemeMode) => {
    setModeState(nextMode)
    AsyncStorage.setItem(STORAGE_KEY, nextMode).catch(() => {
      // Настройка не критична: при ошибке тема просто не сохранится.
    })
  }, [])

  const toggleTheme = useCallback(() => {
    setMode(resolvedMode === 'dark' ? 'light' : 'dark')
  }, [resolvedMode, setMode])

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      mode,
      resolvedMode,
      isReady,
      setMode,
      toggleTheme,
    }),
    [theme, mode, resolvedMode, isReady, setMode, toggleTheme],
  )

  return (
    <ThemeContext.Provider value={value}>
      {children}
    </ThemeContext.Provider>
  )
}

export function useTheme(): AppTheme {
  const context = useContext(ThemeContext)

  if (!context) {
    throw new Error('useTheme должен использоваться внутри ThemeProvider')
  }

  return context.theme
}

export function useThemeSettings(): ThemeContextValue {
  const context = useContext(ThemeContext)

  if (!context) {
    throw new Error(
      'useThemeSettings должен использоваться внутри ThemeProvider',
    )
  }

  return context
}
