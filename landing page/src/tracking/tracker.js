import { getConsent, onConsentChange } from './consent'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000'

const FLUSH_EVERY = 10 * 1000
const MAX_QUEUE = 20
const MAX_BATCH = 50
// Kept in memory while the visitor hasn't answered the consent banner yet
const MAX_WAITING = 300
// A visit ends after this long without anything happening
const SESSION_GAP = 30 * 60 * 1000
const MIN_SECTION_MS = 500
// Time stops counting when nobody has touched the page for this long
const IDLE_MS = 5 * 60 * 1000
const ACTIVITY_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'scroll', 'touchstart']
const SECTION_THRESHOLDS = Array.from({ length: 21 }, (_, i) => i / 20)

const CLICKABLE = 'a, button, summary, [role="button"], [role="link"], [role="tab"]'
const FORM_FIELDS = 'input, select, textarea, label'
const TYPED_FIELDS = 'input:not([type=hidden], [type=submit], [type=button], [type=checkbox], [type=radio]), select, textarea'
// A form error counts against the field used just before it
const ERROR_FIELD_MS = 60 * 1000

let queue = []
let installed = false
let session = null
let visitorId = null

let currentPath = null
let previousPath = null
let pageCounted = false
let page = null
let sectionObserver = null
let sectionTimes = new Map()
let recentClicks = []
let lastActive = 0
let idle = false
let field = null
let lastField = null

const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')

function storageGet(storage, key) {
  try {
    return storage.getItem(key)
  } catch {
    return null
  }
}

function storageSet(storage, key, value) {
  try {
    storage.setItem(key, value)
  } catch {
    // storage blocked, the id just won't survive a reload
  }
}

// Anonymous and kept on this browser, so repeat visits can be told apart
function getVisitorId() {
  if (!visitorId) {
    visitorId = storageGet(localStorage, 'visitorId') || newId()
    storageSet(localStorage, 'visitorId', visitorId)
  }
  return visitorId
}

function getSessionId() {
  const now = Date.now()
  if (!session) {
    try {
      session = JSON.parse(storageGet(sessionStorage, 'trackSession'))
    } catch {
      session = null
    }
  }
  if (!session?.id || now - session.last > SESSION_GAP) session = { id: newId(), last: now }
  session.last = now
  storageSet(sessionStorage, 'trackSession', JSON.stringify(session))
  return session.id
}

function push(event) {
  const consent = getConsent()
  if (consent === 'denied') return
  queue.push({ ts: Date.now(), path: currentPath || window.location.pathname, ...event })
  if (consent === null && queue.length > MAX_WAITING) queue.shift()
  if (queue.length >= MAX_QUEUE) flush()
}

export function track(type, data = {}) {
  push({ type, data })
}

// Nothing is sent, and no id is stored, until the visitor says yes
export function flush() {
  if (queue.length === 0 || getConsent() !== 'granted') return
  const sessionId = getSessionId()
  while (queue.length > 0) {
    const body = JSON.stringify({ visitorId: getVisitorId(), sessionId, events: queue.splice(0, MAX_BATCH) })
    const url = `${API_URL}/api/track`
    // A plain text body skips the CORS preflight, so it still goes out while the tab closes
    if (!navigator.sendBeacon?.(url, body)) {
      fetch(url, { method: 'POST', body, credentials: 'include', keepalive: true }).catch(() => {})
    }
  }
}

function sectionName(el) {
  if (el.id) return el.id
  return typeof el.className === 'string' ? el.className.trim().split(/\s+/)[0] : ''
}

function onSections(entries) {
  const now = performance.now()
  entries.forEach(({ target, isIntersecting, intersectionRatio, intersectionRect }) => {
    const time = sectionTimes.get(target)
    if (!time) return
    // Tall sections never reach half visible, so half the screen also counts
    const inView = isIntersecting && (intersectionRatio >= 0.5 || intersectionRect.height >= window.innerHeight / 2)
    if (inView && time.since === null) time.since = now
    if (!inView && time.since !== null) {
      time.total += now - time.since
      time.since = null
    }
  })
}

function watchSections() {
  if (typeof IntersectionObserver === 'undefined') return
  sectionTimes = new Map()
  sectionObserver = new IntersectionObserver(onSections, { threshold: SECTION_THRESHOLDS })
  document.querySelectorAll('main section').forEach((el) => {
    sectionTimes.set(el, { total: 0, since: null })
    sectionObserver.observe(el)
  })
}

// endAt is when the timing should stop, which is earlier than now after a quiet spell
function stopSections(path, endAt = performance.now()) {
  if (!sectionObserver) return
  sectionObserver.disconnect()
  sectionObserver = null

  const endedMsAgo = performance.now() - endAt
  const totals = new Map()
  sectionTimes.forEach((time, el) => {
    const name = sectionName(el)
    const ms = time.total + (time.since !== null ? Math.max(0, endAt - time.since) : 0)
    if (name) totals.set(name, (totals.get(name) || 0) + ms)
  })
  totals.forEach((ms, section) => {
    if (ms >= MIN_SECTION_MS) {
      push({ type: 'section_view', path, ts: Date.now() - endedMsAgo - ms, durationMs: Math.round(ms), data: { section } })
    }
  })
  sectionTimes = new Map()
}

// Timing only runs while the tab is visible. Coming back to a hidden tab
// starts a new "resumed" stretch so the view isn't counted twice.
// School pages put the school's short name first in the title
const schoolTitle = (path) => (path.startsWith('/universities/') ? document.title.split(' | ')[0].slice(0, 80) : undefined)

function beginPage() {
  if (page || !currentPath || document.visibilityState !== 'visible') return
  page = { path: currentPath, start: performance.now(), resumed: pageCounted, title: schoolTitle(currentPath) }
  pageCounted = true
  watchSections()
}

function endPage(endAt = performance.now()) {
  if (!page) return
  stopSections(page.path, endAt)
  const durationMs = Math.round(Math.max(0, endAt - page.start))
  const data = page.resumed ? { resumed: true } : { from: previousPath || undefined }
  data.title = page.title
  push({ type: 'page_view', path: page.path, ts: Date.now() - Math.round(performance.now() - page.start), durationMs, data })
  page = null
}

// A tab left open while someone is away shouldn't count as time on the page.
// After a quiet spell the page ends where they were last active, and their
// next move starts a "came back" stretch, like returning to a hidden tab.
function onActivity() {
  lastActive = performance.now()
  if (!idle) return
  idle = false
  beginPage()
}

function checkIdle() {
  if (idle || !page || performance.now() - lastActive < IDLE_MS) return
  idle = true
  endField(lastActive)
  endPage(lastActive)
  flush()
}

export function startPage(path) {
  // StrictMode runs effects twice in development
  if (path === currentPath) return
  lastActive = performance.now()
  idle = false
  endField()
  endPage()
  // Sent straight away, so the dashboard counts a page as soon as it is left
  flush()
  previousPath = currentPath
  currentPath = path
  pageCounted = false
  beginPage()
}

// Short label for a clicked element; text is only read from buttons and links
function describe(el) {
  const node = el.closest(CLICKABLE) || el
  const tag = node.tagName.toLowerCase()
  const id = node.id ? `#${node.id}` : ''
  const firstClass = typeof node.className === 'string' ? node.className.trim().split(/\s+/)[0] : ''
  const label = node.getAttribute('aria-label')
    || (node.matches(CLICKABLE) ? node.textContent.trim().replace(/\s+/g, ' ').slice(0, 40) : '')
  return `${tag}${id}${firstClass ? `.${firstClass}` : ''}${label ? ` "${label}"` : ''}`
}

const hasSelection = () => Boolean(document.getSelection()?.toString())

function checkRageClick(event) {
  const now = performance.now()
  recentClicks = recentClicks.filter((c) => now - c.time < 1000 && Math.hypot(c.x - event.clientX, c.y - event.clientY) < 30)
  recentClicks.push({ time: now, x: event.clientX, y: event.clientY })
  // Triple clicking to select text is not frustration
  if (recentClicks.length === 3 && !hasSelection()) track('rage_click', { target: describe(event.target) })
}

// Something that looks clickable but nothing changed on the page afterwards
function checkDeadClick(target) {
  if (target.closest(FORM_FIELDS)) return
  const link = target.closest('a[href]')
  // External, phone and email links leave the page or open elsewhere
  if (link && (link.origin !== window.location.origin || link.target === '_blank')) return
  if (!target.closest(CLICKABLE) && getComputedStyle(target).cursor !== 'pointer') return

  const before = window.location.href
  let changed = false
  const observer = new MutationObserver(() => { changed = true })
  observer.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true })
  setTimeout(() => {
    observer.disconnect()
    if (!changed && window.location.href === before && !hasSelection()) track('dead_click', { target: describe(target) })
  }, 700)
}

function onClick(event) {
  if (!(event.target instanceof Element)) return
  checkRageClick(event)
  checkDeadClick(event.target)
}

// A field is named by its label. What people type is never read, only how
// often they typed or deleted.
function fieldName(el) {
  const label = el.labels?.[0]?.textContent || el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.name || el.id
  return label ? label.trim().replace(/\s+/g, ' ').slice(0, 80) : 'Unnamed field'
}

function errorFor(el) {
  const id = el.getAttribute('aria-describedby')?.split(' ')[0]
  const node = id ? document.getElementById(id) : el.closest('.field')?.querySelector('.field-error')
  return node?.textContent.trim().slice(0, 200) || undefined
}

function onFocusIn(event) {
  const el = event.target
  if (!(el instanceof Element) || !el.matches(TYPED_FIELDS) || !el.closest('form') || field?.el === el) return
  endField()
  field = { el, name: fieldName(el), start: performance.now(), inputs: 0, deletes: 0 }
}

function onInput(event) {
  if (event.target !== field?.el) return
  field.inputs += 1
  if (event.inputType?.startsWith('delete')) field.deletes += 1
}

// The error still showing when someone leaves a field is one they didn't fix there
function endField(endAt = performance.now()) {
  if (!field) return
  const { el, name, start, inputs, deletes } = field
  field = null
  lastField = { name, at: Date.now() }
  const durationMs = Math.round(Math.max(0, endAt - start))
  const invalid = el.getAttribute('aria-invalid') === 'true'
  const data = { field: name, inputs, deletes, invalid: invalid || undefined, message: invalid ? errorFor(el) : undefined }
  push({ type: 'field', ts: Date.now() - Math.round(performance.now() - start), durationMs, data })
}

function watchFormErrors() {
  new MutationObserver((mutations) => {
    const used = field?.name || (lastField && Date.now() - lastField.at < ERROR_FIELD_MS ? lastField.name : null)
    if (!used) return
    const alerts = new Set()
    mutations.forEach((m) => {
      const node = m.type === 'characterData' ? m.target.parentElement : m.target
      const alert = node?.closest?.('[role="alert"]')
      if (alert) alerts.add(alert)
      m.addedNodes.forEach((added) => {
        if (added instanceof Element) added.querySelectorAll('[role="alert"]').forEach((a) => alerts.add(a))
        if (added instanceof Element && added.matches('[role="alert"]')) alerts.add(added)
      })
    })
    alerts.forEach((alert) => {
      const message = alert.textContent.trim().slice(0, 200)
      if (message) track('form_error', { field: used, message })
    })
  }).observe(document.body, { subtree: true, childList: true, characterData: true })
}

function onVisibility() {
  if (document.visibilityState === 'hidden') {
    endField()
    endPage()
    flush()
  } else {
    onActivity()
    beginPage()
  }
}

// Taking consent back stops tracking and deletes what this browser sent
function forget() {
  queue = []
  const id = visitorId || storageGet(localStorage, 'visitorId')
  if (id) {
    fetch(`${API_URL}/api/track/forget`, { method: 'POST', body: JSON.stringify({ visitorId: id }), keepalive: true }).catch(() => {})
  }
  try {
    localStorage.removeItem('visitorId')
    sessionStorage.removeItem('trackSession')
  } catch {
    // storage blocked, there was nothing stored
  }
  visitorId = null
  session = null
}

function onConsent(value) {
  if (value === 'granted') flush()
  else forget()
}

export function installTracking() {
  if (installed) return
  installed = true
  onConsentChange(onConsent)
  document.addEventListener('visibilitychange', onVisibility)
  document.addEventListener('click', onClick, true)
  document.addEventListener('focusin', onFocusIn)
  document.addEventListener('focusout', (event) => { if (event.target === field?.el) endField() })
  document.addEventListener('input', onInput, true)
  watchFormErrors()
  window.addEventListener('pagehide', () => { endField(); endPage(); flush() })
  window.addEventListener('error', (event) => track('js_error', { message: String(event.message || 'Unknown error').slice(0, 200) }))
  window.addEventListener('unhandledrejection', (event) => {
    track('js_error', { message: String(event.reason?.message || event.reason || 'Unhandled rejection').slice(0, 200) })
  })
  lastActive = performance.now()
  ACTIVITY_EVENTS.forEach((type) => window.addEventListener(type, onActivity, { capture: true, passive: true }))
  setInterval(checkIdle, 15 * 1000)
  setInterval(flush, FLUSH_EVERY)
}
