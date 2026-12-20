import { useEffect, useRef, useState } from 'react'
import { SCENARIOS, sim } from '../sim/engine'
import { useApp, useTick } from '../state/store'
import { mmss, PHASE_META } from './format'
import { IconBolt, IconClose, IconSearch, IconSpark, ToneIcon, type Tone } from './icons'

export function BottomBar() {
  useTick()
  const scenario = useApp((s) => s.scenario)
  const startScenario = useApp((s) => s.startScenario)
  const resetScenario = useApp((s) => s.resetScenario)
  const openCopilot = useApp((s) => s.openCopilot)
  const select = useApp((s) => s.select)

  if (!scenario) {
    return (
      <div className="glass bottombar" role="group" aria-label="Simulate an incident">
        <span className="bottom-label" title="Simulate an incident">
          <IconBolt size={14} />
          <span className="long">Simulate an incident</span>
          <span className="short">Simulate</span>
        </span>
        <div className="bottom-buttons">
          {SCENARIOS.map((s) => (
            <button key={s.id} className="btn" title={`${s.asset}: ${s.blurb}`} onClick={() => startScenario(s.id)}>
              {s.title}
            </button>
          ))}
        </div>
      </div>
    )
  }

  const phase = PHASE_META[scenario.phase]
  const sev = Math.round(Math.min(1, scenario.severity) * 100)
  const sevTone: Tone = scenario.severity >= 0.75 ? 'critical' : scenario.severity >= 0.4 ? 'serious' : 'warning'
  const elapsed = (sim.t - scenario.startedAt) / 60
  const investigate = () => {
    select(scenario.asset)
    openCopilot({ kind: 'scenario' })
  }

  return (
    <div className="glass bottombar" role="group" aria-label="Running incident">
      <ToneIcon tone={phase.tone} size={18} />
      <div className="run-title">
        <b>{scenario.title}</b>
        <span>
          {scenario.asset} · {phase.label}
        </span>
      </div>
      <div className="bottom-divider" />
      <div className="run-sev">
        <div className="vital-line">
          <span>Severity</span>
          <b>{sev}%</b>
        </div>
        <div className="meter" style={{ '--tone': `var(--${sevTone})` } as React.CSSProperties}>
          <i style={{ width: `${sev}%` }} />
        </div>
      </div>
      <div className="run-elapsed">
        Elapsed
        <b>{mmss(elapsed)}</b>
      </div>
      <div className="bottom-divider" />
      <button className="btn primary" onClick={investigate}>
        <IconSearch />
        Investigate
      </button>
      <button className="btn" onClick={resetScenario} title="End the incident and return to normal operation">
        Reset
      </button>
    </div>
  )
}

export function CopilotFab() {
  const openCopilot = useApp((s) => s.openCopilot)
  const scenario = useApp((s) => s.scenario)
  const live = scenario && scenario.phase !== 'resolved'
  return (
    <button className="glass copilot-fab" onClick={() => openCopilot(live ? { kind: 'scenario' } : { kind: 'plant' })} title={live ? 'Investigate the running incident' : 'Open the shift briefing'}>
      <IconSpark size={18} />
      <span>Copilot</span>
    </button>
  )
}

/** Appears once when the twin flags a developing fault ahead of the alarm limits. */
export function AnomalyToast() {
  const scenario = useApp((s) => s.scenario)
  const copilot = useApp((s) => s.copilot)
  const openCopilot = useApp((s) => s.openCopilot)
  const select = useApp((s) => s.select)
  const [shown, setShown] = useState<{ asset: string; title: string } | null>(null)
  const seen = useRef<string | null>(null)
  const detected = !!scenario?.detected
  const key = scenario ? `${scenario.id}@${scenario.startedAt}` : null

  useEffect(() => {
    if (!scenario || !detected || !key) {
      if (!scenario) setShown(null)
      return
    }
    if (seen.current === key) return
    seen.current = key
    setShown({ asset: scenario.asset, title: scenario.title })
    const timer = setTimeout(() => setShown(null), 12000)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detected, key])

  // The heads-up is only useful while the fault is still developing.
  if (!shown || !scenario || scenario.phase !== 'developing' || copilot?.kind === 'scenario') return null
  return (
    <div className="toast-zone">
      <div className="glass toast" role="status">
        <ToneIcon tone="warning" size={18} />
        <div className="toast-text">
          <b>Abnormal trend on {shown.asset}</b>
          <span>Flagged ahead of the fixed alarm limits</span>
        </div>
        <button
          className="btn primary small"
          onClick={() => {
            select(scenario.asset)
            openCopilot({ kind: 'scenario' })
            setShown(null)
          }}
        >
          Investigate
        </button>
        <button className="icon-btn" onClick={() => setShown(null)} aria-label="Dismiss">
          <IconClose size={14} />
        </button>
      </div>
    </div>
  )
}
