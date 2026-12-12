import { Bloom, EffectComposer, N8AO, Outline, SMAA, ToneMapping } from '@react-three/postprocessing'
import { BlendFunction, KernelSize, ToneMappingMode } from 'postprocessing'
import { useEffect, useMemo, useState } from 'react'
import { ASSET_IDS } from '../sim/plant'
import type { AssetId } from '../sim/types'
import { useApp } from '../state/store'
import { meshesFor } from './registry'

/** Ambient occlusion, selection and alarm outlines, bloom on hot and glowing things, tone mapping. */
export function Effects() {
  const selected = useApp((s) => s.selected)
  const hovered = useApp((s) => s.hovered)
  const statuses = useApp((s) => s.statuses)
  const mode = useApp((s) => s.mode)
  const dark = mode === 'flow' || mode === 'thermal'

  // Asset meshes register themselves after their first render.
  const [ready, setReady] = useState(false)
  useEffect(() => setReady(true), [])

  const focus = useMemo(() => (ready ? meshesFor([selected, hovered]) : []), [ready, selected, hovered])

  const degradedKey = ASSET_IDS.filter((id) => statuses[id] === 'degraded').join('|')
  const criticalKey = ASSET_IDS.filter((id) => statuses[id] === 'critical').join('|')
  const degraded = useMemo(() => (ready && degradedKey ? meshesFor(degradedKey.split('|') as AssetId[]) : []), [ready, degradedKey])
  const critical = useMemo(() => (ready && criticalKey ? meshesFor(criticalKey.split('|') as AssetId[]) : []), [ready, criticalKey])

  return (
    <EffectComposer autoClear={false} multisampling={0}>
      <N8AO aoRadius={5.5} distanceFalloff={1} intensity={dark ? 1.4 : 2.3} quality="medium" halfRes color="#1c1408" />
      <Outline
        selection={focus}
        selectionLayer={10}
        blendFunction={BlendFunction.ALPHA}
        edgeStrength={5}
        visibleEdgeColor={dark ? '#5eead4' : '#0f766e'}
        hiddenEdgeColor={dark ? '#1c6b62' : '#5fa39d'}
        kernelSize={KernelSize.VERY_SMALL}
        blur
        xRay
      />
      <Outline
        selection={degraded}
        selectionLayer={11}
        blendFunction={BlendFunction.ALPHA}
        edgeStrength={6}
        pulseSpeed={0.35}
        visibleEdgeColor="#f18a59"
        hiddenEdgeColor="#b9683f"
        kernelSize={KernelSize.SMALL}
        blur
        xRay
      />
      <Outline
        selection={critical}
        selectionLayer={12}
        blendFunction={BlendFunction.ALPHA}
        edgeStrength={7}
        pulseSpeed={0.6}
        visibleEdgeColor="#e5484d"
        hiddenEdgeColor="#a83236"
        kernelSize={KernelSize.SMALL}
        blur
        xRay
      />
      <Bloom mipmapBlur luminanceThreshold={dark ? 0.95 : 1.9} luminanceSmoothing={0.25} intensity={dark ? 0.75 : 0.35} radius={0.72} />
      <ToneMapping mode={ToneMappingMode.NEUTRAL} />
      <SMAA />
    </EffectComposer>
  )
}
