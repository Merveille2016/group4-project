import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { AuthError, insightReportRequest, visitsRequest } from '../api'
import { PERIODS, clockTime, duration, initials, pageName, personName, plural, problemList } from '../utils/insights'
import FunnelChart from '../components/FunnelChart'
import { useUniversities } from '../universities/UniversitiesContext'
import './Dashboard.css'
import './Insights.css'

// With nothing to time yet, the card says why instead of showing a number
function TimingCard({ title, timing, empty, children }) {
  const measured = timing.count > 0
  return (
    <div className={`timing-card${measured ? '' : ' empty'}`}>
      <h3>{title}</h3>
      {measured ? (
        <>
          <strong>{duration(timing.medianMs)}</strong>
          <span>median · 9 in 10 within {duration(timing.p90Ms)}</span>
        </>
      ) : (
        <>
          <em>No data yet</em>
          <span>{empty}</span>
        </>
      )}
      <p>{children}</p>
    </div>
  )
}

function SignupTiming({ report }) {
  const { form, emailLink, resends, dashboard } = report
  return (
    <section className="panel" aria-labelledby="signup-timing-title">
      <div className="panel-heading">
        <div>
          <h2 id="signup-timing-title">How long sign up takes</h2>
          <p className="panel-sub">
            Times are measured only for visitors who allowed tracking. New accounts are counted for everyone.
          </p>
        </div>
      </div>
      <div className="timing-grid">
        <TimingCard
          title="Filling in the form"
          timing={form}
          empty={form.opened > 0 ? 'Nobody finished the form while being tracked in this period.' : 'Nobody opened the sign up page while being tracked in this period.'}
        >
          {form.opened > 0 && `${form.count} of ${plural(form.opened, 'visitor')} who opened the sign up page finished it.`}
        </TimingCard>
        <TimingCard
          title="Opening the email link"
          timing={emailLink}
          empty="Nobody opened their link in the same browser they signed up in, while being tracked."
        >
          People asked for the email again {plural(resends, 'time')}.
        </TimingCard>
        <TimingCard
          title="Account to dashboard"
          timing={dashboard}
          empty={dashboard.accounts > 0 ? 'None of the new accounts has opened the dashboard while being tracked.' : 'No accounts were created in this period.'}
        >
          {dashboard.count} of {plural(dashboard.accounts, 'new account')} reached the dashboard.
        </TimingCard>
      </div>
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

function SchoolVisitors({ report: pageReport, onShow }) {
  const { logout } = useAuth()
  // The live school list, so schools added or suspended on the dashboard show up here too
  const { universities, findUniversity } = useUniversities()
  const [yearly, setYearly] = useState(false)
  const [year, setYear] = useState({ report: null, error: '' })

  // The year view comes from the daily summaries; it is loaded once when first picked
  useEffect(() => {
    if (!yearly || year.report) return
    let cancelled = false
    insightReportRequest('schools', 365)
      .then((report) => { if (!cancelled) setYear({ report, error: '' }) })
      .catch((err) => {
        if (cancelled) return
        if (err instanceof AuthError) logout('expired')
        else setYear({ report: null, error: err.message })
      })
    return () => { cancelled = true }
  }, [yearly, year.report, logout])

  const report = yearly ? year.report : pageReport
  const schools = report ? report.schools.filter((s) => !s.notFound) : []
  const missing = report ? report.schools.filter((s) => s.notFound) : []
  const long = Boolean(report?.fromSummaries)
  // Over a year unique visitors aren't kept, so the bars follow views there
  const size = (s) => (long ? s.views : s.visitors)
  const max = Math.max(1, ...schools.map(size))
  const seen = new Set(schools.map((s) => s.slug))
  const unvisited = universities.filter((u) => !seen.has(u.slug))

  let summary = 'Loading the last 12 months...'
  if (year.error && yearly) summary = year.error
  else if (report && schools.length === 0) summary = 'Nobody opened a school page in this period.'
  else if (report && long) summary = `${plural(schools.length, 'school')} opened in the last 12 months.`
  else if (report) summary = `${plural(report.visitors, 'visitor')} looked at ${plural(schools.length, 'school')}. Visitors are different people and views count every time a page was opened. Click a school to see its visits.`
  const average = (s) => (s.perDay === 0 && s.views > 0 ? '<0.1' : s.perDay)
  // The unrounded average for the worked example, with enough digits to be useful
  const exact = (s) => {
    const value = s.visitorDays / report.days
    return value < 0.1 ? Number(value.toPrecision(1)) : Math.round(value * 100) / 100
  }

  return (
    <section className="panel schools-panel" aria-labelledby="schools-title">
      <div className="panel-heading">
        <div>
          <h2 id="schools-title">Visitors per school</h2>
          <p className="panel-sub">{summary}</p>
        </div>
        <label className="period-select">
          <span className="visually-hidden">Range for visitors per school</span>
          <select value={yearly ? 'year' : 'page'} onChange={(e) => setYearly(e.target.value === 'year')}>
            <option value="page">Same as the page</option>
            <option value="year">Last 12 months</option>
          </select>
        </label>
      </div>

      {schools.length > 0 && (
        <div className={`rank-list${long ? ' long' : ''}`} role="table" aria-label="Visitors per school">
          <div className="rank-row rank-head" role="row">
            <span role="columnheader">School</span>
            {!long && <span role="columnheader">Visitors</span>}
            <span role="columnheader">Views</span>
            <span role="columnheader">Days visited</span>
            <span role="columnheader">Avg per day</span>
            {!long && <span role="columnheader">Per visit</span>}
          </div>
          {schools.map((s) => {
            const school = findUniversity(s.slug)
            return (
              <div className="rank-row" role="row" key={s.slug}>
                <span className="rank-bar" style={{ width: `${(size(s) / max) * 100}%` }} aria-hidden="true" />
                <span role="cell" className="rank-name">
                  <button
                    type="button"
                    className="rank-link"
                    title="See the visits that opened this school"
                    onClick={() => onShow({ kind: 'school', school: s.slug, name: school?.short || s.title || s.slug, label: `Visited ${school?.short || s.title || s.slug}` })}
                  >
                    {school?.short || s.title || s.slug}
                  </button>
                  {school && <small>{school.city}</small>}
                  {/* The numbers in one line, for phones where the columns don't fit */}
                  <span className="rank-meta">
                    {[!long && plural(s.visitors, 'visitor'), plural(s.views, 'view'), `${plural(s.visitorDays, 'day')} visited`, `${average(s)} per day`, !long && duration(s.medianMs)].filter(Boolean).join(' · ')}
                  </span>
                </span>
                {!long && <span role="cell">{s.visitors}</span>}
                <span role="cell">{s.views}</span>
                <span role="cell">{s.visitorDays}</span>
                <span role="cell" title={`${s.visitorDays} days visited ÷ ${report.days} days`}>{average(s)}</span>
                {!long && <span role="cell">{duration(s.medianMs)}</span>}
              </div>
            )
          })}
        </div>
      )}

      {schools.length > 0 && (
        <p className="fields-help">
          Days visited adds up the days each person came; several visits on the same day count once.
          Avg per day is days visited ÷ the {report.days} days of this period: for {findUniversity(schools[0].slug)?.short || schools[0].title || schools[0].slug},
          {' '}{schools[0].visitorDays} ÷ {report.days} ≈ {exact(schools[0])}, shown rounded as {average(schools[0])}.
          Days are counted in Cameroon time.
        </p>
      )}
      {report && unvisited.length > 0 && (
        <div className="chip-group">
          <p>No visitors yet ({unvisited.length})</p>
          <ul className="chip-list">
            {unvisited.map((u) => <li key={u.slug}>{u.short}</li>)}
          </ul>
        </div>
      )}
      {missing.length > 0 && (
        <div className="chip-group">
          <p>Pages that don’t exist ({plural(missing.reduce((n, s) => n + s.views, 0), 'view')})</p>
          <ul className="chip-list bad">
            {missing.map((s) => <li key={s.slug}>/universities/{s.slug}</li>)}
          </ul>
        </div>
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
    detail: `${String(h).padStart(2, '0')}:00 to ${String((h + 1) % 24).padStart(2, '0')}:00: ${plural(n, 'visit')}`,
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
                  <td>{b.visitors ?? 'n/a'}</td>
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

// Visits shown at first, and how many more each "Show more" adds
const VISITS_STEP = 5

function visitsQuery(days, filter) {
  if (filter.funnel) return { days, funnel: filter.funnel, stoppedAt: filter.stoppedAt, reached: filter.reached }
  if (filter.school) return { days, school: filter.school }
  return { days, filter: filter.kind }
}

function VisitList({ days, filter, onFilter, listRef }) {
  const { logout } = useAuth()
  const key = JSON.stringify({ days, filter })
  const [result, setResult] = useState({ key: null, data: null, error: '' })
  // Later batches and how many are on screen, for the current list only
  const [more, setMore] = useState({ key: null, extra: [], shown: VISITS_STEP, loading: false })
  const loading = result.key !== key

  useEffect(() => {
    let cancelled = false
    visitsRequest(visitsQuery(days, filter))
      .then((data) => { if (!cancelled) setResult({ key, data, error: '' }) })
      .catch((err) => {
        if (cancelled) return
        if (err instanceof AuthError) logout('expired')
        else setResult({ key, data: null, error: err.message })
      })
    return () => { cancelled = true }
  }, [key, days, filter, logout])

  const data = loading ? null : result.data
  const current = more.key === key ? more : { key, extra: [], shown: VISITS_STEP, loading: false }
  const loaded = data ? [...data.visits, ...current.extra] : []
  const visible = loaded.slice(0, current.shown)

  // Shows the next few, fetching the next batch from the server once the loaded ones run out
  async function showMore() {
    const shown = current.shown + VISITS_STEP
    if (shown <= loaded.length || loaded.length >= data.total) {
      setMore({ ...current, shown })
      return
    }
    setMore({ ...current, loading: true })
    try {
      const next = await visitsRequest({ ...visitsQuery(days, filter), skip: loaded.length })
      setMore({ key, extra: [...current.extra, ...next.visits], shown, loading: false })
    } catch (err) {
      if (err instanceof AuthError) logout('expired')
      else setMore({ ...current, loading: false })
    }
  }
  return (
    <section className="panel visits-panel" aria-labelledby="visits-title" ref={listRef}>
      <h2 id="visits-title">Visits, one by one</h2>
      <div className="funnel-picker" role="group" aria-label="Which visits">
        <button type="button" aria-pressed={filter.kind === 'trouble'} onClick={() => onFilter({ kind: 'trouble' })}>Had trouble</button>
        <button type="button" aria-pressed={filter.kind === 'all'} onClick={() => onFilter({ kind: 'all' })}>Everyone</button>
        {(filter.funnel || filter.school) && <button type="button" aria-pressed="true">{filter.label}</button>}
      </div>

      {loading && <p className="funnel-empty" aria-busy="true">Loading visits...</p>}
      {!loading && result.error && <p className="delete-error" role="alert">{result.error}</p>}
      {data && (data.visits.length === 0 ? (
        <p className="funnel-empty">{filter.kind === 'trouble' ? 'No visit had trouble in the chosen period.' : filter.school ? 'Nobody opened this school’s page in the chosen period.' : 'No visits in the chosen period.'}</p>
      ) : (
        <>
          <p className="funnel-summary">
            {data.total > visible.length ? `The ${visible.length} newest of ${plural(data.total, 'visit')}.` : `${plural(data.total, 'visit')}.`}
            {' '}People who logged in are shown by name; everyone else stays anonymous.
          </p>
          <ul className="visit-list">
            {visible.map((v) => (
              <li key={v.sessionId}>
                <Link to={`/dashboard/insights/visits/${v.sessionId}`} state={filter.school ? { highlight: `/universities/${filter.school}` } : undefined}>
                  <span className={`avatar${v.person ? '' : ' anonymous'}`} aria-hidden="true">{initials(v.person)}</span>
                  <span className="visit-main">
                    <span className="visit-who">
                      <strong>{personName(v.person, v.visitorId)}</strong>
                      {v.person?.name && <span className="visit-email-text">{v.person.email}</span>}
                      {v.person?.matchedBy === 'browser' && <span className="visit-badge" title="Not logged in during this visit, but this browser logged in as them another time">same browser</span>}
                    </span>
                    <span className="visit-when">
                      {clockTime(v.start)} · {duration(v.durationMs)} · {plural(v.pages, 'page')} · ended on {pageName(v.lastPath)}
                    </span>
                    {v.school && (
                      <span className="visit-school">
                        Opened {filter.name} {clockTime(v.school.firstOpened)}{v.school.views > 1 && ` · ${v.school.views} times`}
                      </span>
                    )}
                  </span>
                  <span className="visit-problems">
                    {problemList(v.problems).map((p) => <span key={p} className="problem-tag">{p}</span>)}
                  </span>
                  <span className="visit-arrow" aria-hidden="true">›</span>
                </Link>
              </li>
            ))}
          </ul>
          {visible.length < data.total && (
            <button type="button" className="visits-more" onClick={showMore} disabled={current.loading}>
              {current.loading ? 'Loading...' : `Show more (${data.total - visible.length} left)`}
            </button>
          )}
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

  // The dashboard's chart sends the part that was clicked along when it links here
  const { state: linked } = useLocation()
  const [visitFilter, setVisitFilter] = useState(linked?.filter || { kind: 'trouble' })
  const visitsRef = useRef(null)
  const scrolledToLinked = useRef(false)

  useEffect(() => {
    if (!linked?.filter || state.loading || scrolledToLinked.current) return
    scrolledToLinked.current = true
    visitsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [linked, state.loading])

  function showVisits(filter) {
    setVisitFilter(filter)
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
        {state.funnels && <FunnelChart funnels={state.funnels} onShow={showVisits} />}
        {state.forms && <FormFields forms={state.forms} />}
        {state.schools && <SchoolVisitors report={state.schools} onShow={showVisits} />}
        {state.busiest && <BusiestPeriods report={state.busiest} />}
        <VisitList days={days} filter={visitFilter} onFilter={setVisitFilter} listRef={visitsRef} />
      </div>
    </main>
  )
}

export default Insights
