import { Bloom, BrightnessContrast, DepthOfField, EffectComposer, HueSaturation, N8AO, Outline, SMAA, ToneMapping, Vignette, wrapEffect } from '@react-three/postprocessing'
import { useFrame, useThree } from '@react-three/fiber'
import { BlendFunction, Effect, EffectAttribute, KernelSize, ToneMappingMode, type DepthOfFieldEffect } from 'postprocessing'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { ASSET_IDS } from '../sim/plant'
import type { AssetId } from '../sim/types'
import { isDarkScene, useApp } from '../state/store'
import { assetRoots, meshesFor } from './registry'

// Development only: `?tm=aces` tries another tone curve.
const TM = import.meta.env.DEV ? new URLSearchParams(window.location.search).get('tm') : null
const TONE = TM === 'aces' ? ToneMappingMode.ACES_FILMIC : TM === 'agx' ? ToneMappingMode.AGX : TM === 'neutral' ? ToneMappingMode.NEUTRAL : null

const _box = new THREE.Box3()
const _sphere = new THREE.Sphere()
const _eye = new THREE.Vector3()

const FINISH = /* glsl */ `
  uniform float sharpness;
  uniform float grain;
  uniform float tone;
  void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
    vec3 c = inputColor.rgb;
    vec3 around = texture2D(inputBuffer, uv + vec2(texelSize.x, 0.0)).rgb + texture2D(inputBuffer, uv - vec2(texelSize.x, 0.0)).rgb
      + texture2D(inputBuffer, uv + vec2(0.0, texelSize.y)).rgb + texture2D(inputBuffer, uv - vec2(0.0, texelSize.y)).rgb;
    // The clamp keeps hard silhouettes from growing halos; only fine texture is lifted.
    c += clamp(c - around * 0.25, -0.07, 0.07) * sharpness;
    float l = clamp(dot(c, vec3(0.299, 0.587, 0.114)), 0.0, 1.0);
    // Film stock leans warm in the lights and cool in the shadows.
    c *= mix(vec3(1.0), mix(vec3(0.985, 0.995, 1.02), vec3(1.025, 1.0, 0.965), smoothstep(0.08, 0.8, l)), tone);
    float n = fract(sin(dot(floor(uv * resolution) + fract(time) * 173.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
    c += n * grain * sqrt(l) * (1.0 - 0.5 * l);
    outputColor = vec4(max(c, 0.0), inputColor.a);
  }
`

/** The last touch a camera gives a picture: fine detail lifted a little, and a trace of grain so that flat areas are not perfectly clean. */
class FinishEffect extends Effect {
  constructor({ sharpness = 0.6, grain = 0.03, tone = 0 }: { sharpness?: number; grain?: number; tone?: number } = {}) {
    super('FinishEffect', FINISH, {
      attributes: EffectAttribute.CONVOLUTION,
      uniforms: new Map([
        ['sharpness', new THREE.Uniform(sharpness)],
        ['grain', new THREE.Uniform(grain)],
        ['tone', new THREE.Uniform(tone)],
      ]),
    })
  }
}

const Finish = wrapEffect(FinishEffect)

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
    // A big subject blurred like a small one reads as a scale model, so the blur eases off with size.
    fx.bokehScale = 3.4 * k * THREE.MathUtils.clamp(15 / radius, 0.22, 1)
  })

  return <DepthOfField ref={effect} focusDistance={100} focusRange={60} bokehScale={0} resolutionScale={0.5} />
}

/**
 * Ambient occlusion, lens blur on close-ups, selection and alarm outlines,
 * bloom on hot and glowing things, tone mapping, a light grade, and a final
 * sharpen-and-grain pass.
 */
export function Effects({ lite = false }: { lite?: boolean }) {
  const selected = useApp((s) => s.selected)
  const hovered = useApp((s) => s.hovered)
  const statuses = useApp((s) => s.statuses)
  const dark = useApp(isDarkScene)
  // The grade and vignette are for the photographic view; diagrams keep their full tonal range.
  const physical = useApp((s) => s.mode === 'physical')

  // Thin steel (handrails, fence wire, small-bore pipe) needs real multisampling; a sharp screen already has the pixels.
  const samples = useThree((s) => Math.min(s.gl.capabilities.maxSamples, s.viewport.dpr > 1.6 ? 2 : 4))

  // Asset meshes register themselves after their first render.
  const [ready, setReady] = useState(false)
  useEffect(() => setReady(true), [])

  // A unit that has been opened up is drawn without an outline: it would trace every part inside it.
  const open = useApp((s) => (s.exploded ? s.selected : null))
  const focus = useMemo(() => (ready ? meshesFor([selected, hovered].filter((id) => id !== open)) : []), [ready, selected, hovered, open])

  // The alarm outlines show through whatever stands in front, so they go too while a unit is open.
  const degradedKey = open ? '' : ASSET_IDS.filter((id) => statuses[id] === 'degraded').join('|')
  const criticalKey = open ? '' : ASSET_IDS.filter((id) => statuses[id] === 'critical').join('|')
  const degraded = useMemo(() => (ready && degradedKey ? meshesFor(degradedKey.split('|') as AssetId[]) : []), [ready, degradedKey])
  const critical = useMemo(() => (ready && criticalKey ? meshesFor(criticalKey.split('|') as AssetId[]) : []), [ready, criticalKey])

  return (
    <EffectComposer autoClear={false} multisampling={lite ? 0 : samples}>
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
      {/* The photographic view gets a film curve: highlights roll off creamy, shadows hold. Diagrams keep a neutral curve, so their colours match the legend. */}
      <ToneMapping mode={TONE ?? (physical ? ToneMappingMode.ACES_FILMIC : ToneMappingMode.NEUTRAL)} />
      <HueSaturation saturation={physical ? 0.07 : 0} />
      <BrightnessContrast contrast={physical ? 0.06 : 0} />
      <Vignette offset={0.32} darkness={physical ? (dark ? 0.6 : 0.42) : 0.28} />
      <SMAA />
      {!lite && <Finish sharpness={physical ? 0.7 : 0.35} grain={physical ? 0.035 : 0} tone={physical ? 1 : 0} />}
    </EffectComposer>
  )
}
