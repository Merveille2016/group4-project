import { Link, NavLink, Outlet } from 'react-router-dom'

const icon = (path) => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <path d={path} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

const SECTIONS = [
  { to: '/dashboard', label: 'Overview', end: true, icon: icon('M4 13h6V4H4zM14 20h6v-9h-6zM4 20h6v-4H4zM14 7h6V4h-6z') },
  { to: '/dashboard/insights', label: 'Visitor insights', icon: icon('M4 20V10M10 20V4M16 20v-7M22 20H2') },
  { to: '/dashboard/ask', label: 'Ask about visitors', icon: icon('M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z') },
  { to: '/dashboard/schools', label: 'Schools', icon: icon('M3 21h18M5 21V9l7-5 7 5v12M9 21v-6h6v6') },
  { to: '/dashboard/people', label: 'People', icon: icon('M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM22 19v-1a4 4 0 0 0-3-3.9M16 4.1a3 3 0 0 1 0 5.8') },
  { to: '/dashboard/guide', label: 'How the numbers work', icon: icon('M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17.5v.01') },
]

// Every dashboard page sits next to the same menu, one activity per page
function DashboardLayout() {
  return (
    <>
      <section className="admin-small-screen" aria-labelledby="small-screen-title">
        <h1 id="small-screen-title">Open the dashboard on a computer</h1>
        <p>The dashboard has wide charts and tables, so it is made for a laptop, desktop or tablet. On your phone you can still use your account and the rest of the site.</p>
        <div>
          <Link className="admin-small-screen-primary" to="/account">Your account</Link>
          <Link to="/">Back to the site</Link>
        </div>
      </section>
      <div className="admin-shell">
        <nav className="admin-nav" aria-label="Dashboard">
          <p className="admin-nav-title">Dashboard</p>
          <ul>
            {SECTIONS.map((s) => (
              <li key={s.to}>
                <NavLink to={s.to} end={s.end} className={({ isActive }) => (isActive ? 'active' : undefined)}>
                  {s.icon}
                  <span>{s.label}</span>
                </NavLink>
              </li>
            ))}
          </ul>
          <ul className="admin-nav-extra">
            <li><Link to="/account">Account settings</Link></li>
            <li><Link to="/">Back to the site</Link></li>
          </ul>
        </nav>
        <div className="admin-main">
          <Outlet />
        </div>
      </div>
    </>
  )
}

// The light header at the top of each dashboard page
export function AdminHead({ title, children, before }) {
  return (
    <header className={`admin-head${before ? ' with-before' : ''}`}>
      {before}
      <div>
        <h1>{title}</h1>
        {children && <p>{children}</p>}
      </div>
    </header>
  )
}

export default DashboardLayout
