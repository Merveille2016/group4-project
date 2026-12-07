import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { AuthError, insightReportRequest, visitsRequest } from '../api'
import { PERIODS, clockTime, duration, pageName, personName, plural, problemList } from '../utils/insights'
import universities, { findUniversity } from '../data/universities'
import './Dashboard.css'
import './Insights.css'

function TimingCard({ title, timing, children }) {
  return (
    <div className="timing-card">
      <h3>{title}</h3>
      <strong>{duration(timing.medianMs)}</strong>
      <span>{timing.count > 0 ? `median · 9 in 10 within ${duration(timing.p90Ms)}` : 'Nobody yet'}</span>
      <p>{children}</p>
    </div>
  )
}

function SignupTiming({ report }) {
  const { form, emailLink, resends, dashboard } = report
  return (
    <section className="panel" aria-labelledby="signup-timing-title">
      <h2 id="signup-timing-title">How long sign up takes</h2>
      <div className="timing-grid">
        <TimingCard title="Filling in the form" timing={form}>
          {form.count} of {plural(form.opened, 'visitor')} who opened the sign up page finished it.
        </TimingCard>
        <TimingCard title="Opening the email link" timing={emailLink}>
          Counted when the link opens in the same browser. People asked for the email again {plural(resends, 'time')}.
        </TimingCard>
        <TimingCard title="Account to dashboard" timing={dashboard}>
          {dashboard.count} of {plural(dashboard.accounts, 'new account')} reached the dashboard.
        </TimingCard>
      </div>
    </section>
  )
}

function FunnelChart({ funnels, onShowStopped }) {
  const [selected, setSelected] = useState(funnels[0].id)
  const funnel = funnels.find((f) => f.id === selected)
  const started = funnel.steps[0].count
  const last = funnel.steps.at(-1)
  const unit = funnel.by === 'visitor' ? 'person' : 'visit'
  const units = funnel.by === 'visitor' ? 'people' : 'visits'
  const width = (n) => `${started ? (n / started) * 100 : 0}%`

  // The step that lost the most people
  let worst = null
  funnel.steps.slice(1).forEach((step, i) => {
    const lost = funnel.steps[i].count - step.count
    if (lost > 0 && (!worst || lost > worst.lost)) worst = { step, lost }
  })

  return (
    <section className="panel" aria-labelledby="funnel-title">
      <h2 id="funnel-title">Who made it through</h2>
      <div className="funnel-picker" role="group" aria-label="Flow">
        {funnels.map((f) => (
          <button type="button" key={f.id} aria-pressed={f.id === selected} onClick={() => setSelected(f.id)}>
            {f.title}
          </button>
        ))}
      </div>

      {started === 0 ? (
        <p className="funnel-empty">Nobody started this in the chosen period.</p>
      ) : (
        <>
          <p className="funnel-summary">
            <strong>{last.count} of {plural(started, unit, units)}</strong> finished ({last.ofStart}%).
            {worst && <> Most stopped before “{worst.step.name.toLowerCase()}”: {plural(worst.lost, unit, units)}.</>}
          </p>
          <div className="funnel-legend" aria-hidden="true">
            <span><i className="made-it" /> Made it</span>
            <span><i className="stopped" /> Stopped before this step</span>
          </div>
          <ol className="funnel-steps">
            {funnel.steps.map((step, i) => {
              const lost = i === 0 ? 0 : funnel.steps[i - 1].count - step.count
              return (
                <li key={step.name}>
                  <div className="funnel-label">
                    <span>{step.name}</span>
                    <span>
                      {plural(step.count, unit, units)}
                      {i > 0 && ` · ${step.ofPrevious}%`}
                      {step.medianMsFromPrevious != null && ` · ${duration(step.medianMsFromPrevious)} later`}
                    </span>
                  </div>
                  <div className="funnel-track" aria-hidden="true">
                    <div className="made-it" style={{ width: width(step.count) }} />
                    {lost > 0 && <div className="stopped" style={{ width: width(lost) }} />}
                  </div>
                  {lost > 0 && (
                    <button type="button" className="funnel-lost" onClick={() => onShowStopped(funnel, i)}>
                      {plural(lost, unit, units)} stopped here – see who →
                    </button>
                  )}
                </li>
              )
            })}
          </ol>
        </>
      )}
    </section>
  )
}

function FormFields({ forms }) {
  const [selected, setSelected] = useState(null)
  const form = forms.find((f) => f.page === selected) || forms[0]

  return (
    <section className="panel fields-panel" aria-labelledby="fields-title">
      <h2 id="fields-title">Form fields</h2>
      {!form ? (
        <p className="funnel-empty">Nobody filled in a form in the chosen period.</p>
      ) : (
        <>
          <div className="funnel-picker" role="group" aria-label="Form">
            {forms.map((f) => (
              <button type="button" key={f.page} aria-pressed={f.page === form.page} onClick={() => setSelected(f.page)}>
                {pageName(f.page)}
              </button>
            ))}
          </div>
          <p className="funnel-summary">
            <strong>{plural(form.sessions, 'visit')}</strong> used this form.
            {form.abandoned > 0 && <> {plural(form.abandoned, 'visit')} left without sending it.</>}
          </p>
          <div className="table-wrap">
            <table className="school-table fields-table">
              <thead>
                <tr>
                  <th>Field</th>
                  <th>Stopped here</th>
                  <th>Errors</th>
                  <th>Time in it</th>
                  <th>Corrections</th>
                </tr>
              </thead>
              <tbody>
                {form.fields.map((f) => (
                  <tr key={f.field}>
                    <td>
                      <strong>{f.field}</strong>
                      {f.topErrors[0] && <span className="field-note">“{f.topErrors[0].message}”</span>}
                    </td>
                    <td className={f.abandoned > 0 ? 'bad' : undefined}>{f.abandoned}</td>
                    <td className={f.errors > 0 ? 'bad' : undefined}>{f.errors}</td>
                    <td>{duration(f.medianMs)}</td>
                    <td>{f.deletes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="fields-help">Time is the median per visit. Corrections count deletions. Nothing people type is recorded.</p>
        </>
      )}
    </section>
  )
}

function SchoolVisitors({ report }) {
  const schools = report.schools.filter((s) => !s.notFound)
  const missing = report.schools.filter((s) => s.notFound)
  const max = Math.max(1, ...schools.map((s) => s.visitors))
  const seen = new Set(schools.map((s) => s.slug))
  const unvisited = universities.filter((u) => !seen.has(u.slug))

  return (
    <section className="panel schools-panel" aria-labelledby="schools-title">
      <h2 id="schools-title">Visitors per school</h2>
      {schools.length === 0 ? (
        <p className="funnel-empty">Nobody opened a school page in the chosen period.</p>
      ) : (
        <>
          <p className="funnel-summary">
            <strong>{plural(report.visitors, 'visitor')}</strong> looked at {plural(schools.length, 'school')}.
            “A day” is the average number of visitors a day over the period.
          </p>
          <ol className="school-bars">
            {schools.map((s) => {
              const school = findUniversity(s.slug)
              const label = `${s.visitors} visitors, ${s.perDay} a day, ${s.views} views, ${duration(s.medianMs)} per visit (median)`
              return (
                <li key={s.slug} title={label}>
                  <div className="funnel-label">
                    <span>
                      {school?.short || s.title || s.slug}
                      {school && <small> {school.city}</small>}
                    </span>
                    <span>{plural(s.visitors, 'visitor')} · {s.perDay} a day · {duration(s.medianMs)} per visit</span>
                  </div>
                  <div className="school-track" aria-hidden="true">
                    <div style={{ width: `${(s.visitors / max) * 100}%` }} />
                  </div>
                </li>
              )
            })}
          </ol>
        </>
      )}
      {unvisited.length > 0 && (
        <p className="fields-help">
          No visitors yet ({unvisited.length}): {unvisited.map((u) => u.short).join(', ')}.
        </p>
      )}
      {missing.length > 0 && (
        <p className="fields-help">
          {plural(missing.reduce((n, s) => n + s.views, 0), 'view')} went to school pages that don’t exist: {missing.map((s) => `/universities/${s.slug}`).join(', ')}.
        </p>
      )}
    </section>
  )
}

const dayLabel = (day, options = { day: 'numeric', month: 'short' }) => new Date(`${day}T12:00:00Z`)
  .toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' })
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

// One column per item. Hovering, focusing or tapping a column shows its numbers
// in the line above, which works the same with a mouse, a keyboard or a finger.
function ColumnChart({ title, items, ticks, tall = false }) {
  const [active, setActive] = useState(null)
  const max = Math.max(1, ...items.map((i) => i.value))
  const shown = items[active] || items.reduce((best, i) => (i.value > best.value ? i : best), items[0])

  return (
    <figure className="column-chart">
      <figcaption>{title}</figcaption>
      <p className="column-readout" aria-live="polite">{shown.detail}</p>
      <div className={`columns${tall ? ' tall' : ''}`} onMouseLeave={() => setActive(null)}>
        {items.map((item, i) => (
          <button
            type="button"
            key={item.key}
            aria-label={item.detail}
            className={i === active ? 'active' : undefined}
            onMouseEnter={() => setActive(i)}
            onFocus={() => setActive(i)}
            onClick={() => setActive(i)}
          >
            <span style={{ height: `${(item.value / max) * 100}%` }} />
          </button>
        ))}
      </div>
      <div className="column-ticks" aria-hidden="true">
        {items.map((item, i) => <span key={item.key}>{ticks.includes(i) ? item.label : ''}</span>)}
      </div>
    </figure>
  )
}

// How each kind of bucket is named in labels, readouts and the summary
const BUCKETS = {
  day: { column: 'Day', chart: 'Visits per day', tick: { day: 'numeric', month: 'short' }, long: { weekday: 'short', day: 'numeric', month: 'short' }, prefix: '' },
  week: { column: 'Week of', chart: 'Visits per week', tick: { day: 'numeric', month: 'short' }, long: { weekday: 'short', day: 'numeric', month: 'short' }, prefix: 'Week of ' },
  month: { column: 'Month', chart: 'Visits per month', tick: { month: 'short', year: '2-digit' }, long: { month: 'long', year: 'numeric' }, prefix: '' },
}

function BusiestPeriods({ report: pageReport }) {
  const { logout } = useAuth()
  const [yearly, setYearly] = useState(false)
  const [year, setYear] = useState({ report: null, error: '' })

  // The year view comes from the daily summaries; it is loaded once when first picked
  useEffect(() => {
    if (!yearly || year.report) return
    let cancelled = false
    insightReportRequest('busiest', 365)
      .then((report) => { if (!cancelled) setYear({ report, error: '' }) })
      .catch((err) => {
        if (cancelled) return
        if (err instanceof AuthError) logout('expired')
        else setYear({ report: null, error: err.message })
      })
    return () => { cancelled = true }
  }, [yearly, year.report, logout])

  const report = yearly ? year.report : pageReport

  return (
    <section className="panel busiest-panel" aria-labelledby="busiest-title">
      <div className="panel-heading">
        <h2 id="busiest-title">Busiest periods</h2>
        <label className="period-select">
          <span className="visually-hidden">Range for busiest periods</span>
          <select value={yearly ? 'year' : 'page'} onChange={(e) => setYearly(e.target.value === 'year')}>
            <option value="page">Same as the page</option>
            <option value="year">Last 12 months</option>
          </select>
        </label>
      </div>
      {report ? <BusiestCharts report={report} /> : (
        <p className={year.error ? 'delete-error' : 'funnel-empty'} role={year.error ? 'alert' : undefined}>
          {year.error || 'Loading the last 12 months...'}
        </p>
      )}
    </section>
  )
}

function BusiestCharts({ report }) {
  const { series } = report
  const names = BUCKETS[report.bucket]
  const total = series.reduce((n, b) => n + b.visits, 0)
  const last = series.length - 1
  if (total === 0) return <p className="funnel-empty">No visits in this period.</p>

  const timeline = series.map((b) => {
    // Long ranges come from daily summaries, where unique visitors can't be added up
    const counts = [plural(b.visits, 'visit'), b.visitors != null && plural(b.visitors, 'visitor'), plural(b.schoolViews, 'school view'), plural(b.searches, 'search', 'searches')]
    return {
      key: b.start,
      label: dayLabel(b.start, names.tick),
      value: b.visits,
      detail: `${names.prefix}${dayLabel(b.start, names.long)}: ${counts.filter(Boolean).join(', ')}`,
    }
  })
  const hours = report.hours.map((n, h) => ({
    key: h,
    label: String(h).padStart(2, '0'),
    value: n,
    detail: `${String(h).padStart(2, '0')}:00–${String((h + 1) % 24).padStart(2, '0')}:00: ${plural(n, 'visit')}`,
  }))
  const weekdays = report.weekdays.map((n, d) => ({ key: d, label: WEEKDAYS[d], value: n, detail: `${WEEKDAYS[d]}: ${plural(n, 'visit')}` }))
  const busiestWhen = { day: 'on', week: 'week starting', month: 'month:' }[report.bucket]

  return (
    <>
      <p className="funnel-summary">
        <strong>{plural(total, 'visit')}</strong>, busiest {busiestWhen} {dayLabel(report.busiest.start, report.bucket === 'month' ? names.long : { weekday: 'long', day: 'numeric', month: 'long' })}.
        Times are in {report.timeZone} time.
        {report.fromSummaries && ' Built from daily summaries, which start on the first day anything was tracked.'}
      </p>
      <ColumnChart title={names.chart} items={timeline} ticks={[0, Math.floor(last / 2), last]} tall />
      <div className="column-pair">
        <ColumnChart title="By hour of the day" items={hours} ticks={[0, 6, 12, 18, 23]} />
        <ColumnChart title="By day of the week" items={weekdays} ticks={[0, 1, 2, 3, 4, 5, 6]} />
      </div>
      <details className="column-table">
        <summary>Show as a table</summary>
        <div className="table-wrap">
          <table className="school-table fields-table">
            <thead>
              <tr><th>{names.column}</th><th>Visits</th><th>Visitors</th><th>School views</th><th>Searches</th></tr>
            </thead>
            <tbody>
              {series.map((b) => (
                <tr key={b.start}>
                  <td>{dayLabel(b.start, names.long)}</td>
                  <td>{b.visits}</td>
                  <td>{b.visitors ?? '–'}</td>
                  <td>{b.schoolViews}</td>
                  <td>{b.searches}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  )
}

function VisitList({ days, filter, onFilter, listRef }) {
  const { logout } = useAuth()
  const key = JSON.stringify({ days, filter })
  const [result, setResult] = useState({ key: null, data: null, error: '' })
  const loading = result.key !== key

  useEffect(() => {
    let cancelled = false
    const query = filter.funnel ? { days, funnel: filter.funnel, stoppedAt: filter.stoppedAt } : { days, filter: filter.kind }
    visitsRequest(query)
      .then((data) => { if (!cancelled) setResult({ key, data, error: '' }) })
      .catch((err) => {
        if (cancelled) return
        if (err instanceof AuthError) logout('expired')
        else setResult({ key, data: null, error: err.message })
      })
    return () => { cancelled = true }
  }, [key, days, filter, logout])

  const data = loading ? null : result.data
  return (
    <section className="panel visits-panel" aria-labelledby="visits-title" ref={listRef}>
      <h2 id="visits-title">Visits, one by one</h2>
      <div className="funnel-picker" role="group" aria-label="Which visits">
        <button type="button" aria-pressed={filter.kind === 'trouble'} onClick={() => onFilter({ kind: 'trouble' })}>Had trouble</button>
        <button type="button" aria-pressed={filter.kind === 'all'} onClick={() => onFilter({ kind: 'all' })}>Everyone</button>
        {filter.funnel && <button type="button" aria-pressed="true">{filter.label}</button>}
      </div>

      {loading && <p className="funnel-empty" aria-busy="true">Loading visits...</p>}
      {!loading && result.error && <p className="delete-error" role="alert">{result.error}</p>}
      {data && (data.visits.length === 0 ? (
        <p className="funnel-empty">{filter.kind === 'trouble' ? 'No visit had trouble in the chosen period.' : 'No visits in the chosen period.'}</p>
      ) : (
        <>
          <p className="funnel-summary">
            {data.total > data.visits.length ? `The ${data.visits.length} newest of ${plural(data.total, 'visit')}.` : `${plural(data.total, 'visit')}.`}
            {' '}People who logged in are shown by name; everyone else stays anonymous.
          </p>
          <ul className="visit-list">
            {data.visits.map((v) => (
              <li key={v.sessionId}>
                <Link to={`/dashboard/insights/visits/${v.sessionId}`}>
                  <span className="visit-who">
                    <strong>{personName(v.person, v.visitorId)}</strong>
                    {v.person?.name && <span>{v.person.email}</span>}
                    {v.person?.matchedBy === 'browser' && <span className="visit-badge" title="Not logged in during this visit, but this browser logged in as them another time">same browser</span>}
                  </span>
                  <span className="visit-when">
                    {clockTime(v.start)} · {duration(v.durationMs)} · {plural(v.pages, 'page')} · ended on {pageName(v.lastPath)}
                  </span>
                  {v.issues > 0 && <span className="visit-problems">{problemList(v.problems).join(' · ')}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </>
      ))}
    </section>
  )
}

function Insights() {
  const { logout } = useAuth()
  const [days, setDays] = useState(7)
  const [state, setState] = useState({ loading: true, error: '', funnels: null, timing: null, forms: null, schools: null, busiest: null })

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [])

  useEffect(() => {
    let cancelled = false
    const reports = ['funnels', 'signup-timing', 'fields', 'schools', 'busiest'].map((report) => insightReportRequest(report, days))
    Promise.all(reports)
      .then(([funnels, timing, fields, schools, busiest]) => {
        if (!cancelled) setState({ loading: false, error: '', funnels: funnels.funnels, timing, forms: fields.forms, schools, busiest })
      })
      .catch((err) => {
        if (cancelled) return
        if (err instanceof AuthError) logout('expired')
        else setState((current) => ({ ...current, loading: false, error: err.message }))
      })
    return () => { cancelled = true }
  }, [days, logout])

  const [visitFilter, setVisitFilter] = useState({ kind: 'trouble' })
  const visitsRef = useRef(null)

  function showStopped(funnel, step) {
    setVisitFilter({
      kind: 'stopped',
      funnel: funnel.id,
      stoppedAt: step,
      label: `${funnel.title}: stopped before “${funnel.steps[step].name.toLowerCase()}”`,
    })
    visitsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  function changePeriod(value) {
    setDays(value)
    setState((current) => ({ ...current, loading: true, error: '' }))
  }

  return (
    <main className="dashboard">
      <section className="dashboard-hero">
        <p className="eyebrow light">Dashboard</p>
        <h1>Visitor insights</h1>
        <p className="dashboard-sub">How people move through the site, and where they give up.</p>
      </section>

      <div className="dashboard-body">
        <div className="insights-bar">
          <Link to="/dashboard">← Back to the dashboard</Link>
          <label className="period-select">
            <span className="visually-hidden">Period</span>
            <select value={days} onChange={(e) => changePeriod(Number(e.target.value))}>
              {PERIODS.map((p) => <option key={p.days} value={p.days}>{p.label}</option>)}
            </select>
          </label>
        </div>

        {state.error && <p className="dashboard-notice" role="alert">{state.error}</p>}
        {!state.funnels && state.loading && <p className="insights-loading" aria-busy="true">Loading the reports...</p>}

        {state.timing && <SignupTiming report={state.timing} />}
        {state.funnels && <FunnelChart funnels={state.funnels} onShowStopped={showStopped} />}
        {state.forms && <FormFields forms={state.forms} />}
        {state.schools && <SchoolVisitors report={state.schools} />}
        {state.busiest && <BusiestPeriods report={state.busiest} />}
        <VisitList days={days} filter={visitFilter} onFilter={setVisitFilter} listRef={visitsRef} />
      </div>
    </main>
  )
}

export default Insights
