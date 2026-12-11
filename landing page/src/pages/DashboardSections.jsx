import { useEffect } from 'react'
import { AdminHead } from '../components/DashboardLayout'
import InsightsChat from '../components/InsightsChat'
import PeoplePanel from '../components/PeoplePanel'
import SchoolManager from '../components/SchoolManager'
import './Dashboard.css'

// Each page starts at the top, like any other page
function useTop() {
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [])
}

export function DashboardAsk() {
  useTop()
  return (
    <main className="dashboard">
      <AdminHead title="Ask about visitors">Questions in plain words, answered from what visitors did on the site.</AdminHead>
      <div className="dashboard-body">
        <InsightsChat />
      </div>
    </main>
  )
}

export function DashboardSchools() {
  useTop()
  return (
    <main className="dashboard">
      <AdminHead title="Schools">Add, edit, suspend or remove the schools visitors see on the site.</AdminHead>
      <div className="dashboard-body">
        <SchoolManager />
      </div>
    </main>
  )
}

export function DashboardPeople() {
  useTop()
  return (
    <main className="dashboard">
      <AdminHead title="People and roles">Everyone with an account, and who can open this dashboard.</AdminHead>
      <div className="dashboard-body">
        <PeoplePanel />
      </div>
    </main>
  )
}
