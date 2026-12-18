// Корневой layout Coach: тема, кэш запросов и авторизация.

import { QueryClientProvider } from '@tanstack/react-query'
import {
  DarkTheme,
  DefaultTheme,
  Stack,
  ThemeProvider as RouterThemeProvider,
} from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import { useEffect, useMemo } from 'react'
import { ActivityIndicator, StyleSheet, View } from 'react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'

import { AnimatedSplashOverlay } from '@/components/animated-icon'
import AuthScreen from '@/components/auth-screen'
import { OfflineBanner } from '@/components/offline-banner'
import { AppText } from '@/components/ui'
import { WorkoutReminderSync } from '@/components/workout-reminder-sync'
import {
  AuthProvider,
  useAuth,
} from '@/contexts/auth-context'
import { queryClient } from '@/lib/query-client'
import { configureNotifications } from '@/services/notifications'
import { ThemeProvider, useTheme } from '@/theme'

// Не прячем системную заставку до первого кадра приложения.
void SplashScreen.preventAutoHideAsync().catch(() => {
  // На web нативной заставки нет.
})

function RootNavigator() {
  const theme = useTheme()
  const { user, isLoading, setAuthenticatedUser } = useAuth()

  const navigationTheme = useMemo(() => {
    const baseTheme = theme.isDark ? DarkTheme : DefaultTheme

    return {
      ...baseTheme,
      colors: {
        ...baseTheme.colors,
        primary: theme.colors.accent,
        background: theme.colors.background,
        card: theme.colors.surface,
        text: theme.colors.text,
        border: theme.colors.border,
        notification: theme.colors.danger,
      },
    }
  }, [theme])

  return (
    <RouterThemeProvider value={navigationTheme}>
      <StatusBar style={theme.isDark ? 'light' : 'dark'} />

      <AnimatedSplashOverlay />

      {isLoading ? (
        <View
          style={[
            styles.loading,
            { backgroundColor: theme.colors.background },
          ]}
        >
          <View
            style={[
              styles.loadingLogo,
              { backgroundColor: theme.colors.accent },
            ]}
          >
            <AppText style={styles.loadingLogoText}>C</AppText>
          </View>

          <ActivityIndicator color={theme.colors.accent} />

          <AppText variant="caption" tone="muted">
            Загружаем Coach…
          </AppText>
        </View>
      ) : !user ? (
        <AuthScreen onAuthenticated={setAuthenticatedUser} />
      ) : (
        <>
          <WorkoutReminderSync />

          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: theme.colors.background },
              animation: 'slide_from_right',
            }}
          >
            <Stack.Screen name="(tabs)" />
            <Stack.Screen
              name="active-workout"
              options={{ gestureEnabled: false }}
            />
            <Stack.Screen name="calendar" />
            <Stack.Screen name="achievements" />
            <Stack.Screen name="measurements" />
            <Stack.Screen name="progress-photos" />
            <Stack.Screen name="backup" />
            <Stack.Screen name="workout-summary" />
          </Stack>
        </>
      )}
    </RouterThemeProvider>
  )
}

export default function RootLayout() {
  useEffect(() => {
    configureNotifications()
  }, [])

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <RootNavigator />
            <OfflineBanner />
          </AuthProvider>
        </QueryClientProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  )
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
  },
  loadingLogo: {
    width: 64,
    height: 64,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  loadingLogoText: {
    color: '#FFFFFF',
    fontSize: 38,
    fontWeight: '800',
    marginTop: -4,
  },
})
