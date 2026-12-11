// Работа с датами.
// Backend хранит даты в формате YYYY-MM-DD, а время — в UTC.

/** Локальная дата без сдвига часового пояса → YYYY-MM-DD. */
export function toApiDate(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}

/** YYYY-MM-DD → Date в локальной зоне. */
export function parseApiDate(value: string): Date {
  const [year, month, day] = value.slice(0, 10).split('-').map(Number)

  return new Date(year, (month || 1) - 1, day || 1)
}

/** Текущая дата в формате backend. */
export function todayApiDate(): string {
  return toApiDate(new Date())
}

/** Прибавить дни к дате backend. */
export function addDays(value: string, days: number): string {
  const date = parseApiDate(value)
  date.setDate(date.getDate() + days)

  return toApiDate(date)
}

/** Разница в днях между двумя датами backend. */
export function daysBetween(from: string, to: string): number {
  const start = parseApiDate(from).getTime()
  const end = parseApiDate(to).getTime()

  return Math.round((end - start) / 86_400_000)
}

/** Время из backend (UTC без суффикса) → Date. */
export function parseServerDateTime(value: string): Date {
  if (!value) {
    return new Date()
  }

  // SQLite отдаёт "2026-12-10 18:30:00" — это UTC.
  const normalized = value.includes('T') ? value : value.replace(' ', 'T')
  const withZone = /[zZ]|[+-]\d{2}:?\d{2}$/.test(normalized)
    ? normalized
    : `${normalized}Z`

  const date = new Date(withZone)

  return Number.isNaN(date.getTime()) ? new Date() : date
}

/** Понедельник текущей недели. */
export function startOfWeek(date: Date): Date {
  const result = new Date(date)
  const weekday = (result.getDay() + 6) % 7
  result.setDate(result.getDate() - weekday)
  result.setHours(0, 0, 0, 0)

  return result
}

/** Сетка месяца: 6 недель по 7 дней (понедельник — первый). */
export function getMonthGrid(
  year: number,
  month: number,
): Array<Array<Date>> {
  const first = new Date(year, month, 1)
  const cursor = startOfWeek(first)
  const weeks: Array<Array<Date>> = []

  for (let week = 0; week < 6; week += 1) {
    const days: Date[] = []

    for (let day = 0; day < 7; day += 1) {
      days.push(new Date(cursor))
      cursor.setDate(cursor.getDate() + 1)
    }

    weeks.push(days)
  }

  return weeks
}

/** Начало и конец месяца в формате backend. */
export function getMonthRange(
  year: number,
  month: number,
): { from: string; to: string } {
  const from = new Date(year, month, 1)
  const to = new Date(year, month + 1, 0)

  return { from: toApiDate(from), to: toApiDate(to) }
}
