import { Bloom, BrightnessContrast, DepthOfField, EffectComposer, HueSaturation, N8AO, Outline, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing'
import { useFrame, useThree } from '@react-three/fiber'
import { BlendFunction, KernelSize, ToneMappingMode, type DepthOfFieldEffect } from 'postprocessing'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { ASSET_IDS } from '../sim/plant'
import type { AssetId } from '../sim/types'
import { isDarkScene, useApp } from '../state/store'
import { assetRoots, meshesFor } from './registry'

const _box = new THREE.Box3()
const _sphere = new THREE.Sphere()
const _eye = new THREE.Vector3()

/**
 * Lens blur behind and in front of the inspected asset, so a close-up reads
 * as a photograph of one machine rather than a view of the whole plant.
 * It does no work at all in the overview.
 */
function Focus() {
  const effect = useRef<DepthOfFieldEffect>(null)
  const camera = useThree((s) => s.camera)
  const selected = useApp((s) => s.selected)
  const subject = useRef({ center: new THREE.Vector3(), radius: 10 })
  const strength = useRef(0)

  // The effect's own passes are skipped while it is switched off.
  useEffect(() => {
    const fx = effect.current
    if (!fx) return
    const update = fx.update.bind(fx)
    fx.update = (renderer, inputBuffer, deltaTime) => {
      if (strength.current > 0.01) update(renderer, inputBuffer, deltaTime)
    }
  }, [])

  useEffect(() => {
    const root = selected ? assetRoots.get(selected) : null
    if (!root) return
    _box.setFromObject(root).getBoundingSphere(_sphere)
    subject.current.center.copy(_sphere.center)
    subject.current.radius = _sphere.radius
  }, [selected])

  useFrame((_, dt) => {
    const fx = effect.current
    if (!fx) return
    const { selected: sel, exploded, mode } = useApp.getState()
    // Diagram views stay sharp edge to edge: they are read, not admired.
    const want = sel && mode === 'physical' ? (exploded ? 1 : 0.8) : 0
    strength.current += (want - strength.current) * (1 - Math.exp(-dt * 2.2))
    const k = strength.current
    fx.blendMode.opacity.value = Math.min(1, k * 4)
    if (k <= 0.01) return
    const { center, radius } = subject.current
    fx.cocMaterial.focusDistance = camera.getWorldPosition(_eye).distanceTo(center)
    fx.cocMaterial.focusRange = Math.max(34, radius * 5.5)
    fx.bokehScale = 3.4 * k
  })

  return <DepthOfField ref={effect} focusDistance={100} focusRange={60} bokehScale={0} resolutionScale={0.5} />
}

/**
 * Ambient occlusion, lens blur on close-ups, selection and alarm outlines,
 * bloom on hot and glowing things, tone mapping and a light grade.
 */
export function Effects({ lite = false }: { lite?: boolean }) {
  const selected = useApp((s) => s.selected)
  const hovered = useApp((s) => s.hovered)
  const statuses = useApp((s) => s.statuses)
  const dark = useApp(isDarkScene)
  // The grade and vignette are for the photographic view; diagrams keep their full tonal range.
  const physical = useApp((s) => s.mode === 'physical')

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
      {!lite && <Focus />}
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
      <Bloom mipmapBlur luminanceThreshold={dark ? 0.95 : 1.7} luminanceSmoothing={0.25} intensity={dark ? 0.8 : 0.4} radius={0.72} />
      <ToneMapping mode={ToneMappingMode.NEUTRAL} />
      <HueSaturation saturation={physical ? 0.07 : 0} />
      <BrightnessContrast contrast={physical ? 0.06 : 0} />
      <Vignette offset={0.32} darkness={physical ? (dark ? 0.6 : 0.42) : 0.28} />
      <SMAA />
    </EffectComposer>
  )
}
