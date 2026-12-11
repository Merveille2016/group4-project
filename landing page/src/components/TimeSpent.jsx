import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { AuthError, timeRequest } from '../api'
import { duration, initials, personName, plural } from '../utils/insights'
import Pagination from './Pagination'
import InfoTip, { TipExample } from './InfoTip'
import '../pages/Insights.css'

const FEATURES = {
  home: 'Home and search',
  schools: 'School pages',
  signup: 'Sign up',
  login: 'Log in',
  reset: 'Password reset',
  account: 'Account',
  dashboard: 'Dashboard',
  other: 'Other pages',
}

// Matches the number the server sends per page
const PEOPLE_PER_PAGE = 10

// How much time people spent on the site in the chosen period: in total, on
// each feature and per person. Clicking a person lists their visits.
function TimeSpent({ days, onShowPerson }) {
  const { logout } = useAuth()
  const [paging, setPaging] = useState({ days, page: 1 })
  const page = paging.days === days ? paging.page : 1
  const [result, setResult] = useState({ days: null, page: 0, data: null, error: '' })
  const loading = result.days !== days || result.page !== page

  useEffect(() => {
    let cancelled = false
    timeRequest({ days, skip: (page - 1) * PEOPLE_PER_PAGE })
      .then((data) => { if (!cancelled) setResult({ days, page, data, error: '' }) })
      .catch((err) => {
        if (cancelled) return
        if (err instanceof AuthError) logout('expired')
        else setResult({ days, page, data: null, error: err.message })
      })
    return () => { cancelled = true }
  }, [days, page, logout])

  const data = result.days === days ? result.data : null
  const totals = data?.totals
  const maxFeature = Math.max(1, ...(data?.features || []).map((f) => f.totalMs))
  const pages = data ? Math.ceil(data.people.total / PEOPLE_PER_PAGE) : 1

  return (
    <section className="panel time-panel" aria-labelledby="time-title">
      <div className="panel-heading">
        <div>
          <h2 id="time-title">Time spent</h2>
          <p className="panel-sub">Time counts only while a page is on screen, and stops after 5 minutes without any activity.</p>
        </div>
      </div>

      {!data && !result.error && <p className="funnel-empty" aria-busy="true">Loading the time spent...</p>}
      {result.error && <p className="delete-error" role="alert">{result.error}</p>}
      {totals && totals.visits === 0 && <p className="funnel-empty">No visits in the chosen period.</p>}

      {totals && totals.visits > 0 && (
        <>
          <div className="time-stats">
            <div>
              <span>
                On the site in total
                <InfoTip title="On the site in total">
                  All the time every visitor spent on the site in the period, added up.
                  <TipExample>Amina 10m + Paul 2m = 12m</TipExample>
                </InfoTip>
              </span>
              <strong>{duration(totals.totalMs)}</strong>
              <small>{plural(totals.visitors, 'visitor')}, {plural(totals.visits, 'visit')}</small>
            </div>
            <div>
              <span>
                Average per visitor
                <InfoTip title="Average per visitor">
                  The total ÷ the number of visitors. Typical visitor is the one in the middle when everyone is sorted by time.
                  <TipExample>12m ÷ 2 visitors = 6m</TipExample>
                </InfoTip>
              </span>
              <strong>{duration(totals.avgPerVisitorMs)}</strong>
              <small>typical visitor {duration(totals.medianPerVisitorMs)}</small>
            </div>
            <div>
              <span>
                Average per visit
                <InfoTip title="Average per visit">
                  The total ÷ the number of visits. Typical visit is the middle visit when they are sorted by length.
                  <TipExample>12m ÷ 3 visits = 4m</TipExample>
                </InfoTip>
              </span>
              <strong>{duration(totals.avgPerVisitMs)}</strong>
              <small>typical visit {duration(totals.medianPerVisitMs)}</small>
            </div>
          </div>
          <p className="fields-help">
            The average adds up all the time and shares it out. The typical value is the one in the middle, which a few very
            long visits can’t pull up.
          </p>

          <h3 className="time-subhead">
            By feature
            <InfoTip title="Features">
              Pages grouped by what people do there: Home and search, School pages, Sign up, Log in, Password reset, Account and Dashboard.
            </InfoTip>
          </h3>
          <div className="rank-list features" role="table" aria-label="Time per feature">
            <div className="rank-row rank-head" role="row">
              <span role="columnheader">Feature</span>
              <span role="columnheader">
                Visitors
                <InfoTip title="Visitors">Different people who used this feature.</InfoTip>
              </span>
              <span role="columnheader">
                Visits
                <InfoTip title="Visits">Visits that used this feature at least once.</InfoTip>
              </span>
              <span role="columnheader">
                Total
                <InfoTip title="Total">All the time spent on this feature’s pages, added up.</InfoTip>
              </span>
              <span role="columnheader">
                Avg per visit
                <InfoTip title="Avg per visit">
                  This feature’s total ÷ the visits that used it, not all visits.
                  <TipExample>7h 34m ÷ 7 visits = 1h 5m</TipExample>
                </InfoTip>
              </span>
              <span role="columnheader">
                Avg per visitor
                <InfoTip title="Avg per visitor">
                  This feature’s total ÷ the visitors who used it.
                  <TipExample>9m ÷ 2 visitors = 4m 30s</TipExample>
                </InfoTip>
              </span>
            </div>
            {data.features.map((f) => (
              <div className="rank-row" role="row" key={f.id}>
                <span className="rank-bar" style={{ width: `${(f.totalMs / maxFeature) * 100}%` }} aria-hidden="true" />
                <span role="cell" className="rank-name">
                  {FEATURES[f.id] || f.id}
                  <span className="rank-meta">
                    {plural(f.visitors, 'visitor')} · {plural(f.visits, 'visit')} · {duration(f.totalMs)} in total · {duration(f.avgPerVisitMs)} per visit · {duration(f.avgPerVisitorMs)} per visitor
                  </span>
                </span>
                <span role="cell">{f.visitors}</span>
                <span role="cell">{f.visits}</span>
                <span role="cell">{duration(f.totalMs)}</span>
                <span role="cell">{duration(f.avgPerVisitMs)}</span>
                <span role="cell">{duration(f.avgPerVisitorMs)}</span>
              </div>
            ))}
          </div>

          <h3 className="time-subhead">
            By person
            <InfoTip title="By person">
              Everyone ranked by their total time in the period. School pages is the part of that spent on school pages. Click someone to see their visits.
            </InfoTip>
          </h3>
          <ul className={`visit-list${loading ? ' is-loading' : ''}`} aria-busy={loading}>
            {data.people.rows.map((p) => (
              <li key={p.visitorId}>
                <button
                  type="button"
                  className="time-person"
                  onClick={() => onShowPerson({ kind: 'visitor', visitor: p.visitorId, label: `Visits by ${personName(p.person, p.visitorId)}` })}
                >
                  <span className={`avatar${p.person ? '' : ' anonymous'}`} aria-hidden="true">{initials(p.person)}</span>
                  <span className="visit-main">
                    <span className="visit-who">
                      <strong>{personName(p.person, p.visitorId)}</strong>
                      {p.person?.name && <span className="visit-email-text">{p.person.email}</span>}
                    </span>
                    <span className="visit-when">
                      {plural(p.visits, 'visit')} · {duration(p.avgPerVisitMs)} per visit · {duration(p.schoolMs)} on school pages
                    </span>
                  </span>
                  <strong className="time-total">{duration(p.totalMs)}</strong>
                  <span className="visit-arrow" aria-hidden="true">›</span>
                </button>
              </li>
            ))}
          </ul>
          <Pagination page={page} pages={pages} onPage={(n) => setPaging({ days, page: n })} label="Pages of people by time" disabled={loading} />
        </>
      )}
    </section>
  )
}

export default TimeSpent
