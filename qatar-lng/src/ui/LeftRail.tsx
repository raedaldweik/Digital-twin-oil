import { useState } from 'react'
import { AREAS, ASSETS } from '../sim/plant'
import type { AssetId, SimEvent } from '../sim/types'
import { useApp, useTick } from '../state/store'
import { headline, plantTime } from './format'
import { IconBell, IconBolt, IconCheck, IconInfo, IconList, IconSidebar, IconWrench, StatusIcon, ToneIcon } from './icons'

function AssetsTab() {
  useTick()
  const mode = useApp((s) => s.mode)
  const selected = useApp((s) => s.selected)
  const hovered = useApp((s) => s.hovered)
  const statuses = useApp((s) => s.statuses)
  const select = useApp((s) => s.select)
  const hover = useApp((s) => s.hover)
  return (
    <div>
      {AREAS.map((area) => {
        const items = ASSETS.filter((a) => a.area === area)
        if (!items.length) return null
        return (
          <section key={area}>
            <div className="rail-group section-label">{area}</div>
            {items.map((a) => {
              const h = headline(a.id, mode)
              return (
                <button
                  key={a.id}
                  className={`asset-row ${selected === a.id ? 'selected' : ''} ${hovered === a.id ? 'hovered' : ''}`}
                  aria-pressed={selected === a.id}
                  onClick={() => select(a.id)}
                  onPointerEnter={() => hover(a.id)}
                  onPointerLeave={() => hover(null)}
                >
                  <StatusIcon status={statuses[a.id]} title />
                  <span className="id">{a.id}</span>
                  <span className="name">{a.name}</span>
                  <span className="val">
                    {h.value}
                    {h.unit && <span className="unit"> {h.unit}</span>}
                  </span>
                </button>
              )
            })}
          </section>
        )
      })}
    </div>
  )
}

function EventIcon({ kind }: { kind: SimEvent['kind'] }) {
  if (kind === 'trip') return <ToneIcon tone="critical" title="Trip" />
  if (kind === 'alarm') return <ToneIcon tone="warning" title="Alarm" />
  if (kind === 'recovery') return <ToneIcon tone="good" title="Recovery" />
  if (kind === 'action') return <IconWrench size={14} />
  return <IconInfo size={14} />
}

function AlarmsTab() {
  const alarms = useApp((s) => s.alarms)
  const events = useApp((s) => s.events)
  const select = useApp((s) => s.select)
  const active = alarms.filter((a) => a.active)
  return (
    <div>
      <div className="rail-group section-label">Active alarms</div>
      {active.length === 0 ? (
        <div className="empty">
          <IconCheck size={14} />
          No active alarms
        </div>
      ) : (
        <div className="alarm-list">
          {active.map((a) => (
            <button key={a.id} className="alarm-row" onClick={() => select(a.asset)}>
              <ToneIcon tone={a.severity === 'critical' ? 'critical' : 'warning'} />
              <span>
                <span className="line1">
                  <span className="id">{a.asset}</span>
                  <span className="sev">{a.level === 'trip' ? 'Trip' : a.severity === 'critical' ? 'Critical' : 'Warning'}</span>
                  <span className="time">{plantTime(a.raisedAt)}</span>
                </span>
                <span className="msg">{a.message}</span>
              </span>
            </button>
          ))}
        </div>
      )}
      <div className="rail-group section-label">Event log</div>
      <div className="event-list">
        {events.map((e) => {
          const body = (
            <>
              <span style={{ color: 'var(--ink-2)', display: 'grid', placeItems: 'center', height: 18 }}>
                <EventIcon kind={e.kind} />
              </span>
              <span>
                <span className="line1">
                  {e.asset && <span className="id">{e.asset}</span>}
                  <span className="time">{plantTime(e.t)}</span>
                </span>
                <span className="msg">{e.asset && e.text.startsWith(`${e.asset} `) ? e.text.slice(e.asset.length + 1) : e.text}</span>
              </span>
            </>
          )
          return e.asset ? (
            <button key={e.id} className="alarm-row event-row" onClick={() => select(e.asset as AssetId)}>
              {body}
            </button>
          ) : (
            <div key={e.id} className="alarm-row event-row">
              {body}
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function LeftRail() {
  const open = useApp((s) => s.railOpen)
  const setOpen = useApp((s) => s.setRailOpen)
  const k = useApp((s) => s.kpis)
  const [tab, setTab] = useState<'assets' | 'alarms'>('assets')
  const badge = k.activeAlarms > 0 && (
    <span className={`badge ${k.criticalAlarms ? '' : 'warn'}`} aria-label={`${k.activeAlarms} active alarms`}>
      {k.activeAlarms}
    </span>
  )

  if (!open) {
    return (
      <button className="glass rail-toggle" onClick={() => setOpen(true)} aria-label="Show assets and alarms">
        <IconSidebar />
        Assets
        {badge}
      </button>
    )
  }

  return (
    <aside className="glass rail" aria-label="Assets and alarms">
      <div className="rail-head">
        <div className="seg" role="tablist">
          <button className="seg-btn" role="tab" aria-selected={tab === 'assets'} onClick={() => setTab('assets')}>
            <IconList size={14} />
            Assets
          </button>
          <button className="seg-btn" role="tab" aria-selected={tab === 'alarms'} onClick={() => setTab('alarms')}>
            {k.activeAlarms > 0 ? <IconBolt size={14} /> : <IconBell size={14} />}
            Alarms &amp; events
            {badge}
          </button>
        </div>
        <button className="icon-btn" onClick={() => setOpen(false)} aria-label="Hide panel" title="Hide panel">
          <IconSidebar />
        </button>
      </div>
      <div className="rail-body scroll">{tab === 'assets' ? <AssetsTab /> : <AlarmsTab />}</div>
    </aside>
  )
}
