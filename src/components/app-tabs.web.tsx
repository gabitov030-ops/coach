
import { NativeTabs } from 'expo-router/native-tabs'
import { useColorScheme } from 'react-native'

import { Colors } from '@/constants/theme'

const PURPLE = '#A78BFA'

export default function AppTabs() {
  const scheme = useColorScheme()

  const colors = Colors[scheme === 'dark' ? 'dark' : 'light']

  return (
    <NativeTabs
      backgroundColor={colors.background}
      indicatorColor={colors.backgroundElement}
      labelStyle={{
        selected: {
          color: PURPLE,
        },
      }}
    >
      {/* Главная */}
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Icon
          sf={{
            default: 'house',
            selected: 'house.fill',
          }}
          md="home"
          selectedColor={PURPLE}
        />

        <NativeTabs.Trigger.Label>
          Главная
        </NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      {/* Тренировки */}
      <NativeTabs.Trigger name="workouts">
        <NativeTabs.Trigger.Icon
          sf="dumbbell"
          md="fitness_center"
          selectedColor={PURPLE}
        />

        <NativeTabs.Trigger.Label>
          Тренировки
        </NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      {/* Питание */}
      <NativeTabs.Trigger name="nutrition">
        <NativeTabs.Trigger.Icon
          sf="fork.knife"
          md="restaurant"
          selectedColor={PURPLE}
        />

        <NativeTabs.Trigger.Label>
          Питание
        </NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      {/* Статистика */}
      <NativeTabs.Trigger name="statistics">
        <NativeTabs.Trigger.Icon
          sf="chart.bar.fill"
          md="bar_chart"
          selectedColor={PURPLE}
        />

        <NativeTabs.Trigger.Label>
          Статистика
        </NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      {/* Профиль */}
      <NativeTabs.Trigger name="profile">
        <NativeTabs.Trigger.Icon
          sf="person.crop.circle.fill"
          md="person"
          selectedColor={PURPLE}
        />

        <NativeTabs.Trigger.Label>
          Профиль
        </NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      {/* Скрытый маршрут активной тренировки */}
      <NativeTabs.Trigger
        name="active-workout"
        hidden
      />

      {/* Скрытый маршрут шаблона Expo */}
      <NativeTabs.Trigger
        name="explore"
        hidden
      />
    </NativeTabs>
  )
}
