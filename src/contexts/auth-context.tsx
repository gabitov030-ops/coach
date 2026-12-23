// Глобальное состояние авторизации Coach.

import { useQueryClient } from '@tanstack/react-query'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

import { setUnauthorizedHandler } from '@/lib/api-client'
import {
  getCurrentUser,
  logout as clearAuthToken,
  type CoachUser,
} from '@/services/auth'
import {
  clearWorkoutReminders,
  resetPushRegistrationCache,
  unregisterPushDevice,
} from '@/services/notifications'

type AuthContextValue = {
  user: CoachUser | null
  isLoading: boolean
  setAuthenticatedUser: (user: CoachUser) => void
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [user, setUser] = useState<CoachUser | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  // 401 из любого запроса → выходим и показываем экран входа.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      resetPushRegistrationCache()
      setUser(null)
      queryClient.clear()
    })

    return () => setUnauthorizedHandler(null)
  }, [queryClient])

  // Восстанавливаем сессию при запуске приложения.
  useEffect(() => {
    let isMounted = true

    async function restoreAuthentication() {
      try {
        const currentUser = await getCurrentUser()

        if (isMounted) {
          setUser(currentUser)
        }
      } catch (error) {
        console.warn('Не удалось восстановить авторизацию:', error)

        if (isMounted) {
          setUser(null)
        }
      } finally {
        if (isMounted) {
          setIsLoading(false)
        }
      }
    }

    void restoreAuthentication()

    return () => {
      isMounted = false
    }
  }, [])

  const setAuthenticatedUser = useCallback(
    (authenticatedUser: CoachUser) => {
      // После смены аккаунта старые данные не должны оставаться в кэше,
      // а устройство перепривяжется к новому пользователю.
      resetPushRegistrationCache()
      queryClient.clear()
      setUser(authenticatedUser)
    },
    [queryClient],
  )

  const signOut = useCallback(async () => {
    // Отвязываем устройство, пока токен авторизации ещё действителен.
    await unregisterPushDevice()
    await clearWorkoutReminders()
    await clearAuthToken()
    queryClient.clear()
    setUser(null)
  }, [queryClient])

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      setAuthenticatedUser,
      signOut,
    }),
    [user, isLoading, setAuthenticatedUser, signOut],
  )

  return (
    <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
  )
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)

  if (!context) {
    throw new Error('useAuth должен использоваться внутри AuthProvider')
  }

  return context
}
