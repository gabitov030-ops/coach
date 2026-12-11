// Экран входа и регистрации.

import { useState } from 'react'
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native'

import {
  AppText,
  Button,
  Card,
  SegmentedControl,
  TextField,
} from '@/components/ui'
import { API_BASE_URL } from '@/config/api'
import { login, register, type CoachUser } from '@/services/auth'
import { makeStyles, useTheme } from '@/theme'

type AuthMode = 'login' | 'register'

type AuthScreenProps = {
  onAuthenticated: (user: CoachUser) => void
}

export default function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const theme = useTheme()
  const styles = useStyles()

  const [mode, setMode] = useState<AuthMode>('login')
  const [nickname, setNickname] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const isRegister = mode === 'register'

  async function handleSubmit() {
    if (loading) {
      return
    }

    setError('')

    if (!email.trim() || !password) {
      setError('Заполни email и пароль.')
      return
    }

    if (isRegister) {
      if (nickname.trim().length < 3) {
        setError('Никнейм должен содержать минимум 3 символа.')
        return
      }

      if (password.length < 8) {
        setError('Пароль должен содержать минимум 8 символов.')
        return
      }

      if (password !== confirmPassword) {
        setError('Пароли не совпадают.')
        return
      }
    }

    try {
      setLoading(true)

      if (isRegister) {
        await register(nickname, email, password, confirmPassword)
      }

      // После регистрации сразу входим и сохраняем токен.
      const user = await login(email, password)
      onAuthenticated(user)
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : 'Не удалось выполнить запрос.',
      )
    } finally {
      setLoading(false)
    }
  }

  function changeMode(nextMode: AuthMode) {
    setMode(nextMode)
    setError('')
    setPassword('')
    setConfirmPassword('')
  }

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: theme.colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.content}>
          <View style={styles.hero}>
            <View style={styles.logo}>
              <AppText style={styles.logoText}>C</AppText>
            </View>

            <AppText style={styles.brand}>COACH</AppText>

            <AppText
              variant="overline"
              tone="muted"
              align="center"
              style={styles.tagline}
            >
              Train smarter. Become better.
            </AppText>
          </View>

          <Card style={styles.card}>
            <SegmentedControl<AuthMode>
              options={[
                { value: 'login', label: 'Вход' },
                { value: 'register', label: 'Регистрация' },
              ]}
              value={mode}
              onChange={changeMode}
            />

            <View style={styles.formHeader}>
              <AppText variant="heading">
                {isRegister ? 'Создать аккаунт' : 'С возвращением'}
              </AppText>

              <AppText variant="body" tone="secondary">
                {isRegister
                  ? 'Пара минут — и можно начинать тренироваться.'
                  : 'Войди, чтобы продолжить свой прогресс.'}
              </AppText>
            </View>

            <View style={styles.fields}>
              {isRegister ? (
                <TextField
                  label="Никнейм"
                  value={nickname}
                  onChangeText={setNickname}
                  placeholder="Как тебя звать?"
                  autoCapitalize="none"
                  autoCorrect={false}
                  maxLength={24}
                  textContentType="nickname"
                  returnKeyType="next"
                />
              ) : null}

              <TextField
                label="Email"
                value={email}
                onChangeText={setEmail}
                placeholder="name@example.com"
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                textContentType="emailAddress"
                returnKeyType="next"
              />

              <TextField
                label="Пароль"
                value={password}
                onChangeText={setPassword}
                placeholder={
                  isRegister ? 'Минимум 8 символов' : 'Твой пароль'
                }
                secureTextEntry
                autoCapitalize="none"
                textContentType={isRegister ? 'newPassword' : 'password'}
                returnKeyType={isRegister ? 'next' : 'done'}
                onSubmitEditing={isRegister ? undefined : handleSubmit}
              />

              {isRegister ? (
                <TextField
                  label="Повтори пароль"
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  placeholder="Ещё раз"
                  secureTextEntry
                  autoCapitalize="none"
                  textContentType="newPassword"
                  returnKeyType="done"
                  onSubmitEditing={handleSubmit}
                />
              ) : null}
            </View>

            {error ? (
              <View style={styles.error}>
                <AppText variant="caption" tone="danger">
                  {error}
                </AppText>
              </View>
            ) : null}

            <Button
              label={isRegister ? 'Создать аккаунт' : 'Войти'}
              onPress={handleSubmit}
              loading={loading}
              fullWidth
              size="lg"
            />
          </Card>

          <View style={styles.footer}>
            <AppText variant="caption" tone="muted" align="center">
              Продолжая, ты соглашаешься тренироваться осознанно :)
            </AppText>

            {__DEV__ ? (
              <AppText
                variant="caption"
                tone="muted"
                align="center"
                style={styles.devHint}
              >
                Сервер: {API_BASE_URL}
              </AppText>
            ) : null}
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

const useStyles = makeStyles((theme) => ({
  container: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: theme.spacing.xl,
    paddingVertical: theme.spacing.huge,
  },
  content: {
    width: '100%',
    maxWidth: 460,
    alignSelf: 'center',
    gap: theme.spacing.xxl,
  },
  hero: {
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  logo: {
    width: 68,
    height: 68,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.accent,
    marginBottom: theme.spacing.xs,
  },
  logoText: {
    color: '#FFFFFF',
    fontSize: 40,
    fontWeight: '800',
    marginTop: -4,
  },
  brand: {
    color: theme.colors.text,
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: 6,
  },
  tagline: {
    letterSpacing: 2.2,
  },
  card: {
    gap: theme.spacing.xl,
  },
  formHeader: {
    gap: 5,
  },
  fields: {
    gap: theme.spacing.lg,
  },
  error: {
    backgroundColor: theme.colors.dangerSoft,
    borderRadius: theme.radii.sm,
    padding: 12,
  },
  footer: {
    gap: theme.spacing.xs,
  },
  devHint: {
    opacity: 0.7,
  },
}))
