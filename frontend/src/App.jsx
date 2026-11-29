import { Routes, Route, Navigate, useParams } from 'react-router-dom'
import { useAuth } from './api/AuthContext'
import { BrandProvider } from './api/BrandContext'

// Public
import LoginPage    from './pages/public/LoginPage'
import RegisterPage from './pages/public/RegisterPage'
import PendingPage  from './pages/public/PendingPage'
import ClockPage    from './pages/public/ClockPage'

import ForgotPasswordPage from './pages/public/ForgotPasswordPage'
import SignupPage     from './pages/public/SignupPage'
import ApplyPage      from './pages/public/ApplyPage'
import CaptureGPS     from './pages/public/CaptureGPS'

// Staff (light theme)
import StaffLayout    from './pages/staff/StaffLayout'
import StaffDashboard from './pages/staff/StaffDashboard'
import StaffContract  from './pages/staff/StaffContract'
import StaffDocuments from './pages/staff/StaffDocuments'
import StaffHolidays  from './pages/staff/StaffHolidays'
import StaffProfile   from './pages/staff/StaffProfile'
import StaffMessages  from './pages/staff/StaffMessages'
import StaffIncidents from './pages/staff/StaffIncidents'
import StaffTraining  from './pages/staff/StaffTraining'
import StaffShifts    from './pages/staff/StaffShifts'

// HR (dark theme)
import HRLayout         from './pages/hr/HRLayout'
import HRDashboard      from './pages/hr/HRDashboard'
import HRRegistrations  from './pages/hr/HRRegistrations'
import HRStaff          from './pages/hr/HRStaff'
import HRTimelogs       from './pages/hr/HRTimelogs'
import HRHolidays       from './pages/hr/HRHolidays'
import HRManualShift    from './pages/hr/HRManualShift'
import HRSettings       from './pages/hr/HRSettings'
import HRQRCodes        from './pages/hr/HRQRCodes'
import HRClockFailures  from './pages/hr/HRClockFailures'
import HRMessages       from './pages/hr/HRMessages'
import HRContacts       from './pages/hr/HRContacts'
import HRApplications   from './pages/hr/HRApplications'
import HRGPSCaptures    from './pages/hr/HRGPSCaptures'
import HRIncidents      from './pages/hr/HRIncidents'
import HRTraining       from './pages/hr/HRTraining'
import HRDuplicates       from './pages/hr/HRDuplicates'
import HRImportCSV        from './pages/hr/HRImportCSV'
import HRShiftScheduler  from './pages/hr/HRShiftScheduler'
import HRPayroll          from './pages/hr/HRPayroll'
import HRReports          from './pages/hr/HRReports'
import HRBilling          from './pages/hr/HRBilling'
import HRAuditLog     from './pages/hr/HRAuditLog'
import HRGDPRTools    from './pages/hr/HRGDPRTools'

// Manager (dark theme)
import ManagerLayout    from './pages/manager/ManagerLayout'
import ManagerDashboard from './pages/manager/ManagerDashboard'
import ManagerAttendance from './pages/manager/ManagerAttendance'
import ManagerStaff     from './pages/manager/ManagerStaff'
import ManagerHolidays  from './pages/manager/ManagerHolidays'

// Superadmin
import SuperLayout      from './pages/superadmin/SuperLayout'
import SuperDash        from './pages/superadmin/SuperDash'
import SuperOrgs        from './pages/superadmin/SuperOrgs'
import SuperNewOrg      from './pages/superadmin/SuperNewOrg'
import SuperUserChanges from './pages/superadmin/SuperUserChanges'
import SuperIncidentsGap from './pages/superadmin/SuperIncidentsGap'
import StatusPage       from './pages/public/StatusPage'

function Guard({ children, role }) {
  const { user, loading } = useAuth()
  if (loading) return <div className="loading-screen"><div className="spinner" /></div>
  if (!user)   return <Navigate to="/login" replace />
  if (role && !role.includes(user.role)) {
    return <Navigate to={
      user.role === 'superadmin' ? '/super' :
      user.role === 'hr'         ? '/hr' :
      user.role === 'manager'    ? '/manager' :
                                   '/staff'
    } replace />
  }
  return children
}

// Wrapper that reads :slug from URL and provides branding
function BrandedRoute({ children }) {
  const { slug } = useParams()
  return <BrandProvider slug={slug}>{children}</BrandProvider>
}

export default function App() {
  const { user } = useAuth()

  return (
    <Routes>
      {/* ── Job application (public) ── */}
      <Route path="/apply/:slug" element={<BrandedRoute><ApplyPage /></BrandedRoute>} />

      {/* ── QR Clock page (public) ── */}
      <Route path="/clock/:slug/:site_code" element={<BrandedRoute><ClockPage /></BrandedRoute>} />

      {/* ── GPS Capture page (public, single generic link) ── */}
      <Route path="/capture-gps" element={<CaptureGPS />} />

      {/* ── Org-scoped login / register ── */}
      <Route path="/login/:slug"    element={<BrandedRoute><LoginPage /></BrandedRoute>} />
      <Route path="/register/:slug" element={<BrandedRoute><RegisterPage /></BrandedRoute>} />
      <Route path="/pending"        element={<PendingPage />} />

      {/* ── Forgot password ── */}
      <Route path="/forgot-password/:slug" element={<BrandedRoute><ForgotPasswordPage /></BrandedRoute>} />
      <Route path="/forgot-password"       element={<BrandProvider slug="ikan-fm"><ForgotPasswordPage /></BrandProvider>} />

      {/* ── Self-service signup ── */}
      <Route path="/signup" element={<SignupPage />} />

      {/* ── Fallback login (no slug) ── */}
      <Route path="/login" element={<BrandProvider slug="ikan-fm"><LoginPage /></BrandProvider>} />

      {/* ── Staff portal ── */}
      <Route path="/staff" element={
        <Guard role={['staff']}><BrandProvider slug={user?.org_slug}><StaffLayout /></BrandProvider></Guard>
      }>
        <Route index             element={<StaffDashboard />} />
        <Route path="contract"  element={<StaffContract />} />
        <Route path="documents" element={<StaffDocuments />} />
        <Route path="holidays"  element={<StaffHolidays />} />
        <Route path="messages"  element={<StaffMessages />} />
        <Route path="incidents" element={<StaffIncidents />} />
        <Route path="training"  element={<StaffTraining />} />
        <Route path="shifts"    element={<StaffShifts />} />
        <Route path="profile"   element={<StaffProfile />} />
      </Route>

      {/* ── HR portal ── */}
      <Route path="/hr" element={
        <Guard role={['hr']}><BrandProvider slug={user?.org_slug}><HRLayout /></BrandProvider></Guard>
      }>
        <Route index                element={<HRDashboard />} />
        <Route path="reports"       element={<HRReports />} />
        <Route path="registrations" element={<HRRegistrations />} />
        <Route path="staff"          element={<HRStaff />} />
        <Route path="staff/archived" element={<HRStaff />} />
        <Route path="import"         element={<HRImportCSV />} />
        <Route path="timelogs"      element={<HRTimelogs />} />
        <Route path="payroll"        element={<HRPayroll />} />
        <Route path="holidays"      element={<HRHolidays />} />
        <Route path="shifts"         element={<HRShiftScheduler />} />
        <Route path="manual"        element={<HRManualShift />} />
        <Route path="applications"   element={<HRApplications />} />
        <Route path="qrcodes"       element={<HRQRCodes />} />
        <Route path="failures"      element={<HRClockFailures />} />
        <Route path="messages"      element={<HRMessages />} />
        <Route path="contacts"      element={<HRContacts />} />
        <Route path="incidents"     element={<HRIncidents />} />
        <Route path="training"      element={<HRTraining />} />
        <Route path="gps"           element={<HRGPSCaptures />} />
        <Route path="duplicates"    element={<HRDuplicates />} />
        <Route path="settings"      element={<HRSettings />} />
        <Route path="audit"         element={<HRAuditLog />} />
        <Route path="gdpr"          element={<HRGDPRTools />} />
        <Route path="billing"       element={<HRBilling />} />
      </Route>

      {/* ── Manager portal ── */}
      <Route path="/manager" element={
        <Guard role={['manager', 'hr', 'superadmin']}><BrandProvider slug={user?.org_slug}><ManagerLayout /></BrandProvider></Guard>
      }>
        <Route index          element={<ManagerDashboard />} />
        <Route path="clock"   element={<ManagerAttendance />} />
        <Route path="staff"   element={<ManagerStaff />} />
        <Route path="holidays" element={<ManagerHolidays />} />
      </Route>

      {/* ── Superadmin ── */}
      <Route path="/super" element={<Guard role={['superadmin']}><SuperLayout /></Guard>}>
        <Route index              element={<SuperDash />} />
        <Route path="orgs"        element={<SuperOrgs />} />
        <Route path="new"         element={<SuperNewOrg />} />
        <Route path="user-changes" element={<SuperUserChanges />} />
        <Route path="incidents-gap" element={<SuperIncidentsGap />} />
      </Route>

      {/* ── Public status page ── */}
      <Route path="/status" element={<StatusPage />} />

      {/* ── Root redirect ── */}
      <Route path="/" element={
        !user ? <Navigate to="/login" replace /> :
        user.role === 'superadmin' ? <Navigate to="/super"   replace /> :
        user.role === 'hr'         ? <Navigate to="/hr"      replace /> :
        user.role === 'manager'    ? <Navigate to="/manager" replace /> :
                                     <Navigate to="/staff"   replace />
      } />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
