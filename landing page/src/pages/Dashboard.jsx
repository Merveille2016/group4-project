import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { AuthError, dashboardRequest } from '../api'
import { AdminHead } from '../components/DashboardLayout'
import FunnelPanel from '../components/FunnelPanel'
import InfoTip from '../components/InfoTip'
import { useUniversities } from '../universities/UniversitiesContext'
import programmes from '../data/programmes'
import './Dashboard.css'
import { firstName } from '../utils/name'

function Dashboard() {
  const { user, logout } = useAuth()
  // Counts what visitors can see, so suspended schools are left out
  const { universities } = useUniversities()
  const totalDepartments = universities.reduce((n, u) => n + u.departments.length, 0)
  const totalCourses = universities.reduce((n, u) => n + u.departments.reduce((m, d) => m + d.courses.length, 0), 0)
  const [status, setStatus] = useState({ loading: true, error: '', message: '' })

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [])

  useEffect(() => {
    let cancelled = false

    dashboardRequest()
      .then((data) => {
        if (!cancelled) setStatus({ loading: false, error: '', message: data.message })
      })
      .catch((err) => {
        if (cancelled) return
        if (err instanceof AuthError) {
          logout('expired')
        } else {
          setStatus({ loading: false, error: err.message, message: '' })
        }
      })

    return () => { cancelled = true }
  }, [logout])

  return (
    <main className="dashboard">
      <AdminHead title={`Welcome back${user.name ? `, ${firstName(user.name)}` : ''}!`}>
        Logged in as <strong>{user.email}</strong>. Pick an activity from the menu.
      </AdminHead>

      <div className="dashboard-body">
        <div className="dashboard-grid">
          <section className="panel">
            <div className="panel-heading">
              <h2>Your account</h2>
              <Link to="/account">Settings →</Link>
            </div>
            <dl className="account-list">
              <div><dt>Name</dt><dd>{user.name || <span className="muted">Not set</span>}</dd></div>
              <div><dt>Email</dt><dd>{user.email}</dd></div>
              <div><dt>Role</dt><dd><span className="role-badge">{user.role}</span></dd></div>
              <div>
                <dt>Server check</dt>
                <dd>
                  {status.loading && <span className="status pending"><span className="dot" /> Checking...</span>}
                  {status.message && <span className="status ok"><span className="dot" /> Session verified</span>}
                  {status.error && <span className="status bad"><span className="dot" /> {status.error}</span>}
                </dd>
              </div>
            </dl>
          </section>

          <section className="panel">
            <h2>Directory at a glance</h2>
            <div className="stat-grid">
              <div>
                <strong>{universities.length}</strong>
                <span>Schools<InfoTip title="Schools">Schools in the database that visitors can see. Suspended schools are left out.</InfoTip></span>
              </div>
              <div>
                <strong>{totalDepartments}</strong>
                <span>Departments<InfoTip title="Departments">All the departments of those schools, added up.</InfoTip></span>
              </div>
              <div>
                <strong>{totalCourses}</strong>
                <span>Courses<InfoTip title="Courses">All the courses in those departments, added up.</InfoTip></span>
              </div>
              <div>
                <strong>{programmes.length}</strong>
                <span>Fields of study<InfoTip title="Fields of study">A fixed list kept in the code, like Health Sciences or Engineering. A school counts for a field when its courses match the field’s keywords.</InfoTip></span>
              </div>
            </div>
          </section>
        </div>

        <FunnelPanel />
      </div>
    </main>
  )
}

export default Dashboard
