import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { resendVerificationRequest, verifyEmailRequest } from '../api'
import { ShieldIcon } from '../components/Icons'
import './Login.css'

// StrictMode runs effects twice in development, and a token only works once,
// so both runs share the same request
const pending = new Map()
function verifyOnce(token) {
  if (!pending.has(token)) pending.set(token, verifyEmailRequest(token))
  return pending.get(token)
}

function VerifyEmail() {
  const [params] = useSearchParams()
  const token = params.get('token') || ''
  const navigate = useNavigate()
  const [error, setError] = useState(token ? '' : 'This verification link is incomplete. Please request a new one.')
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
    if (!token) return
    let cancelled = false
    verifyOnce(token)
      .then(() => { if (!cancelled) navigate('/login', { replace: true, state: { reason: 'verified' } }) })
      .catch((err) => { if (!cancelled) setError(err.message) })
    return () => { cancelled = true }
  }, [token, navigate])

  async function handleResend(event) {
    event.preventDefault()
    setLoading(true)
    try {
      const data = await resendVerificationRequest(email.trim())
      setSent(data.message)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="verify-title">
        <span className="auth-icon"><ShieldIcon /></span>
        <h1 id="verify-title">Verify your email</h1>

        {!error && <p className="form-intro"><span className="spinner" aria-hidden="true" /> Checking your link...</p>}
        {error && !sent && <p className="form-error" role="alert">{error}</p>}

        {error && (sent ? (
          <>
            <p className="form-notice" role="status">{sent}</p>
            <p className="form-hint">Check your spam folder if you don’t see it.</p>
          </>
        ) : (
          <form className="auth-form" onSubmit={handleResend}>
            <div className="field">
              <label htmlFor="email">Email</label>
              <input
                id="email"
                type="email"
                placeholder="name@example.com"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={loading}
                required
              />
            </div>
            <button className="submit-button" type="submit" disabled={loading} aria-busy={loading}>
              {loading ? <><span className="spinner" aria-hidden="true" /> Sending...</> : 'Send a new link'}
            </button>
          </form>
        ))}

        <p className="form-footer">
          <Link to="/login">Back to login</Link>
        </p>
      </section>
    </main>
  )
}

export default VerifyEmail
