import { useEffect } from 'react'
import { Scene } from './scene/Scene'
import { Hud } from './ui/Hud'
import { startSimulation, stopSimulation, useApp } from './state/store'

export function App() {
  const mode = useApp((s) => s.mode)
  useEffect(() => {
    startSimulation()
    return stopSimulation
  }, [])
  const dark = mode === 'flow' || mode === 'thermal'
  return (
    <div className="app" data-theme={dark ? 'dark' : 'light'} data-mode={mode}>
      <Scene />
      <Hud />
    </div>
  )
}
