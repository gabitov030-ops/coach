import { useState } from 'react'

import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'

import {
  login,
  register,
  type CoachUser,
} from '@/services/auth'

type AuthScreenProps = {
  onAuthenticated: (user: CoachUser) => void
}

export default function AuthScreen({
  onAuthenticated,
}: AuthScreenProps) {
  const [isRegister, setIsRegister] = useState(false)

  const [nickname, setNickname] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit() {
    if (loading) return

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
        await register(
          nickname,
          email,
          password,
          confirmPassword
        )
      }

      // После регистрации или при обычном входе
      // получаем токен и сохраняем его через SecureStore.
      const user = await login(email, password)

      onAuthenticated(user)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Не удалось выполнить запрос.'
      )
    } finally {
      setLoading(false)
    }
  }

  function changeMode() {
    setIsRegister(!isRegister)
    setError('')
    setPassword('')
    setConfirmPassword('')
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.content}>

          <View style={styles.logoContainer}>
            <View style={styles.logo}>
              <Text style={styles.logoText}>C</Text>
            </View>

            <Text style={styles.brand}>COACH</Text>
            <Text style={styles.subtitle}>
              YOUR PERSONAL FITNESS SYSTEM
            </Text>
          </View>

          <View style={styles.form}>
            <Text style={styles.title}>
              {isRegister ? 'Создать аккаунт' : 'С возвращением'}
            </Text>

            <Text style={styles.description}>
              {isRegister
                ? 'Начни свой путь к лучшей версии себя.'
                : 'Войди, чтобы продолжить свой путь.'}
            </Text>

            {isRegister && (
              <View style={styles.inputGroup}>
                <Text style={styles.label}>НИКНЕЙМ</Text>

                <TextInput
                  value={nickname}
                  onChangeText={setNickname}
                  placeholder="Твой никнейм"
                  placeholderTextColor="#777789"
                  autoCapitalize="none"
                  maxLength={24}
                  style={styles.input}
                />
              </View>
            )}

            <View style={styles.inputGroup}>
              <Text style={styles.label}>EMAIL</Text>

              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="name@example.com"
                placeholderTextColor="#777789"
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                style={styles.input}
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>ПАРОЛЬ</Text>

              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="Минимум 8 символов"
                placeholderTextColor="#777789"
                secureTextEntry
                style={styles.input}
              />
            </View>

            {isRegister && (
              <View style={styles.inputGroup}>
                <Text style={styles.label}>
                  ПОВТОРИ ПАРОЛЬ
                </Text>

                <TextInput
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  placeholder="Повтори пароль"
                  placeholderTextColor="#777789"
                  secureTextEntry
                  style={styles.input}
                />
              </View>
            )}

            {!!error && (
              <View style={styles.errorContainer}>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            )}

            <Pressable
              onPress={handleSubmit}
              disabled={loading}
              style={({ pressed }) => [
                styles.submitButton,
                pressed && styles.buttonPressed,
                loading && styles.buttonDisabled,
              ]}
            >
              {loading ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.submitButtonText}>
                  {isRegister ? 'ЗАРЕГИСТРИРОВАТЬСЯ' : 'ВОЙТИ'}
                </Text>
              )}
            </Pressable>

            <View style={styles.switchContainer}>
              <Text style={styles.switchText}>
                {isRegister
                  ? 'Уже есть аккаунт? '
                  : 'Ещё нет аккаунта? '}
              </Text>

              <Pressable onPress={changeMode}>
                <Text style={styles.switchLink}>
                  {isRegister ? 'Войти' : 'Регистрация'}
                </Text>
              </Pressable>
            </View>
          </View>

          <Text style={styles.footer}>
            TRAIN SMARTER. BECOME BETTER.
          </Text>

        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0B0B12',
  },

  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 40,
  },

  content: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
  },

  logoContainer: {
    alignItems: 'center',
    marginBottom: 44,
  },

  logo: {
    width: 66,
    height: 66,
    borderRadius: 22,
    backgroundColor: '#A78BFA',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },

  logoText: {
    color: '#FFFFFF',
    fontSize: 38,
    fontWeight: '800',
  },

  brand: {
    color: '#FFFFFF',
    fontSize: 27,
    fontWeight: '800',
    letterSpacing: 5,
  },

  subtitle: {
    color: '#777789',
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 2,
    marginTop: 8,
  },

  form: {
    backgroundColor: '#151520',
    borderRadius: 26,
    padding: 24,
    borderWidth: 1,
    borderColor: '#252536',
  },

  title: {
    color: '#FFFFFF',
    fontSize: 25,
    fontWeight: '700',
    marginBottom: 9,
  },

  description: {
    color: '#9292A5',
    fontSize: 14,
    lineHeight: 21,
    marginBottom: 27,
  },

  inputGroup: {
    marginBottom: 19,
  },

  label: {
    color: '#A5A5B7',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: 9,
  },

  input: {
    height: 54,
    backgroundColor: '#1D1D2B',
    borderRadius: 13,
    borderWidth: 1,
    borderColor: '#303044',
    paddingHorizontal: 16,
    color: '#FFFFFF',
    fontSize: 14,
  },

  errorContainer: {
    backgroundColor: '#351D2A',
    borderRadius: 11,
    padding: 13,
    marginBottom: 17,
  },

  errorText: {
    color: '#FF8DAD',
    fontSize: 13,
    lineHeight: 19,
  },

  submitButton: {
    height: 55,
    borderRadius: 14,
    backgroundColor: '#A78BFA',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 5,
  },

  submitButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 1,
  },

  buttonPressed: {
    opacity: 0.8,
  },

  buttonDisabled: {
    opacity: 0.6,
  },

  switchContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 25,
    flexWrap: 'wrap',
  },

  switchText: {
    color: '#9292A5',
    fontSize: 13,
  },

  switchLink: {
    color: '#B69AFF',
    fontSize: 13,
    fontWeight: '700',
  },

  footer: {
    color: '#555568',
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 2,
    textAlign: 'center',
    marginTop: 30,
  },
})