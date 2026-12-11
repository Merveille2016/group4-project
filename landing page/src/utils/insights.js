export const PERIODS = [
  { days: 1, label: 'Last 24 hours' },
  { days: 7, label: 'Last 7 days' },
  { days: 30, label: 'Last 30 days' },
  { days: 90, label: 'Last 90 days' },
]

export const periodLabel = (days) => PERIODS.find((p) => p.days === days)?.label || `Last ${days} days`

// Same wording as the chat answers: 45s, 2m 5s, 1h 10m, 5d 15h
export function duration(ms) {
  if (ms == null) return 'n/a'
  const seconds = Math.round(ms / 1000)
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return seconds % 60 ? `${minutes}m ${seconds % 60}s` : `${minutes}m`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return minutes % 60 ? `${hours}h ${minutes % 60}m` : `${hours}h`
  return hours % 24 ? `${Math.floor(hours / 24)}d ${hours % 24}h` : `${Math.floor(hours / 24)}d`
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
  '/dashboard/insights': 'Visitor insights',
  '/privacy': 'Privacy',
  '/account': 'Account',
}

export function pageName(page) {
  if (PAGE_NAMES[page]) return PAGE_NAMES[page]
  if (page.startsWith('/universities/')) return 'A school page'
  if (page.startsWith('/dashboard/insights/visits/')) return 'A visit timeline'
  return page
}

// Two letters for the round badge next to a name, or "?" for anonymous visitors
export function initials(person) {
  if (!person) return '?'
  const words = (person.name || person.email).split(/[\s@.]+/).filter(Boolean)
  return words.slice(0, 2).map((w) => w[0].toUpperCase()).join('')
}

// "Jane Doe", or a short tag for someone who never logged in
export const personName = (person, visitorId) => (person ? person.name || person.email : `Anonymous visitor ${visitorId.slice(-4)}`)

export const clockTime = (time) => new Date(time)
  .toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

const PROBLEM_NAMES = {
  failedCalls: ['failed submit', 'failed submits'],
  formErrors: ['form error', 'form errors'],
  rageClicks: ['rage click', 'rage clicks'],
  deadClicks: ['dead click', 'dead clicks'],
  jsErrors: ['page error', 'page errors'],
  emptySearches: ['search with no results', 'searches with no results'],
}

export const problemList = (problems) => Object.entries(PROBLEM_NAMES)
  .filter(([key]) => problems[key] > 0)
  .map(([key, [one, many]]) => plural(problems[key], one, many))

// Visit list filters for a funnel. stoppedFilter takes how many steps they
// finished, so the number of steps means they finished it all.
export const stoppedFilter = (funnel, step) => ({
  kind: 'stopped',
  funnel: funnel.id,
  stoppedAt: step,
  label: step === funnel.steps.length
    ? `${funnel.title}: finished`
    : `${funnel.title}: stopped before “${funnel.steps[step].name.toLowerCase()}”`,
})

export const reachedFilter = (funnel, step) => ({
  kind: 'reached',
  funnel: funnel.id,
  reached: step + 1,
  label: `${funnel.title}: got as far as “${funnel.steps[step].name.toLowerCase()}”`,
})
