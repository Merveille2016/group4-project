import { useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { AuthError, visitRequest } from '../api'
import { clockTime, duration, initials, pageName, personName, plural } from '../utils/insights'
import './Dashboard.css'
import './Insights.css'
import { AdminHead } from '../components/DashboardLayout'
import InfoTip from '../components/InfoTip'

const CALLS = {
  '/api/auth/register': 'Submitted the sign up form',
  '/api/auth/login': 'Submitted the login form',
  '/api/auth/2fa/verify': 'Entered a two factor code',
  '/api/auth/2fa/recover': 'Used a backup code',
  '/api/auth/forgot-password': 'Asked for a password reset link',
  '/api/auth/reset-password': 'Set a new password',
  '/api/auth/verify-email': 'Opened the email verification link',
  '/api/auth/resend-verification': 'Asked for the verification email again',
  '/api/auth/logout': 'Logged out',
  '/api/admin/insights/ask': 'Asked the insights chat a question',
}

function placeName(path, data) {
  if (path.startsWith('/universities/')) {
    if (data.title === 'School not found') return 'a school page that doesn’t exist'
    return `the ${data.title || path.slice('/universities/'.length)} school page`
  }
  if (path === '/account') return 'their account page'
  if (path === '/') return 'the home page'
  if (path === '/dashboard') return 'the dashboard'
  if (path.startsWith('/dashboard/insights/visits/')) return 'a visit timeline'
  return `the ${pageName(path).toLowerCase()} page`
}

// The tracker describes a click as tag#id.class "text"; show it the way a person would say it
function clickTarget(target = '') {
  const text = target.match(/"(.*)"$/)?.[1]
  const tag = target.split(/[#. ]/)[0]
  const kind = { a: 'link', button: 'button' }[tag] || 'element'
  if (!text) return `a ${kind}`
  return `the “${text.length >= 40 ? `${text}…` : text}” ${kind}`
}

const stayed = (ms) => (ms ? ` and stayed ${duration(ms)}` : '')

// One line per event, and whether it was a problem
function describe(e) {
  const d = e.data || {}
  switch (e.type) {
    case 'page_view':
      return d.resumed
        ? { text: `Came back to ${placeName(e.path, d)}${stayed(e.durationMs)}` }
        : { text: `Opened ${placeName(e.path, d)}${stayed(e.durationMs)}` }
    case 'search': {
      const filters = [d.field && `field: ${d.field}`, d.region && d.region !== 'all' && `region: ${d.region}`].filter(Boolean)
      const what = d.query ? `“${d.query}”` : 'with filters only'
      return { text: `Searched ${what}${filters.length ? ` (${filters.join(', ')})` : ''}: ${plural(d.results ?? 0, 'result')}`, problem: d.results === 0 }
    }
    case 'api_call': {
      const action = CALLS[d.endpoint] || `${d.method} ${d.endpoint}`
      if (d.status === 0) return { text: `${action}, but the server could not be reached`, problem: true }
      if (d.status >= 400) return { text: `${action}: “${d.message || `error ${d.status}`}”`, problem: true }
      return { text: `${action}. It worked.` }
    }
    case 'field': {
      const fixes = d.deletes ? `, ${plural(d.deletes, 'correction')}` : ''
      if (d.invalid) return { text: `Left “${d.field}” showing “${d.message || 'an error'}” (${duration(e.durationMs)}${fixes})`, problem: true }
      return { text: `Filled in “${d.field}” (${duration(e.durationMs)}${fixes})` }
    }
    case 'form_error':
      return { text: `Saw “${d.message}” after using “${d.field}”`, problem: true }
    case 'rage_click':
      return { text: `Clicked ${clickTarget(d.target)} again and again`, problem: true }
    case 'dead_click':
      return { text: `Clicked ${clickTarget(d.target)}, but nothing happened`, problem: true }
    case 'js_error':
      return { text: `The page hit an error: ${d.message}`, problem: true }
    default:
      return null
  }
}

const offset = (ms) => {
  const seconds = Math.max(0, Math.round(ms / 1000))
  return `+${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

function Visit() {
  const { sessionId } = useParams()
  // Opened from a school's visits, that school's page is marked in the timeline
  const highlight = useLocation().state?.highlight
  const { logout } = useAuth()
  const [state, setState] = useState({ id: null, visit: null, error: '' })
  const loading = state.id !== sessionId

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
    let cancelled = false
    visitRequest(sessionId)
      .then((visit) => { if (!cancelled) setState({ id: sessionId, visit, error: '' }) })
      .catch((err) => {
        if (cancelled) return
        if (err instanceof AuthError) logout('expired')
        else setState({ id: sessionId, visit: null, error: err.message })
      })
    return () => { cancelled = true }
  }, [sessionId, logout])

  const visit = loading ? null : state.visit
  // Section times repeat what the page lines already say, so they are left out
  const lines = visit ? visit.events.map((e) => ({ e, line: describe(e) })).filter((l) => l.line) : []
  const start = visit && new Date(visit.events[0].ts).getTime()
  const last = visit?.events.at(-1)
  const problems = lines.filter((l) => l.line.problem).length

  const end = last && new Date(last.ts).getTime() + (last.durationMs || 0)
  const pages = visit ? visit.events.filter((e) => e.type === 'page_view' && !e.data?.resumed).length : 0

  return (
    <main className="dashboard">
      <AdminHead
        title={visit ? personName(visit.person, visit.visitorId) : 'One visit'}
        before={visit && <span className={`avatar large${visit.person ? '' : ' anonymous'}`} aria-hidden="true">{initials(visit.person)}</span>}
      >
        {visit && (visit.person ? visit.person.email : 'Never logged in, so we don’t know who this was')}
      </AdminHead>

      <div className="dashboard-body">
        <div className="insights-bar">
          <Link to="/dashboard/insights">← Back to visitor insights</Link>
          {visit?.person && (
            <a className="visit-email" href={`mailto:${visit.person.email}?subject=${encodeURIComponent('Your visit to UniGuide Cameroon')}`}>
              Email them
            </a>
          )}
        </div>

        {loading && <p className="insights-loading" aria-busy="true">Loading the visit...</p>}
        {!loading && state.error && <p className="dashboard-notice" role="alert">{state.error}</p>}

        {visit && (
          <>
            <div className="visit-stats">
              <div><span>When</span><strong>{clockTime(visit.events[0].ts)}</strong></div>
              <div>
                <span>How long<InfoTip title="How long">From the first to the last thing they did in this visit, including reading time between pages.</InfoTip></span>
                <strong>{duration(end - start)}</strong>
              </div>
              <div>
                <span>Pages<InfoTip title="Pages">Pages opened in this visit. Coming back to the same tab is not counted again.</InfoTip></span>
                <strong>{pages}</strong>
              </div>
              <div className={problems > 0 ? 'bad' : undefined}>
                <span>Problems<InfoTip title="Problems">Steps marked in red below: failed submits, form errors, clicks that did nothing, page errors and searches with no results.</InfoTip></span>
                <strong>{problems}</strong>
              </div>
            </div>

            <section className="panel" aria-labelledby="timeline-title">
              <div className="panel-heading">
                <div>
                  <h2 id="timeline-title">What happened</h2>
                  <p className="panel-sub">
                    {visit.person?.matchedBy === 'browser'
                      ? `They weren’t logged in during this visit, but the same browser logged in as ${visit.person.email} another time. On a shared computer this could be someone else.`
                      : 'Every step of the visit in order. Times count from when it started.'}
                  </p>
                </div>
              </div>
              <ol className="timeline">
                {lines.map(({ e, line }, i) => (
                  <li key={i} className={[line.problem && 'problem', highlight && e.type === 'page_view' && e.path === highlight && 'highlight'].filter(Boolean).join(' ') || undefined}>
                    <time dateTime={e.ts} title={clockTime(e.ts)}>{offset(new Date(e.ts).getTime() - start)}</time>
                    <span className="timeline-dot" aria-hidden="true" />
                    <span className="timeline-text">
                      {line.text}
                      {line.problem && <span className="problem-tag">Problem</span>}
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          </>
        )}
      </div>
    </main>
  )
}

export default Visit
