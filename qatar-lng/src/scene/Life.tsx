import { useFrame, useThree } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { sim } from '../sim/engine'
import { ASSET_BY_ID } from '../sim/plant'
import type { AssetId } from '../sim/types'
import { ambience } from './Atmosphere'
import { Builder } from './builder'
import { FLARE_TIP_Y } from './equipment'
import { MASTS } from './scenery'

/**
 * Small moving things that make the site read as a working plant: obstruction
 * beacons on the tall structures, flare smoke and stack exhaust, and a pickup
 * on the service road. All of it belongs to the physical view.
 */

// ---------------------------------------------------------------- beacons

const top = (id: AssetId, dx = 0, dy = 0.4, dz = 0): [number, number, number] => {
  const a = ASSET_BY_ID[id]
  return [a.position[0] + dx, a.height + dy, a.position[2] + dz]
}

const BEACONS: [number, number, number][] = [
  top('C-301'),
  top('C-501'),
  top('H-301', 0, 0.35, 0),
  top('FL-001', 2.45, -10.6, 0),
  top('FL-001', -2.45, -10.6, 0),
  ...MASTS.map(([x, z]): [number, number, number] => [x, 26.85, z]),
]

function Beacons() {
  const mesh = useRef<THREE.InstancedMesh>(null)
  const material = useMemo(() => new THREE.MeshBasicMaterial({ color: '#400808', toneMapped: false, fog: false }), [])

  useLayoutEffect(() => {
    const m = new THREE.Matrix4()
    BEACONS.forEach((p, i) => mesh.current!.setMatrixAt(i, m.makeTranslation(p[0], p[1], p[2])))
    mesh.current!.instanceMatrix.needsUpdate = true
    mesh.current!.computeBoundingSphere()
  }, [])

  useFrame(({ clock }) => {
    if (!mesh.current) return
    mesh.current.visible = ambience.physical > 0.5
    // A slow flash, brighter after dark.
    const pulse = Math.pow(Math.max(0, Math.sin(clock.elapsedTime * 2.2)), 5)
    const level = (0.45 + 0.55 * ambience.floods) * pulse
    material.color.setRGB(0.22 + 9 * level, 0.03 + 0.5 * level, 0.03 + 0.32 * level)
  })

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, BEACONS.length]} material={material}>
      <sphereGeometry args={[0.3, 10, 8]} />
    </instancedMesh>
  )
}

// ----------------------------------------------------------------- plumes

const PLUME_VERTEX = /* glsl */ `
  attribute float aSeed;
  uniform float uTime;
  uniform float uRate;
  uniform vec3 uWind;
  uniform float uRise;
  uniform float uSpread;
  uniform float uSize;
  uniform float uPixels;
  varying float vAge;
  void main() {
    float age = fract(uTime * uRate + aSeed);
    vAge = age;
    float r1 = fract(aSeed * 91.7);
    float r2 = fract(aSeed * 37.3);
    float r3 = fract(aSeed * 61.1);
    vec3 off = uWind * age * (0.75 + 0.5 * r1);
    off.y += uRise * (0.45 * age + 0.55 * sqrt(age));
    off += (vec3(r1, r3, r2) - 0.5) * vec3(2.0, 1.0, 2.0) * uSpread * age;
    off.x += sin(uTime * 0.7 + aSeed * 40.0) * uSpread * 0.3 * age;
    off.z += cos(uTime * 0.5 + aSeed * 23.0) * uSpread * 0.3 * age;
    vec4 mv = modelViewMatrix * vec4(position + off, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = uSize * (0.3 + 1.5 * age) * (0.8 + 0.4 * r2) * uPixels / -mv.z;
  }
`

const PLUME_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uHot;
  uniform float uAlpha;
  varying float vAge;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    float soft = smoothstep(1.0, 0.15, r);
    float a = soft * uAlpha * smoothstep(0.0, 0.05, vAge) * (1.0 - smoothstep(0.25, 1.0, vAge));
    vec3 col = mix(uHot, uColor, smoothstep(0.0, 0.1, vAge));
    gl_FragColor = vec4(col, a);
  }
`

interface PlumeSpec {
  count: number
  /** Lifetimes per second: 0.1 means a puff lives ten seconds. */
  rate: number
  /** Drift and climb over one lifetime, in metres. */
  wind: [number, number, number]
  rise: number
  spread: number
  size: number
  color: string
  /** Colour of a puff as it leaves the source, where a flame lights it. */
  hot?: string
}

/** A drifting column of soft puffs. `drive` returns where it starts and how dense it is this frame. */
function Plume({ spec, drive }: { spec: PlumeSpec; drive: (origin: THREE.Vector3) => number }) {
  const points = useRef<THREE.Points>(null)
  const viewportHeight = useThree((s) => s.size.height)
  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(spec.count * 3), 3))
    g.setAttribute('aSeed', new THREE.BufferAttribute(Float32Array.from({ length: spec.count }, (_, i) => (i + 0.5) / spec.count + Math.sin(i * 12.9898) * 0.003), 1))
    return g
  }, [spec])
  const base = useMemo(() => new THREE.Color(spec.color), [spec])
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: PLUME_VERTEX,
        fragmentShader: PLUME_FRAGMENT,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        fog: false,
        uniforms: {
          uTime: { value: 0 },
          uRate: { value: spec.rate },
          uWind: { value: new THREE.Vector3(...spec.wind) },
          uRise: { value: spec.rise },
          uSpread: { value: spec.spread },
          uSize: { value: spec.size },
          uPixels: { value: 1000 },
          uColor: { value: new THREE.Color(spec.color) },
          uHot: { value: new THREE.Color(spec.hot ?? spec.color) },
          uAlpha: { value: 0 },
        },
      }),
    [spec],
  )

  useFrame(({ clock, camera, viewport }) => {
    const p = points.current
    if (!p) return
    const amount = ambience.physical > 0.5 ? drive(p.position) : 0
    const u = material.uniforms
    u.uAlpha.value += (amount - u.uAlpha.value) * 0.05
    p.visible = u.uAlpha.value > 0.004
    if (!p.visible) return
    u.uTime.value = clock.elapsedTime
    u.uPixels.value = (viewportHeight * viewport.dpr) / (2 * Math.tan(THREE.MathUtils.degToRad((camera as THREE.PerspectiveCamera).fov) / 2))
    // Smoke is unlit, so it is dimmed by hand after dark.
    u.uColor.value.copy(base).multiplyScalar(1 - 0.8 * ambience.floods)
  })

  return <points ref={points} geometry={geometry} material={material} frustumCulled={false} renderOrder={6} />
}

const FLARE_SMOKE: PlumeSpec = { count: 150, rate: 0.07, wind: [165, 0, 28], rise: 70, spread: 24, size: 26, color: '#3b342e', hot: '#ff8a2a' }
const STACK_HAZE: PlumeSpec = { count: 26, rate: 0.17, wind: [7, 0, 1.4], rise: 9, spread: 2.2, size: 3.6, color: '#e9e6e0' }
const EXHAUST_HAZE: PlumeSpec = { count: 20, rate: 0.22, wind: [5, 0, 1], rise: 6, spread: 1.5, size: 2.6, color: '#e4e1db' }

function Plumes() {
  const flare = ASSET_BY_ID['FL-001'].position
  const heater = ASSET_BY_ID['H-301'].position
  const turbine = ASSET_BY_ID['K-901'].position
  return (
    <>
      <Plume
        spec={FLARE_SMOKE}
        drive={(origin) => {
          // A clean pilot does not smoke; a flare taking the whole plant's gas does.
          const k = Math.sqrt(Math.min(1, Math.max(0, sim.flare) / 170))
          const h = 2.4 + 27 * k
          origin.set(flare[0] + 0.3 * h, FLARE_TIP_Y + 0.82 * h, flare[2])
          return 0.2 * THREE.MathUtils.clamp((sim.flare - 18) / 90, 0, 1)
        }}
      />
      <Plume
        spec={STACK_HAZE}
        drive={(origin) => {
          origin.set(heater[0], 30.2, heater[2])
          return sim.assets['H-301'].running ? 0.085 : 0
        }}
      />
      <Plume
        spec={EXHAUST_HAZE}
        drive={(origin) => {
          origin.set(turbine[0] - 2.3, 9.8, turbine[2])
          return sim.assets['K-901'].running ? 0.075 : 0
        }}
      />
    </>
  )
}

// ---------------------------------------------------------------- vehicle

/** Right-hand lane of the service road loop, as a closed path with rounded corners. */
function patrolPath() {
  const corners: [number, number][] = [
    [-83.7, -46.3],
    [-83.7, 84.3],
    [-130.3, 84.3],
    [-130.3, -46.3],
  ]
  const radius = 3.6
  const pts: THREE.Vector2[] = []
  const n = corners.length
  for (let i = 0; i < n; i++) {
    const prev = new THREE.Vector2(...corners[(i + n - 1) % n])
    const here = new THREE.Vector2(...corners[i])
    const next = new THREE.Vector2(...corners[(i + 1) % n])
    const a = here.clone().add(prev.clone().sub(here).setLength(radius))
    const b = here.clone().add(next.clone().sub(here).setLength(radius))
    for (let k = 0; k <= 8; k++) {
      const t = k / 8
      // Quadratic curve through the corner
      pts.push(new THREE.Vector2((1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * here.x + t * t * b.x, (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * here.y + t * t * b.y))
    }
  }
  const lengths = [0]
  for (let i = 0; i < pts.length; i++) lengths.push(lengths[i] + pts[i].distanceTo(pts[(i + 1) % pts.length]))
  return { pts, lengths, total: lengths[lengths.length - 1] }
}

function buildPickup(): THREE.Group {
  const b = new Builder()
  b.box(5.0, 0.75, 1.9, 'sWhite', [0, 0.85, 0])
  b.box(2.1, 0.75, 1.8, 'sWhite', [0.5, 1.55, 0])
  b.box(2.0, 0.5, 1.82, 'glass', [0.5, 1.55, 0])
  for (const wx of [-1.6, 1.6]) for (const wz of [-0.95, 0.95]) b.cyl(0.4, 0.3, 'rubber', [wx, 0.4, wz], { axis: 'z', seg: 12 })
  for (const z of [-0.65, 0.65]) {
    b.box(0.06, 0.2, 0.36, 'lamp', [2.51, 0.95, z])
    b.box(0.06, 0.16, 0.3, 'sRed', [-2.51, 1.0, z])
  }
  b.box(0.5, 0.14, 0.24, 'yellow', [0.5, 2.0, 0])
  return b.build()
}

function headlightTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 64
  const ctx = canvas.getContext('2d')!
  const g = ctx.createRadialGradient(0, 32, 2, 0, 32, 126)
  g.addColorStop(0, 'rgba(255,236,200,1)')
  g.addColorStop(0.35, 'rgba(255,226,180,0.45)')
  g.addColorStop(1, 'rgba(255,220,170,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 64)
  // Fade the sides so the pool is a cone, not a rectangle.
  const side = ctx.createLinearGradient(0, 0, 0, 64)
  side.addColorStop(0, 'rgba(0,0,0,1)')
  side.addColorStop(0.3, 'rgba(0,0,0,0)')
  side.addColorStop(0.7, 'rgba(0,0,0,0)')
  side.addColorStop(1, 'rgba(0,0,0,1)')
  ctx.globalCompositeOperation = 'destination-out'
  ctx.fillStyle = side
  ctx.fillRect(0, 0, 128, 64)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function Patrol() {
  const group = useRef<THREE.Group>(null)
  const path = useMemo(patrolPath, [])
  const truck = useMemo(buildPickup, [])
  const beam = useMemo(() => new THREE.MeshBasicMaterial({ map: headlightTexture(), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false }), [])
  const travelled = useRef(40)

  useFrame((_, dt) => {
    const g = group.current
    if (!g) return
    travelled.current = (travelled.current + Math.min(dt, 0.1) * 6.5) % path.total
    const d = travelled.current
    let i = 0
    while (i < path.pts.length - 1 && path.lengths[i + 1] < d) i++
    const a = path.pts[i]
    const b = path.pts[(i + 1) % path.pts.length]
    const t = (d - path.lengths[i]) / Math.max(1e-6, path.lengths[i + 1] - path.lengths[i])
    g.position.set(a.x + (b.x - a.x) * t, 0, a.y + (b.y - a.y) * t)
    // Ease the heading so the truck turns through corners instead of snapping.
    const want = Math.atan2(-(b.y - a.y), b.x - a.x)
    let diff = want - g.rotation.y
    diff = Math.atan2(Math.sin(diff), Math.cos(diff))
    g.rotation.y += diff * Math.min(1, dt * 5)
    beam.opacity = 0.75 * ambience.floods
    beam.visible = beam.opacity > 0.01
  })

  return (
    <group ref={group}>
      <primitive object={truck} />
      <mesh material={beam} position={[8.6, 0.09, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={4}>
        <planeGeometry args={[12, 6.5]} />
      </mesh>
    </group>
  )
}

export function Life() {
  return (
    <>
      <Beacons />
      <Plumes />
      <Patrol />
    </>
  )
}
