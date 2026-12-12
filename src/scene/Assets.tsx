import { Html } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { sim, fmt } from '../sim/engine'
import { ASSETS } from '../sim/plant'
import type { AssetDef, AssetId } from '../sim/types'
import { useApp, useTick } from '../state/store'
import { AssetLabel } from '../ui/AssetLabel'
import { healthColor, thermalColor, thermalGlow } from './colors'
import type { V3 } from './builder'
import { FAN_X, FAN_Y, SHAFT_Y, buildStaticAsset, compressorTrain, fanRotor, isCompressor, type CompressorPart } from './equipment'
import { MAT, isBody, makeThermalMaterial } from './materials'
import { assetRoots } from './registry'

/** Label elements and their world anchors, for the screen-space declutter pass. */
const labelEls = new Map<AssetId, HTMLDivElement>()
const labelAnchors = new Map<AssetId, THREE.Vector3>()

/**
 * Where each separated compressor part is pinned (train-local, before the
 * explode offset) and which way its label hangs. Lengths are staggered so
 * neighbouring labels sit in different rows.
 */
const MID = 4
const PART_PIN: Record<string, { at: V3; dir: 'up' | 'down'; len: number }> = {
  upper: { at: [MID, SHAFT_Y + 1.5, 0], dir: 'up', len: 26 },
  rotor: { at: [MID - 1.3, SHAFT_Y - 0.45, 0], dir: 'down', len: 106 },
  lower: { at: [MID + 1.3, SHAFT_Y - 0.9, 0], dir: 'down', len: 150 },
  sealDE: { at: [1.72, SHAFT_Y + 0.42, 0], dir: 'up', len: 58 },
  sealNDE: { at: [6.28, SHAFT_Y + 0.42, 0], dir: 'up', len: 58 },
  bearingDE: { at: [1.4, SHAFT_Y - 0.5, 0], dir: 'down', len: 34 },
  bearingNDE: { at: [6.6, SHAFT_Y - 0.5, 0], dir: 'down', len: 34 },
}

const FLOW_BASE = new THREE.Color('#687588')
const FLOW_IDLE = new THREE.Color('#2b3038')
const AMBER = new THREE.Color('#ffab1a')

/** The element labels are portalled into. Passing it explicitly keeps the label roots from remounting at start-up. */
function useLabelPortal() {
  const gl = useThree((s) => s.gl)
  return useMemo(() => ({ current: gl.domElement.parentNode as HTMLElement }), [gl])
}

function AssetNode({ def }: { def: AssetDef }) {
  const id = def.id
  const portal = useLabelPortal()
  const built = useMemo(() => {
    if (isCompressor(id)) {
      const { base, parts } = compressorTrain(id === 'K-901' ? 'turbine' : 'motor')
      const group = new THREE.Group()
      group.add(base)
      parts.forEach((p) => group.add(p.group))
      return { group, parts }
    }
    return { group: buildStaticAsset(id), parts: [] as CompressorPart[] }
  }, [id])

  const bounds = useMemo(() => {
    built.group.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(built.group)
    const size = box.getSize(new THREE.Vector3())
    const center = box.getCenter(new THREE.Vector3())
    return { size, center }
  }, [built])

  const overrides = useMemo(
    () => ({
      health: new THREE.MeshStandardMaterial({ color: '#58b368', roughness: 0.62, metalness: 0.04, side: THREE.DoubleSide, envMapIntensity: 0.6 }),
      flow: new THREE.MeshStandardMaterial({ color: FLOW_BASE, roughness: 0.42, metalness: 0.55, side: THREE.DoubleSide, envMapIntensity: 1.5 }),
      thermal: makeThermalMaterial(),
    }),
    [],
  )

  useEffect(() => {
    assetRoots.set(id, built.group)
    labelAnchors.set(id, new THREE.Vector3(def.position[0] + bounds.center.x, def.height + 2.2, def.position[2] + bounds.center.z))
    return () => {
      assetRoots.delete(id)
      labelAnchors.delete(id)
    }
  }, [id, built, bounds, def])

  // Equipment bodies switch to a per-asset material outside the physical view.
  const mode = useApp((s) => s.mode)
  useLayoutEffect(() => {
    built.group.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (!mesh.isMesh) return
      if (mesh.userData.base === undefined) mesh.userData.base = mesh.material
      if (mesh.userData.keep) return
      const base = mesh.userData.base as THREE.Material
      mesh.material = mode === 'physical' || !isBody(base) ? base : mode === 'health' ? overrides.health : mode === 'flow' ? overrides.flow : overrides.thermal.mat
    })
  }, [mode, built, overrides])

  useFrame(({ clock }, dt) => {
    const st = sim.assets[id]
    const m = useApp.getState().mode
    if (m === 'health') {
      healthColor(st.status, overrides.health.color, 1 - Math.exp(-dt * 6))
    } else if (m === 'thermal') {
      const u = overrides.thermal.uniforms
      thermalColor(st.thermal[0], u.uColA.value)
      thermalColor(st.thermal[1], u.uColB.value)
      u.uGlowA.value = thermalGlow(st.thermal[0])
      u.uGlowB.value = thermalGlow(st.thermal[1])
      u.uY0.value = 0.8
      u.uY1.value = Math.max(3, def.height * 0.94)
    } else if (m === 'flow') {
      const neck = useApp.getState().bottleneck === id
      overrides.flow.color.copy(st.running ? FLOW_BASE : FLOW_IDLE)
      if (neck) overrides.flow.emissive.copy(AMBER).multiplyScalar(0.3 + 0.2 * Math.sin(clock.elapsedTime * 3))
      else overrides.flow.emissive.setScalar(0)
    }
  })

  const hover = useApp((s) => s.hover)
  const select = useApp((s) => s.select)
  const explodedHere = useApp((s) => s.exploded && s.selected === id)

  return (
    <group position={def.position}>
      <primitive object={built.group} />
      <mesh
        position={bounds.center}
        userData={{ proxy: true }}
        onPointerOver={(e) => {
          e.stopPropagation()
          hover(id)
          document.body.style.cursor = 'pointer'
        }}
        onPointerOut={() => {
          if (useApp.getState().hovered === id) hover(null)
          document.body.style.cursor = 'auto'
        }}
        onClick={(e) => {
          e.stopPropagation()
          select(id)
        }}
      >
        <boxGeometry args={[bounds.size.x + 0.6, bounds.size.y + 0.4, bounds.size.z + 0.6]} />
        <meshBasicMaterial colorWrite={false} depthWrite={false} transparent opacity={0} />
      </mesh>
      <Html position={[bounds.center.x, def.height + 2.2, bounds.center.z]} center portal={portal} zIndexRange={[30, 0]} style={{ display: explodedHere ? 'none' : undefined }}>
        <div
          className="label-wrap"
          ref={(el) => {
            if (el) labelEls.set(id, el)
            else labelEls.delete(id)
          }}
        >
          <AssetLabel id={id} />
        </div>
      </Html>
      {id === 'E-201' && <Fans />}
      {built.parts.length > 0 && <CompressorInternals id={id} parts={built.parts} />}
    </group>
  )
}

/** The four air-cooler fans. A fan that has tripped in the simulation coasts to a stop. */
function Fans() {
  const rotors = useMemo(() => FAN_X.map(() => fanRotor()), [])
  const speed = useRef([7, 7, 7, 7])
  useFrame((_, dt) => {
    rotors.forEach((r, i) => {
      const target = sim.fans[i] ? (sim.fanBoost ? 10.5 : 7) : 0
      speed.current[i] += (target - speed.current[i]) * Math.min(1, dt * 0.7)
      r.rotation.y += speed.current[i] * dt
    })
  })
  return (
    <>
      {rotors.map((r, i) => (
        <primitive key={i} object={r} position={[FAN_X[i], FAN_Y, 0]} />
      ))}
    </>
  )
}

/** Casing internals of a compressor train: they separate in the exploded view. */
function CompressorInternals({ id, parts }: { id: AssetId; parts: CompressorPart[] }) {
  const active = useApp((s) => s.exploded && s.selected === id)
  const portal = useLabelPortal()
  const k = useRef(0)
  const hot = useMemo(() => {
    const m = MAT.dark.clone()
    m.userData.body = true
    return m
  }, [])

  useLayoutEffect(() => {
    // The drive-end bearing gets its own material so that it can glow as it overheats.
    const bearing = parts.find((p) => p.key === 'bearingDE')
    bearing?.group.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (mesh.isMesh && mesh.material === MAT.dark) {
        mesh.material = hot
        mesh.userData.base = hot
        mesh.userData.keep = true
      }
    })
  }, [parts, hot])

  useFrame(({ clock }, dt) => {
    k.current += ((active ? 1 : 0) - k.current) * (1 - Math.exp(-dt * 4.2))
    const e = k.current
    const running = sim.assets[id].running
    for (const p of parts) {
      p.group.position.set(p.home[0] + p.explode[0] * e, p.home[1] + p.explode[1] * e, p.home[2] + p.explode[2] * e)
      if (p.spin && e > 0.02 && running) p.group.rotation.x += dt * 2.6
    }
    const heat = THREE.MathUtils.clamp((sim.value(id, 'brgT') - 76) / 26, 0, 1)
    const pulse = 0.75 + 0.25 * Math.sin(clock.elapsedTime * 5)
    hot.emissive.setRGB(2.4 * heat * pulse, 0.32 * heat * pulse, 0.08 * heat * pulse)
  })

  if (!active) return null
  return (
    <>
      {parts.map((p) => {
        const pin = PART_PIN[p.key] ?? { at: p.anchor, dir: 'up' as const, len: 30 }
        return (
          <Html key={p.key} position={[pin.at[0] + p.explode[0], pin.at[1] + p.explode[1], pin.at[2] + p.explode[2]]} portal={portal} zIndexRange={[39, 31]}>
            <div className="part-pin" data-dir={pin.dir} style={{ '--len': `${pin.len}px` } as React.CSSProperties}>
              <span className="stem" />
              <PartLabel id={id} part={p} />
            </div>
          </Html>
        )
      })}
    </>
  )
}

function PartLabel({ id, part }: { id: AssetId; part: CompressorPart }) {
  useTick()
  const live = part.key === 'bearingDE'
  const temp = sim.value(id, 'brgT')
  const vib = sim.value(id, 'vib')
  const state = !live ? 'normal' : temp >= 105 || vib >= 7.1 ? 'critical' : temp >= 90 || vib >= 4.5 ? 'critical' : temp >= 78 || vib >= 3.2 ? 'warning' : 'normal'
  return (
    <div className="part-label" data-state={state}>
      <span className="pl-name">{part.label}</span>
      <span className="pl-note">{part.note}</span>
      {live && (
        <span className="pl-live">
          <span className="pl-dot" />
          {fmt(temp, 0)} °C · {fmt(vib, 1)} mm/s
        </span>
      )}
    </div>
  )
}

/**
 * Keeps the floating labels from stacking on top of each other: labels are
 * placed nearest-first, and one that would cover another is lifted on a stem.
 */
function LabelLayout() {
  const frame = useRef(0)
  const widths = useRef(new Map<AssetId, number>())
  const v = useMemo(() => new THREE.Vector3(), [])
  useFrame(({ camera, size }) => {
    const n = frame.current++
    if (n % 3) return
    if (n % 45 === 0) labelEls.forEach((el, id) => widths.current.set(id, el.offsetWidth))
    const { selected, hovered } = useApp.getState()
    const items: { el: HTMLDivElement; x: number; y: number; w: number; rank: number }[] = []
    labelAnchors.forEach((anchor, id) => {
      const el = labelEls.get(id)
      if (!el) return
      v.copy(anchor).project(camera)
      if (v.z > 1) return
      const rank = (id === selected ? 0 : id === hovered ? 1e4 : 2e4) + camera.position.distanceTo(anchor)
      items.push({ el, x: (v.x * 0.5 + 0.5) * size.width, y: (-v.y * 0.5 + 0.5) * size.height, w: widths.current.get(id) ?? 130, rank })
    })
    items.sort((a, b) => a.rank - b.rank)
    const placed: { x: number; y: number; w: number }[] = []
    for (const it of items) {
      let y = it.y
      for (let pass = 0; pass < 10; pass++) {
        const hit = placed.find((p) => Math.abs(p.x - it.x) < (p.w + it.w) / 2 + 6 && Math.abs(p.y - y) < 28)
        if (!hit) break
        y = hit.y - 28
      }
      placed.push({ x: it.x, y, w: it.w })
      const lift = Math.round(it.y - y)
      if (it.el.dataset.lift !== String(lift)) {
        it.el.dataset.lift = String(lift)
        it.el.style.setProperty('--lift', `${lift}px`)
      }
    }
  })
  return null
}

export function Assets() {
  return (
    <>
      {ASSETS.map((def) => (
        <AssetNode key={def.id} def={def} />
      ))}
      <LabelLayout />
    </>
  )
}
