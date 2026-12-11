import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'

import {
  getCurrentUser,
  logout as clearAuthToken,
  type CoachUser,
} from '@/services/auth'

type AuthContextType = {
  user: CoachUser | null
  isLoading: boolean
  setAuthenticatedUser: (user: CoachUser) => void
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | undefined>(
  undefined
)

export function AuthProvider({
  children,
}: {
  children: ReactNode
}) {
  const [user, setUser] = useState<CoachUser | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  // При запуске восстанавливаем авторизацию.
  useEffect(() => {
    let isMounted = true

    async function restoreAuthentication() {
      try {
        const currentUser = await getCurrentUser()

        if (isMounted) {
          setUser(currentUser)
        }
      } catch (error) {
        console.warn(
          'Не удалось восстановить авторизацию:',
          error
        )

        if (isMounted) {
          setUser(null)
        }
      } finally {
        if (isMounted) {
          setIsLoading(false)
        }
      }
    }

    restoreAuthentication()

    return () => {
      isMounted = false
    }
  }, [])

  // Сохраняем пользователя после успешного входа.
  function setAuthenticatedUser(authenticatedUser: CoachUser) {
    setUser(authenticatedUser)
  }

  // Полностью завершаем пользовательскую сессию на устройстве.
  async function signOut() {
    await clearAuthToken()
    setUser(null)
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        setAuthenticatedUser,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

// Получение данных авторизации из любого экрана приложения.
export function useAuth() {
  const context = useContext(AuthContext)

  if (!context) {
    throw new Error(
      'useAuth должен использоваться внутри AuthProvider'
    )
  }

  return context
}