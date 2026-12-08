import { Link, Navigate, useLocation } from 'react-router-dom'
import { useAuth } from './AuthContext'
import './RequireAuth.css'

// role="admin" keeps a page for admins; everyone else logged in sees why they can't open it
function RequireAuth({ children, role }) {
  const { user, checking, endedBy } = useAuth()
  const location = useLocation()

  // Wait for the session check before deciding, or a refresh would bounce to /login.
  // The navy band matches the top of every logged in page, so nothing jumps.
  if (checking) {
    return (
      <main className="auth-checking" aria-busy="true">
        <div className="auth-checking-band">
          <span className="auth-checking-spinner" aria-hidden="true" />
          <p>Loading...</p>
        </div>
      </main>
    )
  }

  if (!user) {
    // Someone who just logged out or deleted their account wants to leave, not log in again
    if (endedBy === 'user' || endedBy === 'deleted') return <Navigate to="/" replace />
    return <Navigate to="/login" replace state={{ from: location.pathname, reason: endedBy }} />
  }
  if (role && user.role !== role) {
    return (
      <main className="auth-checking">
        <div className="auth-checking-band" />
        <section className="admins-only" aria-labelledby="admins-only-title">
          <h1 id="admins-only-title">This page is for admins</h1>
          <p>The dashboard shows how visitors use the site, so only the UniGuide team can open it. Your account is a regular account.</p>
          <div>
            <Link className="admins-only-primary" to="/account">Go to your account</Link>
            <Link to="/">Back to the home page</Link>
          </div>
        </section>
      </main>
    )
  }
  return children
}

export default RequireAuth
