const KEY = 'trackingConsent'
const OPEN_EVENT = 'tracking-consent-open'
const listeners = new Set()
// Used when storage is blocked, so the choice still holds until the tab closes
let chosen = null

function saved() {
  try {
    const value = localStorage.getItem(KEY)
    return value === 'granted' || value === 'denied' ? value : null
  } catch {
    return null
  }
}

// A browser sending Global Privacy Control has already said no
const privacySignal = () => navigator.globalPrivacyControl === true

// "granted", "denied", or null while the visitor hasn't chosen yet
export function getConsent() {
  return saved() || chosen || (privacySignal() ? 'denied' : null)
}

export const needsChoice = () => getConsent() === null

export function setConsent(value) {
  chosen = value
  try {
    localStorage.setItem(KEY, value)
  } catch {
    // storage blocked, the in memory choice is used
  }
  listeners.forEach((listener) => listener(value))
}

export function onConsentChange(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// The footer link uses this to show the banner again
export function openConsentSettings() {
  window.dispatchEvent(new Event(OPEN_EVENT))
}

export function onConsentSettingsOpen(listener) {
  window.addEventListener(OPEN_EVENT, listener)
  return () => window.removeEventListener(OPEN_EVENT, listener)
}
