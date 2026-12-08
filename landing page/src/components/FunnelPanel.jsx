import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { AuthError, insightReportRequest } from '../api'
import FunnelChart, { FunnelSkeleton } from './FunnelChart'

// The last 7 days of the funnel chart, for the dashboard
function FunnelPanel() {
  const { logout } = useAuth()
  const navigate = useNavigate()
  const [state, setState] = useState({ funnels: null, error: '' })

  useEffect(() => {
    let cancelled = false
    insightReportRequest('funnels', 7)
      .then((report) => { if (!cancelled) setState({ funnels: report.funnels, error: '' }) })
      .catch((err) => {
        if (cancelled) return
        if (err instanceof AuthError) logout('expired')
        else setState({ funnels: null, error: err.message })
      })
    return () => { cancelled = true }
  }, [logout])

  const period = <span className="funnel-period">Last 7 days · <Link to="/dashboard/insights">See all charts →</Link></span>
  if (state.error) return <p className="dashboard-notice" role="alert">{state.error}</p>
  if (!state.funnels) return <FunnelSkeleton action={period} />

  return (
    <FunnelChart
      funnels={state.funnels}
      action={period}
      onShow={(filter) => navigate('/dashboard/insights', { state: { filter } })}
    />
  )
}

export default FunnelPanel
