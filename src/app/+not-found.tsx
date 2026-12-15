// Экран для неизвестных маршрутов и устаревших deep link.

import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { StyleSheet, View } from 'react-native'

import { AppText, Button, Screen } from '@/components/ui'
import { useTheme } from '@/theme'

export default function NotFoundScreen() {
  const theme = useTheme()

  return (
    <Screen scroll={false} edges={['top', 'bottom']}>
      <View style={styles.container}>
        <View
          style={[
            styles.icon,
            { backgroundColor: theme.colors.accentSoft },
          ]}
        >
          <Ionicons
            name="compass-outline"
            size={34}
            color={theme.colors.accent}
          />
        </View>

        <AppText variant="title" style={styles.center}>
          Экран не найден
        </AppText>

        <AppText variant="caption" tone="muted" style={styles.center}>
          Похоже, ссылка устарела или страница была перемещена.
        </AppText>

        <Button
          label="На главную"
          icon="home-outline"
          onPress={() => router.replace('/')}
          style={styles.button}
        />
      </View>
    </Screen>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  icon: {
    width: 76,
    height: 76,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  center: {
    textAlign: 'center',
  },
  button: {
    marginTop: 8,
    minWidth: 180,
  },
})
