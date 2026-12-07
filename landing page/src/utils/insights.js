export const PERIODS = [
  { days: 1, label: 'Last 24 hours' },
  { days: 7, label: 'Last 7 days' },
  { days: 30, label: 'Last 30 days' },
  { days: 90, label: 'Last 90 days' },
]

export const periodLabel = (days) => PERIODS.find((p) => p.days === days)?.label || `Last ${days} days`

// Same wording as the chat answers: 45s, 2m 5s, 1h 10m
export function duration(ms) {
  if (ms == null) return '–'
  const seconds = Math.round(ms / 1000)
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return seconds % 60 ? `${minutes}m ${seconds % 60}s` : `${minutes}m`
  return minutes % 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${Math.floor(minutes / 60)}h`
}

export const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`

const PAGE_NAMES = {
  '/': 'Home search',
  '/login': 'Log in',
  '/signup': 'Sign up',
  '/forgot-password': 'Forgot password',
  '/reset-password': 'Reset password',
  '/verify-email': 'Verify email',
  '/dashboard': 'Dashboard',
}

export const pageName = (page) => PAGE_NAMES[page] || page
