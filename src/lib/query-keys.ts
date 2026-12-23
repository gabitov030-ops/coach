// Ключи запросов TanStack Query.
// Держим их в одном месте, чтобы инвалидация была предсказуемой.

export const queryKeys = {
  auth: {
    me: ['auth', 'me'] as const,
  },
  profile: {
    details: ['profile'] as const,
  },
  measurements: {
    list: ['measurements'] as const,
  },
  progressPhotos: {
    list: ['progress-photos'] as const,
  },
  programTemplates: {
    list: ['program-templates'] as const,
  },
  programs: {
    list: ['programs'] as const,
    days: (programId: number) => ['programs', programId, 'days'] as const,
    exercises: (dayId: number) =>
      ['programs', 'days', dayId, 'exercises'] as const,
  },
  sessions: {
    recent: (limit: number) => ['sessions', 'recent', limit] as const,
    active: ['sessions', 'active'] as const,
    details: (sessionId: number) =>
      ['sessions', 'details', sessionId] as const,
    history: (from?: string, to?: string) =>
      ['sessions', 'history', from ?? null, to ?? null] as const,
  },
  statistics: {
    summary: (from?: string, to?: string) =>
      ['statistics', 'summary', from ?? null, to ?? null] as const,
    frequency: (from?: string, to?: string) =>
      ['statistics', 'frequency', from ?? null, to ?? null] as const,
    records: (from?: string, to?: string) =>
      ['statistics', 'records', from ?? null, to ?? null] as const,
    exercises: (from?: string, to?: string) =>
      ['statistics', 'exercises', from ?? null, to ?? null] as const,
    progress: (name: string, from?: string, to?: string) =>
      ['statistics', 'progress', name, from ?? null, to ?? null] as const,
    progressSummary: (from?: string, to?: string) =>
      ['statistics', 'progress-summary', from ?? null, to ?? null] as const,
    muscleGroups: (from?: string, to?: string) =>
      ['statistics', 'muscle-groups', from ?? null, to ?? null] as const,
    recovery: ['statistics', 'recovery'] as const,
  },
  nutrition: {
    day: (date: string) => ['nutrition', 'day', date] as const,
    foods: (search: string) => ['nutrition', 'foods', search] as const,
    history: (from: string, to: string) =>
      ['nutrition', 'history', from, to] as const,
    water: (date: string) => ['nutrition', 'water', date] as const,
    recipes: ['nutrition', 'recipes'] as const,
    mealTemplates: ['nutrition', 'meal-templates'] as const,
  },
  calendar: {
    all: ['calendar'] as const,
    range: (from: string, to: string) =>
      ['calendar', from, to] as const,
  },
  motivation: {
    overview: ['motivation'] as const,
  },
  notifications: {
    settings: ['notifications', 'settings'] as const,
    permission: ['notifications', 'permission'] as const,
  },
} as const
