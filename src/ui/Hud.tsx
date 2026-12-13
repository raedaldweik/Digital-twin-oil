import './hud.css'
import { useEffect } from 'react'
import { useApp } from '../state/store'
import { AnomalyToast, BottomBar, CopilotFab } from './BottomBar'
import { CopilotPanel } from './CopilotPanel'
import { Inspector } from './Inspector'
import { LeftRail } from './LeftRail'
import { Legend } from './Legend'
import { MODES, TopBar } from './TopBar'

/** 2D overlay for the twin. Sits above the canvas and lets pointer events through between panels. */
export function Hud() {
  const selected = useApp((s) => s.selected)
  const copilot = useApp((s) => s.copilot)
  const run = useApp((s) => s.copilotRun)
  const railOpen = useApp((s) => s.railOpen)
  const opened = useApp((s) => s.exploded && s.selected !== null && s.copilot === null)

  useEffect(() => {
    // Start with the rail collapsed on small screens.
    if (window.innerWidth < 900) useApp.getState().setRailOpen(false)
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return
      const s = useApp.getState()
      if (e.key === 'Escape') {
        if (s.copilot) s.closeCopilot()
        else if (s.selected) s.select(null)
        return
      }
      const idx = ['1', '2', '3', '4'].indexOf(e.key)
      if (idx >= 0) s.setMode(MODES[idx].id)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const panelOpen = !!copilot || !!selected
  return (
    <div className={`hud ${railOpen ? 'rail-open' : ''} ${panelOpen ? 'panel-open' : ''} ${opened ? 'opened' : ''}`}>
      <TopBar />
      <div className="left-col">
        <LeftRail />
        <Legend />
      </div>
      <AnomalyToast />
      {panelOpen && <div className="right-slot">{copilot ? <CopilotPanel key={`copilot-${run}`} /> : selected ? <Inspector key={selected} id={selected} /> : null}</div>}
      <div className="bottom-zone">
        <BottomBar />
      </div>
      {!panelOpen && <CopilotFab />}
    </div>
  )
}
