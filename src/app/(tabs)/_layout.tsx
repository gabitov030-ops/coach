
import { useRouter } from 'expo-router'
import { useEffect, useRef } from 'react'
import { Alert } from 'react-native'

import AppTabs from '@/components/app-tabs'
import { getActiveWorkoutSession } from '@/services/sessions'

// Навигация между основными вкладками Coach.
export default function TabsLayout() {
  const router = useRouter()

  // Не допускаем повторной проверки при обычных перерисовках.
  const hasCheckedActiveWorkout = useRef(false)

  // Проверяем, осталась ли незавершённая тренировка.
  useEffect(() => {
    if (hasCheckedActiveWorkout.current) {
      return
    }

    hasCheckedActiveWorkout.current = true

    let isMounted = true

    async function checkActiveWorkout() {
      try {
        const activeSession = await getActiveWorkoutSession()

        if (!isMounted || !activeSession) {
          return
        }

        // Предлагаем пользователю продолжить тренировку.
        Alert.alert(
          'Незавершённая тренировка',
          'У тебя осталась незавершённая тренировка. Хочешь продолжить её?',
          [
            {
              text: 'Позже',
              style: 'cancel',
            },
            {
              text: 'Продолжить',
              onPress: () => {
                router.push({
                  pathname: '/active-workout',
                  params: {
                    sessionId: String(activeSession.id),
                  },
                })
              },
            },
          ],
          {
            cancelable: true,
          },
        )
      } catch (error) {
        console.warn(
          'Не удалось проверить активную тренировку:',
          error,
        )
      }
    }

    void checkActiveWorkout()

    return () => {
      isMounted = false
    }
  }, [router])

  return <AppTabs />
}
