// Дизайн-токены Coach.
// Здесь описаны обе палитры и общие размеры, чтобы экраны не дублировали цвета.

export type ThemeMode = 'light' | 'dark' | 'system'
export type ResolvedThemeMode = 'light' | 'dark'

export type AppColors = {
  background: string
  backgroundAlt: string
  surface: string
  surfaceElevated: string
  surfacePressed: string
  border: string
  borderStrong: string
  text: string
  textSecondary: string
  textMuted: string
  accent: string
  accentStrong: string
  accentSoft: string
  onAccent: string
  success: string
  successSoft: string
  warning: string
  warningSoft: string
  danger: string
  dangerSoft: string
  info: string
  infoSoft: string
  input: string
  overlay: string
  chartGrid: string
}

export type AppShadows = {
  card: {
    shadowColor: string
    shadowOpacity: number
    shadowRadius: number
    shadowOffset: { width: number; height: number }
    elevation: number
  }
  floating: {
    shadowColor: string
    shadowOpacity: number
    shadowRadius: number
    shadowOffset: { width: number; height: number }
    elevation: number
  }
}

export type AppTheme = {
  mode: ResolvedThemeMode
  isDark: boolean
  colors: AppColors
  spacing: typeof spacing
  radii: typeof radii
  typography: typeof typography
  shadows: AppShadows
}

const darkColors: AppColors = {
  background: '#0A0910',
  backgroundAlt: '#0F0D17',
  surface: '#15121E',
  surfaceElevated: '#1C1828',
  surfacePressed: '#241F31',
  border: '#2A2438',
  borderStrong: '#3B3450',
  text: '#F4F2FA',
  textSecondary: '#A39DAF',
  textMuted: '#6F6880',
  accent: '#A78BFA',
  accentStrong: '#8B5CF6',
  accentSoft: 'rgba(167, 139, 250, 0.14)',
  onAccent: '#150E24',
  success: '#4ADE80',
  successSoft: 'rgba(74, 222, 128, 0.13)',
  warning: '#FBBF24',
  warningSoft: 'rgba(251, 191, 36, 0.13)',
  danger: '#FB7185',
  dangerSoft: 'rgba(251, 113, 133, 0.14)',
  info: '#60A5FA',
  infoSoft: 'rgba(96, 165, 250, 0.14)',
  input: '#1A1625',
  overlay: 'rgba(4, 3, 9, 0.72)',
  chartGrid: '#2A2438',
}

const lightColors: AppColors = {
  background: '#F5F3FA',
  backgroundAlt: '#EDE9F6',
  surface: '#FFFFFF',
  surfaceElevated: '#FFFFFF',
  surfacePressed: '#F1ECFA',
  border: '#E3DDF0',
  borderStrong: '#CEC4E4',
  text: '#171022',
  textSecondary: '#665E78',
  textMuted: '#958DA6',
  accent: '#7C3AED',
  accentStrong: '#6D28D9',
  accentSoft: 'rgba(124, 58, 237, 0.10)',
  onAccent: '#FFFFFF',
  success: '#16A34A',
  successSoft: 'rgba(22, 163, 74, 0.12)',
  warning: '#D97706',
  warningSoft: 'rgba(217, 119, 6, 0.12)',
  danger: '#E11D48',
  dangerSoft: 'rgba(225, 29, 72, 0.10)',
  info: '#2563EB',
  infoSoft: 'rgba(37, 99, 235, 0.10)',
  input: '#F8F6FC',
  overlay: 'rgba(23, 16, 34, 0.42)',
  chartGrid: '#E3DDF0',
}

export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  huge: 40,
} as const

export const radii = {
  sm: 10,
  md: 14,
  lg: 18,
  xl: 24,
  xxl: 30,
  pill: 999,
} as const

export const typography = {
  display: { fontSize: 32, fontWeight: '800' as const, letterSpacing: -0.6 },
  title: { fontSize: 26, fontWeight: '800' as const, letterSpacing: -0.4 },
  heading: { fontSize: 20, fontWeight: '700' as const, letterSpacing: -0.2 },
  subtitle: { fontSize: 17, fontWeight: '700' as const },
  body: { fontSize: 15, fontWeight: '400' as const },
  bodyStrong: { fontSize: 15, fontWeight: '600' as const },
  label: { fontSize: 13, fontWeight: '600' as const },
  caption: { fontSize: 12, fontWeight: '500' as const },
  overline: {
    fontSize: 10,
    fontWeight: '700' as const,
    letterSpacing: 1.6,
  },
  number: { fontSize: 30, fontWeight: '800' as const, letterSpacing: -0.8 },
} as const

const darkShadows: AppShadows = {
  card: {
    shadowColor: '#000000',
    shadowOpacity: 0.28,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 0,
  },
  floating: {
    shadowColor: '#000000',
    shadowOpacity: 0.45,
    shadowRadius: 26,
    shadowOffset: { width: 0, height: 12 },
    elevation: 12,
  },
}

const lightShadows: AppShadows = {
  card: {
    shadowColor: '#3B2E5A',
    shadowOpacity: 0.08,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 2,
  },
  floating: {
    shadowColor: '#3B2E5A',
    shadowOpacity: 0.16,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 10,
  },
}

export const darkTheme: AppTheme = {
  mode: 'dark',
  isDark: true,
  colors: darkColors,
  spacing,
  radii,
  typography,
  shadows: darkShadows,
}

export const lightTheme: AppTheme = {
  mode: 'light',
  isDark: false,
  colors: lightColors,
  spacing,
  radii,
  typography,
  shadows: lightShadows,
}
