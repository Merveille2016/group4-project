import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { AuthError, meRequest } from '../api'
import DeleteAccount from '../components/DeleteAccount'
import TwoFactorSettings from '../components/TwoFactorSettings'
import './Dashboard.css'
import { firstName } from '../utils/name'

// Every logged in person's own settings, whatever their role
function Account() {
  const { user, logout, backupCodesLeft } = useAuth()
  const [status, setStatus] = useState({ loading: true, error: '', ok: false })

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [])

  useEffect(() => {
    let cancelled = false
    meRequest()
      .then(() => { if (!cancelled) setStatus({ loading: false, error: '', ok: true }) })
      .catch((err) => {
        if (cancelled) return
        if (err instanceof AuthError) logout('expired')
        else setStatus({ loading: false, error: err.message, ok: false })
      })
    return () => { cancelled = true }
  }, [logout])

  return (
    <main className="dashboard">
      <section className="dashboard-hero">
        <p className="eyebrow light">Your account</p>
        <h1>Hello{user.name ? `, ${firstName(user.name)}` : ''}!</h1>
        <p className="dashboard-sub">Logged in as <strong>{user.email}</strong></p>
      </section>

      <div className="dashboard-body">
        {backupCodesLeft !== undefined && (
          <p className="dashboard-notice" role="status">
            You signed in with a backup code. You have {backupCodesLeft} left.
            {backupCodesLeft < 3 && ' Create new ones below, or turn two factor authentication off and on again if you lost your phone.'}
          </p>
        )}

        <section className="panel">
          <div className="panel-heading">
            <h2>Your details</h2>
            {user.role === 'admin' && <Link className="nav-dashboard" to="/dashboard">Dashboard →</Link>}
          </div>
          <dl className="account-list">
            <div><dt>Name</dt><dd>{user.name || <span className="muted">Not set</span>}</dd></div>
            <div><dt>Email</dt><dd>{user.email}</dd></div>
            <div><dt>Role</dt><dd><span className="role-badge">{user.role}</span></dd></div>
            <div>
              <dt>Server check</dt>
              <dd>
                {status.loading && <span className="status pending"><span className="dot" /> Checking...</span>}
                {status.ok && <span className="status ok"><span className="dot" /> Session verified</span>}
                {status.error && <span className="status bad"><span className="dot" /> {status.error}</span>}
              </dd>
            </div>
          </dl>
        </section>

        <TwoFactorSettings />

        <DeleteAccount />
      </div>
    </main>
  )
}

export default Account
