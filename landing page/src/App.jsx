import { Route, Routes } from 'react-router-dom'
import AuthProvider from './auth/AuthProvider'
import UniversitiesProvider from './universities/UniversitiesProvider'
import Navbar from './components/Navbar'
import Footer from './components/Footer'
import ConsentBanner from './components/ConsentBanner'
import Home from './pages/Home'
import University from './pages/University'
import Login from './pages/Login'
import Signup from './pages/Signup'
import ForgotPassword from './pages/ForgotPassword'
import ResetPassword from './pages/ResetPassword'
import VerifyEmail from './pages/VerifyEmail'
import Dashboard from './pages/Dashboard'
import Account from './pages/Account'
import Insights from './pages/Insights'
import Visit from './pages/Visit'
import Privacy from './pages/Privacy'
import RequireAuth from './auth/RequireAuth'
import usePageTracking from './tracking/usePageTracking'
import './App.css'

function App() {
  usePageTracking()

  return (
    <AuthProvider>
      <UniversitiesProvider>
      <div className="app">
        <Navbar />
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/universities/:slug" element={<University />} />
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/verify-email" element={<VerifyEmail />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/account" element={<RequireAuth><Account /></RequireAuth>} />
          <Route path="/dashboard" element={<RequireAuth role="admin"><Dashboard /></RequireAuth>} />
          <Route path="/dashboard/insights" element={<RequireAuth role="admin"><Insights /></RequireAuth>} />
          <Route path="/dashboard/insights/visits/:sessionId" element={<RequireAuth role="admin"><Visit /></RequireAuth>} />
          <Route path="*" element={<University />} />
        </Routes>
        <Footer />
        <ConsentBanner />
      </div>
      </UniversitiesProvider>
    </AuthProvider>
  )
}

export default App
