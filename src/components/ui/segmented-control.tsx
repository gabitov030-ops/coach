// Переключатель сегментов (периоды, приёмы пищи и т.п.).

import { Pressable, ScrollView, StyleSheet, View } from 'react-native'

import { useTheme } from '@/theme'

import { AppText } from './app-text'

type SegmentOption<T extends string> = {
  value: T
  label: string
}

type SegmentedControlProps<T extends string> = {
  options: ReadonlyArray<SegmentOption<T>>
  value: T
  onChange: (value: T) => void
  scrollable?: boolean
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  scrollable = false,
}: SegmentedControlProps<T>) {
  const theme = useTheme()

  const content = options.map((option) => {
    const isSelected = option.value === value

    return (
      <Pressable
        key={option.value}
        onPress={() => onChange(option.value)}
        accessibilityRole="button"
        accessibilityState={{ selected: isSelected }}
        style={[
          styles.segment,
          {
            backgroundColor: isSelected
              ? theme.colors.surfaceElevated
              : 'transparent',
            borderRadius: theme.radii.sm,
          },
          isSelected ? theme.shadows.card : null,
        ]}
      >
        <AppText
          variant="label"
          tone={isSelected ? 'default' : 'muted'}
          numberOfLines={1}
        >
          {option.label}
        </AppText>
      </Pressable>
    )
  })

  if (scrollable) {
    return (
      <View
        style={[
          styles.container,
          {
            backgroundColor: theme.colors.input,
            borderRadius: theme.radii.md,
            borderColor: theme.colors.border,
          },
        ]}
      >
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
        >
          {content}
        </ScrollView>
      </View>
    )
  }

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: theme.colors.input,
          borderRadius: theme.radii.md,
          borderColor: theme.colors.border,
        },
      ]}
    >
      {content}
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    padding: 4,
    borderWidth: 1,
  },
  scrollContent: {
    flexDirection: 'row',
    gap: 2,
  },
  segment: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
})
