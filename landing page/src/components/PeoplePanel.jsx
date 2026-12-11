import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { AuthError, setRoleRequest, usersRequest } from '../api'
import { initials, plural } from '../utils/insights'
import Pagination from './Pagination'
import '../pages/Insights.css'

// Matches the number the server sends per page
const PEOPLE_PER_PAGE = 10

const joined = (date) => new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

// Admins only: everyone with an account, and a button to make them an admin or a user
function PeoplePanel() {
  const { logout } = useAuth()
  const [draft, setDraft] = useState('')
  const [search, setSearch] = useState('')
  // A new search starts on page 1
  const [paging, setPaging] = useState({ search: '', page: 1 })
  const page = paging.search === search ? paging.page : 1
  const [list, setList] = useState({ search: null, page: 0, users: [], total: 0, error: '' })
  // The row waiting for "Are you sure?", the row being saved, and the last message
  const [confirm, setConfirm] = useState(null)
  const [saving, setSaving] = useState(null)
  const [notice, setNotice] = useState({ text: '', bad: false })
  const loading = list.search !== search || list.page !== page

  // Search after a short pause in typing, not on every key
  useEffect(() => {
    const timer = setTimeout(() => setSearch(draft.trim()), 300)
    return () => clearTimeout(timer)
  }, [draft])

  useEffect(() => {
    let cancelled = false
    usersRequest({ search, skip: (page - 1) * PEOPLE_PER_PAGE })
      .then((data) => { if (!cancelled) setList({ search, page, users: data.users, total: data.total, error: '' }) })
      .catch((err) => {
        if (cancelled) return
        if (err instanceof AuthError) logout('expired')
        else setList({ search, page, users: [], total: 0, error: err.message })
      })
    return () => { cancelled = true }
  }, [search, page, logout])

  // While the next page loads, the one on screen stays, faded
  const showing = list.search === search
  const pages = Math.ceil(list.total / PEOPLE_PER_PAGE)
  const from = (list.page - 1) * PEOPLE_PER_PAGE + 1

  async function changeRole(person, role) {
    setConfirm(null)
    setSaving(person.id)
    try {
      const { user } = await setRoleRequest(person.id, role)
      setList((current) => ({ ...current, users: current.users.map((u) => (u.id === user.id ? user : u)) }))
      setNotice({ text: `${user.name || user.email} is now ${role === 'admin' ? 'an admin' : 'a regular user'}.`, bad: false })
    } catch (err) {
      if (err instanceof AuthError) logout('expired')
      else setNotice({ text: err.message, bad: true })
    } finally {
      setSaving(null)
    }
  }

  return (
    <section className="panel people-panel" aria-labelledby="people-title">
      <div className="panel-heading">
        <div>
          <h2 id="people-title">People</h2>
          <p className="panel-sub">Everyone with an account. Admins can open this dashboard; make someone an admin only if they help run UniGuide.</p>
        </div>
      </div>

      <label className="people-search">
        <span className="visually-hidden">Search people</span>
        <input type="search" placeholder="Search by name or email" value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={100} />
      </label>

      {notice.text && <p className={`people-notice${notice.bad ? ' bad' : ''}`} role={notice.bad ? 'alert' : 'status'}>{notice.text}</p>}
      {loading && !showing && <p className="funnel-empty" aria-busy="true">Loading people...</p>}
      {!loading && list.error && <p className="delete-error" role="alert">{list.error}</p>}
      {!loading && !list.error && list.users.length === 0 && (
        <p className="funnel-empty">{search ? `Nobody matches “${search}”.` : 'No accounts yet.'}</p>
      )}

      {showing && list.users.length > 0 && (
        <>
          <p className="people-count">
            {pages > 1 && `Showing ${from} to ${from + list.users.length - 1} of `}
            {search ? plural(list.total, 'match', 'matches') : plural(list.total, 'account')}
          </p>
          <ul className={`people-list${loading ? ' is-loading' : ''}`} aria-busy={loading}>
            {list.users.map((person) => {
              const next = person.role === 'admin' ? 'user' : 'admin'
              const locked = person.isYou && person.role === 'admin'
              return (
                <li key={person.id}>
                  <span className="avatar" aria-hidden="true">{initials(person)}</span>
                  <span className="people-main">
                    <span className="people-name">
                      <strong>{person.name || person.email}</strong>
                      {person.isYou && <span className="people-you">You</span>}
                    </span>
                    {person.name && <span className="people-email">{person.email}</span>}
                    <span className="people-meta">
                      Joined {joined(person.createdAt)}
                      {!person.emailVerified && ' · email not verified'}
                    </span>
                  </span>
                  <span className="people-actions">
                    <span className={`role-badge${person.role === 'admin' ? ' admin' : ''}`}>{person.role}</span>
                    {confirm === person.id ? (
                      <span className="people-confirm">
                        <span>{next === 'admin' ? 'Make admin?' : 'Remove admin?'}</span>
                        <button type="button" className="people-yes" onClick={() => changeRole(person, next)}>Yes</button>
                        <button type="button" onClick={() => setConfirm(null)}>Cancel</button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="people-change"
                        disabled={locked || saving === person.id}
                        title={locked ? 'You can’t remove your own admin role' : undefined}
                        onClick={() => { setNotice({ text: '', bad: false }); setConfirm(person.id) }}
                      >
                        {saving === person.id ? 'Saving...' : next === 'admin' ? 'Make admin' : 'Make user'}
                      </button>
                    )}
                  </span>
                </li>
              )
            })}
          </ul>
          <Pagination page={page} pages={pages} onPage={(n) => setPaging({ search, page: n })} label="Pages of people" disabled={loading} />
        </>
      )}
    </section>
  )
}

export default PeoplePanel
