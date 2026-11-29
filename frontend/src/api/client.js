import axios from 'axios'

const BASE = import.meta.env.VITE_API_URL || '/api'

const api = axios.create({ baseURL: BASE })

api.interceptors.request.use(cfg => {
  const t = localStorage.getItem('sp_token')
  if (t) cfg.headers.Authorization = `Bearer ${t}`
  return cfg
})

api.interceptors.response.use(
  r => r,
  err => {
    if (err.response?.status === 401) {
      localStorage.removeItem('sp_token')
      localStorage.removeItem('sp_user')
      window.location.href = '/login'
    }
    return Promise.reject(err)
  }
)

export default api

// Auth
export const login        = (email, password) => api.post('/auth/login', { email, password })
export const register     = data              => api.post('/auth/register', data)
export const getMe        = ()               => api.get('/auth/me')
export const getOrgPublic    = slug             => api.get(`/auth/org/${slug}`)
export const verifyIdentity  = data             => api.post('/auth/verify-identity', data)
export const resetPassword   = data             => api.post('/auth/reset-password', data)
export const updateMyDetails        = data => api.patch('/auth/me/details', data)
export const getMyCompliance        = ()   => api.get('/auth/me/compliance')
export const recordComplianceWarning = ()  => api.post('/auth/me/compliance/warn')

// Contact enquiries
export const getContactMessages = ()        => api.get('/contact/')
export const markContactRead    = id        => api.patch(`/contact/${id}/read`)
export const replyToContact     = (id, body) => api.post(`/contact/${id}/reply`, { body })

// Staff
export const getAllStaff      = ()           => api.get('/staff/all')
export const updateStaff      = (id, d)     => api.patch(`/staff/${id}`, d)
export const deleteStaff      = (id)        => api.delete(`/staff/${id}`)
export const bulkDeleteStaff  = (user_ids)  => api.delete('/staff/bulk/delete', { data: { user_ids } })
export const blockStaff                = (id)     => api.post(`/staff/${id}/block`)
export const unblockStaff              = (id)     => api.post(`/staff/${id}/unblock`)
export const reactivateStaff           = (id)     => api.post(`/staff/${id}/reactivate`)
export const bulkBlockStaff            = (ids)    => api.post('/staff/bulk/block', { user_ids: ids })
export const getArchivedStaff          = ()       => api.get('/staff/archived')
export const archiveStaff              = (id)     => api.post(`/staff/${id}/archive`)
export const unarchiveStaff            = (id)     => api.post(`/staff/${id}/unarchive`)
export const getProfileChanges         = ()              => api.get('/staff/profile-changes')
export const acknowledgeProfileChange  = (id)            => api.post(`/staff/profile-changes/${id}/acknowledge`)
export const getStaffDuplicates        = ()              => api.get('/staff/duplicates')
export const mergeStaff               = (primary_id, secondary_id, keep_staff_id = null) => api.post('/staff/merge', { primary_id, secondary_id, ...(keep_staff_id ? { keep_staff_id } : {}) })
export const importStaffCSV           = (staff)     => api.post('/staff/import', { staff })

// Registrations
export const getPending      = ()       => api.get('/registrations/pending')
export const activateUser    = (id, d)  => api.post(`/registrations/${id}/activate`, d)
export const rejectUser      = id       => api.post(`/registrations/${id}/reject`)
export const getRejected     = ()       => api.get('/registrations/rejected')
export const reconsiderUser  = id       => api.post(`/registrations/${id}/reconsider`)

// Timelogs
export const getMyLogs    = ()       => api.get('/timelogs/my')
export const createLog    = d        => api.post('/timelogs/', d)
export const deleteLog    = id      => api.delete(`/timelogs/${id}`)
export const getAllLogs    = params  => api.get('/timelogs/all', { params })

// Holidays
export const getMyHols    = ()         => api.get('/holidays/my')
export const requestHol   = d          => api.post('/holidays/', d)
export const approveHol   = id         => api.patch(`/holidays/${id}/approve`)
export const rejectHol    = id         => api.patch(`/holidays/${id}/reject`)
export const amendHol     = (id, d)    => api.patch(`/holidays/${id}/amend`, d)
export const deleteHol    = id         => api.delete(`/holidays/${id}`)
export const getAllHols    = p          => api.get('/holidays/all', { params: p })
export const hrCreateLeave = d         => api.post('/holidays/hr-create', d)

// Org / HR
export const getMyOrg     = ()  => api.get('/orgs/me')
export const updateBranding = d => api.patch('/orgs/me/branding', d)
export const getMySites   = ()  => api.get('/orgs/me/sites')
export const createSite   = d   => api.post('/orgs/me/sites', d)
export const deleteSite   = id  => api.delete(`/orgs/me/sites/${id}`)
export const getDashboard  = () => api.get('/orgs/me/dashboard')
export const uploadOrgLogo     = (image_base64) => api.post('/orgs/me/branding/logo', { image_base64 })
export const deleteOrgLogo     = ()              => api.delete('/orgs/me/branding/logo')
export const getOrgDocs        = ()          => api.get('/orgs/me/documents')
export const updateOrgDoc      = (key, data) => api.put(`/orgs/me/documents/${key}`, data)
export const uploadOrgDoc      = (key, b64)  => api.post(`/orgs/me/documents/${key}/upload`, { pdf_base64: b64 })
export const confirmDocRead    = (key)       => api.post(`/orgs/me/documents/${key}/confirm`)
export const getDocConfirmations = ()        => api.get('/orgs/me/documents/confirmations')

// Clock
export const getMyClockHistory  = (params) => api.get('/clock/my/history', { params })
export const getMyHolidayStats  = ()       => api.get('/clock/my/holiday-stats')
export const getAllClockEvents   = (params) => api.get('/clock/all', { params })
export const getPunctuality      = uid    => api.get(`/clock/punctuality/${uid}`)
export const getShiftAvg         = uid    => api.get(`/clock/shift-avg/${uid}`)
export const createManualShift   = d      => api.post('/clock/manual', d)

// Applications
export const getApplications          = ()         => api.get('/applications/')
export const getApplication           = (id)       => api.get(`/applications/${id}`)
export const updateAppStatus          = (id, data) => api.patch(`/applications/${id}/status`, data)
export const resendRegistrationEmail  = (id)       => api.post(`/applications/${id}/resend-registration`)
export const deleteApplication        = (id)       => api.delete(`/applications/${id}`)
export const getPreRegistration = (token)    => axios.get(`${BASE}/auth/pre-registration/${token}`)

// Clock failures
export const getClockFailures   = ()      => api.get('/clock/failures')
export const reinstateUser      = (uid)   => api.post(`/clock/failures/${uid}/reinstate`)

// Shift edit / delete
export const editShift          = (id, d) => api.patch(`/clock/entry/${id}`, d)
export const deleteShift        = (id)    => api.delete(`/clock/entry/${id}`)
export const bulkDeleteShifts   = (ids)   => api.delete('/clock/entries/bulk', { data: { event_ids: ids } })
export const recalculateShifts  = ()      => api.post('/clock/admin/recalculate-shifts')

// Messages
export const getMyMessages      = ()      => api.get('/messages/my')
export const markMessageRead    = (id)    => api.patch(`/messages/${id}/read`)
export const sendMessage        = (data)  => api.post('/messages/', data)
export const getAllMessages      = ()      => api.get('/messages/all')

// GPS Captures
export const submitGpsCapture  = (data)              => api.post('/gps-captures/', data)
export const getGpsCaptures    = ()                  => api.get('/gps-captures/')
export const approveGpsCapture = (captureId, data)  => api.patch(`/gps-captures/${captureId}/approve`, data)
export const rejectGpsCapture  = (captureId)         => api.delete(`/gps-captures/${captureId}`)

// Training
export const getMyTraining        = ()             => api.get('/training/my')
export const submitTrainingModule = (mod, score)  => api.post(`/training/module/${mod}`, { score })
export const getTrainingAdmin     = ()             => api.get('/training/admin')
export const sendTrainingReminder  = (body)        => api.post('/training/remind', body)
export const getReminderLogs       = ()            => api.get('/training/reminder-logs')

// Incidents
export const submitIncident          = (fd)         => api.post('/incidents/', fd, { headers: { 'Content-Type': 'multipart/form-data' } })
export const getMyIncidents          = ()           => api.get('/incidents/my')
export const getIncidents            = ()           => api.get('/incidents/')
export const reviewIncident          = (id)         => api.patch(`/incidents/${id}/review`)
export const forwardIncident         = (id, emails) => api.post(`/incidents/${id}/forward`, { emails })
export const triggerIncidentReminders= ()           => api.post('/incidents/trigger-reminders')
export const getAutoForwards         = ()           => api.get('/incidents/auto-forward')
export const upsertAutoForward       = (d)          => api.post('/incidents/auto-forward', d)
export const deleteAutoForward       = (id)         => api.delete(`/incidents/auto-forward/${id}`)

// Scheduled shifts
export const getShiftWeek         = (week)   => api.get('/shifts/week', { params: { week } })
export const getMyShifts          = ()        => api.get('/shifts/my')
export const createScheduledShift = (d)       => api.post('/shifts/', d)
export const updateScheduledShift = (id, d)   => api.patch(`/shifts/${id}`, d)
export const deleteScheduledShift = (id)      => api.delete(`/shifts/${id}`)
export const copyShiftWeek        = (d)       => api.post('/shifts/copy-week', d)

// Payroll
export const getPayrollSummary    = (p)        => api.get('/payroll/summary', { params: p })
export const getPayrollStaffNums  = ()         => api.get('/payroll/staff-numbers')
export const updatePayrollNumber  = (uid, num) => api.patch(`/payroll/staff/${uid}/payroll-number`, { payroll_number: num })

// Reports
export const getReportsOverview = (days) => api.get('/reports/overview', { params: { days } })

// Manager portal
export const getManagerDashboard = ()  => api.get('/manager/dashboard')
export const getManagerClock     = (p) => api.get('/manager/clock', { params: p })
export const getManagerStaff     = ()  => api.get('/manager/staff')
export const getManagerHolidays  = ()  => api.get('/manager/holidays')

// Superadmin
export const superDashboard  = ()      => api.get('/superadmin/dashboard')
export const listOrgs        = ()      => api.get('/orgs/')
export const createOrg       = d       => api.post('/orgs/', d)
export const toggleOrg       = id      => api.post(`/superadmin/organisations/${id}/toggle-active`)
export const extendTrial     = (id,d)  => api.post(`/superadmin/organisations/${id}/extend-trial`, null, { params: d })
export const assignPlan      = d       => api.post('/billing/assign', d)
export const orgSignup       = d       => api.post('/orgs/signup', d)
export const getUserChanges  = params  => api.get('/superadmin/user-changes', { params })
export const getIncidentsGap = params  => api.get('/superadmin/incidents-gap-report', { params })

// Status (public, no auth)
export const getApiStatus    = ()      => axios.get(`${BASE}/status`)
