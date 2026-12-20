import { fmt, sim } from '../sim/engine'
import { PLANT } from '../sim/plant'
import type { ViewMode } from '../sim/types'
import { useApp, useTick } from '../state/store'
import { plantTime } from './format'
import { IconPause, IconPlay, ToneIcon, type Tone } from './icons'

export const MODES: { id: ViewMode; label: string; hint: string }[] = [
  { id: 'physical', label: 'Physical', hint: 'The facility as built' },
  { id: 'health', label: 'Health', hint: 'Equipment condition and risk' },
  { id: 'flow', label: 'Flow', hint: 'Gas and LNG movement, and bottlenecks' },
  { id: 'thermal', label: 'Thermal', hint: 'Temperature across the plant' },
]

const SPEEDS = [1, 4, 16]

function Kpi({ label, value, unit, tone, toneLabel, className }: { label: string; value: string; unit: string; tone?: Tone; toneLabel?: string; className?: string }) {
  return (
    <div className={`kpi ${className ?? ''}`} data-tone={tone} style={tone ? ({ '--tone': `var(--${tone})` } as React.CSSProperties) : undefined}>
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">
        {tone && <ToneIcon tone={tone} size={13} title={toneLabel} />}
        <span className="num">{value}</span>
        <span className="unit">{unit}</span>
      </div>
    </div>
  )
}

export function TopBar() {
  useTick()
  const mode = useApp((s) => s.mode)
  const setMode = useApp((s) => s.setMode)
  const speed = useApp((s) => s.speed)
  const paused = useApp((s) => s.paused)
  const setSpeed = useApp((s) => s.setSpeed)
  const togglePause = useApp((s) => s.togglePause)
  const k = useApp((s) => s.kpis)

  const ship = sim.ship
  const berth: [string, string] =
    ship.phase === 'loading' ? [String(Math.round(ship.cargo * 100)), '% loaded'] : ship.phase === 'mooring' ? ['Mooring', ''] : ship.phase === 'arriving' ? ['Inbound', ''] : ship.phase === 'departing' ? ['Sailing', ''] : ['Clear', '']

  const flareTone: Tone | undefined = k.flare >= 25 ? 'critical' : k.flare > 5 ? 'warning' : undefined
  const healthTone: Tone | undefined = k.health < 65 ? 'serious' : k.health < 85 ? 'warning' : undefined

  return (
    <header className="topbar">
      <div className="glass brand">
        <div className="brand-title">{PLANT.name}</div>
      </div>

      <div className="topbar-mid">
        <div className="glass modes" role="tablist" aria-label="View mode">
          {MODES.map((m, i) => (
            <button key={m.id} className="seg-btn" role="tab" aria-selected={mode === m.id} title={`${m.hint} (press ${i + 1})`} onClick={() => setMode(m.id)}>
              {m.label}
              <span className="seg-key" aria-hidden="true">
                {i + 1}
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="glass kpis">
        <Kpi label="LNG rundown" value={fmt(k.lng, 0)} unit="t/h" />
        <Kpi label="Feed gas" value={fmt(k.feed, 0)} unit="MMSCFD" className="secondary" />
        <Kpi label="In tank" value={fmt(k.stock, 0)} unit="10³ m³" className="optional" />
        <Kpi label="Berth 1" value={berth[0]} unit={berth[1]} className="optional" />
        <Kpi label="Flaring" value={fmt(k.flare, k.flare >= 10 ? 0 : 1)} unit="MMSCFD" tone={flareTone} toneLabel={flareTone === 'critical' ? 'Critical' : 'Warning'} className="tertiary" />
        <Kpi label="Plant health" value={String(Math.round(k.health))} unit="/ 100" tone={healthTone} toneLabel={healthTone === 'serious' ? 'Degraded' : 'Watch'} />
        <div className="clock">
          <div className="kpi">
            <div className="kpi-label">{paused ? 'Paused' : 'Plant time, UTC'}</div>
            <div className="kpi-value">{plantTime(sim.t)}</div>
          </div>
          <button className="icon-btn" onClick={togglePause} aria-label={paused ? 'Resume simulation' : 'Pause simulation'} title={paused ? 'Resume' : 'Pause'}>
            {paused ? <IconPlay /> : <IconPause />}
          </button>
          <div className="seg speeds" role="group" aria-label="Simulation speed">
            {SPEEDS.map((s) => (
              <button key={s} className="seg-btn" aria-pressed={speed === s && !paused} onClick={() => setSpeed(s)} title={`Run at ${s}× speed`}>
                {s}×
              </button>
            ))}
          </div>
        </div>
      </div>
    </header>
  )
}
