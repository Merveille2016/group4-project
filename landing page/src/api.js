import { flush, track } from './tracking/tracker'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000'

export class AuthError extends Error {}

let refreshing = null

// Several requests can hit a 401 at once, so they all wait on the same refresh
function refreshSession() {
  refreshing ??= fetch(`${API_URL}/api/auth/refresh`, { method: 'POST', credentials: 'include' })
    .then((res) => res.ok)
    .catch(() => false)
    .finally(() => { refreshing = null })
  return refreshing
}

// credentials: 'include' sends the session cookie to the backend on every call
async function request(path, { method = 'GET', body, fallbackError, refresh = true } = {}) {
  const send = () => fetch(`${API_URL}${path}`, {
    method,
    credentials: 'include',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })

  let res
  try {
    res = await send()
    // The session times out quickly, the refresh cookie keeps the login going
    if (res.status === 401 && refresh && await refreshSession()) res = await send()
  } catch {
    if (method !== 'GET') track('api_call', { endpoint: path, method, status: 0 })
    throw new Error('Could not reach the server. Make sure the backend is running.')
  }

  const data = await res.json().catch(() => ({}))
  // Form submits (login, sign up, resets) show where people get stuck
  if (method !== 'GET') track('api_call', { endpoint: path, method, status: res.status, message: res.ok ? undefined : data.message })
  if (res.status === 401) throw new AuthError(data.message || 'Your session has expired.')
  // The body goes with the error so pages can read flags like emailNotVerified
  if (!res.ok) throw Object.assign(new Error(data.message || fallbackError), { data })
  return data
}

export function meRequest({ refresh = true } = {}) {
  return request('/api/auth/me', { refresh })
}

export function dashboardRequest() {
  return request('/api/admin/secret-dashboard', { fallbackError: 'Could not load the dashboard.' })
}

export function insightQuestionsRequest() {
  return request('/api/admin/insights/questions', { fallbackError: 'Could not load the questions.' })
}

// Send either the typed question or the id of a suggested one
export function askInsightsRequest({ question, intent, days }) {
  return request('/api/admin/insights/ask', { method: 'POST', body: { question, intent, days }, fallbackError: 'Could not get an answer.' })
}

export function insightReportRequest(report, days) {
  return request(`/api/admin/insights/${report}?days=${days}`, { fallbackError: 'Could not load the report.' })
}

// filter is "trouble" or "all"; a funnel id with stoppedAt or reached, or a
// school, lists those visits instead
export function visitsRequest({ days, filter, funnel, stoppedAt, reached, school, visitor, skip = 0, limit }) {
  const step = stoppedAt ? { stoppedAt } : { reached }
  let which = { filter }
  if (funnel) which = { funnel, ...step }
  else if (school) which = { school }
  else if (visitor) which = { visitor }
  const query = new URLSearchParams({ days, skip, ...(limit && { limit }), ...which })
  return request(`/api/admin/insights/visits?${query}`, { fallbackError: 'Could not load the visits.' })
}

// Admins only: the people with accounts, ten at a time, and changing their role
export function usersRequest({ search = '', skip = 0 } = {}) {
  const query = new URLSearchParams({ search, skip })
  return request(`/api/admin/users?${query}`, { fallbackError: 'Could not load the accounts.' })
}

export function setRoleRequest(id, role) {
  return request(`/api/admin/users/${encodeURIComponent(id)}/role`, { method: 'PUT', body: { role }, fallbackError: 'Could not change the role.' })
}

// Time spent: overall, per feature, and one page of people
export function timeRequest({ days, skip = 0 }) {
  return request(`/api/admin/insights/time?${new URLSearchParams({ days, skip })}`, { fallbackError: 'Could not load the time spent.' })
}

export function visitRequest(sessionId) {
  return request(`/api/admin/insights/visits/${encodeURIComponent(sessionId)}`, { fallbackError: 'Could not load the visit.' })
}

// Events from before a login or logout belong to the old session, so they go out first
function changingSession(path, options) {
  flush()
  return request(path, options)
}

export function loginRequest(email, password) {
  return changingSession('/api/auth/login', { method: 'POST', body: { email, password }, fallbackError: 'Login failed. Please try again.', refresh: false })
}

export function verifyCodeRequest(code) {
  return changingSession('/api/auth/2fa/verify', { method: 'POST', body: { code }, fallbackError: 'Could not check the code.', refresh: false })
}

export function recoverRequest(code) {
  return changingSession('/api/auth/2fa/recover', { method: 'POST', body: { code }, fallbackError: 'Could not check the backup code.', refresh: false })
}

export function forgotPasswordRequest(email) {
  return request('/api/auth/forgot-password', { method: 'POST', body: { email }, fallbackError: 'Could not send the reset link.', refresh: false })
}

export function resetPasswordRequest(token, password) {
  return request('/api/auth/reset-password', { method: 'POST', body: { token, password }, fallbackError: 'Could not reset the password.', refresh: false })
}

export function verifyEmailRequest(token) {
  return request('/api/auth/verify-email', { method: 'POST', body: { token }, fallbackError: 'Could not verify the email.', refresh: false })
}

export function resendVerificationRequest(email) {
  return request('/api/auth/resend-verification', { method: 'POST', body: { email }, fallbackError: 'Could not send the email.', refresh: false })
}

export function twoFactorStatusRequest() {
  return request('/api/auth/2fa/status', { fallbackError: 'Could not load the two factor settings.' })
}

export function setupTwoFactorRequest() {
  return request('/api/auth/2fa/setup', { method: 'POST', fallbackError: 'Could not start the setup.' })
}

export function enableTwoFactorRequest(code) {
  return request('/api/auth/2fa/enable', { method: 'POST', body: { code }, fallbackError: 'Could not turn on two factor authentication.' })
}

export function newBackupCodesRequest(code) {
  return request('/api/auth/2fa/backup-codes', { method: 'POST', body: { code }, fallbackError: 'Could not create new backup codes.' })
}

export function disableTwoFactorRequest(password, code) {
  return request('/api/auth/2fa/disable', { method: 'POST', body: { password, code }, fallbackError: 'Could not turn off two factor authentication.' })
}

export async function deleteAccountRequest(password) {
  try {
    return await request('/api/auth/me', { method: 'DELETE', body: { password }, fallbackError: 'Could not delete the account.' })
  } catch (err) {
    // A wrong password comes back as 400, but a 401 here would mean the session itself ended
    if (err instanceof AuthError) throw new Error('Your session has ended. Please log in again.', { cause: err })
    throw err
  }
}

export function logoutRequest() {
  return changingSession('/api/auth/logout', { method: 'POST', refresh: false })
}

// The backend only has the admin register route for now, so student
// accounts go through it too (they're saved with role "admin").
export async function registerRequest(name, email, password) {
  try {
    return await request('/api/auth/register', { method: 'POST', body: { name, email, password }, fallbackError: 'Sign up failed. Please try again.', refresh: false })
  } catch (err) {
    // Backend says "Admin with this email already exists", reword it for students
    if (/already exists/i.test(err.message)) throw new Error('An account with this email already exists. Try logging in instead.', { cause: err })
    throw err
  }
}

export function universitiesRequest() {
  return request('/api/universities', { fallbackError: 'Could not load the schools.', refresh: false })
}

// Dashboard only: includes suspended schools, so it needs a login
// Tiny, so every open page can ask often whether the school list changed
export function universitiesVersionRequest() {
  return request('/api/universities/version', { fallbackError: 'Could not check the schools.', refresh: false })
}

export function allUniversitiesRequest() {
  return request('/api/universities?includeSuspended=true', { fallbackError: 'Could not load the schools.' })
}

export function createUniversityRequest(university) {
  return request('/api/universities', { method: 'POST', body: university, fallbackError: 'Could not add the school.' })
}

export function updateUniversityRequest(slug, university) {
  return request(`/api/universities/${encodeURIComponent(slug)}`, { method: 'PUT', body: university, fallbackError: 'Could not save the school.' })
}

export function deleteUniversityRequest(slug) {
  return request(`/api/universities/${encodeURIComponent(slug)}`, { method: 'DELETE', fallbackError: 'Could not remove the school.' })
}

export function suspendUniversityRequest(slug, reason) {
  return request(`/api/universities/${encodeURIComponent(slug)}/suspend`, { method: 'POST', body: { reason }, fallbackError: 'Could not suspend the school.' })
}

export function reactivateUniversityRequest(slug) {
  return request(`/api/universities/${encodeURIComponent(slug)}/reactivate`, { method: 'POST', fallbackError: 'Could not reactivate the school.' })
}
