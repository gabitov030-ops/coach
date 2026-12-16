// Глобальный баннер отсутствия сети.
// React Query ставится на паузу, когда связь пропадает,
// и сам продолжает запросы после восстановления.

import { Ionicons } from '@expo/vector-icons'
import NetInfo, { type NetInfoState } from '@react-native-community/netinfo'
import { onlineManager } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import {
  Animated,
  Platform,
  StyleSheet,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useTheme } from '@/theme'

import { AppText } from './ui'

function hasConnection(state: NetInfoState): boolean {
  // isInternetReachable может быть null, пока идёт проверка.
  return state.isConnected !== false && state.isInternetReachable !== false
}

export function OfflineBanner() {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const [online, setOnline] = useState(true)
  const progress = useMemo(() => new Animated.Value(0), [])

  useEffect(() => {
    const apply = (state: NetInfoState) => {
      const next = hasConnection(state)

      setOnline(next)
      onlineManager.setOnline(next)
    }

    void NetInfo.fetch().then(apply).catch(() => undefined)

    return NetInfo.addEventListener(apply)
  }, [])

  useEffect(() => {
    Animated.timing(progress, {
      toValue: online ? 0 : 1,
      duration: 220,
      useNativeDriver: Platform.OS !== 'web',
    }).start()
  }, [online, progress])

  return (
    <Animated.View
      pointerEvents="none"
      aria-hidden={online}
      accessibilityLiveRegion="polite"
      accessibilityElementsHidden={online}
      importantForAccessibility={online ? 'no-hide-descendants' : 'auto'}
      style={[
        styles.wrapper,
        {
          top: insets.top + 8,
          opacity: progress,
          transform: [
            {
              translateY: progress.interpolate({
                inputRange: [0, 1],
                outputRange: [-16, 0],
              }),
            },
          ],
        },
      ]}
    >
      <View
        style={[
          styles.banner,
          {
            backgroundColor: theme.colors.dangerSoft,
            borderColor: theme.colors.danger,
          },
        ]}
      >
        <Ionicons
          name="cloud-offline-outline"
          size={18}
          color={theme.colors.danger}
        />

        <AppText variant="caption" style={{ color: theme.colors.danger }}>
          Нет подключения к интернету. Проверь сеть.
        </AppText>
      </View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 1000,
    elevation: 12,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
})
