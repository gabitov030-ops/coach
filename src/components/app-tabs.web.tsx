// Навигация между основными вкладками Coach (web).

import { NativeTabs } from 'expo-router/native-tabs'

import { useTheme } from '@/theme'

export default function AppTabs() {
  const theme = useTheme()

  return (
    <NativeTabs
      backgroundColor={theme.colors.background}
      indicatorColor={theme.colors.accentSoft}
      labelStyle={{
        selected: {
          color: theme.colors.accent,
        },
      }}
    >
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Icon
          sf={{ default: 'house', selected: 'house.fill' }}
          md="home"
          selectedColor={theme.colors.accent}
        />
        <NativeTabs.Trigger.Label>Главная</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="workouts">
        <NativeTabs.Trigger.Icon
          sf="dumbbell"
          md="fitness_center"
          selectedColor={theme.colors.accent}
        />
        <NativeTabs.Trigger.Label>Тренировки</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="nutrition">
        <NativeTabs.Trigger.Icon
          sf="fork.knife"
          md="restaurant"
          selectedColor={theme.colors.accent}
        />
        <NativeTabs.Trigger.Label>Питание</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="statistics">
        <NativeTabs.Trigger.Icon
          sf="chart.bar.fill"
          md="bar_chart"
          selectedColor={theme.colors.accent}
        />
        <NativeTabs.Trigger.Label>Статистика</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="profile">
        <NativeTabs.Trigger.Icon
          sf="person.crop.circle.fill"
          md="person"
          selectedColor={theme.colors.accent}
        />
        <NativeTabs.Trigger.Label>Профиль</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  )
}
