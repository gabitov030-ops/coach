// Текст Coach с вариантами типографики и цветами темы.

import { Text, type TextProps, type TextStyle } from 'react-native'

import { useTheme, type AppTheme } from '@/theme'

export type TextVariant =
  | 'display'
  | 'title'
  | 'heading'
  | 'subtitle'
  | 'body'
  | 'bodyStrong'
  | 'label'
  | 'caption'
  | 'overline'
  | 'number'

export type TextTone =
  | 'default'
  | 'secondary'
  | 'muted'
  | 'accent'
  | 'success'
  | 'warning'
  | 'danger'
  | 'onAccent'

function getToneColor(theme: AppTheme, tone: TextTone): string {
  switch (tone) {
    case 'secondary':
      return theme.colors.textSecondary
    case 'muted':
      return theme.colors.textMuted
    case 'accent':
      return theme.colors.accent
    case 'success':
      return theme.colors.success
    case 'warning':
      return theme.colors.warning
    case 'danger':
      return theme.colors.danger
    case 'onAccent':
      return theme.colors.onAccent
    default:
      return theme.colors.text
  }
}

type AppTextProps = TextProps & {
  variant?: TextVariant
  tone?: TextTone
  align?: TextStyle['textAlign']
}

export function AppText({
  variant = 'body',
  tone = 'default',
  align,
  style,
  children,
  ...rest
}: AppTextProps) {
  const theme = useTheme()

  return (
    <Text
      {...rest}
      style={[
        theme.typography[variant],
        variant === 'overline' ? { textTransform: 'uppercase' } : null,
        { color: getToneColor(theme, tone) },
        align ? { textAlign: align } : null,
        style,
      ]}
    >
      {children}
    </Text>
  )
}
