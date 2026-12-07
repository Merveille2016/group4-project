import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { AuthError } from '../api'
import { useUniversities } from '../universities/UniversitiesContext'
import { normalize } from '../data/programmes'
import SchoolForm from './SchoolForm'

function SchoolManager() {
  const { logout } = useAuth()
  const { universities, loading, offline, reload, create, update, remove } = useUniversities()
  // null = list, 'new' = add form, otherwise the slug being edited
  const [editing, setEditing] = useState(null)
  const [confirming, setConfirming] = useState(null)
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

  async function save(fields) {
    const saved = editing === 'new'
      ? await run(() => create(fields))
      : await run(() => update(editing, fields))
    setEditing(null)
    setNotice({ text: `${saved.short} was ${editing === 'new' ? 'added' : 'saved'}.`, error: false })
  }

  async function confirmDelete(university) {
    setBusy(true)
    try {
      await run(() => remove(university.slug))
      setNotice({ text: `${university.short} was removed.`, error: false })
    } catch (err) {
      setNotice({ text: err.message, error: true })
    } finally {
      setBusy(false)
      setConfirming(null)
    }
  }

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
          <button type="button" className="link-button" onClick={reload}>Try again</button>
        </p>
      )}
      {notice.text && (
        <p className={notice.error ? 'delete-error manage-notice' : 'manage-notice ok'} role={notice.error ? 'alert' : 'status'}>{notice.text}</p>
      )}

      <input
        type="search"
        className="manage-search"
        placeholder={`Search ${universities.length} schools...`}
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
              <th><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {shown.map((u) => (
              <tr key={u.slug}>
                <td>
                  <Link to={`/universities/${u.slug}`}>
                    <strong>{u.short}</strong>
                    <span>{u.name}</span>
                  </Link>
                </td>
                <td>{u.city}</td>
                <td>{u.departments.length}</td>
                <td className="row-actions">
                  {confirming === u.slug ? (
                    <span className="confirm-delete">
                      Remove {u.short}?
                      <button type="button" className="cancel-button small" onClick={() => setConfirming(null)} disabled={busy}>Cancel</button>
                      <button type="button" className="danger-button small" onClick={() => confirmDelete(u)} disabled={busy}>
                        {busy ? 'Removing...' : 'Remove'}
                      </button>
                    </span>
                  ) : (
                    <>
                      <button type="button" className="cancel-button small" onClick={() => { setNotice({ text: '' }); setEditing(u.slug) }} disabled={offline} aria-label={`Edit ${u.short}`}>Edit</button>
                      <button type="button" className="danger-outline small" onClick={() => setConfirming(u.slug)} disabled={offline} aria-label={`Remove ${u.short}`}>Remove</button>
                    </>
                  )}
                </td>
              </tr>
            ))}
            {shown.length === 0 && (
              <tr><td colSpan={4} className="muted">{q ? 'No schools match that search.' : 'No schools yet. Add the first one.'}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}

export default SchoolManager
