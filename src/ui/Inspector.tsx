import { useState } from 'react'
import { fmt, sim } from '../sim/engine'
import { OPEN_VIEWS } from '../sim/explode'
import { assetParts } from '../scene/registry'
import { ASSET_BY_ID } from '../sim/plant'
import type { AssetId } from '../sim/types'
import { useApp, useTick } from '../state/store'
import { Sparkline, TrendChart } from './charts'
import { mmss, rulLabel, scenarioTouches } from './format'
import { IconClock, IconClose, IconLayers, IconSpark, IconWrench, STATUS_META, StatusPill, ToneIcon, type Tone } from './icons'

function HealthRing({ value, tone }: { value: number; tone: Tone }) {
  const r = 25
  const c = 2 * Math.PI * r
  return (
    <div className="ring" role="img" aria-label={`Health index ${Math.round(value)} of 100`}>
      <svg width="60" height="60" viewBox="0 0 60 60">
        <circle cx="30" cy="30" r={r} fill="none" stroke={`color-mix(in srgb, var(--${tone}) 22%, transparent)`} strokeWidth="6" />
        <circle
          cx="30"
          cy="30"
          r={r}
          fill="none"
          stroke={`var(--${tone})`}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={`${(Math.max(0, Math.min(100, value)) / 100) * c} ${c}`}
          transform="rotate(-90 30 30)"
          style={{ transition: 'stroke-dasharray 0.45s ease' }}
        />
      </svg>
      <div className="ring-value">{Math.round(value)}</div>
    </div>
  )
}

export function Inspector({ id }: { id: AssetId }) {
  useTick()
  const def = ASSET_BY_ID[id]
  const st = sim.assets[id]
  const alarms = useApp((s) => s.alarms)
  const scenario = useApp((s) => s.scenario)
  const exploded = useApp((s) => s.exploded)
  const select = useApp((s) => s.select)
  const setExploded = useApp((s) => s.setExploded)
  const openCopilot = useApp((s) => s.openCopilot)
  const [tagKey, setTagKey] = useState(def.primary)
  const tag = def.tags.find((t) => t.key === tagKey) ?? def.tags[0]

  const tone = STATUS_META[st.status].tone
  const util = Math.round(st.util * 100)
  const utilTone: Tone | undefined = st.util >= 0.97 ? 'critical' : st.util >= 0.9 ? 'warning' : undefined
  const touched = scenarioTouches(scenario, id)
  const rul = st.rulMin !== null ? rulLabel(id) : null
  const activeFor = (key: string) => alarms.find((a) => a.active && a.asset === id && a.tag === key && a.level !== 'trip')
  const tripped = alarms.find((a) => a.active && a.asset === id && a.level === 'trip')
  const parts = exploded ? (assetParts.get(id) ?? []) : []

  return (
    <section className="glass panel" aria-label={`${id} ${def.name}`}>
      <div className="panel-head">
        <div className="panel-head-row">
          <span className="tag-id">{id}</span>
          <StatusPill status={st.status} />
          <span className="spacer" />
          <button className="icon-btn" onClick={() => select(null)} aria-label="Close inspector" title="Close (Esc)">
            <IconClose />
          </button>
        </div>
        <h2 className="panel-title">{def.name}</h2>
        <div className="panel-sub">
          {def.kind} · {def.area}
        </div>
        <p className="panel-desc">{def.description}</p>
      </div>

      <div className="panel-body scroll">
        {tripped && (
          <div className="banner" style={{ '--tone': 'var(--critical)' } as React.CSSProperties}>
            <ToneIcon tone="critical" size={18} />
            <div>
              <div className="banner-title">Machine tripped</div>
              <div style={{ fontSize: 13, fontWeight: 500 }}>{tripped.message}</div>
            </div>
            <span />
          </div>
        )}
        {rul && st.rulMin !== null && (
          <div className="banner" style={{ '--tone': st.rulMin < 0.5 ? 'var(--critical)' : 'var(--serious)' } as React.CSSProperties}>
            <IconClock size={18} />
            <div>
              <div className="banner-title">{rul.title}</div>
              <div className="banner-value">{mmss(st.rulMin)}</div>
            </div>
            <div className="banner-note">{rul.note}</div>
          </div>
        )}

        <div className="vitals">
          <HealthRing value={st.health} tone={tone} />
          <div className="vitals-col">
            <div>
              <div className="vital-line">
                <span>Health index</span>
                <b>{Math.round(st.health)} / 100</b>
              </div>
              <div className="meter" style={{ '--tone': `var(--${tone})` } as React.CSSProperties}>
                <i style={{ width: `${Math.max(0, Math.min(100, st.health))}%` }} />
              </div>
            </div>
            <div>
              <div className="vital-line">
                <span>Capacity in use</span>
                <b>{util}%</b>
              </div>
              <div className="meter" style={utilTone ? ({ '--tone': `var(--${utilTone})` } as React.CSSProperties) : undefined}>
                <i style={{ width: `${Math.min(100, util)}%` }} />
              </div>
            </div>
          </div>
        </div>

        <div className="panel-actions">
          <button className="btn primary" onClick={() => openCopilot(touched ? { kind: 'scenario' } : { kind: 'asset', asset: id })}>
            <IconSpark />
            Investigate with Copilot
          </button>
          {OPEN_VIEWS[id] && (
            <button className={`btn ${exploded ? 'on' : ''}`} aria-pressed={exploded} onClick={() => setExploded(!exploded)} style={{ flex: '0 0 auto' }}>
              <IconLayers />
              {OPEN_VIEWS[id].label}
            </button>
          )}
        </div>

        {parts.length > 0 && (
          <ol className="parts-key" aria-label="Parts shown">
            {parts.map((p, i) => {
              const live = p.live?.() ?? null
              return (
                <li key={p.key} data-state={live?.state ?? 'normal'}>
                  <span className="pk-num">{i + 1}</span>
                  <div>
                    <div className="pk-name">{p.label}</div>
                    {p.note && <div className="pk-note">{p.note}</div>}
                    {live && <div className="pk-live num">{live.text}</div>}
                  </div>
                </li>
              )
            })}
          </ol>
        )}

        <div className="chart-card">
          <div className="chart-head">
            <div className="chart-title">{tag.label}, last 5 minutes</div>
            <div className="chart-value">
              <span className="num">{fmt(st.values[tag.key], tag.decimals)}</span> <span className="unit">{tag.unit}</span>
            </div>
          </div>
          <TrendChart asset={id} tag={tag} />
        </div>

        <div className="section">
          <div className="section-label">Live readings</div>
          <div className="tag-list">
            {def.tags.map((t) => {
              const alarm = activeFor(t.key)
              const aTone: Tone | undefined = alarm ? (alarm.severity === 'critical' ? 'critical' : 'warning') : undefined
              return (
                <button key={t.key} className="tag-row" aria-pressed={t.key === tag.key} onClick={() => setTagKey(t.key)} title={`Show ${t.label} trend`}>
                  <span className="label">
                    {aTone && <ToneIcon tone={aTone} size={13} title={alarm!.severity === 'critical' ? 'Critical alarm' : 'Warning alarm'} />}
                    <span>{t.label}</span>
                  </span>
                  <span className="value num">
                    {fmt(st.values[t.key], t.decimals)} <span className="unit">{t.unit}</span>
                  </span>
                  <Sparkline data={sim.history(`${id}.${t.key}`)} tone={aTone} />
                </button>
              )
            })}
          </div>
        </div>

        <div className="section">
          <div className="section-label">Specifications</div>
          <dl className="spec-list">
            {def.specs.map(([k, v]) => (
              <div key={k} style={{ display: 'contents' }}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="section">
          <div className="section-label">Maintenance history</div>
          <div className="next-service">
            <IconWrench size={14} />
            {def.nextService}
          </div>
          <ol className="maint">
            {def.maintenance.map((m) => (
              <li key={m.date + m.title}>
                <span className="dot" />
                <div>
                  <div className="meta">
                    <span className="num">{m.date}</span> · {m.kind}
                  </div>
                  <div className="title">{m.title}</div>
                  <div className="note">{m.note}</div>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  )
}
