import { useMemo } from 'react'
import { THERMAL, thermalColor } from '../scene/colors'
import { SERVICES } from '../sim/streams'
import type { Daylight, Status } from '../sim/types'
import { useApp } from '../state/store'
import { IconMoon, IconSun, IconSunset, STATUS_META, StatusIcon, ToneIcon } from './icons'

const STATUSES: Status[] = ['healthy', 'watch', 'degraded', 'critical', 'offline']
const COLD_SHARE = 0.3 // share of the bar given to temperatures below ambient

/** Bar position (0..1) of a temperature: linear within each arm of the scale. */
function thermalPos(t: number): number {
  if (t <= THERMAL.mid) return (COLD_SHARE * (t - THERMAL.min)) / (THERMAL.mid - THERMAL.min)
  return COLD_SHARE + ((1 - COLD_SHARE) * (t - THERMAL.mid)) / (THERMAL.max - THERMAL.mid)
}

function thermalAt(pos: number): number {
  if (pos <= COLD_SHARE) return THERMAL.min + (pos / COLD_SHARE) * (THERMAL.mid - THERMAL.min)
  return THERMAL.mid + ((pos - COLD_SHARE) / (1 - COLD_SHARE)) * (THERMAL.max - THERMAL.mid)
}

function ThermalLegend() {
  const gradient = useMemo(() => {
    const stops: string[] = []
    for (let i = 0; i <= 28; i++) {
      const p = i / 28
      stops.push(`#${thermalColor(thermalAt(p)).getHexString()} ${(p * 100).toFixed(1)}%`)
    }
    return `linear-gradient(to right, ${stops.join(', ')})`
  }, [])
  const ticks = [THERMAL.min, THERMAL.mid, 150, THERMAL.max]
  return (
    <>
      <div className="legend-title">Surface temperature, °C</div>
      <div className="thermal-bar" style={{ background: gradient }} role="img" aria-label="Colour scale from minus 100 degrees in blue, through 35 degrees in grey, to 350 degrees in red" />
      <div className="thermal-ticks" aria-hidden="true">
        {ticks.map((t) => (
          <span key={t} style={{ left: `${thermalPos(t) * 100}%` }}>
            {t < 0 ? `−${Math.abs(t)}` : t}
          </span>
        ))}
      </div>
    </>
  )
}

const DAYLIGHTS: { id: Daylight; label: string; icon: typeof IconSun }[] = [
  { id: 'day', label: 'Day', icon: IconSun },
  { id: 'golden', label: 'Golden hour', icon: IconSunset },
  { id: 'night', label: 'Night', icon: IconMoon },
]

/** Time-of-day switch. It takes the legend's place in the physical view, which needs no legend. */
function LightingControl() {
  const daylight = useApp((s) => s.daylight)
  const setDaylight = useApp((s) => s.setDaylight)
  return (
    <div className="glass legend lighting" aria-label="Lighting">
      <div className="seg" role="group" aria-label="Time of day">
        {DAYLIGHTS.map((d) => (
          <button key={d.id} type="button" className="seg-btn" aria-pressed={daylight === d.id} onClick={() => setDaylight(d.id)}>
            <d.icon size={14} />
            {d.label}
          </button>
        ))}
      </div>
    </div>
  )
}

export function Legend() {
  const mode = useApp((s) => s.mode)
  const bottleneck = useApp((s) => s.bottleneck)
  if (mode === 'physical') return <LightingControl />
  return (
    <div className="glass legend" aria-label="Legend">
      {mode === 'health' && (
        <>
          <div className="legend-title">Equipment condition</div>
          <div className="legend-items">
            {STATUSES.map((s) => (
              <span className="legend-item" key={s}>
                <StatusIcon status={s} />
                {STATUS_META[s].label}
              </span>
            ))}
          </div>
        </>
      )}
      {mode === 'flow' && (
        <>
          <div className="legend-title">Streams by service</div>
          <div className="legend-services">
            {SERVICES.map((s) => (
              <span className="legend-item" key={s.id}>
                <span className="swatch" style={{ background: s.color }} />
                {s.label}
              </span>
            ))}
          </div>
          {bottleneck && (
            <div className="legend-note">
              <ToneIcon tone="warning" />
              Bottleneck: {bottleneck} at capacity
            </div>
          )}
        </>
      )}
      {mode === 'thermal' && <ThermalLegend />}
    </div>
  )
}
