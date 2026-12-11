
import { useColorScheme } from 'react-native'

import {
    DarkTheme,
    DefaultTheme,
    Stack,
    ThemeProvider,
} from 'expo-router'

import * as SplashScreen from 'expo-splash-screen'

import { AnimatedSplashOverlay } from '@/components/animated-icon'
import AuthScreen from '@/components/auth-screen'

import {
    AuthProvider,
    useAuth,
} from '@/contexts/auth-context'

import {
    ActivityIndicator,
    StyleSheet,
    Text,
    View,
} from 'react-native'

// Сохраняем системную заставку до готовности приложения.
void SplashScreen.preventAutoHideAsync()

// Основная часть приложения.
function AppContent() {
  const {
    user,
    isLoading,
    setAuthenticatedUser,
  } = useAuth()

  // Проверка авторизации при запуске.
  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#A78BFA" />
        <Text style={styles.loadingText}>
          Загружаем Coach...
        </Text>
      </View>
    )
  }

  // Если пользователь не авторизован — показываем вход.
  if (!user) {
    return (
      <AuthScreen
        onAuthenticated={setAuthenticatedUser}
      />
    )
  }

  // Навигация авторизованного пользователя.
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: {
          backgroundColor: '#0B0B12',
        },
      }}
    >
      <Stack.Screen name="(tabs)" />
      <Stack.Screen
        name="active-workout"
        options={{
          gestureEnabled: true,
        }}
      />
    </Stack>
  )
}

// Корневой экран Coach.
export default function RootLayout() {
  const colorScheme = useColorScheme()

  return (
    <ThemeProvider
      value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}
    >
      <AuthProvider>
        <View style={styles.container}>
          <AnimatedSplashOverlay />
          <AppContent />
        </View>
      </AuthProvider>
    </ThemeProvider>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0B0B12',
  },

  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#0B0B12',
  },

  loadingText: {
    color: '#9292A5',
    fontSize: 14,
    marginTop: 16,
  },
})
