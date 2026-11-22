'use client'

import { useEffect, useMemo, useState } from 'react'
import { Eye, Loader2, RefreshCw } from 'lucide-react'
import DashboardLayout from '@/components/DashboardLayout'
import { useToast } from '@/components/Toast'

interface SiteView {
  id: number
  viewed_at: string
  device_type: string | null
  os: string | null
  browser: string | null
  screen: string | null
  language: string | null
  timezone: string | null
  visitor_id: string | null
  returning_visitor: boolean
}

const DAY = 864e5
const card = { background: 'rgba(26,26,46,0.9)', border: '1px solid rgba(167,139,250,0.15)', borderRadius: '16px', padding: '24px', marginBottom: '24px' }
const h2 = { fontSize: '13px', fontWeight: 700, color: '#9ca3af', textTransform: 'uppercase' as const, letterSpacing: '1px', marginBottom: '16px' }
const th = { textAlign: 'left' as const, fontSize: '11px', color: '#9ca3af', textTransform: 'uppercase' as const, letterSpacing: '1px', padding: '8px 10px' }
const td = { padding: '10px', fontSize: '13px', color: '#e5e7eb', borderTop: '1px solid rgba(167,139,250,0.1)' }

function Bars({ values, labels, thin }: { values: number[]; labels: string[]; thin?: boolean }) {
  const max = Math.max(1, ...values)
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: thin ? '3px' : '6px', height: '120px' }}>
        {values.map((v, i) => (
          <div key={i} title={`${labels[i]}: ${v}`} style={{ flex: 1, height: `${(v / max) * 100}%`, minHeight: '2px', background: 'linear-gradient(180deg,#ec4899,#a78bfa)', borderRadius: '3px 3px 0 0' }} />
        ))}
      </div>
      <div style={{ display: 'flex', gap: thin ? '3px' : '6px', marginTop: '6px' }}>
        {labels.map((l, i) => (
          <span key={i} style={{ flex: 1, textAlign: 'center', fontSize: '10px', color: '#6b7280' }}>{values.length > 14 && i % 3 ? '' : l}</span>
        ))}
      </div>
    </div>
  )
}

function Breakdown({ title, rows, field }: { title: string; rows: SiteView[]; field: 'device_type' | 'os' | 'browser' }) {
  const entries = useMemo(() => {
    const m: Record<string, number> = {}
    rows.forEach((v) => { const k = v[field] || 'Unknown'; m[k] = (m[k] || 0) + 1 })
    return Object.entries(m).sort((a, b) => b[1] - a[1])
  }, [rows, field])
  return (
    <div style={{ ...card, marginBottom: 0 }}>
      <div style={h2}>{title}</div>
      {entries.length === 0 ? <span style={{ color: '#6b7280', fontSize: '13px' }}>No data yet</span> : entries.map(([k, n]) => (
        <div key={k} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid rgba(167,139,250,0.1)', fontSize: '14px', color: '#e5e7eb' }}>
          <span>{k}</span><b>{n}</b>
        </div>
      ))}
    </div>
  )
}

export default function SiteViewsPage() {
  const { toast } = useToast()
  const [views, setViews] = useState<SiteView[]>([])
  const [loading, setLoading] = useState(true)
  const [shown, setShown] = useState(50)
  const [day, setDay] = useState('') // 'YYYY-MM-DD' in local time, or '' for all history

  const load = async () => {
    setLoading(true)
    try {
      const r = await fetch('/api/site-views?site=joyciee')
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'Could not load')
      setViews(d.views)
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not load', 'error') }
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  const localDay = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

  const stats = useMemo(() => {
    const now = new Date(), startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
    const hours = Array(24).fill(0)
    views.forEach((v) => { hours[new Date(v.viewed_at).getHours()]++ })
    const days: number[] = [], dayLabels: string[] = []
    for (let i = 13; i >= 0; i--) {
      const s = startToday - i * DAY
      days.push(views.filter((v) => { const t = new Date(v.viewed_at).getTime(); return t >= s && t < s + DAY }).length)
      dayLabels.push(new Date(s).toLocaleDateString([], { month: 'numeric', day: 'numeric' }))
    }
    return {
      total: views.length,
      today: views.filter((v) => new Date(v.viewed_at).getTime() >= startToday).length,
      week: views.filter((v) => now.getTime() - new Date(v.viewed_at).getTime() < 7 * DAY).length,
      unique: new Set(views.map((v) => v.visitor_id).filter(Boolean)).size,
      returning: views.filter((v) => v.returning_visitor).length,
      first: views.length ? views[views.length - 1].viewed_at : null,
      hours, hourLabels: hours.map((_, h) => (h % 12 || 12) + (h < 12 ? 'a' : 'p')),
      days, dayLabels,
    }
  }, [views])

  const filtered = useMemo(() => (day ? views.filter((v) => localDay(v.viewed_at) === day) : views), [views, day])
  const visible = filtered.slice(0, shown)

  // Group the visible rows by calendar day so past visits read like a history.
  const groups = useMemo(() => {
    const g: { label: string; rows: SiteView[] }[] = []
    visible.forEach((v) => {
      const label = new Date(v.viewed_at).toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
      const last = g[g.length - 1]
      if (last && last.label === label) last.rows.push(v); else g.push({ label, rows: [v] })
    })
    return g
  }, [visible])

  const big = { color: '#fff', fontSize: '28px', fontWeight: 800, display: 'block', lineHeight: 1.1 }
  const small = { color: '#9ca3af', fontSize: '12px' }

  return (
    <DashboardLayout title="Site Views">
      <div style={card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <h2 style={{ fontSize: '17px', fontWeight: 700, color: '#fff', display: 'flex', alignItems: 'center', gap: '8px', margin: 0 }}><Eye size={18} color="#a78bfa" /> Joyciee website</h2>
          <button onClick={load} title="Refresh" style={{ background: 'none', border: 0, color: '#a78bfa', cursor: 'pointer' }}>{loading ? <Loader2 size={18} /> : <RefreshCw size={18} />}</button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(130px,1fr))', gap: '16px' }}>
          <div><b style={big}>{stats.total}</b><span style={small}>total views</span></div>
          <div><b style={big}>{stats.today}</b><span style={small}>today</span></div>
          <div><b style={big}>{stats.week}</b><span style={small}>last 7 days</span></div>
          <div><b style={big}>{stats.unique}</b><span style={small}>unique devices</span></div>
          <div><b style={big}>{stats.returning}</b><span style={small}>return visits</span></div>
        </div>
        {stats.first ? <p style={{ ...small, marginTop: '14px' }}>Counting since {new Date(stats.first).toLocaleDateString([], { month: 'long', day: 'numeric', year: 'numeric' })}. Open the site once with <b>?me=1</b> on the end on your own devices so your visits are not counted.</p> : null}
      </div>

      <div style={card}><div style={h2}>Time of day (your local time)</div><Bars values={stats.hours} labels={stats.hourLabels} thin /></div>
      <div style={card}><div style={h2}>Last 14 days</div><Bars values={stats.days} labels={stats.dayLabels} /></div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: '16px', marginBottom: '24px' }}>
        <Breakdown title="Device" rows={views} field="device_type" />
        <Breakdown title="System" rows={views} field="os" />
        <Breakdown title="Browser" rows={views} field="browser" />
      </div>

      <div style={card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '8px' }}>
          <div style={{ ...h2, marginBottom: 0 }}>All visits, newest first ({filtered.length})</div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <input type="date" value={day} onChange={(e) => { setDay(e.target.value); setShown(50) }}
              style={{ background: 'rgba(15,15,30,0.8)', border: '1px solid rgba(167,139,250,0.2)', borderRadius: '8px', padding: '6px 10px', color: '#fff', fontSize: '13px' }} />
            {day ? <button onClick={() => setDay('')} style={{ background: 'none', border: 0, color: '#a78bfa', cursor: 'pointer', fontSize: '13px' }}>All days</button> : null}
          </div>
        </div>
        {loading ? <Loader2 size={20} color="#a78bfa" /> : filtered.length === 0 ? <p style={{ color: '#9ca3af', fontSize: '13px' }}>No visits yet.</p> : (
          <div style={{ overflowX: 'auto' }}>
            {groups.map((g) => (
              <div key={g.label} style={{ marginTop: '14px' }}>
                <div style={{ color: '#a78bfa', fontSize: '13px', fontWeight: 700 }}>{g.label} <span style={{ color: '#6b7280', fontWeight: 400 }}>· {g.rows.length} {g.rows.length === 1 ? 'view' : 'views'}</span></div>
                <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '560px' }}>
                  <thead><tr><th style={th}>Time</th><th style={th}>Device</th><th style={th}>System</th><th style={th}>Browser</th><th style={th}>Screen</th><th style={th}></th></tr></thead>
                  <tbody>
                    {g.rows.map((v) => (
                      <tr key={v.id}>
                        <td style={td}>{new Date(v.viewed_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</td>
                        <td style={td}>{v.device_type || '—'}</td>
                        <td style={td}>{v.os || '—'}</td>
                        <td style={td}>{v.browser || '—'}</td>
                        <td style={td}>{v.screen || '—'}</td>
                        <td style={{ ...td, color: '#a78bfa' }}>{v.returning_visitor ? 'return' : ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
            {shown < filtered.length ? (
              <button onClick={() => setShown((n) => n + 100)} style={{ marginTop: '16px', background: 'rgba(167,139,250,0.15)', border: 0, borderRadius: '10px', color: '#c4b5fd', fontWeight: 600, padding: '10px 18px', cursor: 'pointer' }}>
                Show more ({filtered.length - shown} older)
              </button>
            ) : null}
          </div>
        )}
      </div>
    </DashboardLayout>
  )
}
