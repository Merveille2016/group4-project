import { useEffect, useState } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { resendVerificationRequest } from '../api'
import { GraduationCap } from '../components/Icons'
import './Login.css'
import PasswordInput from '../components/PasswordInput'

function Signup() {
  const { user, signup } = useAuth()
  const location = useLocation()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  // After signing up there is nothing to fill in until the email is confirmed
  const [sentTo, setSentTo] = useState(null)
  const [resend, setResend] = useState({ busy: false, message: '', error: '' })

  const from = location.state?.from || '/'
  const mismatch = confirm.length > 0 && confirm !== password

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [])

  if (user && !loading) return <Navigate to={from} replace />

  async function handleSubmit(event) {
    event.preventDefault()
    if (password !== confirm) return

    setError('')
    setLoading(true)
    try {
      await signup(name.trim(), email.trim(), password)
      setSentTo(email.trim())
      setLoading(false)
      window.scrollTo({ top: 0, behavior: 'instant' })
    } catch (err) {
      setError(err.message)
      setLoading(false)
    }
  }

  async function resendEmail() {
    setResend({ busy: true, message: '', error: '' })
    try {
      const data = await resendVerificationRequest(sentTo)
      setResend({ busy: false, message: data.message, error: '' })
    } catch (err) {
      setResend({ busy: false, message: '', error: err.message })
    }
  }

  if (sentTo) {
    return (
      <main className="auth-page">
        <section className="auth-card check-email" aria-labelledby="check-email-title">
          <span className="auth-icon">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 6h16v12H4zM4 7l8 6 8-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          <h1 id="check-email-title">Check your email</h1>
          <p className="form-notice" role="status">
            Your account has been created. We sent a link to <strong>{sentTo}</strong>.
          </p>
          <p className="form-intro">
            Open the link to confirm your email, then you can log in. It works for 24 hours.
            If you can’t find the email, look in your spam or promotions folder.
          </p>

          {resend.message && <p className="form-notice" role="status">{resend.message}</p>}
          {resend.error && <p className="form-error" role="alert">{resend.error}</p>}

          <button className="submit-button secondary" type="button" onClick={resendEmail} disabled={resend.busy} aria-busy={resend.busy}>
            {resend.busy ? <><span className="spinner" aria-hidden="true" /> Sending...</> : 'Resend the email'}
          </button>

          <p className="form-footer">
            Already confirmed it on another device? <Link to="/login" state={{ from }}>Log in</Link>
          </p>
        </section>
      </main>
    )
  }

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="signup-title">
        <span className="auth-icon"><GraduationCap /></span>
        <h1 id="signup-title">Create your account</h1>
        <p className="form-intro">Sign up to start exploring universities.</p>

        {error && <p className="form-error" role="alert">{error}</p>}

        <form className="auth-form" onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="name">Full name</label>
            <input
              id="name"
              type="text"
              placeholder="Your name"
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={loading}
              required
            />
          </div>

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

          <div className="field">
            <label htmlFor="password">Password</label>
            <PasswordInput
              id="password"
              placeholder="At least 8 characters"
              autoComplete="new-password"
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={loading}
              required
            />
          </div>

          <div className="field">
            <label htmlFor="confirm">Confirm password</label>
            <PasswordInput
              id="confirm"
              placeholder="Type your password again"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              disabled={loading}
              aria-invalid={mismatch}
              aria-describedby={mismatch ? 'confirm-error' : undefined}
              required
            />
            {mismatch && <span className="field-error" id="confirm-error">Passwords do not match.</span>}
          </div>

          <button className="submit-button" type="submit" disabled={loading || mismatch} aria-busy={loading}>
            {loading ? <><span className="spinner" aria-hidden="true" /> Creating account...</> : 'Create account'}
          </button>
        </form>

        <p className="form-footer">
          Already have an account? <Link to="/login" state={location.state}>Log in</Link>
        </p>
      </section>
    </main>
  )
}

export default Signup
