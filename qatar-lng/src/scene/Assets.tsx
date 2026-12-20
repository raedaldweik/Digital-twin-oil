import { Html } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { sim } from '../sim/engine'
import { ASSETS } from '../sim/plant'
import type { AssetDef, AssetId } from '../sim/types'
import { useApp, useTick } from '../state/store'
import { AssetLabel } from '../ui/AssetLabel'
import { healthColor, thermalColor, thermalGlow } from './colors'
import { shipPose, shipWake } from './carrier'
import { buildAsset } from './equipment'
import { isBody, makeThermalMaterial } from './materials'
import type { Part } from './parts'
import { assetParts, assetRoots } from './registry'

/** Label elements and their world anchors, for the screen-space declutter pass. */
const labelEls = new Map<AssetId, HTMLDivElement>()
const labelAnchors = new Map<AssetId, THREE.Vector3>()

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
  const built = useMemo(() => buildAsset(id), [id])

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
    assetParts.set(
      id,
      built.parts.filter((p) => p.pin),
    )
    labelAnchors.set(id, new THREE.Vector3(def.position[0] + bounds.center.x, def.height + 2.2, def.position[2] + bounds.center.z))
    return () => {
      assetRoots.delete(id)
      assetParts.delete(id)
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

  // The carrier is the one asset that travels: she comes up the channel, lies alongside, settles as she loads and sails.
  const outer = useRef<THREE.Group>(null)
  const sail = useRef<number | null>(null)

  useFrame(({ clock }, dt) => {
    if (id === 'LNGC' && outer.current) {
      const pose = shipPose()
      // The simulation moves her in steps; the picture follows smoothly, and jumps only while she is out of sight.
      if (sail.current === null || !pose.visible || Math.abs(pose.x - sail.current) > 700) sail.current = pose.x
      else sail.current += (pose.x - sail.current) * (1 - Math.exp(-dt * 1.6))
      const g = outer.current
      const before = g.position.x
      g.position.set(def.position[0] + sail.current, g.position.y + (pose.y - g.position.y) * (1 - Math.exp(-dt * 1.2)), def.position[2])
      g.visible = pose.visible
      // Her wake follows her speed through the water, and dies away once she is alongside.
      const speed = dt > 0 ? Math.abs(g.position.x - before) / dt : 0
      const going = pose.visible && speed < 200 ? Math.min(1, speed / 9) : 0
      shipWake.k += (going - shipWake.k) * (1 - Math.exp(-dt * 0.8))
      shipWake.x = g.position.x - 142
      shipWake.z = def.position[2]
      const anchor = labelAnchors.get(id)
      if (anchor) anchor.x = g.position.x + bounds.center.x
      const el = labelEls.get(id)
      const show = pose.visible && Math.abs(sail.current) < 420 ? '' : 'hidden'
      if (el && el.style.visibility !== show) el.style.visibility = show
    }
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
  // While any unit is opened up, the floating tags of the others step aside: the picture belongs to the parts.
  const explodedHere = useApp((s) => s.exploded && s.selected !== null)

  return (
    <group ref={outer} position={def.position}>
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
      {built.parts.length > 0 && <Internals id={id} parts={built.parts} />}
    </group>
  )
}

/** The parts of an asset that move, fade or appear when it is opened up, and their labels. */
function Internals({ id, parts }: { id: AssetId; parts: Part[] }) {
  const active = useApp((s) => s.exploded && s.selected === id)
  const portal = useLabelPortal()
  const k = useRef(0)

  useFrame(({ clock }, dt) => {
    const { exploded, selected, mode } = useApp.getState()
    const want = exploded && selected === id ? 1 : 0
    k.current += (want - k.current) * (1 - Math.exp(-dt * 4.2))
    if (Math.abs(want - k.current) < 0.002) k.current = want
    const e = k.current
    for (const p of parts) {
      p.group.position.set(p.home[0] + p.explode[0] * e, p.home[1] + p.explode[1] * e, p.home[2] + p.explode[2] * e)
      if (p.face !== undefined) p.group.rotation.y = p.face * THREE.MathUtils.smootherstep(e, 0.25, 1)
      if (p.spin) {
        const rate = p.spin.rate(e, dt)
        if (rate) p.group.rotation[p.spin.axis] += rate * dt
      }
      if (p.fade !== undefined) {
        const opacity = 1 - (1 - p.fade) * THREE.MathUtils.smoothstep(e, 0, 1)
        for (const m of p.fadeMats) {
          m.opacity = opacity
          m.transparent = opacity < 0.999
          m.depthWrite = opacity > 0.5
        }
        // Outside the physical view the part wears a shared material, which cannot fade: it steps out instead.
        p.group.visible = mode === 'physical' ? opacity > 0.012 : e < 0.5 || p.fade > 0.5
      } else if (p.inner) p.group.visible = e > 0.004
      p.tick?.(e, dt, clock.elapsedTime)
    }
  })

  if (!active) return null
  const pinned = parts.filter((p) => p.pin)
  return (
    <>
      {pinned.map((p, i) => (
        <Html key={p.key} position={[p.pin!.at[0] + p.explode[0], p.pin!.at[1] + p.explode[1], p.pin!.at[2] + p.explode[2]]} portal={portal} zIndexRange={[39, 31]}>
          <PartPin part={p} n={i + 1} />
        </Html>
      ))}
    </>
  )
}

/** A wide screen shows the label on a stem. A narrow one shows a numbered marker, and the inspector lists the parts. */
function PartPin({ part, n }: { part: Part; n: number }) {
  useTick()
  const pin = part.pin!
  const live = part.live?.() ?? null
  const state = live?.state ?? 'normal'
  return (
    <div className="part-pin" data-dir={pin.dir} data-state={state} style={{ '--len': `${pin.len}px` } as React.CSSProperties}>
      <span className="stem" />
      <span className="pl-num">{n}</span>
      <div className="part-label" data-state={state}>
        <span className="pl-name">{part.label}</span>
        {part.note && <span className="pl-note">{part.note}</span>}
        {live && (
          <span className="pl-live">
            <span className="pl-dot" />
            {live.text}
          </span>
        )}
      </div>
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
