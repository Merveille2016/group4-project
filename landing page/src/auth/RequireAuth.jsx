import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from './AuthContext'
import './RequireAuth.css'

function RequireAuth({ children }) {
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
  return children
}

export default RequireAuth
