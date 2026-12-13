// Брендовая заставка Coach.
// Показывается поверх приложения, пока восстанавливается сессия.

import * as SplashScreen from 'expo-splash-screen'
import { useEffect, useState } from 'react'
import {
  Animated,
  Easing,
  StyleSheet,
  Text,
  View,
} from 'react-native'

import { useTheme } from '@/theme'

export function AnimatedSplashOverlay() {
  const theme = useTheme()
  const [visible, setVisible] = useState(true)
  // Значения анимации создаём лениво через useState: React Compiler
  // не разрешает читать ref.current во время рендера.
  const [opacity] = useState(() => new Animated.Value(1))
  const [scale] = useState(() => new Animated.Value(0.94))

  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {
      // На web нативной заставки нет.
    })

    Animated.sequence([
      Animated.timing(scale, {
        toValue: 1,
        duration: 420,
        easing: Easing.out(Easing.back(1.4)),
        useNativeDriver: true,
      }),
      Animated.delay(420),
      Animated.timing(opacity, {
        toValue: 0,
        duration: 320,
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (finished) {
        setVisible(false)
      }
    })
  }, [opacity, scale])

  if (!visible) {
    return null
  }

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.overlay,
        { backgroundColor: theme.colors.background, opacity },
      ]}
    >
      <Animated.View
        style={[
          styles.logo,
          {
            backgroundColor: theme.colors.accent,
            transform: [{ scale }],
          },
        ]}
      >
        <Text style={styles.logoText}>C</Text>
      </Animated.View>

      <View style={styles.words}>
        <Text style={[styles.brand, { color: theme.colors.text }]}>
          COACH
        </Text>
        <Text style={[styles.tagline, { color: theme.colors.textMuted }]}>
          TRAIN SMARTER. BECOME BETTER.
        </Text>
      </View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 18,
    zIndex: 1000,
  },
  logo: {
    width: 78,
    height: 78,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoText: {
    color: '#FFFFFF',
    fontSize: 44,
    fontWeight: '800',
    marginTop: -4,
  },
  words: {
    alignItems: 'center',
    gap: 7,
  },
  brand: {
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: 6,
  },
  tagline: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 2.4,
  },
})
