import { Line } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { Line2 } from 'three-stdlib'
import { sim } from '../sim/engine'
import { SERVICE_COLOR, STREAMS } from '../sim/streams'
import type { Service, StreamDef } from '../sim/types'
import { useApp } from '../state/store'
import { Builder, samplePath, type Axis, type V3 } from './builder'
import { thermalColor, thermalGlow } from './colors'
import { applyWeather, MAT } from './materials'
import { BEND } from './scenery'

const PAINT: Record<Service, { color: string; metalness: number; roughness: number }> = {
  feed: { color: '#e7e8e3', metalness: 0.2, roughness: 0.45 },
  sales: { color: '#e3e7e4', metalness: 0.2, roughness: 0.45 },
  cryo: { color: '#cdd3d8', metalness: 0.85, roughness: 0.3 },
  lng: { color: '#d6dbdf', metalness: 0.9, roughness: 0.26 },
  ngl: { color: '#ece8db', metalness: 0.2, roughness: 0.45 },
  amine: { color: '#a8c2ae', metalness: 0.2, roughness: 0.5 },
  cond: { color: '#d3c3a3', metalness: 0.2, roughness: 0.5 },
  hotoil: { color: '#c9ced3', metalness: 0.85, roughness: 0.3 },
  flare: { color: '#dcdcd6', metalness: 0.3, roughness: 0.45 },
}

const CLAY = new THREE.Color('#cfc9bd')
const NO_FLOW = new THREE.Color('#3a3f47')
const BLACK = new THREE.Color('#000000')
const WHITE = new THREE.Color('#ffffff')

function dominantAxis(a: V3, b: V3): Axis {
  const dx = Math.abs(b[0] - a[0])
  const dy = Math.abs(b[1] - a[1])
  const dz = Math.abs(b[2] - a[2])
  return dx >= dy && dx >= dz ? 'x' : dy >= dz ? 'y' : 'z'
}

interface Built {
  def: StreamDef
  tube: THREE.BufferGeometry
  fittings: THREE.BufferGeometry | null
  material: THREE.MeshStandardMaterial
  paint: THREE.Color
  service: THREE.Color
  glow: THREE.Color
  points: THREE.Vector3[]
}

function buildStream(def: StreamDef): Built {
  const b = new Builder()
  const pts = def.points
  b.pipe(pts, def.radius, 'white', { bend: BEND(def.radius), seg: 14 })
  const ends: [V3, V3, StreamDef['startCap']][] = [
    [pts[0], pts[1], def.startCap],
    [pts[pts.length - 1], pts[pts.length - 2], def.endCap],
  ]
  for (const [p, next, cap] of ends) {
    if (cap === 'none') continue
    if (cap === 'tee') b.sphere(def.radius * 1.12, 'white', p, [1, 1, 1], 14)
    else b.flange(p, dominantAxis(p, next), def.radius)
  }
  const group = b.build()
  const tube = (group.children.find((c) => c.name === 'white') as THREE.Mesh).geometry
  const fit = group.children.find((c) => c.name === 'steel') as THREE.Mesh | undefined
  const p = PAINT[def.service]
  const service = new THREE.Color(SERVICE_COLOR[def.service])
  const material = new THREE.MeshStandardMaterial({ color: p.color, metalness: p.metalness, roughness: p.roughness })
  applyWeather(material, 'paint')
  return {
    def,
    tube,
    fittings: fit ? fit.geometry : null,
    material,
    paint: new THREE.Color(p.color),
    service,
    glow: service.clone().lerp(WHITE, 0.35).multiplyScalar(2.4),
    points: samplePath(pts, BEND(def.radius)),
  }
}

const _target = new THREE.Color()
const _emissive = new THREE.Color()

export function Piping() {
  const streams = useMemo(() => STREAMS.map(buildStream), [])
  const groups = useRef<(THREE.Group | null)[]>([])
  const lines = useRef<(Line2 | null)[]>([])
  const fade = useRef(0)

  useFrame((_, dt) => {
    const { mode, exploded, selected } = useApp.getState()
    const a = 1 - Math.exp(-dt * 5)
    fade.current += ((mode === 'flow' ? 1 : 0) - fade.current) * a
    streams.forEach((s, i) => {
      const state = sim.streams[s.def.id]
      const flow = Math.min(1.2, state.flow)
      const mat = s.material
      if (mode === 'physical') {
        _target.copy(s.paint)
        _emissive.copy(BLACK)
      } else if (mode === 'health') {
        _target.copy(CLAY)
        _emissive.copy(BLACK)
      } else if (mode === 'flow') {
        if (flow < 0.03) {
          _target.copy(NO_FLOW)
          _emissive.copy(BLACK)
        } else {
          _target.copy(s.service).multiplyScalar(0.55)
          _emissive.copy(s.service).multiplyScalar(0.42)
        }
      } else {
        thermalColor(state.temp, _target)
        _emissive.copy(_target).multiplyScalar(thermalGlow(state.temp) * 0.9)
      }
      mat.color.lerp(_target, a)
      mat.emissive.lerp(_emissive, a)

      const g = groups.current[i]
      if (g) g.visible = !(exploded && s.def.explodeHide !== undefined && s.def.explodeHide === selected)

      const line = lines.current[i]
      if (line) {
        const lm = line.material
        line.visible = fade.current > 0.02 && (g ? g.visible : true)
        lm.opacity = fade.current * (flow < 0.03 ? 0.12 : 0.95)
        lm.linewidth = 2 + 3 * Math.min(1, flow)
        if (flow >= 0.03) lm.dashOffset -= dt * (5 + 20 * flow)
      }
    })
  })

  return (
    <>
      {streams.map((s, i) => (
        <group key={s.def.id} ref={(g) => void (groups.current[i] = g)}>
          <mesh geometry={s.tube} material={s.material} castShadow receiveShadow />
          {s.fittings && <mesh geometry={s.fittings} material={MAT.steel} castShadow receiveShadow />}
        </group>
      ))}
      {streams.map((s, i) => (
        <Line
          key={s.def.id}
          ref={(l) => void (lines.current[i] = l as unknown as Line2 | null)}
          points={s.points}
          color={s.glow}
          lineWidth={3}
          dashed
          dashSize={2.2}
          gapSize={3.0}
          transparent
          opacity={0}
          depthTest={false}
          depthWrite={false}
          toneMapped={false}
          renderOrder={20}
        />
      ))}
    </>
  )
}
