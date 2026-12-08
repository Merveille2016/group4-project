import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { AuthError } from '../api'
import { useUniversities } from '../universities/UniversitiesContext'
import { normalize } from '../data/programmes'
import SchoolForm from './SchoolForm'

function SchoolManager() {
  const { logout } = useAuth()
  const {
    allUniversities: universities, loading, offline, loadAll, create, update, remove, suspend, reactivate,
  } = useUniversities()
  // null = list, 'new' = add form, otherwise the slug being edited
  const [editing, setEditing] = useState(null)
  // { slug, action: 'remove' | 'suspend' } while asking the admin to confirm
  const [confirming, setConfirming] = useState(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [query, setQuery] = useState('')
  const [notice, setNotice] = useState({ text: '', error: false })

  // An expired session sends the admin back to the login page
  async function run(action) {
    try {
      return await action()
    } catch (err) {
      if (err instanceof AuthError) logout('expired')
      throw err
    }
  }

  // The public list leaves suspended schools out, so fetch the full one here
  function refresh() {
    return loadAll().catch((err) => {
      if (err instanceof AuthError) logout('expired')
      else setNotice({ text: err.message, error: true })
    })
  }

  // Only on mount: refresh is a new function each render
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { refresh() }, [])

  function ask(slug, action) {
    setNotice({ text: '' })
    setReason('')
    setConfirming({ slug, action })
  }

  async function save(fields) {
    const saved = editing === 'new'
      ? await run(() => create(fields))
      : await run(() => update(editing, fields))
    setEditing(null)
    setNotice({ text: `${saved.short} was ${editing === 'new' ? 'added' : 'saved'}.`, error: false })
  }

  // Runs one row action and reports how it went
  async function act(action, success) {
    setBusy(true)
    try {
      await run(action)
      setNotice({ text: success, error: false })
    } catch (err) {
      setNotice({ text: err.message, error: true })
    } finally {
      setBusy(false)
      setConfirming(null)
    }
  }

  const confirmDelete = (u) => act(() => remove(u.slug), `${u.short} was removed.`)
  const confirmSuspend = (u) => act(
    () => suspend(u.slug, reason.trim() || null),
    `${u.short} is suspended and no longer shows on the site.`,
  )
  const doReactivate = (u) => act(() => reactivate(u.slug), `${u.short} is active again and back on the site.`)

  if (editing) {
    const university = editing === 'new' ? null : universities.find((u) => u.slug === editing)
    return (
      <section className="panel">
        <SchoolForm key={editing} university={university} onSave={save} onCancel={() => setEditing(null)} />
      </section>
    )
  }

  const q = normalize(query.trim())
  const shown = q
    ? universities.filter((u) => normalize(`${u.short} ${u.name} ${u.city}`).includes(q))
    : universities
  const suspendedCount = universities.filter((u) => u.suspended).length

  function rowActions(u) {
    if (confirming?.slug === u.slug && confirming.action === 'remove') {
      return (
        <span className="confirm-delete">
          Remove {u.short} for good?
          <button type="button" className="cancel-button small" onClick={() => setConfirming(null)} disabled={busy}>Cancel</button>
          <button type="button" className="danger-button small" onClick={() => confirmDelete(u)} disabled={busy}>
            {busy ? 'Removing...' : 'Remove'}
          </button>
        </span>
      )
    }

    if (confirming?.slug === u.slug && confirming.action === 'suspend') {
      return (
        <form className="confirm-suspend" onSubmit={(e) => { e.preventDefault(); confirmSuspend(u) }}>
          <label htmlFor={`reason-${u.slug}`}>Suspend {u.short}? It will be hidden from the site.</label>
          <input
            id={`reason-${u.slug}`}
            type="text"
            placeholder="Reason (optional)"
            maxLength={300}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            disabled={busy}
            autoFocus
          />
          <span>
            <button type="button" className="cancel-button small" onClick={() => setConfirming(null)} disabled={busy}>Cancel</button>
            <button type="submit" className="warn-button small" disabled={busy}>
              {busy ? 'Suspending...' : 'Suspend'}
            </button>
          </span>
        </form>
      )
    }

    return (
      <>
        <button type="button" className="cancel-button small" onClick={() => { setNotice({ text: '' }); setEditing(u.slug) }} disabled={offline || busy} aria-label={`Edit ${u.short}`}>Edit</button>
        {u.suspended ? (
          <button type="button" className="cancel-button small" onClick={() => doReactivate(u)} disabled={offline || busy} aria-label={`Reactivate ${u.short}`}>Reactivate</button>
        ) : (
          <button type="button" className="warn-outline small" onClick={() => ask(u.slug, 'suspend')} disabled={offline || busy} aria-label={`Suspend ${u.short}`}>Suspend</button>
        )}
        <button type="button" className="danger-outline small" onClick={() => ask(u.slug, 'remove')} disabled={offline || busy} aria-label={`Remove ${u.short}`}>Remove</button>
      </>
    )
  }

  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>Manage schools</h2>
        <div className="manage-actions">
          <Link to="/#universities">Open on the site →</Link>
          <button type="button" className="primary-button" onClick={() => { setNotice({ text: '' }); setEditing('new') }} disabled={offline || loading}>
            + Add school
          </button>
        </div>
      </div>

      {offline && (
        <p className="dashboard-notice" role="status">
          Couldn’t reach the server, so this is the built-in list and changes are turned off.{' '}
          <button type="button" className="link-button" onClick={refresh}>Try again</button>
        </p>
      )}
      {notice.text && (
        <p className={notice.error ? 'delete-error manage-notice' : 'manage-notice ok'} role={notice.error ? 'alert' : 'status'}>{notice.text}</p>
      )}

      <input
        type="search"
        className="manage-search"
        placeholder={`Search ${universities.length} schools${suspendedCount ? ` (${suspendedCount} suspended)` : ''}...`}
        aria-label="Search schools"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />

      <div className="table-wrap">
        <table className="school-table">
          <thead>
            <tr>
              <th>School</th>
              <th>Town</th>
              <th>Departments</th>
              <th>Status</th>
              <th><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {shown.map((u) => (
              <tr key={u.slug} className={u.suspended ? 'is-suspended' : undefined}>
                <td>
                  {u.suspended ? (
                    // The public page 404s for a suspended school, so don't link to it
                    <span className="school-name">
                      <strong>{u.short}</strong>
                      <span>{u.name}</span>
                    </span>
                  ) : (
                    <Link to={`/universities/${u.slug}`}>
                      <strong>{u.short}</strong>
                      <span>{u.name}</span>
                    </Link>
                  )}
                </td>
                <td>{u.city}</td>
                <td>{u.departments.length}</td>
                <td>
                  {u.suspended ? (
                    <span className="status-pill suspended" title={u.suspendedReason || undefined}>
                      Suspended
                      {u.suspendedReason && <small>{u.suspendedReason}</small>}
                    </span>
                  ) : (
                    <span className="status-pill active">Active</span>
                  )}
                </td>
                <td className="row-actions">{rowActions(u)}</td>
              </tr>
            ))}
            {shown.length === 0 && (
              <tr><td colSpan={5} className="muted">{q ? 'No schools match that search.' : 'No schools yet. Add the first one.'}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}

export default SchoolManager
