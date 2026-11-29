import { useEffect, useState } from 'react'
import { getIncidentsGap } from '../../api/client'

const panel = {
  background:'#0f1923', border:'1px solid rgba(106,191,63,.2)', borderRadius:10,
  padding:'24px 28px', color:'#e8f0e0',
}
const th = { textAlign:'left', padding:'10px 12px', fontSize:11, fontWeight:700,
  textTransform:'uppercase', letterSpacing:'.08em', color:'#7a9a7a',
  borderBottom:'1px solid rgba(106,191,63,.2)' }
const td = { padding:'10px 12px', fontSize:13, borderBottom:'1px solid rgba(106,191,63,.07)' }

export default function SuperIncidentsGap() {
  const [data,     setData]     = useState(null)
  const [err,      setErr]      = useState('')
  const [loading,  setLoading]  = useState(true)
  const [copied,   setCopied]   = useState(false)

  // Query params (editable)
  const [siteGroup,    setSiteGroup]    = useState('Showcase')
  const [days,         setDays]         = useState(60)
  const [minShifts,    setMinShifts]    = useState(8)
  const [maxIncidents, setMaxIncidents] = useState(2)

  async function load() {
    setLoading(true); setErr('')
    try {
      const r = await getIncidentsGap({
        site_group: siteGroup,
        days,
        min_shifts: minShifts,
        max_incidents: maxIncidents,
      })
      setData(r.data)
    } catch (ex) {
      setErr(ex.response?.data?.detail || 'Failed to load report')
    } finally { setLoading(false) }
  }

  useEffect(() => { load() }, []) // initial load

  function copyForEmail() {
    if (!data?.staff?.length) return
    const lines = data.staff.map(s =>
      `• ${s.name} (${s.staff_id || '—'}) — ${s.assigned_site || 'Unassigned'} — ${s.shifts_last_period} shifts, ${s.incidents_last_period} incident${s.incidents_last_period === 1 ? '' : 's'}`
    )
    const text = lines.join('\n')
    navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div>
      <div style={{ marginBottom:20 }}>
        <h2 style={{ fontSize:22, fontWeight:700, color:'#6abf3f', margin:'0 0 4px' }}>Incident reporting gap</h2>
        <p style={{ fontSize:13, color:'#7a9a7a', margin:0 }}>
          Active staff in the given site group who worked regularly in the window but filed few or no incident reports.
        </p>
      </div>

      {/* Filters */}
      <div style={{ ...panel, marginBottom:20, display:'grid', gridTemplateColumns:'repeat(4, 1fr) auto', gap:14, alignItems:'end' }}>
        <div>
          <label style={{ fontSize:11, color:'#7a9a7a', display:'block', marginBottom:4 }}>Site group</label>
          <input value={siteGroup} onChange={e => setSiteGroup(e.target.value)}
            style={inputStyle} />
        </div>
        <div>
          <label style={{ fontSize:11, color:'#7a9a7a', display:'block', marginBottom:4 }}>Window (days)</label>
          <input type="number" min={1} max={365} value={days} onChange={e => setDays(+e.target.value)}
            style={inputStyle} />
        </div>
        <div>
          <label style={{ fontSize:11, color:'#7a9a7a', display:'block', marginBottom:4 }}>Min shifts</label>
          <input type="number" min={1} max={500} value={minShifts} onChange={e => setMinShifts(+e.target.value)}
            style={inputStyle} />
        </div>
        <div>
          <label style={{ fontSize:11, color:'#7a9a7a', display:'block', marginBottom:4 }}>Max incidents</label>
          <input type="number" min={0} max={100} value={maxIncidents} onChange={e => setMaxIncidents(+e.target.value)}
            style={inputStyle} />
        </div>
        <button onClick={load} disabled={loading} style={{
          padding:'10px 18px', borderRadius:8, border:'none',
          background:'#6abf3f', color:'#0a0f15', fontWeight:700, fontSize:13,
          cursor: loading ? 'wait' : 'pointer',
        }}>{loading ? 'Loading…' : 'Run'}</button>
      </div>

      {err && (
        <div style={{ background:'rgba(224,85,85,.1)', border:'1px solid rgba(224,85,85,.3)', borderRadius:8, padding:'10px 14px', color:'#ff8080', fontSize:13, marginBottom:16 }}>
          ⚠ {err}
        </div>
      )}

      {data && !err && (
        <div style={panel}>
          <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:14, flexWrap:'wrap', gap:10 }}>
            <div style={{ fontSize:13, color:'#7a9a7a' }}>
              {data.total} staff flagged · {data.site_group} · last {data.window_days} days · ≥{data.min_shifts} shifts · ≤{data.max_incidents} incidents
            </div>
            {data.staff.length > 0 && (
              <button onClick={copyForEmail} style={{
                padding:'6px 14px', borderRadius:6,
                border:'1px solid rgba(106,191,63,.3)', background:'transparent',
                color:'#6abf3f', fontSize:12, cursor:'pointer', fontWeight:600,
              }}>{copied ? '✓ Copied!' : 'Copy list for email'}</button>
            )}
          </div>

          {data.staff.length === 0 ? (
            <div style={{ fontSize:13, color:'#7a9a7a', padding:'24px 0', textAlign:'center' }}>
              No staff match the current filters.
            </div>
          ) : (
            <div style={{ overflowX:'auto' }}>
              <table style={{ width:'100%', borderCollapse:'collapse' }}>
                <thead><tr>
                  <th style={th}>Name</th>
                  <th style={th}>Staff ID</th>
                  <th style={th}>Payroll #</th>
                  <th style={th}>Assigned site</th>
                  <th style={th}>Email</th>
                  <th style={{ ...th, textAlign:'right' }}>Shifts</th>
                  <th style={{ ...th, textAlign:'right' }}>Incidents</th>
                </tr></thead>
                <tbody>
                  {data.staff.map(s => (
                    <tr key={s.user_id}>
                      <td style={{ ...td, fontWeight:600 }}>{s.name}</td>
                      <td style={{ ...td, fontFamily:'DM Mono,monospace', fontSize:12 }}>{s.staff_id || '—'}</td>
                      <td style={{ ...td, fontFamily:'DM Mono,monospace', fontSize:12 }}>{s.payroll_number || ''}</td>
                      <td style={td}>{s.assigned_site || <span style={{ color:'#7a9a7a' }}>—</span>}</td>
                      <td style={{ ...td, color:'#7a9a7a', fontSize:12 }}>{s.email}</td>
                      <td style={{ ...td, textAlign:'right', fontFamily:'DM Mono,monospace' }}>{s.shifts_last_period}</td>
                      <td style={{ ...td, textAlign:'right', fontFamily:'DM Mono,monospace', color: s.incidents_last_period === 0 ? '#e05555' : '#f0a030' }}>
                        {s.incidents_last_period}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

const inputStyle = {
  width:'100%', padding:'9px 12px', borderRadius:7,
  border:'1px solid rgba(106,191,63,.25)', background:'#0a0f15',
  color:'#e8f0e0', fontSize:13, outline:'none', boxSizing:'border-box',
  fontFamily:'DM Sans,sans-serif',
}
