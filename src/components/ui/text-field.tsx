// Поле ввода Coach с подписью, подсказкой и ошибкой.

import { Ionicons } from '@expo/vector-icons'
import { useState } from 'react'
import {
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native'

import { useTheme } from '@/theme'

import { AppText } from './app-text'

type TextFieldProps = TextInputProps & {
  label?: string
  hint?: string
  error?: string
  rightIcon?: keyof typeof Ionicons.glyphMap
  onRightIconPress?: () => void
}

export function TextField({
  label,
  hint,
  error,
  rightIcon,
  onRightIconPress,
  secureTextEntry,
  multiline,
  style,
  onFocus,
  onBlur,
  ...rest
}: TextFieldProps) {
  const theme = useTheme()
  const [isFocused, setIsFocused] = useState(false)
  const [isSecureHidden, setIsSecureHidden] = useState(true)

  const isPassword = Boolean(secureTextEntry)
  const shouldHide = isPassword && isSecureHidden

  return (
    <View style={styles.wrapper}>
      {label ? (
        <AppText variant="overline" tone="secondary" style={styles.label}>
          {label}
        </AppText>
      ) : null}

      <View
        style={[
          styles.inputWrapper,
          {
            backgroundColor: theme.colors.input,
            borderColor: error
              ? theme.colors.danger
              : isFocused
                ? theme.colors.accent
                : theme.colors.border,
            borderRadius: theme.radii.md,
            minHeight: multiline ? 104 : 54,
          },
        ]}
      >
        <TextInput
          {...rest}
          secureTextEntry={shouldHide}
          multiline={multiline}
          onFocus={(event) => {
            setIsFocused(true)
            onFocus?.(event)
          }}
          onBlur={(event) => {
            setIsFocused(false)
            onBlur?.(event)
          }}
          placeholderTextColor={theme.colors.textMuted}
          style={[
            styles.input,
            {
              color: theme.colors.text,
              fontSize: 15,
              paddingTop: multiline ? 14 : 0,
              textAlignVertical: multiline ? 'top' : 'center',
            },
            style,
          ]}
        />

        {isPassword || rightIcon ? (
          <Pressable
            onPress={
              isPassword
                ? () => setIsSecureHidden((value) => !value)
                : onRightIconPress
            }
            hitSlop={10}
            style={styles.rightIcon}
          >
            <Ionicons
              name={
                isPassword
                  ? shouldHide
                    ? 'eye-outline'
                    : 'eye-off-outline'
                  : (rightIcon as keyof typeof Ionicons.glyphMap)
              }
              size={20}
              color={theme.colors.textMuted}
            />
          </Pressable>
        ) : null}
      </View>

      {error ? (
        <AppText variant="caption" tone="danger" style={styles.hint}>
          {error}
        </AppText>
      ) : hint ? (
        <AppText variant="caption" tone="muted" style={styles.hint}>
          {hint}
        </AppText>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  wrapper: {
    gap: 7,
  },
  label: {
    marginLeft: 2,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    paddingHorizontal: 16,
  },
  input: {
    flex: 1,
    paddingVertical: 0,
  },
  rightIcon: {
    paddingLeft: 10,
  },
  hint: {
    marginLeft: 2,
  },
})
