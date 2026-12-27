// HRTimelogs.jsx
import { useEffect, useRef, useState, useCallback } from 'react'
import { getAllClockEvents, getAllStaff, getAllHols, getMySites,
         editShift, deleteShift, bulkDeleteShifts, recalculateShifts } from '../../api/client'
import { fmtDate } from '../../api/utils'

const fmtM = m => m != null ? `${parseFloat((m / 60).toFixed(2))}h` : '—'

function calcMins(dateStr, inTime, outTime) {
  if (!dateStr || !inTime || !outTime) return null
  const [iy, im, id] = dateStr.split('-').map(Number)
  const [ih, imm]    = inTime.split(':').map(Number)
  const [oh, omm]    = outTime.split(':').map(Number)
  let inMs  = new Date(iy, im - 1, id, ih, imm).getTime()
  let outMs = new Date(iy, im - 1, id, oh, omm).getTime()
  // Auto overnight: if out <= in, shift crosses midnight — add 24h
  if (outMs <= inMs) outMs += 86400000
  return Math.round((outMs - inMs) / 60000)
}

function F({ label, children }) {
  return (
    <div>
      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 4 }}>{label}</div>
      {children}
    </div>
  )
}

const ipt = {
  padding: '9px 12px', borderRadius: 8, border: '1px solid var(--border)',
  background: 'var(--navy-light)', color: 'var(--text)',
  fontFamily: 'DM Sans,sans-serif', fontSize: 13, width: '100%', boxSizing: 'border-box',
}

function Toast({ toast }) {
  if (!toast) return null
  const bg = toast.type === 'error' ? 'rgba(224,85,85,.15)' : 'rgba(106,191,63,.15)'
  const col = toast.type === 'error' ? '#e05555' : 'var(--green)'
  return (
    <div style={{
      position: 'fixed', top: 20, right: 20, zIndex: 9999,
      background: bg, border: `1px solid ${col}`, borderRadius: 10,
      padding: '12px 20px', fontSize: 14, fontWeight: 600, color: col,
      boxShadow: '0 4px 20px rgba(0,0,0,.25)', maxWidth: 320,
    }}>
      {toast.msg}
    </div>
  )
}

function EditModal({ entry, sites, onClose, onSaved }) {
  const [form, setForm] = useState({
    date:            entry.date       || '',
    clock_in_time:   entry.start_time || '',
    clock_out_time:  entry.end_time   || '',
    site_id:         String(entry.site_id || (sites[0]?.id ?? '')),
    scheduled_start: entry.scheduled_start || '',
    entry_notes:     entry.entry_notes || '',
  })
  const [saving, setSaving] = useState(false)
  const [err, setErr]       = useState('')

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const previewMins = calcMins(form.date, form.clock_in_time, form.clock_out_time)

  // Auto-calculate lateness for preview
  const latePreview = (() => {
    if (!form.clock_in_time || !form.scheduled_start) return null
    const [sh, sm] = form.scheduled_start.split(':').map(Number)
    const [ih, im] = form.clock_in_time.split(':').map(Number)
    const diff = (ih * 60 + im) - (sh * 60 + sm)
    return diff > 0 ? diff : null
  })()

  async function handleSave() {
    // No time validation — times are optional; blank = keep existing value
    setSaving(true); setErr('')
    try {
      const payload = {
        date:            form.date,
        site_id:         Number(form.site_id),
        scheduled_start: form.scheduled_start || null,
        entry_notes:     form.entry_notes || null,
      }
      if (form.clock_in_time)  payload.clock_in_time  = form.clock_in_time
      if (form.clock_out_time) payload.clock_out_time = form.clock_out_time
      await editShift(entry.id, payload)
      onSaved('✅ Shift updated')
    } catch (ex) {
      const detail = ex.response?.data?.detail
      setErr(typeof detail === 'string' ? detail : 'Failed to save changes')
    } finally { setSaving(false) }
  }

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ width: 560, maxHeight: '90vh', overflowY: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
          <h3 style={{ margin: 0 }}>Edit Shift</h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: 20, cursor: 'pointer', color: 'var(--text-muted)' }}>×</button>
        </div>

        {/* Read-only staff name */}
        <div style={{ background: 'var(--navy-light)', borderRadius: 8, padding: '10px 14px', marginBottom: 16, fontSize: 13 }}>
          <span style={{ color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', fontSize: 10, letterSpacing: '.06em' }}>Staff Member</span>
          <div style={{ fontWeight: 700, marginTop: 2 }}>{entry.user_name}</div>
        </div>

        {err && <div className="alert alert-red" style={{ marginBottom: 12 }}>{err}</div>}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div>
            <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.06em', display: 'block', marginBottom: 4 }}>Date</label>
            <input type="date" value={form.date} onChange={e => set('date', e.target.value)} style={ipt} />
          </div>
          <div>
            <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.06em', display: 'block', marginBottom: 4 }}>Site</label>
            <select value={form.site_id} onChange={e => set('site_id', e.target.value)} style={ipt}>
              {sites.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div>
            <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.06em', display: 'block', marginBottom: 4 }}>
              Clock In <span style={{ fontWeight: 400, textTransform: 'none', letterSpacing: 0 }}>(optional)</span>
            </label>
            <input type="time" value={form.clock_in_time} onChange={e => set('clock_in_time', e.target.value)} style={{ ...ipt, fontFamily: 'DM Mono,monospace' }} />
          </div>
          <div>
            <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.06em', display: 'block', marginBottom: 4 }}>
              Clock Out <span style={{ fontWeight: 400, textTransform: 'none', letterSpacing: 0 }}>(optional)</span>
            </label>
            <input type="time" value={form.clock_out_time} onChange={e => set('clock_out_time', e.target.value)} style={{ ...ipt, fontFamily: 'DM Mono,monospace' }} />
          </div>
          <div>
            <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.06em', display: 'block', marginBottom: 4 }}>Scheduled Start</label>
            <input type="time" value={form.scheduled_start} onChange={e => set('scheduled_start', e.target.value)} style={{ ...ipt, fontFamily: 'DM Mono,monospace' }} />
          </div>
        </div>

        {(() => {
          const m = form.scheduled_start ? Number(form.scheduled_start.split(':')[1]) : null
          if (m == null || m % 30 === 0) return null
          const h = Number(form.scheduled_start.split(':')[0])
          const suggA = m < 30 ? `${String(h).padStart(2,'0')}:00` : `${String(h).padStart(2,'0')}:30`
          const suggB = m < 30 ? `${String(h).padStart(2,'0')}:30` : `${String((h+1)%24).padStart(2,'0')}:00`
          return (
            <div style={{ marginTop: 10, padding: '9px 13px', borderRadius: 8, background: 'rgba(240,160,48,.12)', border: '1px solid rgba(240,160,48,.4)', fontSize: 13, color: '#7a4800' }}>
              ⚠ Unusual scheduled start — did you mean <strong>{suggA}</strong> or <strong>{suggB}</strong>?
            </div>
          )
        })()}

        <div style={{ marginTop: 12 }}>
          <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.06em', display: 'block', marginBottom: 4 }}>HR Notes</label>
          <textarea value={form.entry_notes} onChange={e => set('entry_notes', e.target.value)} rows={2}
            placeholder="Optional notes…"
            style={{ ...ipt, resize: 'vertical' }} />
        </div>

        {/* Duration / lateness preview */}
        {(previewMins != null || latePreview != null) && (
          <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {previewMins != null && (
              <div style={{ background: 'var(--navy-light)', borderRadius: 8, padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.06em' }}>Duration</span>
                <span style={{ fontFamily: 'DM Mono,monospace', fontWeight: 900, fontSize: 16, color: previewMins > 720 ? '#b54708' : 'var(--green)' }}>
                  {fmtM(previewMins)}
                </span>
                {previewMins > 720 && <span style={{ fontSize: 11, color: '#b54708', fontWeight: 700 }}>⚠ Over 12h</span>}
                {form.clock_in_time && form.clock_out_time && form.clock_out_time <= form.clock_in_time && (
                  <span style={{ fontSize: 11, color: 'var(--text-muted)', marginLeft: 'auto' }}>🌙 Overnight</span>
                )}
              </div>
            )}
            {latePreview != null && (
              <div style={{ background: 'rgba(224,85,85,.08)', border: '1px solid rgba(224,85,85,.25)', borderRadius: 8, padding: '8px 14px', fontSize: 13, color: '#e05555', fontWeight: 600 }}>
                ⚠ {latePreview} min{latePreview !== 1 ? 's' : ''} late — will be recorded automatically
              </div>
            )}
            {form.scheduled_start && form.clock_in_time && !latePreview && (
              <div style={{ background: 'rgba(106,191,63,.08)', border: '1px solid rgba(106,191,63,.2)', borderRadius: 8, padding: '8px 14px', fontSize: 13, color: 'var(--green)', fontWeight: 600 }}>
                ✅ On time
              </div>
            )}
          </div>
        )}

        <div className="modal-footer" style={{ marginTop: 20 }}>
          <button onClick={onClose} className="btn btn-outline">Cancel</button>
          <button onClick={handleSave} disabled={saving} className="btn btn-brand">
            {saving ? 'Saving…' : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>
  )
}

function ConfirmModal({ message, onConfirm, onCancel, confirmLabel = 'Delete', danger = true }) {
  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onCancel()}>
      <div className="modal" style={{ width: 420 }}>
        <h3 style={{ marginBottom: 12 }}>Confirm Action</h3>
        <p style={{ fontSize: 14, color: 'var(--text-muted)', lineHeight: 1.6, marginBottom: 20 }}>{message}</p>
        <div className="modal-footer">
          <button onClick={onCancel} className="btn btn-outline">Cancel</button>
          <button onClick={onConfirm} className="btn" style={{ background: danger ? '#e05555' : 'var(--green)', color: '#fff' }}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

export function HRTimelogs() {
  const [data,    setData]    = useState(null)
  const [staff,   setStaff]   = useState([])
  const [hols,    setHols]    = useState([])
  const [sites,   setSites]   = useState([])
  const [fil,           setFil]           = useState({ site_id: '', from_date: '', to_date: '' })
  const [staffFilter,   setStaffFilter]   = useState(new Set())   // selected staff IDs (empty = all)
  const [typeFilter,    setTypeFilter]    = useState('all')       // 'all' | 'payroll' | 'subcontract'
  const [staffDropOpen, setStaffDropOpen] = useState(false)
  const staffDropRef = useRef(null)
  const [appliedSiteId, setAppliedSiteId] = useState(null)
  const [mode,     setMode]     = useState('timelogs')
  const [lateOnly, setLateOnly] = useState(false)

  // Pay report state
  const [payFrom,       setPayFrom]       = useState('')
  const [payTo,         setPayTo]         = useState('')
  const [paySelected,   setPaySelected]   = useState(new Set())
  const [payData,       setPayData]       = useState(null)
  const [payLoading,    setPayLoading]    = useState(false)

  // Selection state
  const [selected, setSelected] = useState(new Set())

  // Edit / delete modals
  const [editEntry,       setEditEntry]       = useState(null)
  const [confirmDelete,   setConfirmDelete]   = useState(null)  // entry to delete
  const [confirmBulk,     setConfirmBulk]     = useState(false)

  // Recalculate shifts
  const [recalcRunning, setRecalcRunning] = useState(false)

  // Toast
  const [toast, setToast] = useState(null)
  const toastTimer = useRef(null)

  function showToast(msg, type = 'success') {
    if (toastTimer.current) clearTimeout(toastTimer.current)
    setToast({ msg, type })
    toastTimer.current = setTimeout(() => setToast(null), 3500)
  }

  useEffect(() => {
    getAllStaff().catch(() => ({ data: [] }))
      .then(r => {
        const active = (r.data || []).filter(s => !s.is_archived && !s.is_blocked)
        active.sort((a, b) => a.full_name.localeCompare(b.full_name))
        setStaff(active)
      })
    getAllHols({ status_filter: 'approved' }).then(r => setHols(r.data || [])).catch(() => {})
    getMySites().then(r => setSites(r.data || [])).catch(() => {})
    // Load all records on mount with no filters
    setAppliedSiteId(null)
    getAllClockEvents({}).then(r => setData(r.data)).catch(() => setData({ entries: [], total_mins: 0 }))
  }, [])

  // Close staff dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(e) {
      if (staffDropRef.current && !staffDropRef.current.contains(e.target)) {
        setStaffDropOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  function run() {
    const p = {}
    if (fil.site_id)   p.site_id   = Number(fil.site_id)
    if (fil.from_date) p.from_date = fil.from_date
    if (fil.to_date)   p.to_date   = fil.to_date
    setAppliedSiteId(fil.site_id ? Number(fil.site_id) : null)
    setSelected(new Set())
    getAllClockEvents(p)
      .then(r => setData(r.data))
      .catch(() => setData({ entries: [], total_mins: 0 }))
  }

  function exportCSV() {
    if (!entries.length) return
    const rows = [['Employee', 'Date', 'Start', 'End', 'Site', 'Hours', 'Source', 'Late?', 'Notes', 'Status']]
    entries.forEach(e => {
      rows.push([
        e.user_name || '—', e.date, e.start_time, e.end_time || '—',
        e.site_name || '—', fmtM(e.shift_minutes),
        e.is_override ? 'Override' : e.is_manual ? 'Manual' : 'QR',
        e.scheduled_start ? (e.is_late ? `Late ${e.minutes_late}m` : 'On time') : '—',
        e.entry_notes || '',
        e.is_staff_archived ? 'Archived' : e.is_staff_blocked ? 'Blocked' : 'Active',
      ])
    })
    const csv = rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    a.download = `timelogs-${new Date().toISOString().split('T')[0]}.csv`; a.click()
  }

  // ── Selection helpers ────────────────────────────────────────────────────────

  const staffTypeMap = Object.fromEntries(staff.map(s => [s.id, s.staff_type || 'payroll']))
  const allEntries = (data?.entries || []).filter(e =>
    (!appliedSiteId || e.site_id === appliedSiteId) &&
    (staffFilter.size === 0 || staffFilter.has(e.user_id)) &&
    (typeFilter === 'all' || staffTypeMap[e.user_id] === typeFilter)
  )
  const entries = lateOnly ? allEntries.filter(e => e.is_late) : allEntries
  const onTimeCount = allEntries.filter(e => e.scheduled_start && !e.is_late).length
  const lateCount   = allEntries.filter(e => e.is_late).length

  function toggleRow(id) {
    setSelected(prev => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }

  function selectAll()   { setSelected(new Set(entries.map(e => e.id))) }
  function deselectAll() { setSelected(new Set()) }

  const allSelected = entries.length > 0 && selected.size === entries.length

  // ── Delete handlers ──────────────────────────────────────────────────────────

  async function handleDelete(entry) {
    try {
      await deleteShift(entry.id)
      showToast('✅ Shift deleted')
      run()
    } catch (ex) {
      showToast(ex.response?.data?.detail || 'Failed to delete shift', 'error')
    }
    setConfirmDelete(null)
  }

  async function handleBulkDelete() {
    const ids = [...selected]
    try {
      const res = await bulkDeleteShifts(ids)
      showToast(`✅ ${res.data.deleted} shift${res.data.deleted !== 1 ? 's' : ''} deleted`)
      run()
    } catch (ex) {
      showToast(ex.response?.data?.detail || 'Failed to delete shifts', 'error')
    }
    setConfirmBulk(false)
  }

  function handleEditSaved(msg) {
    setEditEntry(null)
    showToast(msg)
    run()
  }

  async function handleRecalculate() {
    if (!window.confirm('Recalculate all shift hours using the correct overnight rules?\n\nThis will fix any corrupt shift_minutes records. Shifts over 12h will be skipped for manual review.')) return
    setRecalcRunning(true)
    try {
      const res = await recalculateShifts()
      const { corrected, skipped } = res.data
      showToast(`✅ Recalculated: ${corrected.length} fixed, ${skipped.length} skipped (need manual review)`)
      run()
    } catch (ex) {
      showToast(ex.response?.data?.detail || 'Recalculation failed', 'error')
    } finally {
      setRecalcRunning(false)
    }
  }

  // Holiday pay
  const holPayEntries = hols.filter(h => h.holiday_pay_flagged && h.holiday_pay_hours > 0)

  return (
    <>
      <Toast toast={toast} />

      <div style={{ marginBottom: 26 }}>
        <h2 style={{ fontSize: 23, fontWeight: 700, marginBottom: 4 }}>Time Report</h2>
        <p style={{ fontSize: 14, color: 'var(--text-muted)' }}>All staff shifts — manual entries and QR clock-ins</p>
      </div>

      {/* Mode tabs */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 18 }}>
        {[['timelogs', '⏱ Timelogs'], ['pay_report', '📊 Pay Report'], ['holiday_pay', '💰 Holiday Pay']].map(([v, l]) => (
          <button key={v} onClick={() => {
            setMode(v)
            if (v === 'pay_report' && paySelected.size === 0) {
              setPaySelected(new Set(staff.filter(s => (s.staff_type || 'payroll') === 'payroll').map(s => s.id)))
            }
          }} style={{
            padding: '8px 16px', borderRadius: 8, cursor: 'pointer', fontFamily: 'DM Sans,sans-serif', fontSize: 13,
            border: `1px solid ${mode === v ? 'var(--green)' : 'var(--border)'}`,
            background: mode === v ? 'var(--green-muted)' : 'transparent',
            color: mode === v ? 'var(--green)' : 'var(--text-muted)', fontWeight: mode === v ? 700 : 400,
          }}>{l}</button>
        ))}
      </div>

      {mode === 'timelogs' && <>
        {/* Filters */}
        <div style={{ display: 'flex', gap: 10, marginBottom: 18, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <F label="Employee">
            <div ref={staffDropRef} style={{ position: 'relative' }}>
              <button
                type="button"
                onClick={() => setStaffDropOpen(v => !v)}
                style={{
                  padding: '9px 12px', borderRadius: 8, border: '1px solid var(--border)',
                  background: 'var(--navy-light)', color: 'var(--text)',
                  fontFamily: 'DM Sans,sans-serif', fontSize: 13, cursor: 'pointer',
                  minWidth: 180, textAlign: 'left', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8,
                }}
              >
                <span>
                  {staffFilter.size === 0
                    ? 'All Staff'
                    : staffFilter.size === 1
                      ? staff.find(s => staffFilter.has(s.id))?.full_name || '1 selected'
                      : `${staffFilter.size} staff selected`}
                </span>
                <span style={{ fontSize: 10, opacity: .6 }}>{staffDropOpen ? '▲' : '▼'}</span>
              </button>

              {staffDropOpen && (
                <div style={{
                  position: 'absolute', top: '100%', left: 0, zIndex: 200, marginTop: 4,
                  background: 'var(--navy-light)', border: '1px solid var(--border)',
                  borderRadius: 10, boxShadow: '0 8px 24px rgba(0,0,0,.35)',
                  minWidth: 260, width: 300, maxHeight: 520, overflowY: 'auto',
                }}>
                  {/* All / Clear */}
                  <div style={{ padding: '8px 12px', borderBottom: '1px solid var(--border)', display: 'flex', gap: 8 }}>
                    <button onClick={() => setStaffFilter(new Set())} style={{ flex: 1, padding: '4px 0', borderRadius: 6, border: '1px solid var(--border)', background: staffFilter.size === 0 ? 'var(--green)' : 'transparent', color: staffFilter.size === 0 ? '#fff' : 'var(--text-muted)', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>All</button>
                    {staffFilter.size > 0 && <button onClick={() => setStaffFilter(new Set())} style={{ flex: 1, padding: '4px 0', borderRadius: 6, border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)', fontSize: 12, cursor: 'pointer' }}>Clear</button>}
                  </div>
                  {staff.map(s => {
                    const checked = staffFilter.has(s.id)
                    return (
                      <label key={s.id} style={{
                        display: 'flex', alignItems: 'center', gap: 12, padding: '11px 14px', cursor: 'pointer',
                        background: checked ? 'rgba(106,191,63,.1)' : 'transparent',
                        borderBottom: '1px solid rgba(255,255,255,.05)',
                        transition: 'background .1s',
                      }}>
                        <input type="checkbox" checked={checked} onChange={() => {
                          setStaffFilter(prev => {
                            const next = new Set(prev)
                            next.has(s.id) ? next.delete(s.id) : next.add(s.id)
                            return next
                          })
                        }} style={{ accentColor: 'var(--green)', width: 16, height: 16, flexShrink: 0 }} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: checked ? 700 : 400, color: checked ? 'var(--green)' : s.is_archived ? 'var(--text-muted)' : 'var(--text)', display: 'flex', alignItems: 'center', gap: 6 }}>
                            {s.full_name}
                            {s.is_archived && <span style={{ fontSize: 9, fontWeight: 800, color: '#64748b', background: '#e2e8f0', padding: '1px 5px', borderRadius: 3, letterSpacing: '.04em', flexShrink: 0 }}>ARCHIVED</span>}
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'DM Mono,monospace', marginTop: 2 }}>{s.staff_id}</div>
                        </div>
                        {checked && <span style={{ color: 'var(--green)', fontSize: 14, flexShrink: 0 }}>✓</span>}
                      </label>
                    )
                  })}
                </div>
              )}
            </div>
          </F>
          <F label="Site">
            <select value={fil.site_id} onChange={e => setFil(f => ({ ...f, site_id: e.target.value }))}
              style={{ padding: '9px 12px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--navy-light)', color: 'var(--text)', fontFamily: 'DM Sans,sans-serif', fontSize: 13 }}>
              <option value="">All Sites</option>
              {sites.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </F>
          <F label="From">
            <input type="date" value={fil.from_date} onChange={e => setFil(f => ({ ...f, from_date: e.target.value }))}
              style={{ padding: '9px 12px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--navy-light)', color: 'var(--text)', fontFamily: 'DM Mono,sans-serif', fontSize: 13 }} />
          </F>
          <F label="To">
            <input type="date" value={fil.to_date} onChange={e => setFil(f => ({ ...f, to_date: e.target.value }))}
              style={{ padding: '9px 12px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--navy-light)', color: 'var(--text)', fontFamily: 'DM Mono,sans-serif', fontSize: 13 }} />
          </F>
          <button onClick={run} className="btn btn-brand">🔍 Search</button>
          <button onClick={exportCSV} className="btn btn-outline">📥 Export CSV</button>
          <button
            onClick={() => { setLateOnly(v => !v); setSelected(new Set()) }}
            style={{
              padding: '9px 14px', borderRadius: 8, cursor: 'pointer',
              fontFamily: 'DM Sans,sans-serif', fontSize: 13, fontWeight: lateOnly ? 700 : 400,
              border: `1px solid ${lateOnly ? '#e05555' : 'var(--border)'}`,
              background: lateOnly ? 'rgba(224,85,85,.1)' : 'transparent',
              color: lateOnly ? '#e05555' : 'var(--text-muted)',
            }}
          >
            🔴 Late Only{lateOnly ? ' ✓' : ''}
          </button>
          <div style={{ display:'flex', gap:4 }}>
            {[['all','All'],['payroll','Payroll'],['subcontract','Sub']].map(([v,l]) => (
              <button key={v} onClick={() => setTypeFilter(v)} style={{
                padding:'9px 13px', borderRadius:8, cursor:'pointer', fontFamily:'DM Sans,sans-serif', fontSize:12,
                border:`1px solid ${typeFilter===v?'#1565c0':'var(--border)'}`,
                background:typeFilter===v?'rgba(21,101,192,.12)':'transparent',
                color:typeFilter===v?'#1565c0':'var(--text-muted)', fontWeight:typeFilter===v?700:400,
              }}>{l}</button>
            ))}
          </div>
          <button
            onClick={handleRecalculate}
            disabled={recalcRunning}
            style={{
              padding: '9px 14px', borderRadius: 8, cursor: recalcRunning ? 'not-allowed' : 'pointer',
              fontFamily: 'DM Sans,sans-serif', fontSize: 13, fontWeight: 600,
              border: '1px solid rgba(106,191,63,.4)',
              background: 'rgba(106,191,63,.08)',
              color: recalcRunning ? 'var(--text-muted)' : 'var(--green)',
              opacity: recalcRunning ? .6 : 1,
            }}
          >
            {recalcRunning ? '⏳ Recalculating…' : '🔧 Recalculate Shifts'}
          </button>
        </div>

        {data && (
          <div style={{ display: 'flex', gap: 20, marginBottom: 14, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>Shifts: <strong style={{ color: 'var(--green)' }}>{entries.length}</strong></span>
            <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>On time: <strong style={{ color: 'var(--green)' }}>{entries.filter(e => e.scheduled_start && !e.is_late).length}</strong></span>
            <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>Late: <strong style={{ color: lateCount > 0 ? '#e05555' : 'var(--text-muted)', fontWeight: lateCount > 0 ? 700 : 400 }}>{entries.filter(e => e.is_late).length}</strong></span>
            <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>Total hours: <strong style={{ color: 'var(--green)', fontFamily: 'DM Mono,monospace' }}>{fmtM(entries.reduce((sum, e) => sum + (e.shift_minutes || 0), 0))}</strong></span>
          </div>
        )}

        {/* Bulk action bar */}
        {selected.size > 0 && (
          <div style={{
            display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12,
            background: 'rgba(224,85,85,.08)', border: '1px solid rgba(224,85,85,.3)',
            borderRadius: 10, padding: '10px 16px',
          }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>
              {selected.size} shift{selected.size !== 1 ? 's' : ''} selected
            </span>
            <button onClick={selectAll} className="btn btn-outline" style={{ fontSize: 12, padding: '4px 10px' }}>Select All</button>
            <button onClick={deselectAll} className="btn btn-outline" style={{ fontSize: 12, padding: '4px 10px' }}>Deselect All</button>
            <button onClick={() => setConfirmBulk(true)} className="btn" style={{ fontSize: 12, padding: '5px 14px', background: '#e05555', color: '#fff', border: 'none' }}>
              🗑️ Delete Selected
            </button>
          </div>
        )}

        <div className="card" style={{ padding: 0 }}>
          <div className="tw">
            <table>
              <thead>
                <tr>
                  <th style={{ width: 36 }}>
                    <input type="checkbox" checked={allSelected} onChange={e => e.target.checked ? selectAll() : deselectAll()}
                      title={allSelected ? 'Deselect all' : 'Select all'} />
                  </th>
                  <th>Employee</th>
                  <th>Date</th>
                  <th>Scheduled</th>
                  <th>Start</th>
                  <th>End</th>
                  <th>Site</th>
                  <th>Hours</th>
                  <th>Source</th>
                  <th>Punctuality</th>
                  <th style={{ width: 90 }}></th>
                </tr>
              </thead>
              <tbody>
                {entries.length ? entries.map(e => (
                  <tr key={e.id} style={{
                    background: selected.has(e.id)
                      ? 'rgba(106,191,63,.06)'
                      : e.is_staff_archived || e.is_staff_blocked
                        ? 'rgba(120,120,140,.08)'
                        : e.is_holiday_pay
                          ? 'rgba(99,102,241,.07)'
                          : e.is_bank_holiday
                            ? 'rgba(245,158,11,.08)'
                            : e.is_late
                              ? 'rgba(224,85,85,.05)'
                              : e.shift_minutes > 720
                                ? 'rgba(181,71,8,.06)'
                                : undefined,
                    borderLeft: e.is_staff_archived
                      ? '3px solid #94a3b8'
                      : e.is_staff_blocked
                        ? '3px solid #e05555'
                        : e.is_holiday_pay
                          ? '3px solid #818cf8'
                          : e.is_bank_holiday
                            ? '3px solid #f59e0b'
                            : undefined,
                    opacity: (e.is_staff_archived || e.is_staff_blocked) ? 0.8 : 1,
                  }}>
                    <td style={{ textAlign: 'center' }}>
                      <input type="checkbox" checked={selected.has(e.id)} onChange={() => toggleRow(e.id)} />
                    </td>
                    <td>
                      <strong>{e.user_name || '—'}</strong>
                      {e.is_staff_archived && (
                        <div style={{ marginTop: 3 }}>
                          <span style={{ fontSize: 10, fontWeight: 800, color: '#64748b', background: '#e2e8f0', padding: '1px 6px', borderRadius: 4, letterSpacing: '.03em' }}>
                            📦 ARCHIVED
                          </span>
                        </div>
                      )}
                      {e.is_staff_blocked && !e.is_staff_archived && (
                        <div style={{ marginTop: 3 }}>
                          <span style={{ fontSize: 10, fontWeight: 800, color: '#c0392b', background: '#fde8e8', padding: '1px 6px', borderRadius: 4, letterSpacing: '.03em' }}>
                            🚫 BLOCKED
                          </span>
                        </div>
                      )}
                      {e.entry_notes && (
                        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>📝 {e.entry_notes}</div>
                      )}
                    </td>
                    <td style={{ fontFamily: 'DM Mono,monospace', fontSize: 12 }}>
                      {fmtDate(e.date)}
                      {e.is_bank_holiday && (
                        <div style={{ marginTop: 3 }}>
                          <span style={{ fontSize: 10, fontWeight: 800, color: '#92400e', background: '#fde68a', padding: '1px 6px', borderRadius: 4, letterSpacing: '.03em' }}>
                            🏦 BANK HOLIDAY · ×1.5
                          </span>
                        </div>
                      )}
                    </td>
                    <td style={{ fontFamily: 'DM Mono,monospace', fontSize: 12, color: 'var(--text-muted)' }}>{e.scheduled_start || '—'}</td>
                    <td style={{ color: 'var(--green)', fontFamily: 'DM Mono,monospace' }}>{e.start_time}</td>
                    <td style={{ color: 'var(--red)', fontFamily: 'DM Mono,monospace' }}>{e.end_time || '—'}</td>
                    <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>{e.site_name || '—'}</td>
                    <td>
                      <span style={{ fontFamily: 'DM Mono,monospace', fontWeight: 700, color: e.shift_minutes > 720 ? '#b54708' : 'var(--green)' }}>
                        {fmtM(e.shift_minutes)}
                      </span>
                      {e.is_bank_holiday && e.shift_minutes && (
                        <div style={{ fontSize: 10, color: '#92400e', fontFamily: 'DM Mono,monospace', marginTop: 2 }}>
                          ={fmtM(Math.round(e.shift_minutes * 1.5))} payable
                        </div>
                      )}
                      {e.shift_minutes > 720 && (
                        <span title="Shift exceeds 12 hours" style={{
                          marginLeft: 6, fontSize: 10, fontWeight: 700,
                          color: '#b54708', background: '#fef3e2', padding: '1px 6px', borderRadius: 4,
                        }}>⚠ 12h+</span>
                      )}
                    </td>
                    <td>
                      {e.is_holiday_pay
                        ? <span className="badge" style={{ background:'rgba(99,102,241,.15)', color:'#4f46e5', fontWeight:700 }}>🏖️ Holiday Pay</span>
                        : e.is_override
                          ? (
                            <>
                              <span className="badge badge-amber">⚠️ Override</span>
                              {e.manager_name && (
                                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                                  by {e.manager_name}
                                </div>
                              )}
                            </>
                          )
                          : e.is_manual
                            ? <span className="badge badge-blue">✏️ Manual</span>
                            : <span className="badge badge-green">📱 QR</span>
                      }
                    </td>
                    <td>
                      {e.is_late
                        ? <span className="badge badge-red">🔴 Late {e.minutes_late}m</span>
                        : e.scheduled_start
                          ? <span className="badge badge-green">✅ On time</span>
                          : <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>—</span>
                      }
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button
                          onClick={() => setEditEntry(e)}
                          title="Edit shift"
                          style={{ padding: '4px 8px', borderRadius: 6, border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer', fontSize: 13 }}
                        >✏️</button>
                        <button
                          onClick={() => setConfirmDelete(e)}
                          title="Delete shift"
                          style={{ padding: '4px 8px', borderRadius: 6, border: '1px solid rgba(224,85,85,.4)', background: 'rgba(224,85,85,.08)', color: '#e05555', cursor: 'pointer', fontSize: 13 }}
                        >🗑️</button>
                      </div>
                    </td>
                  </tr>
                )) : (
                  <tr><td colSpan={11} style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>
                    No records for selected filters
                  </td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>}
      </>}

      {mode === 'pay_report' && (() => {
        function togglePayStaff(id) {
          setPaySelected(prev => {
            const next = new Set(prev)
            next.has(id) ? next.delete(id) : next.add(id)
            return next
          })
        }
        function toggleAllPayStaff() {
          setPaySelected(prev => prev.size === staff.length ? new Set() : new Set(staff.map(s => s.id)))
        }

        const NEW_EMPLOYEE_DAYS = 30  // flag staff activated within this many days

        async function runPayReport() {
          if (!paySelected.size) return
          setPayLoading(true)
          setPayData(null)
          try {
            // Fetch approved holidays for the org once, filter per user by date overlap
            const fromD = payFrom ? new Date(payFrom + 'T00:00:00') : null
            const toD   = payTo   ? new Date(payTo   + 'T23:59:59') : null
            const holsRes = await getAllHols({ status_filter: 'approved' }).catch(() => ({ data: [] }))
            const allApprovedHols = (holsRes.data || []).filter(h => {
              if (!fromD || !toD) return true
              const hFrom = new Date(h.from_date + 'T00:00:00')
              const hTo   = new Date(h.to_date   + 'T23:59:59')
              return hFrom <= toD && hTo >= fromD
            })

            const rows = await Promise.all([...paySelected].map(async uid => {
              const s = staff.find(x => x.id === uid)
              const p = { staff_id: uid }
              if (payFrom) p.from_date = payFrom
              if (payTo)   p.to_date   = payTo
              const res = await getAllClockEvents(p)
              const entries    = res.data?.entries || []
              const allMins      = entries.reduce((sum, e) => sum + (e.shift_minutes || 0), 0)
              const bhMins       = entries.filter(e => e.is_bank_holiday).reduce((sum, e) => sum + (e.shift_minutes || 0), 0)
              // workedHrs = all actual hours (reg + BH combined)
              const workedHrs    = parseFloat((allMins / 60).toFixed(2))
              // bhPremium = extra 50% on BH hours only (not the full BH hours)
              const bhPremium    = parseFloat((bhMins / 60 * 0.5).toFixed(3))
              // payableHrs = workedHrs + bhPremium  (≡ regHrs + bhHrs × 1.5)
              const payableHrs   = parseFloat((workedHrs + bhPremium).toFixed(3))

              // Approved holidays for this user — prorate pay hours by overlap/total days
              const userHols = allApprovedHols.filter(h => h.user_id === uid)
              let holidayHrs   = 0
              let parentalDays = 0
              for (const h of userHols) {
                const hFrom = new Date(h.from_date + 'T00:00:00')
                const hTo   = new Date(h.to_date   + 'T23:59:59')
                const oStart = fromD && hFrom < fromD ? fromD : hFrom
                const oEnd   = toD   && hTo   > toD   ? toD   : hTo
                const overlapDays = Math.max(0, Math.round((oEnd - oStart) / 86400000) + 1)
                const leaveType = (h.leave_type || 'holiday').toLowerCase()
                if (leaveType === 'maternity' || leaveType === 'paternity') {
                  parentalDays += overlapDays
                } else if (h.holiday_pay_hours && h.days) {
                  holidayHrs += (h.holiday_pay_hours * overlapDays) / h.days
                }
              }
              holidayHrs = parseFloat(holidayHrs.toFixed(2))

              const grossPay     = s?.pay_rate
                ? parseFloat(((payableHrs + holidayHrs) * s.pay_rate).toFixed(2))
                : null

              const activatedAt   = s?.activated_at ? new Date(s.activated_at) : null
              const daysSinceJoin = activatedAt ? Math.floor((Date.now() - activatedAt) / 86400000) : null
              const isNew         = daysSinceJoin !== null && daysSinceJoin <= NEW_EMPLOYEE_DAYS

              const addrParts       = [s?.address_line1, s?.address_line2, s?.city, s?.postcode].filter(Boolean)
              const employmentStart = isNew ? (s?.first_clock_in || '—') : (s?.employment_start_date || '—')

              return {
                id:              uid,
                staffId:         s?.staff_id && s.staff_id !== 'TBC' ? s.staff_id : '',
                payrollNumber:   s?.payroll_number || '',
                name:            s?.full_name        || '—',
                address:         addrParts.join(', ') || '—',
                ni:              s?.ni_number        || '—',
                dob:             s?.date_of_birth    || '—',
                email:           s?.email            || '—',
                employmentStart,
                isNew,
                daysSinceJoin,
                activatedAt:     activatedAt ? activatedAt.toLocaleDateString('en-GB') : '—',
                phone:       s?.phone || '—',
                workedHrs,
                bhPremium,
                payableHrs,
                holidayHrs,
                parentalDays,
                rate:     s?.pay_rate || null,
                gross:    grossPay,
              }
            }))
            // New employees first, then alphabetical
            rows.sort((a, b) => (b.isNew ? 1 : 0) - (a.isNew ? 1 : 0) || a.name.localeCompare(b.name))
            setPayData(rows)
          } finally {
            setPayLoading(false)
          }
        }

        function downloadCSV() {
          if (!payData?.length) return
          const periodLabel = payFrom && payTo ? `${payFrom} to ${payTo}` : payFrom ? `from ${payFrom}` : payTo ? `to ${payTo}` : 'all time'
          const header = [
            'Staff ID', 'Payroll No.',
            'Name', 'Full Address', 'Telephone', 'NI Number', 'Date of Birth', 'Email',
            'Employment Start Date', 'New Employee (last 30 days)',
            'Regular Hours', 'Bank Holiday Hours (×½ premium)', 'Total Hours',
            'Approved Holiday Hours', 'Parental Leave (Days)',
            'Pay Rate (£/hr)', 'Gross Pay (£)',
          ]
          const rows = payData.map(r => [
            r.staffId, r.payrollNumber,
            r.name, r.address, r.phone, r.ni, r.dob, r.email,
            r.employmentStart, r.isNew ? 'YES' : '',
            r.workedHrs, r.bhPremium, r.payableHrs,
            r.holidayHrs || '', r.parentalDays || '',
            r.rate ?? '', r.gross ?? '',
          ])
          const csv = [header, ...rows]
            .map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(','))
            .join('\n')
          const a = document.createElement('a')
          a.href = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' }))
          a.download = `pay-report-${periodLabel.replace(/\s+/g, '-')}.csv`
          a.click()
        }

        const periodLabel = payFrom && payTo
          ? `${payFrom} – ${payTo}`
          : payFrom ? `From ${payFrom}` : payTo ? `To ${payTo}` : 'All time'

        return (
          <div>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 20 }}>
              Select staff and a date range to generate a pay report. Downloads as a CSV spreadsheet (opens in Excel).
            </p>

            {/* Controls row */}
            <div style={{ display: 'flex', gap: 12, marginBottom: 18, flexWrap: 'wrap', alignItems: 'flex-end' }}>
              <F label="From Date">
                <input type="date" value={payFrom} onChange={e => setPayFrom(e.target.value)}
                  style={{ padding: '9px 12px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--navy-light)', color: 'var(--text)', fontFamily: 'DM Mono,monospace', fontSize: 13 }} />
              </F>
              <F label="To Date">
                <input type="date" value={payTo} onChange={e => setPayTo(e.target.value)}
                  style={{ padding: '9px 12px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--navy-light)', color: 'var(--text)', fontFamily: 'DM Mono,monospace', fontSize: 13 }} />
              </F>
              <button onClick={runPayReport} disabled={payLoading || !paySelected.size} className="btn btn-brand">
                {payLoading ? '⏳ Loading…' : '🔍 Generate Report'}
              </button>
              {payData && (
                <button onClick={downloadCSV} className="btn" style={{ background: '#2e7d32', color: '#fff', border: 'none' }}>
                  📥 Download Spreadsheet
                </button>
              )}
            </div>

            {/* Staff multi-select */}
            <div className="card" style={{ marginBottom: 18 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 6 }}>
                <span style={{ fontWeight: 700, fontSize: 14 }}>Select Staff ({paySelected.size} of {staff.length} selected)</span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    onClick={() => setPaySelected(new Set(staff.filter(s => (s.staff_type || 'payroll') === 'payroll').map(s => s.id)))}
                    className="btn btn-outline" style={{ fontSize: 12, padding: '4px 12px' }}
                  >
                    Payroll Only
                  </button>
                  <button onClick={toggleAllPayStaff} className="btn btn-outline" style={{ fontSize: 12, padding: '4px 12px' }}>
                    {paySelected.size === staff.length ? 'Deselect All' : 'Select All'}
                  </button>
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 300, overflowY: 'auto' }}>
                {staff.map(s => (
                  <label key={s.id} style={{
                    display: 'flex', alignItems: 'center', gap: 9, cursor: 'pointer',
                    padding: '8px 12px', borderRadius: 8,
                    background: paySelected.has(s.id) ? 'rgba(106,191,63,.1)' : 'var(--navy-light)',
                    border: `1px solid ${paySelected.has(s.id) ? 'var(--green)' : 'var(--border)'}`,
                  }}>
                    <input type="checkbox" checked={paySelected.has(s.id)} onChange={() => togglePayStaff(s.id)} style={{ accentColor: 'var(--green)', width: 15, height: 15 }} />
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 13 }}>{s.full_name}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'DM Mono,monospace' }}>{s.staff_id}</div>
                    </div>
                  </label>
                ))}
              </div>
            </div>

            {/* Results table */}
            {payData && (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <div style={{ fontWeight: 700, fontSize: 15 }}>Pay Report — {periodLabel}</div>
                  <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                    {payData.length} staff · Total gross:{' '}
                    <strong style={{ color: 'var(--green)', fontFamily: 'DM Mono,monospace' }}>
                      £{payData.reduce((s, r) => s + (r.gross || 0), 0).toFixed(2)}
                    </strong>
                  </div>
                </div>
                {payData.some(r => r.isNew) && (
                  <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:10, padding:'8px 14px', background:'rgba(245,158,11,.1)', border:'1px solid rgba(245,158,11,.4)', borderRadius:8, fontSize:13, color:'#d97706' }}>
                    <span>🆕</span> Rows highlighted in amber are new employees (activated within the last {NEW_EMPLOYEE_DAYS} days).
                  </div>
                )}
                <div className="card" style={{ padding: 0 }}>
                  <div className="tw">
                    <table>
                      <thead>
                        <tr>
                          <th>Staff ID</th>
                          <th>Payroll #</th>
                          <th>Name</th>
                          <th>Address</th>
                          <th>NI Number</th>
                          <th>Date of Birth</th>
                          <th>Email</th>
                          <th>Employment Start</th>
                          <th>Reg. Hours</th>
                          <th style={{ background: 'rgba(245,158,11,.15)', color: '#92400e' }}>🏦 BH Hours</th>
                          <th title="Regular hours + (BH hours × 1.5)">Total Payable Hours</th>
                          <th style={{ background: 'rgba(99,102,241,.12)', color: '#4f46e5' }} title="Approved holiday hours in this period">🏖️ Holiday Hrs</th>
                          <th title="Maternity/Paternity leave days in this period">Parental (d)</th>
                          <th>Pay Rate</th>
                          <th title="(Worked hours + BH premium + Holiday hours) × rate">Gross Pay</th>
                        </tr>
                      </thead>
                      <tbody>
                        {payData.map(r => (
                          <tr key={r.id} style={{ background: r.isNew ? 'rgba(245,158,11,.07)' : undefined }}>
                            <td style={{ fontFamily: 'DM Mono,monospace', fontSize: 12 }}>{r.staffId || '—'}</td>
                            <td style={{ fontFamily: 'DM Mono,monospace', fontSize: 12 }}>{r.payrollNumber || ''}</td>
                            <td>
                              <strong>{r.name}</strong>
                              {r.isNew && (
                                <div style={{ marginTop: 3 }}>
                                  <span title={`Activated ${r.daysSinceJoin} days ago`} style={{
                                    display:'inline-block', background:'#f59e0b', color:'#fff',
                                    fontSize:9, fontWeight:800, borderRadius:4, padding:'2px 5px', letterSpacing:'.04em',
                                  }}>NEW</span>
                                </div>
                              )}
                            </td>
                            <td style={{ fontSize: 12, maxWidth: 180 }}>{r.address}</td>
                            <td style={{ fontFamily: 'DM Mono,monospace', fontSize: 12, letterSpacing: '.04em' }}>{r.ni}</td>
                            <td style={{ fontFamily: 'DM Mono,monospace', fontSize: 12 }}>{r.dob}</td>
                            <td style={{ fontSize: 12 }}>{r.email}</td>
                            <td style={{ fontFamily: 'DM Mono,monospace', fontSize: 12 }}>{r.employmentStart}</td>
                            <td style={{ fontFamily: 'DM Mono,monospace', color: 'var(--green)' }}>{r.workedHrs}h</td>
                            <td style={{ fontFamily: 'DM Mono,monospace', fontWeight: 700, color: r.bhPremium > 0 ? '#92400e' : 'var(--text-muted)', background: r.bhPremium > 0 ? 'rgba(245,158,11,.08)' : undefined }}>
                              {r.bhPremium > 0 ? `${r.bhPremium}h` : '—'}
                            </td>
                            <td style={{ fontFamily: 'DM Mono,monospace', fontWeight: 700, color: 'var(--green)' }}>{r.payableHrs}h</td>
                            <td style={{ fontFamily: 'DM Mono,monospace', fontWeight: 700, color: r.holidayHrs > 0 ? '#4f46e5' : 'var(--text-muted)', background: r.holidayHrs > 0 ? 'rgba(99,102,241,.08)' : undefined }}>
                              {r.holidayHrs > 0 ? `${r.holidayHrs}h` : '—'}
                            </td>
                            <td style={{ fontFamily: 'DM Mono,monospace', color: r.parentalDays > 0 ? 'var(--text)' : 'var(--text-muted)' }}>
                              {r.parentalDays > 0 ? r.parentalDays : '—'}
                            </td>
                            <td style={{ fontFamily: 'DM Mono,monospace', color: r.rate ? 'var(--text)' : 'var(--text-muted)' }}>
                              {r.rate ? `£${r.rate}/hr` : '—'}
                            </td>
                            <td style={{ fontFamily: 'DM Mono,monospace', fontWeight: 700, fontSize: 14, color: r.gross != null ? 'var(--green)' : 'var(--text-muted)' }}>
                              {r.gross != null ? `£${r.gross.toFixed(2)}` : '—'}
                            </td>
                          </tr>
                        ))}
                        <tr style={{ background: 'rgba(106,191,63,.06)', borderTop: '2px solid rgba(106,191,63,.3)' }}>
                          <td colSpan={8} style={{ fontWeight: 700, color: 'var(--text-muted)', fontSize: 12 }}>TOTALS</td>
                          <td style={{ fontFamily: 'DM Mono,monospace', fontWeight: 700, color: 'var(--green)' }}>
                            {payData.reduce((s, r) => s + r.workedHrs, 0).toFixed(2)}h
                          </td>
                          <td style={{ fontFamily: 'DM Mono,monospace', fontWeight: 700, color: '#92400e', background: 'rgba(245,158,11,.08)' }}>
                            {payData.reduce((s, r) => s + r.bhPremium, 0).toFixed(3)}h
                          </td>
                          <td style={{ fontFamily: 'DM Mono,monospace', fontWeight: 900, color: 'var(--green)' }}>
                            {payData.reduce((s, r) => s + r.payableHrs, 0).toFixed(2)}h
                          </td>
                          <td style={{ fontFamily: 'DM Mono,monospace', fontWeight: 700, color: '#4f46e5', background: 'rgba(99,102,241,.08)' }}>
                            {payData.reduce((s, r) => s + r.holidayHrs, 0).toFixed(2)}h
                          </td>
                          <td style={{ fontFamily: 'DM Mono,monospace', fontWeight: 700 }}>
                            {payData.reduce((s, r) => s + r.parentalDays, 0) || '—'}
                          </td>
                          <td />
                          <td style={{ fontFamily: 'DM Mono,monospace', fontWeight: 900, fontSize: 15, color: 'var(--green)' }}>
                            £{payData.reduce((s, r) => s + (r.gross || 0), 0).toFixed(2)}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        )
      })()}

      {mode === 'holiday_pay' && <>
        <div style={{ marginBottom: 14, fontSize: 13, color: 'var(--text-muted)' }}>
          Approved holidays with calculated holiday pay (based on average shift hours over 3 months)
        </div>
        <div className="card" style={{ padding: 0 }}>
          <div className="tw">
            <table>
              <thead><tr><th>Employee</th><th>From</th><th>To</th><th>Days</th><th>Pay Rate</th><th>Pay Hours</th><th>Est. Amount</th></tr></thead>
              <tbody>
                {holPayEntries.length ? holPayEntries.map(h => {
                  const s       = staff.find(x => x.id === (h.user_id || h.staff_id)) || {}
                  const payRate = s.pay_rate || null
                  const estAmt  = payRate && h.holiday_pay_hours ? (payRate * h.holiday_pay_hours).toFixed(2) : null
                  return (
                    <tr key={h.id}>
                      <td><strong>{s.full_name || '—'}</strong></td>
                      <td style={{ fontFamily: 'DM Mono,monospace', fontSize: 12 }}>{fmtDate(h.from_date)}</td>
                      <td style={{ fontFamily: 'DM Mono,monospace', fontSize: 12 }}>{fmtDate(h.to_date)}</td>
                      <td style={{ fontWeight: 700 }}>{h.days}</td>
                      <td style={{ fontFamily: 'DM Mono,monospace', color: 'var(--green)' }}>{payRate ? `£${payRate}/hr` : '—'}</td>
                      <td>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          💰 <strong style={{ fontFamily: 'DM Mono,monospace', color: 'var(--green)' }}>{h.holiday_pay_hours}h</strong>
                        </span>
                      </td>
                      <td style={{ fontFamily: 'DM Mono,monospace', fontWeight: 700, color: 'var(--green)', fontSize: 14 }}>
                        {estAmt ? `£${estAmt}` : '—'}
                      </td>
                    </tr>
                  )
                }) : (
                  <tr><td colSpan={7} style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>
                    No holiday pay records yet. Holiday pay is calculated when HR approves a holiday request.
                  </td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </>}

      {/* Edit modal */}
      {editEntry && (
        <EditModal
          entry={editEntry}
          sites={sites}
          onClose={() => setEditEntry(null)}
          onSaved={handleEditSaved}
        />
      )}

      {/* Single delete confirmation */}
      {confirmDelete && (
        <ConfirmModal
          message={`Are you sure you want to delete the shift for ${confirmDelete.user_name} on ${fmtDate(confirmDelete.date)}? This cannot be undone.`}
          confirmLabel="Delete Shift"
          onConfirm={() => handleDelete(confirmDelete)}
          onCancel={() => setConfirmDelete(null)}
        />
      )}

      {/* Bulk delete confirmation */}
      {confirmBulk && (
        <ConfirmModal
          message={`Are you sure you want to delete ${selected.size} shift${selected.size !== 1 ? 's' : ''}? This cannot be undone.`}
          confirmLabel={`Delete ${selected.size} Shift${selected.size !== 1 ? 's' : ''}`}
          onConfirm={handleBulkDelete}
          onCancel={() => setConfirmBulk(false)}
        />
      )}
    </>
  )
}

export default HRTimelogs
