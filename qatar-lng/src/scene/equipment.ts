import * as THREE from 'three'
import { fmt, sim } from '../sim/engine'
import type { AssetId } from '../sim/types'
import { Builder, type V3 } from './builder'
import { dressColumn } from './dressing'
import { MAT, cloneMaterial, ownUniforms, type MatKey } from './materials'
import { PartKit, cutShell, ownMesh, type Part, type PartPin } from './parts'
import { carrier } from './carrier'
import { jettyHead } from './jetty'
import { condensers, mche } from './liquefaction'
import { lngTanks } from './lngTank'

/**
 * Procedural equipment models. Every function fills a Builder in the asset's
 * local frame: origin on the ground at the asset position, x east, z south.
 * Nozzle positions line up with the stream routes in sim/streams.ts.
 */

const TAU = Math.PI * 2

// ------------------------------------------------------------- slug catcher

function slugCatcher(b: Builder) {
  const fingers = [-6, -3.6, -1.2, 1.2, 3.6, 6]
  for (const x of [-15, -9, -3, 3, 9, 15]) b.box(0.7, 0.7, 14.6, 'concrete', [x, 0.35, 0])
  for (const z of fingers) {
    b.vessel(0.6, 35, 'white', [0, 1.3, z], { axis: 'x', seg: 18 })
    b.pipe([[-19.6, 3.0, z], [-17.2, 3.0, z], [-17.2, 1.8, z]], 0.26, 'white')
    b.cyl(0.26, 2.8, 'white', [-12, 3.25, z], { seg: 10 })
    b.rod([17.7, 0.95, z], [19.2, 0.7, z], 0.18, 'white', 8)
    b.torus(0.61, 0.035, 'steel', [-6, 1.3, z], { axis: 'x', seg: 18, tubeSeg: 4 })
    b.torus(0.61, 0.035, 'steel', [6, 1.3, z], { axis: 'x', seg: 18, tubeSeg: 4 })
  }
  // Inlet header and tee
  b.cyl(0.55, 13.4, 'white', [-19.6, 3.0, 0], { axis: 'z' })
  b.sphere(0.55, 'white', [-19.6, 3.0, -6.7], [1, 1, 0.5], 14)
  b.sphere(0.55, 'white', [-19.6, 3.0, 6.7], [1, 1, 0.5], 14)
  b.cyl(0.55, 0.9, 'white', [-20.0, 3.0, 0], { axis: 'x' })
  for (const z of [-4.8, 0, 4.8]) b.box(0.3, 2.5, 0.3, 'steel', [-19.6, 1.25, z])
  // Gas outlet header
  b.cyl(0.5, 14.1, 'white', [-12, 4.6, -0.45], { axis: 'z' })
  b.sphere(0.5, 'white', [-12, 4.6, 6.6], [1, 1, 0.5], 14)
  for (const z of [-2.4, 2.4]) b.box(0.22, 4.1, 0.22, 'steel', [-12.75, 2.05, z])
  for (const z of [-2.4, 2.4]) b.box(1.0, 0.16, 0.22, 'steel', [-12.35, 4.05, z])
  // Liquid header
  b.cyl(0.3, 13, 'white', [19.2, 0.7, 0], { axis: 'z' })
  b.pipe([[19.2, 0.7, 6.5], [19.2, 0.7, 8.2], [21.5, 0.7, 8.2]], 0.3, 'white')
  b.valve([20.6, 0.7, 8.2], 'x', 0.3)
  // Crossover walkway
  b.platform(1.2, 15.4, [-4, 2.5, 0], { e: true, w: true })
  for (const z of [-7.4, 7.4]) for (const x of [-4.5, -3.5]) b.box(0.12, 2.4, 0.12, 'steel', [x, 1.2, z])
  b.at([-4, 0, 11.0], Math.PI / 2, () => b.flight(3.3, 2.5, 1.0))
  b.at([-4, 0, -11.0], -Math.PI / 2, () => b.flight(3.3, 2.5, 1.0))
}

// ---------------------------------------------------------------- separator

/** Everything below height `top` (measured from the axis) of a round vessel lying along X, between x0 and x1. */
function segmentPrism(r: number, top: number, x0: number, x1: number): THREE.BufferGeometry {
  const t = Math.max(-r + 0.02, Math.min(r - 0.02, top))
  const half = Math.sqrt(r * r - t * t)
  const alpha = Math.atan2(t, half)
  const shape = new THREE.Shape()
  shape.moveTo(-half, t)
  shape.lineTo(half, t)
  shape.absarc(0, 0, r, alpha, -Math.PI - alpha, true)
  const g = new THREE.ExtrudeGeometry(shape, { depth: x1 - x0, bevelEnabled: false, curveSegments: 28 })
  g.rotateY(Math.PI / 2)
  g.translate(x0, 0, 0)
  return g
}

/**
 * Three-phase inlet separator. The cut-away takes the south face off the
 * shell: inlet vane, calming baffle, coalescer pack, weir, mist eliminator,
 * and the liquid itself at the level the simulation reports.
 */
function separator(b: Builder, kit: PartKit) {
  const Y = 3.6
  const ri = 1.84
  for (const x of [-3.6, 3.6]) {
    b.box(1.0, 1.7, 3.4, 'concrete', [x, 0.85, 0])
    b.box(0.5, 0.55, 3.0, 'steel', [x, 1.95, 0])
  }
  // The door runs from below the centre line round to short of the relief valves. Angles are about the X axis, from +Z toward +Y.
  const door = new Builder()
  const inner = new Builder()
  const t0 = -0.7
  const t1 = 1.08
  cutShell({ base: b, door, inner, profile: vesselProfile(1.9, 11), band: [-5.2, 5.2], sector: [t0 + Math.PI / 2, t1 + Math.PI / 2], mat: 'white', pos: [0, Y, 0], axis: 'x', seg: 32, wall: 0.06 })
  for (const x of [-5.4, 5.4]) b.torus(1.91, 0.04, 'steel', [x, Y, 0], { axis: 'x', seg: 32, tubeSeg: 4 })
  // Liquid boot and outlet
  b.cyl(0.55, 1.3, 'white', [3, 1.3, 0])
  b.sphere(0.55, 'white', [3, 0.66, 0], [1, 0.5, 1], 14)
  b.cyl(0.26, 0.35, 'white', [3, 1.4, 0.55], { axis: 'z', seg: 10 })
  // Top nozzles under the stream flanges
  b.cyl(0.52, 0.5, 'white', [-4.5, 5.3, 0], { seg: 14 })
  b.cyl(0.52, 0.5, 'white', [4, 5.3, 0], { seg: 14 })
  // Manway
  b.cyl(0.45, 0.4, 'white', [-6.6, Y, 0], { axis: 'x', seg: 14 })
  b.cyl(0.62, 0.1, 'steel', [-6.85, Y, 0], { axis: 'x', seg: 16 })
  // Relief valves
  for (const x of [-1.4, 0.2]) {
    b.cyl(0.14, 0.9, 'white', [x, 5.9, 0.6], { seg: 8 })
    b.box(0.34, 0.5, 0.34, 'red', [x, 6.55, 0.6])
    b.pipe([[x, 6.6, 0.75], [x, 6.6, 1.7], [x, 7.7, 1.7]], 0.1, 'white')
  }
  // Operating platform along the north side
  b.platform(7, 1.5, [0, 5.6, -1.9], { n: true, e: true, w: true })
  for (const x of [-3, 0, 3]) b.beam([x, 4.6, -1.5], [x, 5.4, -2.5], 0.08, 0.08, 'steel')
  b.ladder(2.4, -2.8, 0, 5.6, Math.PI)
  // Level bridle with transmitters
  b.cyl(0.07, 3.2, 'steel', [6.25, Y, 1.0], { seg: 6 })
  b.box(0.22, 0.3, 0.22, 'blue', [6.25, 4.6, 1.2])
  b.box(0.22, 0.3, 0.22, 'blue', [6.25, 2.7, 1.2])
  b.box(0.12, 1.4, 0.12, 'steel', [-2, 0.7, 2.4])
  b.box(0.6, 0.8, 0.25, 'white', [-2, 1.6, 2.4])

  kit.add({ key: 'shell', fade: 0 }, door)

  /** Half-width of the vessel at a height. */
  const half = (y: number, r = ri) => Math.sqrt(Math.max(0, r * r - (y - Y) * (y - Y)))
  // Inlet vane: the feed turns down a short pipe into a box of angled vanes that spread it without shattering the liquid
  inner.cyl(0.42, 0.75, 'liner', [-4.5, 5.0, 0], { seg: 20 })
  inner.box(1.3, 0.04, 1.7, 'steel', [-4.5, 4.62, 0])
  inner.box(1.3, 0.04, 1.7, 'steel', [-4.5, 3.9, 0])
  for (let i = 0; i < 7; i++)
    for (const s of [-1, 1]) inner.box(0.5, 0.68, 0.025, 'silver', [-4.5 + s * 0.36, 4.26, -0.72 + i * 0.24], s * 0.6)
  inner.box(0.04, 0.68, 1.7, 'steel', [-4.5, 4.26, 0])
  for (const s of [-1, 1]) inner.box(0.06, 0.5, 0.06, 'steel', [-4.5, 4.9, s * 0.7])
  // Calming baffle: a perforated plate across the whole vessel
  const plate = new THREE.CylinderGeometry(ri, ri, 0.03, 44)
  plate.rotateZ(-Math.PI / 2)
  plate.translate(-3.2, Y, 0)
  inner.add(plate, 'grating')
  inner.torus(ri - 0.03, 0.035, 'steel', [-3.2, Y, 0], { axis: 'x', seg: 40, tubeSeg: 5 })
  // Coalescer pack: inclined plates stacked in a frame through the liquid zone
  for (let y = 1.98; y < 4.0; y += 0.095) inner.box(2.0, 0.014, 2 * half(y) - 0.12, 'silver', [-0.6, y, 0])
  for (const x of [-1.62, 0.42]) {
    for (const s of [-1, 1]) inner.box(0.06, 2.1, 0.06, 'steel', [x, 2.98, s * 1.2])
    inner.box(0.06, 0.06, 2 * half(4.04) - 0.1, 'steel', [x, 4.04, 0])
    inner.box(0.06, 0.06, 2 * half(1.94) - 0.1, 'steel', [x, 1.94, 0])
  }
  // Weir: condensate spills over it into the outlet compartment
  const weir = segmentPrism(ri, 3.25 - Y, 2.28, 2.32)
  weir.translate(0, Y, 0)
  inner.add(weir, 'steel')
  inner.box(0.05, 0.05, 2 * half(3.25) - 0.02, 'steel', [2.3, 3.27, 0])
  // Vortex breaker over the boot
  inner.box(0.7, 0.32, 0.025, 'steel', [3, 1.96, 0])
  inner.box(0.025, 0.32, 0.7, 'steel', [3, 1.96, 0])
  // Mist eliminator: a mesh pad in a frame under the gas outlet
  inner.box(1.7, 0.3, 2.2, 'packing', [4, 4.72, 0])
  for (const s of [-1, 1]) {
    inner.box(1.8, 0.36, 0.05, 'steel', [4, 4.72, s * 1.12])
    inner.box(0.05, 0.36, 2.3, 'steel', [4 + s * 0.87, 4.72, 0])
    inner.box(0.05, 0.5, 0.05, 'steel', [4 + s * 0.87, 5.1, 0.6])
    inner.box(0.05, 0.5, 0.05, 'steel', [4 + s * 0.87, 5.1, -0.6])
  }
  for (let i = -3; i <= 3; i++) inner.box(0.025, 0.04, 2.2, 'steel', [4 + i * 0.24, 4.56, 0])

  // The liquid is a mesh of its own, rebuilt when the level moves.
  const oil = cloneMaterial('oil')
  const levelY = () => 1.95 + (THREE.MathUtils.clamp(sim.value('V-101', 'level'), 0, 100) / 100) * 1.5
  const pool = ownMesh(new THREE.BufferGeometry(), oil, 'oil')
  const spill = ownMesh(new THREE.BufferGeometry(), oil, 'oil')
  pool.castShadow = spill.castShadow = false
  let drawn = -1
  const fillTo = (y: number) => {
    drawn = y
    pool.geometry.dispose()
    spill.geometry.dispose()
    pool.geometry = segmentPrism(ri - 0.004, Math.min(y, 3.27) - Y, -5.42, 2.275).translate(0, Y, 0)
    spill.geometry = segmentPrism(ri - 0.004, 2.45 - Y, 2.325, 5.42).translate(0, Y, 0)
  }
  fillTo(levelY())
  kit.add(
    {
      key: 'inside',
      inner: true,
      tick: (open) => {
        if (open < 0.01) return
        const y = levelY()
        if (Math.abs(y - drawn) > 0.012) fillTo(y)
      },
    },
    inner,
    (g) => g.add(pool, spill),
  )

  kit.label('vane', 'Inlet vane', 'Spreads the feed gently', { at: [-4.5, 4.64, 0.85], dir: 'up', len: 64 })
  kit.label('baffle', 'Calming baffle', 'Perforated plate', { at: [-3.2, 4.9, 1.2], dir: 'up', len: 18 })
  kit.label('pack', 'Coalescer pack', 'Plates that merge small droplets', { at: [-0.6, 2.5, 1.72], dir: 'down', len: 96 })
  kit.label('weir', 'Weir', 'Condensate spills to the outlet', { at: [2.3, 2.9, 1.6], dir: 'down', len: 52 })
  kit.label('mist', 'Mist eliminator', 'Mesh pad under the gas outlet', { at: [4, 4.87, 1.1], dir: 'up', len: 24 })
  kit.label('level', 'Condensate', '', { at: [-2.3, 2.3, 1.75], dir: 'down', len: 40 }, () => {
    const level = sim.value('V-101', 'level')
    return { text: `Level ${fmt(level, 0)} %`, state: level >= 70 || level <= 20 ? 'warning' : 'normal' }
  })
}

// --------------------------------------------------------------- air cooler

const FAN_X = [-6.75, -2.25, 2.25, 6.75]
const FAN_Y = 10.25

/** One fan blade along local +X from the hub: an aerofoil that tapers and twists toward the tip. */
export function fanBlade(pb: Builder, turn: number, span = 1.5) {
  const rings: V3[][] = []
  const stations = 7
  for (let j = 0; j <= stations; j++) {
    const t = j / stations
    const x = 0.3 + t * span
    const chord = 0.52 - 0.2 * t
    const thick = 0.07 - 0.04 * t
    const pitch = 0.62 - 0.36 * t
    const ring: V3[] = []
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU
      // The section is blunt at the leading edge and thin at the trailing edge.
      const z0 = (chord / 2) * Math.cos(a)
      const y0 = -(thick / 2) * Math.sin(a) * (0.55 + 0.45 * Math.cos(a))
      ring.push([x, y0 * Math.cos(pitch) + z0 * Math.sin(pitch), z0 * Math.cos(pitch) - y0 * Math.sin(pitch)])
    }
    rings.push(ring)
  }
  const c = Math.cos(turn)
  const s = Math.sin(turn)
  pb.loft(
    rings.map((ring) => ring.map(([x, y, z]) => [x * c + z * s, y, z * c - x * s] as V3)),
    'silver',
  )
  // Blade root clamp on the hub
  pb.rod([0.2 * c, 0, -0.2 * s], [0.36 * c, 0, -0.36 * s], 0.07, 'steel', 8)
}

/**
 * Induced-draught air cooler. The plenums, fan rings, fans and guards lift
 * apart in the opened view; a fan that has tripped in the simulation coasts to
 * a stop and says so on its label.
 */
function airCooler(b: Builder, kit: PartKit) {
  const cols = [-8.5, -2.85, 2.85, 8.5]
  for (const x of cols)
    for (const z of [-2.3, 2.3]) {
      b.box(0.7, 0.4, 0.7, 'concrete', [x, 0.2, z])
      b.box(0.3, 7.3, 0.3, 'steel', [x, 4.05, z])
    }
  for (const z of [-2.3, 2.3]) {
    b.box(17.4, 0.35, 0.25, 'steel', [0, 7.5, z])
    b.rod([-8.5, 0.5, z], [-2.85, 7.3, z], 0.07, 'steel')
    b.rod([-2.85, 0.5, z], [-8.5, 7.3, z], 0.07, 'steel')
    b.rod([8.5, 0.5, z], [2.85, 7.3, z], 0.07, 'steel')
    b.rod([2.85, 0.5, z], [8.5, 7.3, z], 0.07, 'steel')
  }
  for (const x of cols) b.box(0.25, 0.35, 4.6, 'steel', [x, 7.5, 0])
  // Tube bundle: four staggered rows of finned tubes in two banks, between side frames and over tube supports
  const rows = [8.13, 8.31, 8.49, 8.67]
  rows.forEach((y, r) => {
    for (let i = 0; i < 39 - (r % 2); i++) {
      const z = -2.375 + i * 0.125 + (r % 2) * 0.0625
      if (Math.abs(z) < 0.1) continue
      b.cyl(0.052, 18, 'silver', [0, y, z], { axis: 'x', seg: 6, open: true })
      // Header plugs, one opposite each tube
      for (const s of [-1, 1]) b.cyl(0.03, 0.05, 'steel', [s * 9.92, y, z], { axis: 'x', seg: 6 })
    }
  })
  for (const z of [-2.56, 2.56]) b.box(18, 0.9, 0.12, 'steel', [0, 8.4, z])
  for (let i = -8; i <= 8; i++) b.box(0.06, 0.8, 5.05, 'steel', [i * 1.05, 8.4, 0])
  for (const s of [-1, 1]) {
    b.box(0.9, 1.0, 5.2, 'white', [s * 9.45, 8.4, 0])
    b.cyl(0.45, 0.5, 'white', [s * 10.15, 8.4, 0], { axis: 'x', seg: 14 })
  }
  // Fan motors hang under the bundle on their own beams, each driving its fan through a shaft between the two banks
  for (const fx of FAN_X) {
    for (const s of [-1, 1]) b.box(0.16, 0.2, 4.6, 'steel', [fx + s * 0.46, 7.42, 0])
    b.box(1.1, 0.06, 0.9, 'steel', [fx, 7.3, 0])
    b.cyl(0.3, 0.86, 'blue', [fx, 6.84, 0], { seg: 20 })
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * TAU
      b.box(0.05, 0.7, 0.02, 'blue', [fx + Math.cos(a) * 0.32, 6.84, Math.sin(a) * 0.32], -a)
    }
    b.cyl(0.27, 0.12, 'dark', [fx, 6.36, 0], { seg: 20 })
    b.box(0.26, 0.3, 0.2, 'blue', [fx + 0.4, 6.9, 0])
    b.cyl(0.11, 0.16, 'steel', [fx, 7.4, 0], { seg: 10 })
  }
  // Walkways and access
  b.platform(19.8, 1.1, [0, 7.7, 3.2], { s: true, e: true, w: true })
  b.platform(19.8, 1.1, [0, 7.7, -3.2], { n: true, e: true, w: true })
  b.ladder(9.0, 3.9, 0, 7.7, 0)

  // Plenums: open-bottomed boxes that gather the air from the bundle into each fan
  kit.add({ key: 'plenum', label: 'Plenum chambers', note: 'Gather the air into each fan', explode: [0, 1.5, 0], pin: { at: [FAN_X[3] + 2.15, 9.35, 0], dir: 'left', len: 40 } }, (pb) => {
    for (const fx of FAN_X) {
      for (const s of [-1, 1]) {
        pb.box(0.05, 1.1, 4.9, 'white', [fx + s * 2.125, 9.35, 0])
        pb.box(4.2, 1.1, 0.05, 'white', [fx, 9.35, s * 2.425])
        pb.box(4.3, 0.08, 0.08, 'steel', [fx, 8.84, s * 2.43])
      }
      const plate = new THREE.Shape()
      plate.moveTo(-2.15, -2.45)
      plate.lineTo(2.15, -2.45)
      plate.lineTo(2.15, 2.45)
      plate.lineTo(-2.15, 2.45)
      plate.closePath()
      const hole = new THREE.Path()
      hole.absarc(0, 0, 1.86, 0, TAU, true)
      plate.holes.push(hole)
      const g = new THREE.ExtrudeGeometry(plate, { depth: 0.05, bevelEnabled: false, curveSegments: 40 })
      g.rotateX(-Math.PI / 2)
      g.translate(fx, 9.875, 0)
      pb.add(g, 'white')
      // Stiffeners across the top plate, clear of the opening
      for (const s of [-1, 1]) pb.box(0.06, 0.1, 4.9, 'steel', [fx + s * 2.02, 9.96, 0])
    }
  })
  kit.add({ key: 'rings', label: 'Fan rings', note: 'Tight tip clearance', explode: [0, 2.9, 0], pin: { at: [FAN_X[0] - 2.0, 10.25, 0], dir: 'right', len: 40 } }, (pb) => {
    for (const fx of FAN_X) {
      pb.lathe([[1.86, 0], [2.0, 0], [2.0, 0.7], [1.86, 0.7], [1.86, 0]], 'white', [fx, 9.9, 0], { seg: 40 })
      pb.lathe([[2.0, 0], [2.14, 0], [2.14, 0.05], [2.0, 0.05]], 'steel', [fx, 9.93, 0], { seg: 40 })
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * TAU
        pb.cyl(0.025, 0.05, 'steel', [fx + Math.cos(a) * 2.07, 10.0, Math.sin(a) * 2.07], { seg: 6 })
      }
      pb.torus(2.0, 0.03, 'steel', [fx, 10.6, 0], { seg: 40, tubeSeg: 5 })
    }
  })
  FAN_X.forEach((fx, i) => {
    let speed = 7
    kit.add(
      {
        key: `fan${i + 1}`,
        label: `Fan ${i + 1}`,
        explode: [0, 4.5, 0],
        pivot: [fx, FAN_Y, 0],
        pin: { at: [fx, FAN_Y + 0.25, 0], dir: 'up', len: i % 2 ? 22 : 84 },
        spin: {
          axis: 'y',
          rate: (_open, dt) => {
            const target = sim.fans[i] ? (sim.fanBoost ? 10.5 : 7) : 0
            speed += (target - speed) * Math.min(1, dt * 0.7)
            return speed
          },
        },
        live: () => (sim.fans[i] ? { text: sim.fanBoost ? 'Running at 100 %' : 'Running', state: 'normal' } : { text: 'Tripped on overload', state: 'critical' }),
      },
      (pb) =>
        pb.at([fx, FAN_Y, 0], 0, () => {
          pb.cyl(0.36, 0.26, 'steel', [0, 0, 0], { seg: 20 })
          pb.cyl(0.2, 0.12, 'steel', [0, 0.19, 0], { seg: 16 })
          for (let k = 0; k < 6; k++) {
            const a = (k / 6) * TAU
            pb.cyl(0.03, 0.05, 'dark', [Math.cos(a) * 0.27, 0.15, Math.sin(a) * 0.27], { seg: 6 })
            fanBlade(pb, a)
          }
          // Drive shaft down to the motor
          pb.cyl(0.055, 2.7, 'silver', [0, -1.48, 0], { seg: 10 })
        }),
    )
  })
  kit.add({ key: 'guards', label: 'Fan guards', explode: [0, 5.7, 0], pin: { at: [FAN_X[3] + 1.96, 10.64, 0], dir: 'left', len: 64 } }, (pb) => {
    for (const fx of FAN_X) {
      for (const r of [0.45, 0.95, 1.45, 1.96]) pb.torus(r, r > 1.9 ? 0.026 : 0.016, 'steel', [fx, 10.64, 0], { seg: 36, tubeSeg: 5 })
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * TAU
        pb.rod([fx + Math.cos(a) * 0.45, 10.64, Math.sin(a) * 0.45], [fx + Math.cos(a) * 1.96, 10.64, Math.sin(a) * 1.96], 0.014, 'steel', 5)
      }
    }
  })
  kit.label('bundle', 'Tube bundle', 'Four rows of finned tubes, two banks', { at: [0, 8.0, -2.6], dir: 'down', len: 30 })
  kit.label('motor', 'Fan motor', '37 kW, shaft up between the banks', { at: [FAN_X[1], 6.8, -0.3], dir: 'down', len: 64 })
  kit.label('header', 'Inlet header', 'Plug type, one plug per tube', { at: [-9.9, 8.4, -2.4], dir: 'down', len: 22 })
}

// ------------------------------------------------------------------ columns

interface Section {
  y0: number
  y1: number
  r: number
}

interface ColumnSpec {
  sections: Section[]
  skirt: number
  mat: MatKey
  /** Side the risers run up (a multiple of 90°, from +X toward +Z), and how far the bank sits off that line. */
  bank: number
  bankShift?: number
  platforms: { y: number; r: number; gap: number }[]
  manways: { y: number; az: number }[]
  davitAz: number
  /** The piece of shell that comes away in the cut-away view: the bearing of its middle, half its width, and the heights it runs between. */
  cut: { az: number; half: number; y0: number; y1: number }
}

/** Bearing, from +X toward +Z, of a camera at compass bearing `az` degrees: the side of a column its selection view looks at. */
const facing = (az: number) => Math.atan2(Math.cos((az * Math.PI) / 180), Math.sin((az * Math.PI) / 180))

/** Smallest turn between two bearings. */
const turnBetween = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))

/** Thickness of shell and insulation shown at a cut through a column. */
const COLUMN_WALL = 0.08

/**
 * Column shell with skirt, platforms, ladders, manways and risers. One piece
 * of the shell, with whatever is fixed to it, goes into `door`; `inner`
 * collects what the column holds.
 */
function column(b: Builder, spec: ColumnSpec): { door: Builder; inner: Builder } {
  const first = spec.sections[0]
  const last = spec.sections[spec.sections.length - 1]
  const cut = spec.cut
  const a0 = cut.az - cut.half
  const a1 = cut.az + cut.half
  const door = new Builder()
  const inner = new Builder()
  /** Whether something at this bearing, between these heights, is fixed to the piece that comes away. */
  const onDoor = (az: number, y0: number, y1: number, pad: number) => turnBetween(az, cut.az) < cut.half + pad && y1 > cut.y0 && y0 < cut.y1
  b.cyl(first.r + 1.0, 0.5, 'concrete', [0, 0.25, 0], { seg: 8 })
  b.cyl(first.r - 0.02, spec.skirt + 0.2, 'white', [0, 0.5 + (spec.skirt + 0.2) / 2 - 0.25, 0], { seg: 28 })
  b.box(0.2, 1.7, 0.9, 'dark', [-(first.r - 0.06) * Math.SQRT1_2, 1.55, -(first.r - 0.06) * Math.SQRT1_2], Math.PI / 4)

  // Shell: bottom head, straight sections joined by cones, top head.
  const profile: [number, number][] = []
  const n = 7
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * (Math.PI / 2)
    profile.push([Math.max(0.0001, first.r * Math.sin(a)), first.y0 - (first.r / 2) * Math.cos(a)])
  }
  for (const s of spec.sections) {
    profile.push([s.r, s.y0])
    profile.push([s.r, s.y1])
  }
  for (let i = n; i >= 0; i--) {
    const a = (i / n) * (Math.PI / 2)
    profile.push([Math.max(0.0001, last.r * Math.sin(a)), last.y1 + (last.r / 2) * Math.cos(a)])
  }
  cutShell({ base: b, door, inner, profile, band: [cut.y0, cut.y1], sector: [a0, a1], mat: spec.mat, pos: [0, 0, 0], seg: 36, wall: COLUMN_WALL, face: 'lag' })

  const radiusAt = (y: number) => {
    for (const s of spec.sections) if (y >= s.y0 && y <= s.y1) return s.r
    return y < first.y0 ? first.r : last.r
  }
  for (const s of spec.sections)
    for (let y = s.y0 + 1.2; y < s.y1 - 0.4; y += 2.6) {
      if (y > cut.y0 && y < cut.y1) {
        b.torus(s.r + 0.012, 0.032, 'steel', [0, y, 0], { seg: 24, tubeSeg: 4, start: a1, arc: TAU - 2 * cut.half })
        door.torus(s.r + 0.012, 0.032, 'steel', [0, y, 0], { seg: 14, tubeSeg: 4, start: a0, arc: 2 * cut.half })
      } else b.torus(s.r + 0.012, 0.032, 'steel', [0, y, 0], { seg: 36, tubeSeg: 4 })
    }

  let prev = 0.5
  for (const p of spec.platforms) {
    const start = p.gap + 0.36
    const arc = TAU - 0.72
    if (p.y + 1.1 > cut.y0 && p.y - 1 < cut.y1) {
      // The stretch of platform in front of the opening goes with the door, so that nothing stands across the view.
      const pad = 0.14
      const from = (((a0 - pad - start) % TAU) + TAU) % TAU
      const pieces: [number, number][] = []
      for (const turn of [0, -TAU]) {
        const lo = Math.max(0, from + turn)
        const hi = Math.min(arc, from + turn + 2 * (cut.half + pad))
        if (hi - lo > 0.05) pieces.push([lo, hi])
      }
      pieces.sort((u, v) => u[0] - v[0])
      let at = 0
      for (const [lo, hi] of pieces) {
        if (lo - at > 0.2) b.ringPlatform(p.y, p.r, p.r + 1.3, start + at, lo - at)
        door.ringPlatform(p.y, p.r, p.r + 1.3, start + lo, hi - lo)
        at = hi
      }
      if (arc - at > 0.2) b.ringPlatform(p.y, p.r, p.r + 1.3, start + at, arc - at)
    } else b.ringPlatform(p.y, p.r, p.r + 1.3, start, arc)
    const R = p.r + 0.74
    ;(onDoor(p.gap, prev, p.y + 1.1, 0.22) ? door : b).ladder(Math.cos(p.gap) * R, Math.sin(p.gap) * R, prev, p.y + 1.1, Math.PI / 2 - p.gap)
    prev = p.y
  }
  for (const m of spec.manways) {
    const r = radiusAt(m.y)
    const to = onDoor(m.az, m.y - 0.5, m.y + 0.5, 0.32) ? door : b
    to.at([0, m.y, 0], -m.az, () => {
      to.cyl(0.36, 0.5, spec.mat, [r + 0.2, 0, 0], { axis: 'x', seg: 14 })
      to.cyl(0.5, 0.1, 'steel', [r + 0.48, 0, 0], { axis: 'x', seg: 16 })
    })
  }
  const top = last.y1 + last.r / 2
  const dx = Math.cos(spec.davitAz) * last.r * 0.7
  const dz = Math.sin(spec.davitAz) * last.r * 0.7
  b.rod([dx, top - 0.4, dz], [dx, top + 2.0, dz], 0.07, 'steel')
  b.rod([dx, top + 2.0, dz], [dx * 2.6, top + 2.0, dz * 2.6], 0.055, 'steel')
  dressColumn(b, { y0: first.y0, y1: last.y1, r: first.r, rMax: Math.max(...spec.sections.map((q) => q.r)), top, bearing: spec.bank, shift: spec.bankShift, clear: [a0, a1] })
  return { door, inner }
}

/** A round plate lying flat, with the segment beyond `c` along the bearing `phi` cut off: a tray deck, or the liquid standing on it. */
function chordDisc(r: number, c: number, thick: number, phi: number): THREE.BufferGeometry {
  const h = Math.sqrt(r * r - c * c)
  const a = Math.acos(c / r)
  const shape = new THREE.Shape()
  shape.moveTo(c, -h)
  shape.lineTo(c, h)
  shape.absarc(0, 0, r, a, TAU - a, false)
  const g = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false, curveSegments: 40 })
  g.rotateX(-Math.PI / 2)
  g.rotateY(-phi)
  return g
}

/** The segment itself, `tall` high: what stands in a downcomer. */
function chordSegment(r: number, c: number, tall: number, phi: number): THREE.BufferGeometry {
  const h = Math.sqrt(r * r - c * c)
  const a = Math.acos(c / r)
  const shape = new THREE.Shape()
  shape.moveTo(c, h)
  shape.lineTo(c, -h)
  shape.absarc(0, 0, r, -a, a, false)
  const g = new THREE.ExtrudeGeometry(shape, { depth: tall, bevelEnabled: false, curveSegments: 16 })
  g.rotateX(-Math.PI / 2)
  g.rotateY(-phi)
  return g
}

/**
 * A stack of cross-flow trays. Liquid crosses each deck, spills over the weir
 * into the downcomer and backs up there on the tray below; the downcomers
 * alternate from side to side along the bearing `phi`.
 */
function trays(inner: Builder, o: { r: number; y0: number; pitch: number; n: number; phi: number; liquid: MatKey }) {
  const c = o.r * 0.6
  const half = Math.sqrt(o.r * o.r - c * c)
  for (let i = 0; i < o.n; i++) {
    const y = o.y0 + i * o.pitch
    const phi = o.phi + (i % 2) * Math.PI
    const ux = Math.cos(phi)
    const uz = Math.sin(phi)
    inner.add(chordDisc(o.r, c, 0.035, phi).translate(0, y, 0), 'steel')
    inner.add(chordDisc(o.r - 0.015, c - 0.012, 0.07, phi).translate(0, y + 0.035, 0), o.liquid)
    // Weir and downcomer apron are one plate, stopping short of the tray below
    const plate = o.pitch + 0.02
    inner.box(0.022, plate, 2 * half - 0.03, 'steel', [ux * c, y + 0.12 - plate / 2, uz * c], -phi)
    inner.add(chordSegment(o.r - 0.015, c + 0.014, o.pitch * 0.46, phi).translate(0, y - o.pitch + 0.11, 0), o.liquid)
    // Support ring under the deck
    inner.torus(o.r - 0.03, 0.03, 'steel', [0, y - 0.03, 0], { seg: 40, tubeSeg: 4 })
  }
  // Seal pan under the lowest downcomer
  inner.add(chordSegment(o.r, c - 0.28, 0.035, o.phi).translate(0, o.y0 - o.pitch, 0), 'steel')
  inner.box(0.022, 0.2, 2 * Math.sqrt(o.r * o.r - (c - 0.28) * (c - 0.28)) - 0.03, 'steel', [Math.cos(o.phi) * (c - 0.28), o.y0 - o.pitch + 0.1, Math.sin(o.phi) * (c - 0.28)], -o.phi)
}

/** Mesh pad that takes the last droplets out of the gas, on its support grid. */
function demister(inner: Builder, r: number, y: number) {
  inner.cyl(r, 0.22, 'packing', [0, y + 0.11, 0], { seg: 44 })
  inner.cyl(r, 0.03, 'grating', [0, y - 0.015, 0], { seg: 44 })
  inner.torus(r - 0.03, 0.04, 'steel', [0, y - 0.05, 0], { seg: 40, tubeSeg: 5 })
  for (const d of [-0.5, 0.5]) inner.box(0.08, 0.14, 2 * Math.sqrt(r * r - d * d * r * r) - 0.06, 'steel', [d * r, y - 0.1, 0])
}

/** Bed of random packing between a support grid and a hold-down grid. */
function packedBed(inner: Builder, r: number, y0: number, y1: number) {
  inner.torus(r - 0.03, 0.05, 'steel', [0, y0 - 0.1, 0], { seg: 40, tubeSeg: 5 })
  for (const d of [-0.55, 0, 0.55]) inner.box(0.1, 0.2, 2 * Math.sqrt(r * r - d * d * r * r) - 0.06, 'steel', [d * r, y0 - 0.15, 0])
  inner.cyl(r, 0.05, 'grating', [0, y0 - 0.025, 0], { seg: 44 })
  inner.cyl(r, y1 - y0, 'packing', [0, (y0 + y1) / 2, 0], { seg: 44 })
  inner.cyl(r, 0.04, 'grating', [0, y1 + 0.02, 0], { seg: 44 })
}

/** Trough distributor: a header across the column with arms that drip liquid evenly over what lies below. */
function distributor(inner: Builder, r: number, y: number, phi: number) {
  const ux = Math.cos(phi)
  const uz = Math.sin(phi)
  inner.box(2 * r - 0.2, 0.2, 0.26, 'steel', [0, y + 0.22, 0], -phi)
  for (let k = -3; k <= 3; k++) {
    const d = (k / 3.5) * r
    const len = 2 * Math.sqrt(r * r - d * d) - 0.16
    inner.box(0.16, 0.16, len, 'steel', [ux * d, y, uz * d], -phi)
  }
}

/** Chimney tray: gas rises through hatted risers while the deck collects the liquid. */
function chimneyTray(inner: Builder, r: number, y: number, liquid: MatKey) {
  inner.cyl(r, 0.04, 'steel', [0, y, 0], { seg: 44 })
  inner.cyl(r - 0.015, 0.14, liquid, [0, y + 0.09, 0], { seg: 44 })
  const spots: [number, number][] = [[0, 0]]
  for (let k = 0; k < 6; k++) spots.push([Math.cos((k / 6) * TAU + 0.3) * r * 0.6, Math.sin((k / 6) * TAU + 0.3) * r * 0.6])
  for (const [x, z] of spots) {
    inner.cyl(0.17, 0.5, 'steel', [x, y + 0.27, z], { seg: 16 })
    inner.cyl(0.27, 0.03, 'steel', [x, y + 0.66, z], { seg: 16 })
    for (let k = 0; k < 3; k++) inner.cyl(0.012, 0.14, 'steel', [x + Math.cos(k * 2.1) * 0.15, y + 0.58, z + Math.sin(k * 2.1) * 0.15], { seg: 5 })
  }
}

/** A point on the inside of a column, at a bearing measured from the middle of the opening. */
const rim = (cutAz: number, off: number, r: number, y: number): V3 => [Math.cos(cutAz + off) * r, y, Math.sin(cutAz + off) * r]

/**
 * Amine contactor. The cut-away shows the 24 trays the gas bubbles up through,
 * the amine crossing them and falling from one to the next, the gas inlet,
 * the sump and the mist eliminator.
 */
function contactor(b: Builder, kit: PartKit) {
  // The opening is turned a little west of the selection view, clear of the lean amine line that climbs the south face.
  const az = facing(298)
  const { door, inner } = column(b, {
    sections: [{ y0: 3, y1: 29, r: 1.6 }],
    skirt: 3,
    mat: 'cladding',
    bank: -Math.PI / 2,
    platforms: [
      { y: 9.5, r: 1.6, gap: 0.85 },
      { y: 16, r: 1.6, gap: -2.3 },
      { y: 22.5, r: 1.6, gap: 0.85 },
      { y: 28.4, r: 1.6, gap: -2.3 },
    ],
    manways: [
      { y: 5, az: -0.8 },
      { y: 12.5, az: 2.3 },
      { y: 19.5, az: -0.8 },
      { y: 26, az: 2.3 },
    ],
    davitAz: 2.4,
    cut: { az, half: 0.9, y0: 3.5, y1: 28.6 },
  })
  // Stubs where streams meet the shell
  b.cyl(0.47, 0.5, 'cladding', [-1.75, 6, 0], { axis: 'x', seg: 12 })
  b.cyl(0.3, 0.5, 'cladding', [0, 24, 1.75], { axis: 'z', seg: 12 })
  b.cyl(0.3, 0.4, 'white', [1.7, 2, 0], { axis: 'x', seg: 12 })
  b.pump([4.5, 0, -3.2], 0)
  b.pump([4.5, 0, -5.0], 0)

  const ri = 1.6 - COLUMN_WALL - 0.005
  const phi = az + Math.PI / 2
  const y0 = 7.4
  const pitch = 0.68
  // Rich amine in the sump, and the sour gas inlet above it with a plate that turns the gas down and round
  inner.cyl(ri - 0.01, 1.5, 'amine', [0, 3.75, 0], { seg: 44 })
  inner.cyl(0.42, 1.3, 'liner', [-0.9, 6, 0], { axis: 'x', seg: 20, open: true })
  inner.box(0.04, 1.2, 1.3, 'steel', [-0.2, 5.9, 0])
  inner.box(1.3, 0.04, 1.3, 'steel', [-0.85, 6.5, 0])
  trays(inner, { r: ri, y0, pitch, n: 24, phi, liquid: 'amine' })
  // Lean amine in, onto the inlet side of the top tray
  const topTray = y0 + 23 * pitch
  const land = rim(phi, 0, ri * 0.78, 24)
  inner.rod([0, 24, ri], [land[0], 24, land[2]], 0.15, 'liner', 14)
  inner.rod([land[0], 24.1, land[2]], [land[0], topTray + 0.3, land[2]], 0.15, 'liner', 14)
  demister(inner, ri, 27)

  kit.add({ key: 'shell', fade: 0 }, door)
  kit.add({ key: 'inside', inner: true }, inner)
  kit.label('trays', 'Valve trays', '24 trays, gas bubbles up through the amine', { at: rim(az, -0.86, ri, y0 + 9 * pitch + 0.1), dir: 'right', len: 46 }, () => {
    const dp = sim.value('C-301', 'dp')
    return { text: `Pressure drop ${fmt(dp, 2)} bar`, state: dp >= 0.6 ? 'critical' : dp >= 0.45 ? 'warning' : 'normal' }
  })
  kit.label('downcomer', 'Downcomer', 'Amine falls to the tray below', { at: rim(az, 0.8, ri, y0 + 5 * pitch - 0.25), dir: 'left', len: 46 })
  kit.label('inlet', 'Sour gas inlet', 'Turned down and round by a baffle', { at: rim(az, 0.95, ri * 0.7, 6.1), dir: 'left', len: 70 })
  kit.label('sump', 'Sump', 'Rich amine, loaded with H₂S and CO₂', { at: rim(az, -0.8, ri, 4.3), dir: 'right', len: 46 })
  kit.label('lean', 'Lean amine inlet', '', { at: rim(az, -0.8, ri, 24), dir: 'right', len: 46 }, () => ({ text: `${fmt(sim.value('C-301', 'amine'), 0)} m³/h` }))
  kit.label('mist', 'Mist eliminator', '', { at: rim(az, 0.8, ri, 27.1), dir: 'left', len: 46 }, () => {
    const h2s = sim.value('C-301', 'h2s')
    return { text: `Treated gas ${fmt(h2s, 1)} ppm H₂S`, state: h2s >= 8 ? 'critical' : h2s >= 4 ? 'warning' : 'normal' }
  })
}

/**
 * Amine regenerator. The cut-away shows two beds of packing where steam strips
 * the acid gas out, the distributors that wet them, the wash trays above, and
 * the sump at the level the simulation reports.
 */
function regenerator(b: Builder, kit: PartKit) {
  const az = facing(350)
  const { door, inner } = column(b, {
    sections: [{ y0: 3, y1: 22, r: 1.4 }],
    skirt: 3,
    mat: 'cladding',
    bank: Math.PI,
    bankShift: 0.85,
    platforms: [
      { y: 9, r: 1.4, gap: 2.3 },
      { y: 15.5, r: 1.4, gap: 0.8 },
      { y: 21.4, r: 1.4, gap: 2.3 },
    ],
    manways: [
      { y: 6, az: 0.8 },
      { y: 12.2, az: 2.3 },
      { y: 18.5, az: 0.8 },
    ],
    davitAz: 0.8,
    cut: { az, half: 1.02, y0: 3.5, y1: 21.6 },
  })
  b.cyl(0.3, 0.5, 'cladding', [-1.55, 14, 0], { axis: 'x', seg: 12 })
  b.cyl(0.3, 0.4, 'white', [0, 1.6, 1.45], { axis: 'z', seg: 12 })
  // Kettle reboiler
  for (const x of [4.0, 6.4]) {
    b.box(0.6, 1.5, 2.0, 'concrete', [x, 0.75, 0])
    b.box(0.4, 0.3, 1.8, 'steel', [x, 1.6, 0])
  }
  b.vessel(1.0, 4.4, 'cladding', [5.2, 2.6, 0], { axis: 'x', seg: 24 })
  b.cyl(0.62, 1.2, 'cladding', [2.6, 2.6, 0], { axis: 'x', seg: 18 })
  b.cyl(0.8, 0.14, 'steel', [3.0, 2.6, 0], { axis: 'x', seg: 18 })
  b.cyl(0.32, 0.5, 'cladding', [7, 3.6, 0], { seg: 12 })
  b.cyl(0.32, 0.4, 'cladding', [5, 2.6, 1.0], { axis: 'z', seg: 12 })
  b.pipe([[4.4, 3.5, 0], [4.4, 4.6, 0], [1.3, 4.6, 0]], 0.3, 'cladding')
  b.pipe([[1.3, 3.4, -0.6], [2.2, 3.4, -0.6], [2.2, 2.6, -0.6]], 0.2, 'white')
  // Overhead line and reflux drum
  b.pipe([[0, 22.6, 0], [0, 23.9, 0], [0, 23.9, -3.3], [0, 3.0, -3.3]], 0.25, 'white')
  for (const x of [-1.1, 1.1]) b.box(0.4, 1.3, 1.4, 'concrete', [x, 0.65, -3.3])
  b.vessel(0.8, 3.0, 'white', [0, 2.1, -3.3], { axis: 'x', seg: 20 })
  b.pump([-4.2, 0, -3.3], Math.PI / 2)
  b.pump([-4.2, 0, 3.6], Math.PI / 2)

  const ri = 1.4 - COLUMN_WALL - 0.005
  const phi = az + Math.PI / 2
  chimneyTray(inner, ri, 5.9, 'amine')
  packedBed(inner, ri, 7.0, 9.6)
  distributor(inner, ri, 10.15, phi)
  packedBed(inner, ri, 10.9, 13.1)
  // Rich amine in from the west, onto the distributor over the upper bed
  inner.cyl(0.24, 1.3, 'liner', [-0.68, 14, 0], { axis: 'x', seg: 16 })
  inner.cyl(0.24, 0.5, 'liner', [-0.03, 13.86, 0], { seg: 16 })
  distributor(inner, ri, 13.5, phi)
  trays(inner, { r: ri, y0: 15.6, pitch: 0.7, n: 4, phi, liquid: 'clear' })
  demister(inner, ri, 20.2)

  // The sump is a mesh of its own, so that it can stand at the level the simulation reports.
  const amine = cloneMaterial('amine')
  const pool = ownMesh(new THREE.CylinderGeometry(ri - 0.01, ri - 0.01, 1, 44).translate(0, 0.5, 0), amine, 'amine')
  pool.castShadow = false
  pool.position.y = 3
  const level = () => sim.value('C-302', 'level')
  kit.add({ key: 'shell', fade: 0 }, door)
  kit.add({ key: 'inside', inner: true, tick: (open) => void (open > 0.01 && (pool.scale.y = 0.5 + (THREE.MathUtils.clamp(level(), 0, 100) / 100) * 2.1)) }, inner, (g) => g.add(pool))
  kit.label('bed', 'Packed beds', 'Steam strips the acid gas out of the amine', { at: rim(az, -0.98, ri, 8.4), dir: 'right', len: 46 }, () => ({ text: `Reboiler ${fmt(sim.value('C-302', 'treb'), 1)} °C` }))
  kit.label('dist', 'Liquid distributor', 'Spreads rich amine over the bed', { at: rim(az, 0.9, ri, 13.5), dir: 'left', len: 46 })
  kit.label('redist', 'Redistributor', 'Evens the flow between the beds', { at: rim(az, 0.9, ri, 10.15), dir: 'left', len: 46 })
  kit.label('wash', 'Wash trays', 'Reflux water catches amine carry-over', { at: rim(az, -0.98, ri, 16.4), dir: 'right', len: 46 })
  kit.label('chimney', 'Chimney tray', 'Draw-off to the reboiler', { at: rim(az, 0.9, ri, 6.1), dir: 'left', len: 46 })
  kit.label('sump', 'Sump', 'Lean amine', { at: rim(az, -0.9, ri, 3.9), dir: 'right', len: 46 }, () => {
    const l = level()
    return { text: `Level ${fmt(l, 0)} %`, state: l >= 80 || l <= 25 ? 'warning' : 'normal' }
  })
  kit.label('mist', 'Mist eliminator', '', { at: rim(az, 0.9, ri, 20.3), dir: 'left', len: 46 }, () => ({ text: `Overhead ${fmt(sim.value('C-302', 'ttop'), 1)} °C` }))
}

/**
 * Demethanizer. The cut-away shows the stripping trays in the narrow lower
 * section, the chimney tray and feed inlet where the column widens, and the
 * rectifying trays above.
 */
function demethanizer(b: Builder, kit: PartKit) {
  const az = facing(150)
  const { door, inner } = column(b, {
    sections: [
      { y0: 3.5, y1: 18, r: 1.4 },
      { y0: 20, y1: 38.5, r: 1.8 },
    ],
    skirt: 3.5,
    mat: 'silver',
    bank: Math.PI / 2,
    platforms: [
      { y: 10, r: 1.4, gap: -1.1 },
      { y: 17.2, r: 1.4, gap: -2.1 },
      { y: 25.5, r: 1.8, gap: -1.1 },
      { y: 32, r: 1.8, gap: -2.1 },
      { y: 38, r: 1.8, gap: -1.1 },
    ],
    manways: [
      { y: 6, az: -0.4 },
      { y: 14, az: -2.6 },
      { y: 22.5, az: -0.4 },
      { y: 29, az: -2.6 },
      { y: 35.5, az: -0.4 },
    ],
    davitAz: -1.6,
    cut: { az, half: 1.02, y0: 8.6, y1: 38.1 },
  })
  b.cyl(0.44, 0.5, 'silver', [-1.95, 24, 0], { axis: 'x', seg: 12 })
  b.cyl(0.3, 0.6, 'white', [1.6, 1.6, 0], { axis: 'x', seg: 12 })
  // Side reboiler
  for (const x of [-1.2, 1.2]) b.box(0.4, 1.5, 1.2, 'concrete', [x, 0.75, -4.4])
  b.vessel(0.7, 3.6, 'silver', [0, 2.2, -4.4], { axis: 'x', seg: 20 })
  b.pipe([[-1.0, 2.9, -4.4], [-1.0, 7.5, -4.4], [-1.0, 7.5, -1.5]], 0.22, 'silver')
  b.pipe([[1.0, 2.9, -4.4], [1.0, 5.2, -4.4], [1.0, 5.2, -1.4]], 0.22, 'silver')
  b.pump([4.4, 0, 2.6], 0)
  b.pump([4.4, 0, 4.2], 0)

  const lo = 1.4 - COLUMN_WALL - 0.005
  const hi = 1.8 - COLUMN_WALL - 0.005
  const phi = az + Math.PI / 2
  trays(inner, { r: lo, y0: 5.6, pitch: 0.6, n: 20, phi, liquid: 'clear' })
  chimneyTray(inner, hi, 20.7, 'clear')
  // Two-phase feed from the expander: a box of vanes that lets the gas go without tearing up the liquid
  inner.cyl(0.4, 0.7, 'liner', [-1.37, 24, 0], { axis: 'x', seg: 20 })
  inner.box(2.2, 0.04, 1.1, 'steel', [0.1, 24.52, 0])
  inner.box(2.2, 0.04, 1.1, 'steel', [0.1, 23.48, 0])
  for (let i = 0; i < 8; i++) for (const s of [-1, 1]) inner.box(0.4, 1.0, 0.025, 'machined', [-0.8 + i * 0.26, 24, s * 0.36], s * 0.7)
  trays(inner, { r: hi, y0: 26.2, pitch: 0.76, n: 12, phi, liquid: 'clear' })
  // Reflux in over the top tray
  inner.box(2 * hi - 0.3, 0.2, 0.24, 'steel', [0, 35.5, 0], -phi)
  demister(inner, hi, 36.8)

  kit.add({ key: 'shell', fade: 0 }, door)
  kit.add({ key: 'inside', inner: true }, inner)
  kit.label('strip', 'Stripping trays', '20 valve trays boil the methane out', { at: rim(az, -0.98, lo, 14.2), dir: 'right', len: 60 }, () => ({ text: `Bottoms ${fmt(sim.value('C-501', 'tbot'), 1)} °C` }))
  kit.label('chimney', 'Chimney tray', 'Collects liquid for the trays below', { at: rim(az, 0.9, hi, 20.9), dir: 'left', len: 46 })
  kit.label('feed', 'Feed inlet', 'Cold gas and liquid from the expander', { at: rim(az, -0.6, 1.0, 24), dir: 'right', len: 96 }, () => ({ text: `Arrives at ${fmt(sim.value('X-501', 'tout'), 1)} °C` }))
  kit.label('rect', 'Rectifying trays', '12 valve trays', { at: rim(az, 0.9, hi, 29.4), dir: 'left', len: 46 }, () => {
    const rec = sim.value('C-501', 'rec')
    return { text: `Ethane recovery ${fmt(rec, 1)} %`, state: rec <= 84 ? 'critical' : rec <= 88 ? 'warning' : 'normal' }
  })
  kit.label('mist', 'Mist eliminator', '', { at: rim(az, -0.9, hi, 36.9), dir: 'right', len: 46 }, () => ({ text: `Overhead ${fmt(sim.value('C-501', 'ttop'), 1)} °C` }))
}

// ------------------------------------------------------------------- heater

/** Radiant coil: 48 vertical tubes round the firebox wall, in four passes of twelve. */
const COIL = { tubes: 48, r: 2.72, y0: 2.75, y1: 11.1, first: 0.74 }

/**
 * Vertical cylindrical fired heater. The cut-away takes a wedge out of the
 * firebox: refractory lining, the ring of radiant tubes with their return
 * bends, eight floor burners alight, and the convection bank above. The third
 * pass, where the infrared scan found a hot band, shows its skin temperature.
 */
function heater(b: Builder, kit: PartKit) {
  const az = facing(35)
  const half = 0.8
  const a0 = az - half
  const a1 = az + half
  const inSector = (a: number, pad = 0) => turnBetween(a, az) < half + pad
  const door = new Builder()
  const inner = new Builder()
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + 0.39
    b.box(0.9, 0.3, 0.9, 'concrete', [Math.cos(a) * 2.9, 0.15, Math.sin(a) * 2.9])
    b.cyl(0.2, 1.9, 'steel', [Math.cos(a) * 2.9, 1.25, Math.sin(a) * 2.9], { seg: 8 })
    b.cyl(0.26, 0.9, 'dark', [Math.cos(a + 0.39) * 1.8, 1.75, Math.sin(a + 0.39) * 1.8], { seg: 10 })
  }
  // Radiant firebox, breeching, convection box and stack
  cutShell({
    base: b,
    door,
    inner,
    profile: [
      [0.001, 2.0],
      [3.2, 2.0],
      [3.2, 12.0],
      [1.9, 13.8],
      [0.001, 13.8],
    ],
    band: [2.3, 11.7],
    sector: [a0, a1],
    mat: 'white',
    pos: [0, 0, 0],
    seg: 36,
    wall: 0.2,
    liner: 'brick',
    face: 'brick',
  })
  for (const y of [4.5, 7, 9.5, 11.9]) {
    if (y < 11.7) {
      b.torus(3.21, 0.06, 'steel', [0, y, 0], { seg: 30, tubeSeg: 4, start: a1, arc: TAU - 2 * half })
      door.torus(3.21, 0.06, 'steel', [0, y, 0], { seg: 12, tubeSeg: 4, start: a0, arc: 2 * half })
    } else b.torus(3.21, 0.06, 'steel', [0, y, 0], { seg: 36, tubeSeg: 4 })
  }
  // Convection box: the south panel comes away with the door
  b.box(3.6, 4.4, 0.08, 'white', [0, 15.9, -1.56])
  for (const x of [-1.76, 1.76]) b.box(0.08, 4.4, 3.2, 'white', [x, 15.9, 0])
  b.box(3.6, 0.08, 3.2, 'white', [0, 18.06, 0])
  door.box(3.44, 4.4, 0.08, 'white', [0, 15.9, 1.56])
  for (const y of [14.4, 15.9, 17.4]) {
    b.box(3.7, 0.12, 0.06, 'steel', [0, y, -1.62])
    for (const x of [-1.82, 1.82]) b.box(0.06, 0.12, 3.3, 'steel', [x, y, 0])
    door.box(3.7, 0.12, 0.06, 'steel', [0, y, 1.62])
  }
  b.lathe(
    [
      [0.001, 18.0],
      [1.7, 18.0],
      [0.85, 19.6],
      [0.85, 29.6],
      [0.95, 29.6],
      [0.95, 30.0],
      [0.7, 30.0],
    ],
    'silver',
    [0, 0, 0],
    { seg: 24 },
  )
  for (const y of [22, 25, 28]) b.torus(0.86, 0.035, 'steel', [0, y, 0], { seg: 24, tubeSeg: 4 })
  // Peep doors
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + 0.6
    const to = inSector(a, 0.1) ? door : b
    to.at([0, 3.4, 0], -a, () => to.box(0.14, 0.5, 0.5, 'dark', [3.22, 0, 0]))
  }
  // Coil nozzles
  b.cyl(0.33, 0.5, 'white', [-3.1, 5.5, -1.2], { axis: 'x', seg: 12 })
  b.cyl(0.33, 0.5, 'white', [-3.1, 2.6, 1.2], { axis: 'x', seg: 12 })
  // Platforms and ladders. The ladders that cross the opening go with the door.
  b.ringPlatform(12.1, 3.2, 4.5, 0.9, TAU - 0.7)
  door.ladder(Math.cos(0.55) * 3.95, Math.sin(0.55) * 3.95, 0, 13.2, Math.PI / 2 - 0.55)
  b.platform(5.4, 1.2, [0, 18.05, 2.2], { s: true, e: true, w: true })
  door.ladder(2.3, 2.95, 12.1, 18.05, 0)
  b.ringPlatform(26.5, 0.85, 1.95, 0.5, TAU - 0.9)
  b.ladder(Math.cos(0.05) * 1.78, Math.sin(0.05) * 1.78, 18.1, 27.6, Math.PI / 2 - 0.05)
  // Fuel gas skid
  b.box(3.2, 0.25, 1.8, 'concrete', [5.6, 0.125, -1.5])
  b.pipe([[4.4, 1.0, -1.5], [6.6, 1.0, -1.5], [6.6, 1.0, 0.6], [3.4, 1.0, 0.6]], 0.12, 'white')
  b.valve([5.4, 1.0, -1.5], 'x', 0.12)
  b.box(0.7, 1.5, 0.4, 'white', [6.7, 1.0, -2.1])

  // Firebox floor, burner tiles and burner tips
  inner.cyl(3.0, 0.24, 'brick', [0, 2.12, 0], { seg: 44 })
  const burners: V3[] = []
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + 0.78
    const at: V3 = [Math.cos(a) * 1.8, 2.24, Math.sin(a) * 1.8]
    burners.push(at)
    inner.lathe([[0.2, 0], [0.46, 0], [0.4, 0.2], [0.2, 0.2], [0.2, 0]], 'brick', at, { seg: 20, crisp: true })
    inner.cyl(0.11, 0.24, 'dark', [at[0], at[1] + 0.1, at[2]], { seg: 12 })
  }

  // Radiant coil. Tubes in front of the opening go with the door; the third pass has a material of its own.
  const hot = new Builder()
  const step = TAU / COIL.tubes
  const tubeAt = (k: number) => COIL.first + k * step
  for (let k = 0; k < COIL.tubes; k++) {
    const a = tubeAt(k)
    const pass = Math.floor(k / 12)
    const away = inSector(a, 0.06) || inSector(tubeAt(k + 1), 0.06)
    const to = inSector(a, 0.06) ? door : pass === 2 ? hot : inner
    to.cyl(0.075, COIL.y1 - COIL.y0, 'scale', [Math.cos(a) * COIL.r, (COIL.y0 + COIL.y1) / 2, Math.sin(a) * COIL.r], { seg: 12 })
    // Return bends join neighbours, top and bottom by turns; each pass ends at a crossover
    if (k % 12 === 11) continue
    const mid = a + step / 2
    const top = k % 2 === 0
    const bend = new THREE.TorusGeometry((COIL.r * step) / 2, 0.075, 8, 10, Math.PI)
    if (!top) bend.rotateZ(Math.PI)
    bend.rotateY(-(mid + Math.PI / 2))
    bend.translate(Math.cos(mid) * COIL.r * Math.cos(step / 2), top ? COIL.y1 : COIL.y0, Math.sin(mid) * COIL.r * Math.cos(step / 2))
    ;(away ? door : pass === 2 ? hot : inner).add(bend, 'scale')
  }
  // Tube hangers under the arch, and guides at the floor
  for (const y of [COIL.y1 + 0.36, COIL.y0 - 0.3]) inner.torus(COIL.r, 0.03, 'steel', [0, y, 0], { seg: 40, tubeSeg: 4, start: a1 + 0.08, arc: TAU - 2 * half - 0.16 })

  // Convection bank: rows of finned tubes across the flue, between tube sheets
  for (let row = 0; row < 6; row++)
    for (let i = 0; i < 9 - (row % 2); i++) {
      const z = -1.2 + i * 0.3 + (row % 2) * 0.15
      inner.cyl(0.085, 3.36, 'scale', [0, 14.5 + row * 0.5, z], { axis: 'x', seg: 10 })
    }
  for (const x of [-1.66, 1.66]) inner.box(0.05, 3.3, 2.9, 'steel', [x, 15.75, 0])

  const skin = () => sim.value('H-301', 'skin')
  const hotMat = cloneMaterial('scale')
  // Flames: one mesh per burner so that each can flicker on its own
  const flameMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 1.15, 0.22), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
  const coreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4.2, 2.9, 1.1), transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false })
  const tongue = (w: number, h: number) =>
    new THREE.LatheGeometry(
      [[0.001, 0], [0.5, 0.06], [0.86, 0.2], [1, 0.36], [0.84, 0.58], [0.5, 0.8], [0.2, 0.93], [0.001, 1]].map(([r, y]) => new THREE.Vector2(r * w, y * h)),
      18,
    )
  const flames = burners.map((at, i) => {
    const g = new THREE.Group()
    g.position.set(at[0], at[1] + 0.2, at[2])
    const outer = new THREE.Mesh(tongue(0.34, 3.6), flameMat)
    const core = new THREE.Mesh(tongue(0.17, 2.3), coreMat)
    outer.userData.keep = core.userData.keep = true
    g.add(outer, core)
    return { g, seed: i * 1.7 }
  })
  kit.add({ key: 'shell', fade: 0 }, door)
  kit.add(
    {
      key: 'inside',
      inner: true,
      tick: (open, _dt, time) => {
        if (open < 0.01) return
        const lit = sim.assets['H-301'].running ? THREE.MathUtils.clamp(sim.value('H-301', 'fuel') / 3.1, 0.3, 1.5) : 0
        for (const f of flames) {
          f.g.visible = lit > 0
          f.g.scale.set(1 + 0.07 * Math.sin(time * 13 + f.seed), lit * (1 + 0.09 * Math.sin(time * 9 + f.seed * 2) + 0.05 * Math.sin(time * 23 + f.seed)), 1 + 0.07 * Math.cos(time * 11 + f.seed))
        }
        // The coked pass runs hotter than the rest: it shows as a dull glow that grows with skin temperature
        const over = THREE.MathUtils.clamp((skin() - 355) / 55, 0, 1)
        hotMat.emissive.setRGB(0.5 * over, 0.07 * over, 0.01 * over)
      },
    },
    inner,
    (g) => {
      const coil = hot.build()
      coil.traverse((o) => {
        const mesh = o as THREE.Mesh
        if (mesh.isMesh) mesh.material = hotMat
      })
      g.add(coil, ...flames.map((f) => f.g))
    },
  )

  const on = (a: number, r: number, y: number): V3 => [Math.cos(a) * r, y, Math.sin(a) * r]
  kit.label('coil', 'Radiant coil', '48 tubes in four passes carry the oil', { at: on(az + half + 0.3, COIL.r, 8.6), dir: 'left', len: 60 }, () => ({ text: `Oil leaves at ${fmt(sim.value('H-301', 'tout'), 0)} °C` }))
  kit.label('pass3', 'Pass 3', 'Hot band found by infrared scan', { at: on(tubeAt(29.5), COIL.r, 6.2), dir: 'up', len: 40 }, () => {
    const t = skin()
    return { text: `Skin ${fmt(t, 0)} °C`, state: t >= 410 ? 'critical' : t >= 385 ? 'warning' : 'normal' }
  })
  kit.label('burners', 'Burners', 'Eight low-NOx burners in the floor', { at: on(az - 0.62, 2.5, 2.9), dir: 'right', len: 84 }, () => ({ text: `Fuel gas ${fmt(sim.value('H-301', 'fuel'), 2)} MMSCFD` }))
  kit.label('lining', 'Refractory lining', 'Keeps the heat off the steel shell', { at: on(az - half, 3.1, 10.7), dir: 'right', len: 50 })
  kit.label('bank', 'Convection bank', 'Flue gas gives up its last heat', { at: [1.3, 15.9, 1.5], dir: 'right', len: 60 }, () => ({ text: `Stack ${fmt(sim.value('H-301', 'stack'), 0)} °C` }))
}

// ------------------------------------------------------- mol sieve dehydration

/** Profile of a pressure vessel with 2:1 heads, centred on height `mid`: what Builder.vessel draws. */
function vesselProfile(r: number, tan: number, mid = 0): [number, number][] {
  const profile: [number, number][] = []
  const n = 7
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * (Math.PI / 2)
    profile.push([Math.max(0.0001, r * Math.sin(a)), mid - tan / 2 - (r / 2) * Math.cos(a)])
  }
  for (let i = n; i >= 0; i--) {
    const a = (i / n) * (Math.PI / 2)
    profile.push([Math.max(0.0001, r * Math.sin(a)), mid + tan / 2 + (r / 2) * Math.cos(a)])
  }
  return profile
}

const BED_X = [-6, 0, 6]
const BED_NAMES = ['A', 'B', 'C']
/** The adsorbent bed runs between these heights. Gas flows down through it. */
const BED_Y0 = 3.5
const BED_Y1 = 7.5

type BedRole = 'adsorb' | 'regen' | 'standby'

/** What each dehydrator bed is doing, and how much of its depth is loaded with water. Bed B is the one that breaks through. */
function bedDuty(): { role: BedRole; load: number }[] {
  const sc = sim.scenario && sim.scenario.id === 'moisture' ? sim.scenario : null
  const switched = !!sc && sc.actionsTaken.includes('moisture.switch')
  const s = sc ? sc.severity : 0
  return [
    { role: switched ? 'standby' : 'regen', load: switched ? 0 : 0.2 },
    { role: switched ? 'regen' : 'adsorb', load: 0.5 + 0.5 * s },
    { role: switched ? 'adsorb' : 'standby', load: switched ? 0.12 : 0 },
  ]
}

/**
 * Three mol sieve vessels. The cut-away takes the north face off each shell:
 * support grid, ceramic balls, the sieve bed, hold-down layer and the inlet
 * distributor. The loaded part of each bed is shown, and follows the
 * breakthrough incident.
 */
function molSieve(b: Builder, kit: PartKit) {
  const profile = vesselProfile(1.7, 8, 6.5)
  const a0 = -Math.PI / 2 - 1.25
  const a1 = -Math.PI / 2 + 1.25
  const ri = 1.58
  const door = new Builder()
  const inner = new Builder()
  for (const x of BED_X) {
    b.cyl(2.5, 0.4, 'concrete', [x, 0.2, 0], { seg: 8 })
    b.cyl(1.68, 2.6, 'white', [x, 1.6, 0], { seg: 28 })
    cutShell({ base: b, door, inner, profile, band: [3.0, 9.4], sector: [a0, a1], mat: 'cladding', pos: [x, 0, 0], seg: 32, wall: 0.1, face: 'lag' })
    for (const y of [4, 6.5, 9]) {
      b.torus(1.712, 0.032, 'steel', [x, y, 0], { seg: 20, tubeSeg: 4, start: a1, arc: TAU - (a1 - a0) })
      door.torus(1.712, 0.032, 'steel', [x, y, 0], { seg: 14, tubeSeg: 4, start: a0, arc: a1 - a0 })
    }
    // Inlet from the top header, outlet to the bottom header
    b.cyl(0.3, 1.5, 'cladding', [x, 11.95, 0], { seg: 12 })
    b.cyl(0.3, 1.3, 'white', [x, 1.2, -2.2], { axis: 'z', seg: 12 })
    b.valve([x, 1.2, -2.3], 'z', 0.3)
    // Regeneration branches
    b.pipe([[x + 1.2, 9.8, 1.2], [x + 1.2, 9.8, 2.9]], 0.2, 'white')
    b.valve([x + 1.2, 9.8, 2.2], 'z', 0.2)
    b.pipe([[x + 1.2, 1.7, 1.3], [x + 1.2, 1.7, 2.9]], 0.2, 'white')
    b.cyl(0.36, 0.5, 'cladding', [x - 1.9, 7.5, 0], { axis: 'x', seg: 14 })
    b.cyl(0.5, 0.1, 'steel', [x - 2.18, 7.5, 0], { axis: 'x', seg: 16 })

    // Inside: support beams, ring and grid, ceramic balls, the bed (a mesh of its own), hold-down balls and screen
    for (const dx of [-0.96, -0.32, 0.32, 0.96]) inner.box(0.1, 0.24, 2 * Math.sqrt(ri * ri - dx * dx) - 0.06, 'steel', [x + dx, 2.93, 0])
    inner.torus(ri - 0.03, 0.05, 'steel', [x, 3.04, 0], { seg: 40, tubeSeg: 5 })
    inner.cyl(ri, 0.05, 'grating', [x, 3.085, 0], { seg: 44 })
    inner.cyl(ri, 0.38, 'ceramic', [x, 3.305, 0], { seg: 44 })
    inner.cyl(ri, 0.3, 'ceramic', [x, BED_Y1 + 0.15, 0], { seg: 44 })
    inner.cyl(ri, 0.04, 'grating', [x, BED_Y1 + 0.325, 0], { seg: 44 })
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * TAU + 0.3
      inner.box(0.06, 0.12, 0.3, 'steel', [x + Math.cos(a) * (ri - 0.15), BED_Y1 + 0.4, Math.sin(a) * (ri - 0.15)], -a + Math.PI / 2)
    }
    // Inlet distributor: a slotted basket on the end of the inlet pipe that spreads the gas over the bed
    inner.cyl(0.22, 2.5, 'liner', [x, 10.0, 0], { seg: 16 })
    inner.cyl(0.5, 0.56, 'grating', [x, 8.47, 0], { seg: 28 })
    inner.cyl(0.56, 0.05, 'steel', [x, 8.775, 0], { seg: 28 })
    inner.cyl(0.56, 0.05, 'steel', [x, 8.165, 0], { seg: 28 })
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU
      inner.cyl(0.02, 0.62, 'steel', [x + Math.cos(a) * 0.52, 8.47, Math.sin(a) * 0.52], { seg: 6 })
    }
  }
  // Regeneration gas headers and heater
  b.pipe([[-6, 9.8, 2.9], [10.2, 9.8, 2.9], [10.2, 3.4, 2.9]], 0.22, 'white')
  b.pipe([[-6, 1.7, 2.9], [8.6, 1.7, 2.9]], 0.22, 'white')
  b.cyl(1.0, 0.3, 'concrete', [10.2, 0.15, 2.9], { seg: 8 })
  b.vessel(0.8, 2.2, 'cladding', [10.2, 1.9, 2.9], { seg: 20 })
  // Shared operating platform with access stair
  b.platform(17.6, 1.3, [0, 9.0, -2.65], { n: true, e: true })
  for (const x of [-8.4, -3, 3, 8.4]) b.box(0.2, 8.9, 0.2, 'steel', [x, 4.45, -3.45])
  for (const x of [-3, 3]) b.beam([x, 7.6, -1.75], [x, 8.8, -3.2], 0.1, 0.1, 'steel')
  b.stairTower([-12.3, 0, -2.65], 3, 0)
  b.box(0.6, 0.08, 1.3, 'grating', [-9.05, 8.96, -2.65])

  kit.add({ key: 'shell', fade: 0 }, door)

  // Each bed has a material of its own: the loaded zone, and the glow of a bed under regeneration.
  const beds = BED_X.map((x) => {
    const mat = cloneMaterial('sieve')
    const own = ownUniforms(mat)
    ;(own.uWetTint.value as THREE.Color).set('#5d7fa6')
    const g = new THREE.CylinderGeometry(ri, ri, BED_Y1 - BED_Y0, 44)
    g.translate(x, (BED_Y0 + BED_Y1) / 2, 0)
    return { mat, own, mesh: ownMesh(g, mat, 'sieve'), load: 0, glow: 0 }
  })
  kit.add(
    {
      key: 'beds',
      inner: true,
      tick: (_open, dt) => {
        const duty = bedDuty()
        const k = Math.min(1, dt * 1.4)
        beds.forEach((bed, i) => {
          bed.load += (duty[i].load - bed.load) * k
          bed.glow += ((duty[i].role === 'regen' ? 1 : 0) - bed.glow) * k
          // Above this height the bed is loaded. An empty bed keeps the line clear of its top.
          bed.own.uWetY.value = BED_Y1 - bed.load * (BED_Y1 - BED_Y0) + 0.4 * (1 - Math.min(1, bed.load * 12))
          bed.mat.emissive.setRGB(0.42 * bed.glow, 0.13 * bed.glow, 0.02 * bed.glow)
        })
      },
    },
    inner,
    (g) => beds.forEach((bed) => g.add(bed.mesh)),
  )

  BED_X.forEach((x, i) =>
    kit.label(`bed${BED_NAMES[i]}`, `Bed ${BED_NAMES[i]}`, '', { at: [x, 11.1, -0.9], dir: 'up', len: i === 1 ? 78 : 30 }, () => {
      const duty = bedDuty()[i]
      if (duty.role === 'standby') return { text: 'Standby, regenerated' }
      if (duty.role === 'regen') return { text: `Regenerating at ${fmt(sim.value('V-401', 'tregen'), 0)} °C` }
      const h2o = sim.value('V-401', 'h2o')
      const text = `Adsorbing · ${Math.round(duty.load * 100)} % loaded`
      return h2o >= 1 ? { text: `Breakthrough · ${fmt(h2o, 1)} ppmv out`, state: 'critical' } : { text, state: h2o >= 0.5 ? 'warning' : 'normal' }
    }),
  )
  // The parts are named on the outer vessels, where there is room beside them.
  const px = 6 + ri * 0.81
  kit.label('distributor', 'Inlet distributor', 'Slotted basket', { at: [6.36, 8.47, -0.36], dir: 'left', len: 64 })
  kit.label('sieve', 'Molecular sieve', '4A beads, 4 m deep', { at: [px, 5.7, -0.92], dir: 'left', len: 30 })
  kit.label('grid', 'Support grid', 'Under ceramic balls', { at: [px, 3.15, -0.92], dir: 'left', len: 30 })
  kit.label('balls', 'Hold-down layer', 'Ceramic balls, screen', { at: [-px, BED_Y1 + 0.16, -0.92], dir: 'right', len: 30 })
}

// ------------------------------------------------- cold box and turboexpander

/** Shaft line of the expander-compressor, in the asset frame. */
const EX = 5.45
const EY = 1.8
const EZ = 2.0

/** A radial wheel in section: rim radius, eye radius, hub radius at the nose, length, and blade width at the rim. */
interface WheelShape {
  R: number
  eye: number
  hub: number
  len: number
  tip: number
}

/**
 * Radial wheel on the shaft line, with its back disc at `x` and its nose
 * pointing along `dir`. `angle` is how far a blade has wrapped round the hub
 * on its way from the rim (0) to the eye (1).
 */
function radialWheel(pb: Builder, x: number, dir: 1 | -1, w: WheelShape, blades: number, angle: (s: number) => number, splitters = false) {
  const quarter = (s: number) => [1 - Math.sin((s * Math.PI) / 2), 1 - Math.cos((s * Math.PI) / 2)]
  const hub = (s: number): [number, number] => {
    const [a, c] = quarter(s)
    return [w.hub + (w.R - w.hub) * a, 0.03 + (w.len - 0.03) * c]
  }
  const shroud = (s: number): [number, number] => {
    const [a, c] = quarter(s)
    return [w.eye + (w.R - w.eye) * a, 0.03 + w.tip + (w.len - 0.03 - w.tip) * c]
  }
  const profile: [number, number][] = [[0.001, 0], [w.R, 0], [w.R, 0], [w.R, 0.03], [w.R, 0.03]]
  for (let i = 1; i <= 8; i++) profile.push(hub(i / 8))
  const nut = w.hub * 0.72
  profile.push([w.hub, w.len], [nut, w.len], [nut, w.len], [nut, w.len + 0.07], [nut, w.len + 0.07], [0.001, w.len + 0.17])
  const turned = profile.map(([r, d]) => [r, dir * d] as [number, number])
  if (dir < 0) turned.reverse()
  pb.lathe(turned, 'machined', [x, EY, EZ], { axis: 'x', seg: 44 })
  const blade = (theta: number, to: number) => {
    const grid: V3[][] = []
    for (let j = 0; j <= 10; j++) {
      const s = (j / 10) * to
      const [rh, dh] = hub(s)
      const [rs, ds] = shroud(s)
      const a = theta + dir * angle(s)
      grid.push(
        [0, 0.5, 1].map((t): V3 => {
          const r = rh - 0.008 + (rs - rh + 0.008) * t
          return [x + dir * (dh + (ds - dh) * t), EY + r * Math.cos(a), EZ + r * Math.sin(a)]
        }),
      )
    }
    pb.plate(grid, 0.012, 'machined')
  }
  for (let k = 0; k < blades; k++) {
    blade((k / blades) * TAU, 1)
    if (splitters) blade(((k + 0.5) / blades) * TAU, 0.58)
  }
}

/**
 * Expander-compressor: one shaft on magnetic bearings with a wheel overhung at
 * each end. In the opened view the casings fade to a ghost and the rotating
 * cartridge is drawn out to the north and spread along the shaft line.
 */
function expander(b: Builder, kit: PartKit) {
  // Skid, pedestals and the consoles beside the machine
  b.box(6.2, 0.3, 3.8, 'concrete', [5.5, 0.15, 1.6])
  b.box(5.8, 0.25, 3.3, 'steel', [5.5, 0.42, 1.6])
  for (const x of [EX - 1.15, EX + 1.15]) b.box(0.5, 0.6, 1.5, 'dark', [x, 0.85, EZ])
  b.box(0.9, 0.7, 1.0, 'dark', [EX, 0.9, EZ])
  b.box(2.2, 1.1, 0.9, 'dark', [5.2, 1.1, 0.25])
  b.cyl(0.25, 1.0, 'blue', [6.9, 1.0, 0.3], { axis: 'x', seg: 10 })
  b.box(0.3, 1.7, 1.1, 'white', [8.2, 1.4, 0.4])
  b.cyl(0.42, 0.9, 'silver', [8.05, EY, EZ], { axis: 'x', seg: 14 })
  b.flange([7.6, EY, EZ], 'x', 0.42)

  const ring = (pb: Builder, x: number, r0: number, r1: number, d0: number, d1: number, mat: MatKey) =>
    pb.lathe([[r0, d0], [r1, d0], [r1, d1], [r0, d1], [r0, d0]], mat, [x, EY, EZ], { axis: 'x', seg: 40, crisp: true })
  const bolts = (pb: Builder, x: number, r: number, n: number) => {
    for (let k = 0; k < n; k++) {
      const a = ((k + 0.5) / n) * TAU
      pb.cyl(0.032, 0.09, 'steel', [x, EY + Math.cos(a) * r, EZ + Math.sin(a) * r], { axis: 'x', seg: 6 })
    }
  }

  // The casings, the bearing housing between them and the lines onto their nozzles. These stay where they are and fade.
  kit.add({ key: 'casings', fade: 0.2 }, (pb) => {
    // Cold gas down into the expander, residue gas into and out of the compressor
    pb.pipe([[0.5, 6.2, EZ], [EX + 1.15, 6.2, EZ], [EX + 1.15, 3.5, EZ]], 0.3, 'silver')
    pb.flange([EX + 1.15, 3.5, EZ], 'y', 0.3)
    pb.pipe([[0.5, 3.4, EZ], [2.55, 3.4, EZ], [2.55, EY, EZ], [3.3, EY, EZ]], 0.36, 'white')
    pb.flange([3.3, EY, EZ], 'x', 0.38)
    pb.pipe([[EX - 1.15, 3.45, EZ], [EX - 1.15, 4.7, EZ], [EX - 1.15, 4.7, 5.0], [EX - 1.15, 0.3, 5.0]], 0.28, 'white')
    pb.flange([EX - 1.15, 3.45, EZ], 'y', 0.28)
    const xe = EX + 1.15
    pb.lathe(
      [[0.46, -0.35], [0.78, -0.35], [1.0, -0.3], [1.08, -0.14], [1.08, 0.12], [1.0, 0.28], [0.8, 0.36], [0.56, 0.42], [0.46, 0.54], [0.44, 0.7], [0.42, 1.0]],
      'silver',
      [xe, EY, EZ],
      { axis: 'x', seg: 44 },
    )
    ring(pb, xe, 1.06, 1.17, -0.07, 0.01, 'silver')
    bolts(pb, xe - 0.03, 1.115, 20)
    pb.cyl(0.3, 0.72, 'silver', [xe, EY + 1.34, EZ], { seg: 22 })
    const xc = EX - 1.15
    pb.lathe(
      [[0.38, -1.0], [0.4, -0.7], [0.44, -0.54], [0.54, -0.42], [0.78, -0.36], [0.96, -0.28], [1.04, -0.12], [1.04, 0.14], [0.96, 0.3], [0.76, 0.35], [0.46, 0.35]],
      'blue',
      [xc, EY, EZ],
      { axis: 'x', seg: 44 },
    )
    ring(pb, xc, 1.02, 1.13, -0.01, 0.07, 'blue')
    bolts(pb, xc + 0.03, 1.075, 20)
    pb.cyl(0.28, 0.72, 'blue', [xc, EY + 1.3, EZ], { seg: 22 })
    // Bearing housing: flanged at both ends, ribbed, with the magnet cable box on top
    pb.lathe([[0.46, -0.8], [0.68, -0.8], [0.68, -0.71], [0.56, -0.71], [0.56, 0.71], [0.68, 0.71], [0.68, 0.8], [0.46, 0.8]], 'dark', [EX, EY, EZ], { axis: 'x', seg: 40, crisp: true })
    bolts(pb, EX - 0.69, 0.62, 14)
    bolts(pb, EX + 0.69, 0.62, 14)
    for (let k = 0; k < 8; k++) {
      const g = new THREE.BoxGeometry(1.4, 0.07, 0.05)
      g.translate(0, 0.585, 0)
      g.rotateX((k / 8) * TAU + 0.39)
      g.translate(EX, EY, EZ)
      pb.add(g, 'dark')
    }
    pb.box(0.5, 0.2, 0.36, 'white', [EX, EY + 0.66, EZ])
    pb.pipe([[EX, EY + 0.7, EZ - 0.18], [EX, EY + 0.7, 0.9], [EX, 1.7, 0.9]], 0.035, 'dark', { seg: 8, bend: 0.1 })
  })

  const running = () => sim.assets['X-501'].running
  const OUT_Y = 2.2
  const OUT_Z = -2.9
  const turn: Part['spin'] = { axis: 'x', rate: (open) => (open > 0.02 && running() ? 2.6 : 0) }
  /** A piece of the cartridge: it leaves the machine to the north and slides `dx` along the shaft. */
  const piece = (key: string, label: string, note: string, x: number, dx: number, pin: PartPin, fill: (pb: Builder) => void, more: { spin?: boolean; face?: number; live?: Part['live'] } = {}) =>
    kit.add({ key, label, note, inner: true, explode: [dx, OUT_Y, OUT_Z], pivot: more.spin || more.face ? [x, EY, EZ] : undefined, spin: more.spin ? turn : undefined, face: more.face, pin, live: more.live }, fill)
  const up = (x: number, r: number, len: number): PartPin => ({ at: [x, EY + r, EZ], dir: 'up', len })
  const down = (x: number, r: number, len: number): PartPin => ({ at: [x, EY - r, EZ], dir: 'down', len })

  piece(
    'shaft',
    'Shaft',
    'One piece, a wheel on each end',
    EX,
    0,
    down(EX, 0.35, 96),
    (pb) =>
      pb.lathe(
        [[0.001, -1.42], [0.07, -1.42], [0.07, -1.05], [0.1, -1.05], [0.1, -0.78], [0.125, -0.78], [0.125, -0.34], [0.1, -0.34], [0.1, -0.07], [0.34, -0.07], [0.34, 0.07], [0.1, 0.07], [0.1, 0.34], [0.125, 0.34], [0.125, 0.78], [0.1, 0.78], [0.1, 1.05], [0.07, 1.05], [0.07, 1.42], [0.001, 1.42]],
        'machined',
        [EX, EY, EZ],
        { axis: 'x', seg: 32, crisp: true },
      ),
    { spin: true },
  )
  piece('thrust', 'Thrust bearing', 'Magnets hold the rotor endways', EX, 0, up(EX, 0.41, 34), (pb) => {
    for (const s of [-1, 1]) {
      ring(pb, EX + s * 0.2, 0.15, 0.4, -0.06, 0.06, 'dark')
      pb.torus(0.27, 0.045, 'copper', [EX + s * 0.135, EY, EZ], { axis: 'x', seg: 36, tubeSeg: 8 })
    }
  })
  const bearing = (x: number, out: 1 | -1) => (pb: Builder) => {
    ring(pb, x, 0.37, 0.45, -0.19, 0.19, 'dark')
    ring(pb, x, 0.15, 0.37, -0.12, 0.12, 'steel')
    // Eight wound poles pull the journal from all sides
    for (let k = 0; k < 8; k++) {
      const g = new THREE.BoxGeometry(0.36, 0.13, 0.12)
      g.translate(0, 0.255, 0)
      g.rotateX((k / 8) * TAU + TAU / 16)
      g.translate(x, EY, EZ)
      pb.add(g, 'copper')
    }
    // Touchdown bearing: catches the shaft if the magnets drop out
    ring(pb, x + out * 0.23, 0.135, 0.22, -0.03, 0.03, 'machined')
  }
  const seal = (x: number, out: 1 | -1) => (pb: Builder) => {
    ring(pb, x, 0.13, 0.3, -0.1, 0.1, 'bronze')
    ring(pb, x - out * 0.08, 0.3, 0.42, -0.02, 0.02, 'machined')
    for (let i = 0; i < 4; i++) pb.torus(0.16 + i * 0.038, 0.009, 'machined', [x + out * 0.1, EY, EZ], { axis: 'x', seg: 36, tubeSeg: 5 })
  }
  const vibration: Part['live'] = () => {
    const vib = sim.value('X-501', 'vib')
    return { text: `Vibration ${fmt(vib, 2)} mm/s`, state: vib >= 6 ? 'critical' : vib >= 4 ? 'warning' : 'normal' }
  }
  piece('bearingC', 'Magnetic bearing', 'The shaft floats, no oil', EX - 0.55, -0.55, up(EX - 0.55, 0.46, 98), bearing(EX - 0.55, -1))
  piece('bearingE', 'Magnetic bearing', '', EX + 0.55, 0.55, up(EX + 0.55, 0.46, 98), bearing(EX + 0.55, 1), { live: vibration })
  piece('sealC', 'Labyrinth seal', 'Compressor side', EX - 0.9, -0.95, down(EX - 0.9, 0.43, 30), seal(EX - 0.9, -1))
  piece('sealE', 'Labyrinth seal', 'Seal gas keeps the cold out', EX + 0.9, 0.95, down(EX + 0.9, 0.43, 30), seal(EX + 0.9, 1))

  const xw = EX + 1.05
  piece(
    'wheelE',
    'Expander wheel',
    '',
    xw,
    1.45,
    up(xw + 0.1, 0.61, 34),
    (pb) => radialWheel(pb, xw, 1, { R: 0.6, eye: 0.4, hub: 0.17, len: 0.48, tip: 0.16 }, 13, (s) => 0.8 * s * s),
    { spin: true, face: 0.3, live: () => (running() ? { text: `${fmt(sim.value('X-501', 'speed'), 0)} rpm` } : { text: 'Stopped', state: 'warning' }) },
  )
  // The ring and the compressor wheel turn to show the viewer the side that matters.
  const ringFace = { face: 0.85 }
  piece('vanes', 'Inlet guide vanes', 'Aim the gas onto the wheel', xw + 0.12, 2.75, up(xw + 0.12, 0.96, 98), vaneRing, ringFace)
  function vaneRing(pb: Builder) {
    ring(pb, xw, 0.64, 0.95, -0.01, 0.025, 'machined')
    const n = 13
    for (let k = 0; k < n; k++) {
      const phi = (k / n) * TAU
      const er = [Math.cos(phi), Math.sin(phi)]
      const et = [-Math.sin(phi), Math.cos(phi)]
      const beta = 0.36
      const chord = [Math.cos(beta) * et[0] - Math.sin(beta) * er[0], Math.cos(beta) * et[1] - Math.sin(beta) * er[1]]
      const across = [-chord[1], chord[0]]
      const section = (x: number): V3[] => {
        const loop: V3[] = []
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * TAU
          const u = 0.15 * Math.cos(a)
          const v = 0.03 * Math.sin(a) * (0.55 + 0.45 * Math.cos(a))
          loop.push([x, EY + 0.79 * er[0] + u * chord[0] + v * across[0], EZ + 0.79 * er[1] + u * chord[1] + v * across[1]])
        }
        return loop
      }
      pb.loft([section(xw + 0.025), section(xw + 0.19)], 'machined')
      // Each vane turns on a pin, moved by a lever from the ring that links them all
      const py = EY + 0.79 * er[0]
      const pz = EZ + 0.79 * er[1]
      pb.cyl(0.016, 0.1, 'steel', [xw + 0.24, py, pz], { axis: 'x', seg: 8 })
      pb.rod([xw + 0.27, py, pz], [xw + 0.27, EY + 0.985 * Math.cos(phi + 0.14), EZ + 0.985 * Math.sin(phi + 0.14)], 0.014, 'steel', 6)
    }
    pb.torus(0.985, 0.022, 'steel', [xw + 0.27, EY, EZ], { axis: 'x', seg: 48, tubeSeg: 6 })
  }
  const xv = EX - 1.05
  piece(
    'wheelC',
    'Compressor wheel',
    'Driven by the expander alone',
    xv,
    -1.6,
    up(xv - 0.1, 0.57, 34),
    (pb) => radialWheel(pb, xv, -1, { R: 0.56, eye: 0.36, hub: 0.15, len: 0.44, tip: 0.1 }, 9, (s) => 1.05 * Math.pow(s, 1.5) - 0.42 * (1 - s) * (1 - s), true),
    { spin: true, face: -0.95 },
  )

  kit.label('caseE', 'Expander casing', '', { at: [EX + 1.15, EY - 1.0, EZ - 0.6], dir: 'down', len: 30 }, () => ({ text: `Gas leaves at ${fmt(sim.value('X-501', 'tout'), 1)} °C` }))
  kit.label('caseC', 'Compressor casing', 'Recompresses the residue gas', { at: [EX - 1.15, EY - 1.0, EZ - 0.6], dir: 'down', len: 78 })
}

function coldBox(b: Builder, kit: PartKit) {
  const cx = -2.5
  b.box(6.6, 0.4, 5.6, 'concrete', [cx, 0.2, 0])
  b.box(6, 16.6, 5, 'cladding', [cx, 8.7, 0])
  // Panel ribs
  for (const x of [-2, 0, 2]) for (const z of [-2.52, 2.52]) b.box(0.1, 16.6, 0.06, 'steel', [cx + x, 8.7, z])
  for (const z of [-1.5, 0, 1.5]) for (const x of [-3.02, 3.02]) b.box(0.06, 16.6, 0.1, 'steel', [cx + x, 8.7, z])
  for (const y of [0.5, 4.6, 8.7, 12.8, 16.9]) {
    b.box(6.12, 0.12, 0.1, 'steel', [cx, y, 2.52])
    b.box(6.12, 0.12, 0.1, 'steel', [cx, y, -2.52])
    b.box(0.1, 0.12, 5.12, 'steel', [cx + 3.02, y, 0])
    b.box(0.1, 0.12, 5.12, 'steel', [cx - 3.02, y, 0])
  }
  b.cyl(0.44, 0.5, 'cladding', [cx - 3.1, 1.2, 0], { axis: 'x', seg: 12 })
  // Roof handrail, vents and access ladder
  b.handrail([
    [cx - 2.9, 17.0, -2.4],
    [cx + 2.9, 17.0, -2.4],
    [cx + 2.9, 17.0, 2.4],
    [cx - 2.9, 17.0, 2.4],
    [cx - 2.9, 17.0, -2.4],
  ])
  for (const x of [-1.5, 1.5]) b.cyl(0.18, 0.8, 'silver', [cx + x, 17.4, -1.2], { seg: 8 })
  b.ladder(cx - 1.6, -2.62, 0.4, 17.0, Math.PI)
  // Bypass line round the expander
  b.pipe([[cx + 3.0, 9.0, -1.2], [2.0, 9.0, -1.2], [2.0, 9.0, -4.2], [2.0, 1.0, -4.2]], 0.26, 'silver')
  b.valve([2.0, 4.5, -4.2], 'y', 0.26)
  expander(b, kit)
}

// ----------------------------------------------------------------- metering

function metering(b: Builder) {
  b.box(18.4, 0.25, 6.6, 'concrete', [0, 0.125, 0])
  for (const s of [-1, 1]) {
    b.cyl(0.42, 5.2, 'white', [s * 8.0, 1.2, 0], { axis: 'z', seg: 14 })
    b.sphere(0.42, 'white', [s * 8.0, 1.2, -2.6], [1, 1, 0.5], 12)
    b.sphere(0.42, 'white', [s * 8.0, 1.2, 2.6], [1, 1, 0.5], 12)
    b.cyl(0.42, 0.5, 'white', [s * 8.25, 1.2, 0], { axis: 'x', seg: 14 })
  }
  for (const z of [-2.2, 0, 2.2]) {
    b.cyl(0.3, 16, 'white', [0, 1.2, z], { axis: 'x', seg: 12 })
    b.valve([-6.3, 1.2, z], 'x', 0.3)
    b.valve([6.3, 1.2, z], 'x', 0.3)
    b.box(1.0, 0.9, 0.9, 'blue', [0, 1.2, z])
    b.box(0.35, 0.3, 0.35, 'white', [0, 1.85, z])
    for (const x of [-1.1, 1.1, -3.4]) b.flange([x, 1.2, z], 'x', 0.3)
    for (const x of [-4.6, -2, 2, 4.6]) b.box(0.3, 0.8, 0.8, 'concrete', [x, 0.5, z])
  }
  // Analyser house
  b.box(3.6, 2.7, 2.6, 'white', [3, 1.6, -5.4])
  b.box(3.9, 0.14, 2.9, 'steel', [3, 3.02, -5.4])
  b.box(0.9, 1.9, 0.06, 'dark', [2.2, 1.2, -4.08])
  b.box(0.9, 0.6, 0.5, 'white', [5.05, 2.0, -5.4])
  b.pipe([[0, 1.5, -2.2], [0, 2.4, -2.2], [0, 2.4, -4.6], [1.2, 2.4, -4.6]], 0.04, 'steel', { seg: 6 })
  // Pig launcher on the export line
  for (const x of [12.2, 15.2]) b.box(0.4, 0.75, 1.0, 'concrete', [x, 0.37, 1.9])
  b.cyl(0.62, 4.6, 'white', [13.7, 1.2, 1.9], { axis: 'x', seg: 18 })
  b.sphere(0.62, 'white', [11.4, 1.2, 1.9], [0.5, 1, 1], 14)
  b.cyl(0.74, 0.14, 'steel', [11.45, 1.2, 1.9], { axis: 'x', seg: 18 })
  b.pipe([[16.0, 1.2, 1.9], [17.6, 1.2, 1.9], [17.6, 1.2, 0.5]], 0.4, 'white')
  b.valve([16.6, 1.2, 1.9], 'x', 0.4)
}

// ------------------------------------------------------------- NGL spheres

function spheres(b: Builder) {
  const R = 8.5
  const cy = 11.5
  for (const cx of [-13, 13]) {
    b.sphere(R, 'white', [cx, cy, 0], [1, 1, 1], 48)
    b.cyl(9.6, 0.3, 'concrete', [cx, 0.15, 0], { seg: 24 })
    const legR = R * 0.955
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + 0.39
      const a2 = ((i + 1) / 8) * TAU + 0.39
      const p: V3 = [cx + Math.cos(a) * legR, 0, Math.sin(a) * legR]
      const q: V3 = [cx + Math.cos(a2) * legR, 0, Math.sin(a2) * legR]
      b.cyl(0.42, cy + 0.4, 'concrete', [p[0], (cy + 0.4) / 2, p[2]], { seg: 12 })
      b.rod([p[0], 0.6, p[2]], [q[0], 7.4, q[2]], 0.07, 'steel')
      b.rod([q[0], 0.6, q[2]], [p[0], 7.4, p[2]], 0.07, 'steel')
    }
    // Top platform, relief valves and deluge ring
    b.cyl(2.3, 0.08, 'grating', [cx, cy + R + 0.12, 0], { seg: 20 })
    b.torus(2.3, 0.03, 'yellow', [cx, cy + R + 1.2, 0], { seg: 24, tubeSeg: 5 })
    b.torus(2.3, 0.022, 'yellow', [cx, cy + R + 0.7, 0], { seg: 24, tubeSeg: 5 })
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU
      b.box(0.05, 1.1, 0.05, 'yellow', [cx + Math.cos(a) * 2.3, cy + R + 0.67, Math.sin(a) * 2.3])
    }
    for (const dz of [-0.8, 0.8]) {
      b.cyl(0.16, 1.0, 'white', [cx, cy + R + 0.5, dz], { seg: 8 })
      b.box(0.4, 0.55, 0.4, 'red', [cx, cy + R + 1.2, dz])
    }
    b.torus(4.6, 0.09, 'red', [cx, cy + 7.45, 0], { seg: 32, tubeSeg: 6 })
    b.torus(7.4, 0.09, 'red', [cx, cy + 4.5, 0], { seg: 40, tubeSeg: 6 })
    // Product line into the bottom of the sphere
    b.pipe([[cx, 1.4, -3], [cx, 1.4, 0], [cx, 3.1, 0]], 0.3, 'white')
    b.valve([cx, 1.4, -1.6], 'z', 0.3)
  }
  b.cyl(0.3, 26, 'white', [0, 1.4, -3], { axis: 'x', seg: 12 })
  for (const x of [-9, -4.5, 4.5, 9]) b.box(0.5, 1.0, 0.7, 'concrete', [x, 0.5, -3])
  // Shared stair tower with bridges to both tops
  const top = cy + R + 0.12
  b.stairTower([0, 0, 2.4], 6, 0)
  b.at([-1.8, 18, 1.78], 0, () => b.flight(3.6, top - 18, 1.1))
  b.box(1.2, 0.08, 3.0, 'grating', [2.4, top - 0.04, 0.95])
  b.box(6.0, 0.08, 1.1, 'grating', [0, top - 0.04, 0])
  for (const s of [-1, 1]) {
    b.box(8.0, 0.08, 1.1, 'grating', [s * 6.9, top - 0.04, 0])
    b.handrail([[s * 3.0, top, -0.55], [s * 10.8, top, -0.55]])
    b.handrail([[s * 3.0, top, 0.55], [s * 10.8, top, 0.55]])
    b.box(8.0, 0.2, 0.08, 'steel', [s * 6.9, top - 0.18, -0.5])
    b.box(8.0, 0.2, 0.08, 'steel', [s * 6.9, top - 0.18, 0.5])
  }
  bund(b, 26, 16)
}

/** Containment wall around a tank farm, centred on the local origin. */
function bund(b: Builder, hx: number, hz: number) {
  b.box(hx * 2 + 0.3, 1.2, 0.3, 'concrete', [0, 0.6, -hz])
  b.box(hx * 2 + 0.3, 1.2, 0.3, 'concrete', [0, 0.6, hz])
  b.box(0.3, 1.2, hz * 2, 'concrete', [-hx, 0.6, 0])
  b.box(0.3, 1.2, hz * 2, 'concrete', [hx, 0.6, 0])
}

// --------------------------------------------------------- condensate tanks

function tanks(b: Builder) {
  const R = 9
  const H = 11
  for (const cx of [-13, 13]) {
    b.cyl(R + 0.5, 0.3, 'concrete', [cx, 0.15, 0], { seg: 40 })
    b.lathe(
      [
        [R, 0.3],
        [R, H],
        [R - 0.12, H],
        [R - 0.12, 0.5],
        [0.001, 0.5],
      ],
      'white',
      [cx, 0, 0],
      { seg: 56 },
    )
    b.lathe([[R, H - 1.0], [R + 0.55, H - 1.0], [R + 0.55, H - 0.9], [R, H - 0.9]], 'white', [cx, 0, 0], { seg: 56 })
    b.torus(R + 0.02, 0.07, 'steel', [cx, H, 0], { seg: 56, tubeSeg: 5 })
    for (const y of [2.8, 5.5, 8.2]) b.torus(R + 0.01, 0.025, 'steel', [cx, y, 0], { seg: 56, tubeSeg: 4 })
    // Floating roof
    const roofY = cx < 0 ? 6.6 : 4.4
    b.cyl(R - 0.2, 0.35, 'steel', [cx, roofY, 0], { seg: 48 })
    b.lathe([[R - 1.4, roofY + 0.17], [R - 0.2, roofY + 0.17], [R - 0.2, roofY + 0.55], [R - 1.4, roofY + 0.4]], 'steel', [cx, 0, 0], { seg: 48 })
    b.cyl(0.5, 0.5, 'white', [cx, roofY + 0.4, 0], { seg: 12 })
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU
      b.cyl(0.07, 0.7, 'white', [cx + Math.cos(a) * 5, roofY + 0.5, Math.sin(a) * 5], { seg: 6 })
    }
    // Spiral stair
    const steps = 52
    const a0 = cx < 0 ? 2.2 : 0.6
    const sweep = 1.75
    let prevTop: V3 | null = null
    for (let i = 0; i <= steps; i++) {
      const a = a0 - (sweep * i) / steps
      const y = 0.4 + ((H - 0.4) * i) / steps
      const rr = R + 0.5
      b.box(0.9, 0.04, 0.3, 'grating', [cx + Math.cos(a) * rr, y, Math.sin(a) * rr], -a)
      if (i % 4 === 0) {
        const p: V3 = [cx + Math.cos(a) * (R + 0.95), y, Math.sin(a) * (R + 0.95)]
        b.box(0.05, 1.05, 0.05, 'yellow', [p[0], p[1] + 0.52, p[2]])
        if (prevTop) {
          b.rod(prevTop, [p[0], p[1] + 1.05, p[2]], 0.028, 'yellow', 5)
          b.rod([prevTop[0], prevTop[1] - 0.5, prevTop[2]], [p[0], p[1] + 0.55, p[2]], 0.02, 'yellow', 5)
        }
        prevTop = [p[0], p[1] + 1.05, p[2]]
      }
    }
    // Gauger's platform at the top of the stair
    const at = a0 - sweep
    b.at([cx + Math.cos(at) * (R + 0.7), 0, Math.sin(at) * (R + 0.7)], -at + Math.PI / 2, () => b.platform(2.4, 1.6, [-1.0, H + 0.02, 0], { n: true, w: true }))
    // Foam pourers and their risers
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.3
      b.box(0.5, 0.4, 0.5, 'red', [cx + Math.cos(a) * (R + 0.2), H - 0.5, Math.sin(a) * (R + 0.2)], -a)
      b.cyl(0.07, H - 1.2, 'red', [cx + Math.cos(a) * (R + 0.2), (H - 0.2) / 2, Math.sin(a) * (R + 0.2)], { seg: 6 })
    }
    b.valve([cx > 0 ? cx - 9.6 : cx + 9.6, 1.4, -3], 'x', 0.26)
  }
  b.cyl(0.26, 9.2, 'white', [0, 1.4, -3], { axis: 'x', seg: 12 })
  for (const x of [-3, 3]) b.box(0.5, 1.05, 0.7, 'concrete', [x, 0.52, -3])
  bund(b, 26, 16)
}

// -------------------------------------------------------------------- flare

export const FLARE_TIP_Y = 61.6

function flare(b: Builder) {
  // Riser and tip
  b.cyl(2.2, 0.5, 'concrete', [0, 0.25, 0], { seg: 12 })
  b.cyl(0.55, 58, 'silver', [0, 29, 0], { seg: 16 })
  b.lathe(
    [
      [0.55, 57.5],
      [0.95, 58.6],
      [0.95, 61.2],
      [0.8, 61.2],
      [0.8, 58.8],
    ],
    'dark',
    [0, 0, 0],
    { seg: 20 },
  )
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU
    b.rod([Math.cos(a) * 0.75, 52, Math.sin(a) * 0.75], [Math.cos(a) * 1.15, 61.6, Math.sin(a) * 1.15], 0.05, 'steel', 5)
  }
  // Three-legged derrick with aviation banding
  const levels = 8
  const topY = 52
  const rAt = (y: number) => 7 - (5.5 * y) / topY
  for (let l = 0; l < levels; l++) {
    const y0 = (l / levels) * topY
    const y1 = ((l + 1) / levels) * topY
    const mat: MatKey = l % 2 === 0 ? 'red' : 'white'
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + 0.5
      const a2 = ((i + 1) / 3) * TAU + 0.5
      const p0: V3 = [Math.cos(a) * rAt(y0), y0, Math.sin(a) * rAt(y0)]
      const p1: V3 = [Math.cos(a) * rAt(y1), y1, Math.sin(a) * rAt(y1)]
      const q0: V3 = [Math.cos(a2) * rAt(y0), y0, Math.sin(a2) * rAt(y0)]
      const q1: V3 = [Math.cos(a2) * rAt(y1), y1, Math.sin(a2) * rAt(y1)]
      b.rod(p0, p1, 0.2, mat, 8)
      b.rod(p1, q1, 0.09, mat, 6)
      b.rod(p0, q1, 0.07, mat, 6)
      b.rod(q0, p1, 0.07, mat, 6)
      if (l === 0) b.box(1.4, 0.5, 1.4, 'concrete', [p0[0], 0.25, p0[2]])
      // Ties from each ring back to the riser
      b.rod(p1, [0, y1, 0], 0.05, 'steel', 5)
    }
  }
  b.ringPlatform(26, 0.55, 2.2, 0.4, TAU - 0.8)
  b.ringPlatform(52.2, 0.55, 2.4, 0.4, TAU - 0.8)
  b.ladder(1.25, 0, 0.5, 53.3, Math.PI / 2)
  // Knockout drum and its line to the riser
  for (const x of [-9.3, -6.3]) {
    b.box(0.6, 0.6, 2.2, 'concrete', [x, 0.3, 0])
    b.box(0.4, 0.3, 1.8, 'steel', [x, 0.72, 0])
  }
  b.vessel(1.3, 5.2, 'white', [-7.8, 1.9, 0], { axis: 'x', seg: 24 })
  b.pipe([[-6.2, 3.1, 0], [-6.2, 4.6, 0], [-0.5, 4.6, 0]], 0.45, 'white')
  b.pump([-7.8, 0, 2.8], 0)
  // Ignition panel and pilot gas line
  b.box(0.12, 1.3, 0.12, 'steel', [-3.2, 0.65, -2.6])
  b.box(0.9, 1.1, 0.3, 'white', [-3.2, 1.5, -2.6])
  b.pipe([[-3.2, 0.5, -2.4], [-3.2, 0.5, -0.75], [-0.75, 0.5, -0.75]], 0.05, 'steel', { seg: 6 })
  b.rod([-0.62, 0.5, -0.62], [-0.62, 57, -0.62], 0.04, 'steel', 5)
}

// --------------------------------------------------------------- compressors

export const SHAFT_Y = 2.3

type TrainId = 'K-201A' | 'K-201B' | 'K-901' | 'K-601' | 'K-602'

/** Where each separated part of the casing is labelled. Stem lengths are staggered so that neighbours sit in different rows. */
const TRAIN_PINS: Record<string, PartPin> = {
  upper: { at: [4, SHAFT_Y + 1.5, 0], dir: 'up', len: 26 },
  rotor: { at: [4, SHAFT_Y - 0.45, 0], dir: 'down', len: 106 },
  lower: { at: [6.6, SHAFT_Y - 0.9, 0], dir: 'down', len: 150 },
  sealDE: { at: [1.72, SHAFT_Y + 0.42, 0], dir: 'up', len: 58 },
  sealNDE: { at: [6.28, SHAFT_Y + 0.42, 0], dir: 'up', len: 58 },
  bearingDE: { at: [1.4, SHAFT_Y - 0.5, 0], dir: 'down', len: 34 },
  bearingNDE: { at: [6.6, SHAFT_Y - 0.5, 0], dir: 'down', len: 34 },
}

/** Compressor train along local X: the fixed skid, plus the casing internals that separate in the exploded view. */
function compressorTrain(driver: 'motor' | 'turbine', id: TrainId, kit: PartKit): THREE.Group {
  const b = new Builder()
  // Foundation and skid
  b.box(15.6, 0.3, 4.8, 'concrete', [0, 0.15, 0])
  // Fabricated skid: rolled sections round the edge and under each machine, with a plated deck between them
  for (const z of [-1.95, 1.95]) b.box(15, 0.35, 0.3, 'steel', [0, 0.475, z])
  for (const x of [-7.35, -5.5, -3.1, -0.95, 0.95, 2.6, 5.4, 7.35]) b.box(0.3, 0.35, 3.6, 'steel', [x, 0.475, 0])
  b.box(14.6, 0.29, 3.7, 'steel', [0, 0.445, 0])
  for (let i = 0; i < 9; i++)
    for (const z of [-2.24, 2.24]) {
      b.box(0.16, 0.02, 0.16, 'steel', [-7 + i * 1.75, 0.31, z])
      b.cyl(0.028, 0.14, 'steel', [-7 + i * 1.75, 0.37, z], { seg: 6 })
    }
  if (driver === 'motor') {
    const MR = 1.15
    b.cyl(MR, 3.6, 'blue', [-4.3, SHAFT_Y, 0], { axis: 'x', seg: 28 })
    // Cooling fins along the frame, clear of the cooler above
    for (let k = 0; k < 44; k++) {
      const a = (k / 44) * TAU
      if (Math.cos(a) > 0.55) continue
      const fin = new THREE.BoxGeometry(3.2, 0.1, 0.026)
      fin.translate(0, MR + 0.04, 0)
      fin.rotateX(a)
      fin.translate(-4.3, SHAFT_Y, 0)
      b.add(fin, 'blue')
    }
    // Drive-end shield, and the fan cowl with its grille at the other end
    b.lathe(
      [
        [MR, 0],
        [MR * 0.94, 0.1],
        [0.62, 0.26],
        [0.36, 0.3],
        [0.36, 0.5],
        [0.001, 0.5],
      ],
      'blue',
      [-2.5, SHAFT_Y, 0],
      { axis: 'x', seg: 32 },
    )
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * TAU
      b.cyl(0.04, 0.08, 'steel', [-2.44, SHAFT_Y + Math.cos(a) * 1.02, Math.sin(a) * 1.02], { axis: 'x', seg: 6 })
    }
    b.cyl(MR * 0.97, 0.75, 'blue', [-6.47, SHAFT_Y, 0], { axis: 'x', seg: 32 })
    b.cyl(0.98, 0.03, 'dark', [-6.86, SHAFT_Y, 0], { axis: 'x', seg: 32 })
    for (const r of [0.25, 0.5, 0.75, 0.98]) b.torus(r, 0.022, 'steel', [-6.89, SHAFT_Y, 0], { axis: 'x', seg: 28, tubeSeg: 5 })
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU
      b.rod([-6.89, SHAFT_Y + Math.cos(a) * 0.12, Math.sin(a) * 0.12], [-6.89, SHAFT_Y + Math.cos(a) * 0.98, Math.sin(a) * 0.98], 0.018, 'steel', 5)
    }
    // Top-mounted cooler with louvres
    b.box(3.3, 0.95, 2.1, 'blue', [-4.3, 3.75, 0])
    for (let i = -5; i <= 5; i++) b.box(0.05, 0.5, 2.14, 'dark', [-4.3 + i * 0.28, 3.75, 0])
    b.box(3.4, 0.06, 2.2, 'blue', [-4.3, 4.25, 0])
    for (const x of [-5.6, -3.0]) for (const z of [-0.8, 0.8]) b.torus(0.09, 0.025, 'steel', [x, 4.33, z], { axis: 'x', seg: 10, tubeSeg: 5 })
    // Terminal box, with the power cable dropping to a conduit along the skid
    b.box(0.9, 0.9, 0.55, 'blue', [-4.3, 2.5, 1.35])
    b.box(0.98, 0.98, 0.04, 'blue', [-4.3, 2.5, 1.645])
    for (const x of [-4.68, -3.92]) for (const y of [2.12, 2.88]) b.cyl(0.03, 0.03, 'steel', [x, y, 1.67], { axis: 'z', seg: 6 })
    b.pipe([[-4.3, 2.05, 1.45], [-4.3, 0.82, 1.45], [-4.3, 0.82, 2.0], [6.5, 0.82, 2.0], [6.5, 0.82, 1.5]], 0.045, 'dark', { seg: 8 })
    for (const x of [-5.5, -3.1]) b.box(0.5, 1.0, 2.5, 'dark', [x, 1.1, 0])
    for (const x of [-5.5, -3.1]) for (const z of [-1.1, 1.1]) b.cyl(0.05, 0.1, 'steel', [x, 0.72, z], { seg: 6 })
  } else {
    // Gas turbine in an acoustic enclosure with inlet filter house and exhaust stack
    b.box(6.2, 3.1, 3.2, 'white', [-4.4, 2.2, 0])
    for (const x of [-6.6, -4.4, -2.2]) b.box(0.08, 3.1, 3.24, 'steel', [x, 2.2, 0])
    b.box(1.4, 2.0, 0.06, 'dark', [-4.4, 1.7, 1.62])
    for (const z of [-1.5, 1.5]) for (const x of [-7.8, -5.4]) b.box(0.18, 4.6, 0.18, 'steel', [x, 2.3, z])
    b.box(3.2, 2.4, 3.6, 'white', [-6.6, 5.8, 0])
    for (let i = 0; i < 5; i++) b.box(0.06, 2.0, 3.64, 'steel', [-8.0 + i * 0.7, 5.8, 0])
    b.box(1.6, 1.0, 1.8, 'white', [-6.2, 4.2, 0])
    b.lathe(
      [
        [0.001, 3.7],
        [0.75, 3.7],
        [0.75, 9.3],
        [0.9, 9.3],
        [0.9, 9.6],
        [0.6, 9.6],
      ],
      'silver',
      [-2.3, 0, 0],
      { seg: 20 },
    )
  }
  // Gearbox: split casing with a bolted joint, stiffening ribs, bearing caps, inspection cover and breather
  b.box(2.3, 0.08, 2.4, 'steel', [0, 0.69, 0])
  b.box(1.9, 1.8, 2.0, 'dark', [0, 1.75, 0])
  b.box(2.06, 0.1, 2.16, 'dark', [0, SHAFT_Y, 0])
  for (let i = 0; i < 6; i++) for (const z of [-1.04, 1.04]) b.cyl(0.034, 0.17, 'steel', [-0.8 + i * 0.32, SHAFT_Y, z], { seg: 6 })
  for (let i = 0; i < 6; i++) for (const x of [-0.99, 0.99]) b.cyl(0.034, 0.17, 'steel', [x, SHAFT_Y, -0.8 + i * 0.32], { seg: 6 })
  for (const x of [-0.6, -0.2, 0.2, 0.6]) for (const z of [-1.02, 1.02]) b.box(0.05, 1.3, 0.07, 'dark', [x, 1.55, z])
  for (const x of [-0.98, 0.98]) {
    b.cyl(0.46, 0.1, 'dark', [x, SHAFT_Y, 0], { axis: 'x', seg: 24 })
    b.cyl(0.3, 0.1, 'dark', [x, SHAFT_Y - 0.5, 0.52], { axis: 'x', seg: 20 })
  }
  b.box(1.6, 0.2, 1.7, 'dark', [0, 2.75, 0])
  b.box(0.8, 0.04, 0.6, 'steel', [-0.2, 2.87, 0.25])
  for (const x of [-0.55, 0.15]) for (const z of [0, 0.5]) b.cyl(0.025, 0.03, 'steel', [x, 2.9, z], { seg: 6 })
  b.cyl(0.05, 0.22, 'silver', [0.5, 2.96, -0.5], { seg: 8 })
  b.cyl(0.09, 0.07, 'silver', [0.5, 3.1, -0.5], { seg: 10 })
  for (const x of [-0.6, 0.6]) b.torus(0.08, 0.022, 'steel', [x, 2.92, -0.6], { axis: 'x', seg: 10, tubeSeg: 5 })
  // Coupling guards on their stands
  b.cyl(0.36, 1.1, 'yellow', [-1.47, SHAFT_Y, 0], { axis: 'x', seg: 20 })
  b.cyl(0.36, 0.5, 'yellow', [1.2, SHAFT_Y, 0], { axis: 'x', seg: 20 })
  for (const x of [-1.47, 1.2]) for (const z of [-0.3, 0.3]) b.box(0.06, SHAFT_Y - 0.65, 0.06, 'yellow', [x, (SHAFT_Y + 0.65) / 2, z])
  // Casing pedestals and bearing pedestals
  for (const x of [2.6, 5.4]) b.box(0.6, 0.9, 2.7, 'dark', [x, 1.1, 0])
  for (const x of [2.6, 5.4]) for (const z of [-1.2, 1.2]) b.cyl(0.05, 0.1, 'steel', [x, 0.72, z], { seg: 6 })
  for (const x of [1.55, 6.45]) b.box(0.45, 1.25, 0.9, 'dark', [x, 1.27, 0])
  // Casing drain and vibration junction boxes
  b.pipe([[4, SHAFT_Y - 1.1, 0.4], [4, 0.95, 0.4], [4, 0.95, -1.7]], 0.04, 'silver', { seg: 8 })
  b.valve([4, 0.95, -1.3], 'z', 0.04)
  for (const x of [1.55, 6.45]) {
    b.box(0.3, 0.3, 0.12, 'white', [x, 1.5, 0.52])
    b.pipe([[x, 1.35, 0.52], [x, 0.82, 0.52], [x, 0.82, 2.0]], 0.02, 'dark', { seg: 6 })
  }
  // Lube oil console: reservoir, twin pumps, twin filters, cooler, gauge board
  b.box(4.4, 0.2, 1.9, 'concrete', [-2.8, 0.1, 3.5])
  b.box(3.0, 1.2, 1.4, 'dark', [-3.4, 0.8, 3.5])
  b.box(3.1, 0.05, 1.5, 'dark', [-3.4, 1.42, 3.5])
  for (let i = 0; i < 7; i++) for (const z of [2.8, 4.2]) b.cyl(0.022, 0.03, 'steel', [-4.8 + i * 0.47, 1.46, z], { seg: 6 })
  b.cyl(0.022, 0.8, 'silver', [-1.86, 0.85, 3.9], { seg: 6 })
  for (const y of [0.5, 1.2]) b.cyl(0.02, 0.08, 'steel', [-1.88, y, 3.9], { axis: 'x', seg: 6 })
  for (const x of [-1.5, -0.9]) {
    b.cyl(0.2, 0.9, 'blue', [x, 0.75, 3.2], { seg: 16 })
    b.cyl(0.24, 0.3, 'dark', [x, 0.35, 3.2], { seg: 16 })
    b.cyl(0.21, 0.1, 'dark', [x, 1.25, 3.2], { seg: 16 })
    b.vessel(0.15, 0.5, 'silver', [x, 0.72, 4.0], { seg: 14 })
    b.cyl(0.19, 0.03, 'steel', [x, 0.95, 4.0], { seg: 14 })
    b.box(0.3, 0.24, 0.3, 'dark', [x, 0.32, 4.0])
  }
  b.pipe([[-1.5, 1.13, 4.0], [-1.5, 1.3, 4.0], [-0.9, 1.3, 4.0], [-0.9, 1.13, 4.0]], 0.035, 'silver', { seg: 8, bend: 0.09 })
  b.cyl(0.26, 1.6, 'silver', [-3.4, 1.76, 3.5], { axis: 'x', seg: 20 })
  for (const x of [-4.22, -2.58]) b.cyl(0.3, 0.05, 'steel', [x, 1.76, 3.5], { axis: 'x', seg: 20 })
  for (const x of [-3.9, -2.9]) b.box(0.08, 0.14, 0.5, 'dark', [x, 1.5, 3.5])
  b.pipe([[-1.2, 1.3, 3.2], [-1.2, 1.3, 1.6], [1.5, 1.3, 1.6], [1.5, 1.3, 0.6]], 0.06, 'silver', { seg: 10 })
  b.pipe([[-0.8, 1.1, 3.2], [-0.8, 1.1, 1.9], [6.5, 1.1, 1.9], [6.5, 1.1, 0.6]], 0.06, 'silver', { seg: 10 })
  b.flange([-1.2, 1.3, 2.4], 'z', 0.06)
  b.flange([3, 1.1, 1.9], 'x', 0.06)
  b.valve([-0.1, 1.3, 1.6], 'x', 0.06)
  b.box(0.05, 0.6, 0.05, 'steel', [-4.6, 1.74, 4.05])
  b.box(0.62, 0.36, 0.06, 'white', [-4.6, 2.16, 4.05])
  for (let i = 0; i < 3; i++) {
    b.cyl(0.075, 0.03, 'dark', [-4.79 + i * 0.19, 2.16, 4.09], { axis: 'z', seg: 14 })
    b.cyl(0.058, 0.034, 'white', [-4.79 + i * 0.19, 2.16, 4.092], { axis: 'z', seg: 14 })
  }
  // Seal gas panel with its gauges and tubing runs to both seals
  b.box(0.12, 1.2, 0.12, 'steel', [6.9, 1.2, -1.7])
  b.box(0.3, 1.2, 1.3, 'white', [6.9, 1.9, -1.7])
  for (let i = 0; i < 4; i++) {
    b.cyl(0.085, 0.03, 'dark', [7.06, 2.2, -2.15 + i * 0.3], { axis: 'x', seg: 14 })
    b.cyl(0.066, 0.034, 'white', [7.062, 2.2, -2.15 + i * 0.3], { axis: 'x', seg: 14 })
    b.cyl(0.035, 0.05, 'steel', [7.07, 1.75, -2.15 + i * 0.3], { axis: 'x', seg: 8 })
  }
  b.pipe([[6.8, 1.32, -1.4], [6.8, 1.0, -1.4], [6.3, 1.0, -1.4], [6.3, 1.0, -0.45]], 0.018, 'silver', { seg: 6, bend: 0.06 })
  b.pipe([[6.8, 1.32, -1.95], [6.8, 0.9, -1.95], [1.7, 0.9, -1.95], [1.7, 0.9, -0.45]], 0.018, 'silver', { seg: 6, bend: 0.06 })
  // Local control panel under a sun shade
  b.box(0.35, 1.8, 1.2, 'white', [7.1, 1.55, 1.3])
  b.box(0.02, 0.42, 0.56, 'glass', [7.285, 2.0, 1.3])
  b.box(0.03, 0.5, 0.64, 'dark', [7.277, 2.0, 1.3])
  const lamps: MatKey[] = ['sGreen', 'sGreen', 'yellow', 'sRed']
  lamps.forEach((m, i) => b.cyl(0.035, 0.04, m, [7.29, 1.58, 1.0 + i * 0.2], { axis: 'x', seg: 10 }))
  b.box(0.02, 0.5, 0.9, 'dark', [7.28, 1.1, 1.3])
  b.box(1.0, 0.04, 1.6, 'steel', [7.2, 2.62, 1.3])
  for (const z of [0.56, 2.04]) b.box(0.05, 2.0, 0.05, 'steel', [6.82, 1.63, z])
  const base = b.build()

  const part = (key: string, label: string, note: string, explode: V3, fill: (pb: Builder) => void, more: { spin?: boolean; extra?: (g: THREE.Group) => void; live?: Part['live']; tick?: Part['tick'] } = {}) =>
    kit.add(
      {
        key,
        label,
        note,
        explode,
        pin: TRAIN_PINS[key],
        // A part that turns is centred on the shaft.
        pivot: more.spin ? [0, SHAFT_Y, 0] : undefined,
        spin: more.spin ? { axis: 'x', rate: (open) => (open > 0.02 && sim.assets[id].running ? 2.6 : 0) } : undefined,
        live: more.live,
        tick: more.tick,
      },
      fill,
      more.extra,
    )

  const x0 = 1.8
  const x1 = 6.2
  const mid = (x0 + x1) / 2
  const len = x1 - x0
  const R = 1.15
  const halfShell = (pb: Builder, upper: boolean) => {
    const shell = new THREE.CylinderGeometry(R, R, len, 28, 1, true, upper ? Math.PI : 0, Math.PI)
    shell.rotateZ(-Math.PI / 2)
    shell.translate(mid, SHAFT_Y, 0)
    pb.add(shell, 'casing')
    for (const x of [x0, x1]) {
      const wall = new THREE.RingGeometry(0.34, R, 28, 1, upper ? 0 : Math.PI, Math.PI)
      wall.rotateY(Math.PI / 2)
      wall.translate(x, SHAFT_Y, 0)
      pb.add(wall, 'casing')
    }
    // End flanges, stiffening bands and the end-cover bolt circles
    const t0 = upper ? Math.PI : 0
    const band = (x: number, w: number, rise: number) => {
      const g = new THREE.CylinderGeometry(R + rise, R + rise, w, 28, 1, true, t0, Math.PI)
      g.rotateZ(-Math.PI / 2)
      g.translate(x, SHAFT_Y, 0)
      pb.add(g, 'casing')
      for (const e of [x - w / 2, x + w / 2]) {
        const lip = new THREE.RingGeometry(R, R + rise, 28, 1, upper ? 0 : Math.PI, Math.PI)
        lip.rotateY(Math.PI / 2)
        lip.translate(e, SHAFT_Y, 0)
        pb.add(lip, 'casing')
      }
    }
    band(x0 + 0.11, 0.22, 0.06)
    band(x1 - 0.11, 0.22, 0.06)
    for (const x of [mid - 0.83, mid, mid + 0.83]) band(x, 0.07, 0.035)
    for (const [x, out] of [[x0, -1], [x1, 1]] as const)
      for (let k = 0; k < 9; k++) {
        const a = ((k + 0.5) / 9) * Math.PI - Math.PI / 2
        pb.cyl(0.045, 0.1, 'steel', [x + out * 0.04, SHAFT_Y + (upper ? 1 : -1) * Math.cos(a) * (R - 0.13), Math.sin(a) * (R - 0.13)], { axis: 'x', seg: 6 })
      }
    // Horizontal joint flanges
    const fy = SHAFT_Y + (upper ? 0.07 : -0.07)
    for (const z of [-R - 0.1, R + 0.1]) pb.box(len + 0.1, 0.14, 0.3, 'blue', [mid, fy, z])
    for (let i = 0; i < 9; i++) for (const z of [-R - 0.14, R + 0.14]) pb.cyl(0.05, 0.1, 'steel', [x0 + 0.3 + i * 0.475, fy + (upper ? 0.12 : -0.12), z], { seg: 6 })
    // Diaphragms between stages
    for (let i = 0; i < 4; i++) {
      const d = new THREE.RingGeometry(0.42, R - 0.03, 24, 1, upper ? 0 : Math.PI, Math.PI)
      d.rotateY(Math.PI / 2)
      d.translate(x0 + 0.95 + i * 0.83, SHAFT_Y, 0)
      pb.add(d, 'casing')
    }
  }

  part('upper', 'Upper casing', 'Lifts off at the horizontal joint', [0, 2.2, 0], (pb) => {
    halfShell(pb, true)
    pb.cyl(0.44, 0.5, 'blue', [3, SHAFT_Y + R + 0.05, 0], { seg: 14 })
    pb.cyl(0.4, 0.5, 'blue', [5, SHAFT_Y + R + 0.05, 0], { seg: 14 })
    for (const x of [2.2, 5.8]) pb.torus(0.14, 0.04, 'steel', [x, SHAFT_Y + R + 0.1, 0.5], { axis: 'z', seg: 10, tubeSeg: 5 })
    // Thermowells along the casing, and the maker's plate
    for (const x of [2.5, 4, 5.5]) {
      pb.cyl(0.026, 0.3, 'silver', [x, SHAFT_Y + R * 0.8 + 0.12, -0.7], { seg: 6 })
      pb.box(0.1, 0.1, 0.1, 'white', [x, SHAFT_Y + R * 0.8 + 0.3, -0.7])
    }
    pb.box(0.6, 0.34, 0.02, 'silver', [4, SHAFT_Y + 0.55, R * 0.88 + 0.02])
  })
  part('lower', 'Lower casing', 'Diaphragms and return channels', [0, 0, 0], (pb) => halfShell(pb, false))
  part(
    'rotor',
    'Rotor',
    'Shaft with five impellers',
    [0, 1.1, 0],
    (pb) => {
      pb.cyl(0.16, 5.9, 'silver', [4.0, SHAFT_Y, 0], { axis: 'x', seg: 14 })
      for (let i = 0; i < 5; i++) {
        const x = x0 + 0.53 + i * 0.83
        pb.cyl(0.66, 0.1, 'silver', [x + 0.1, SHAFT_Y, 0], { axis: 'x', seg: 28 })
        pb.cyl(0.66, 0.2, 'silver', [x - 0.05, SHAFT_Y, 0], { axis: 'x', seg: 28, rTop: 0.34 })
        for (let k = 0; k < 10; k++) {
          const g = new THREE.BoxGeometry(0.16, 0.3, 0.03)
          g.translate(x, 0.48, 0)
          g.rotateX((k / 10) * TAU)
          g.translate(0, SHAFT_Y, 0)
          pb.add(g, 'bronze')
        }
      }
      pb.cyl(0.4, 0.3, 'silver', [x1 - 0.35, SHAFT_Y, 0], { axis: 'x', seg: 20 })
    },
    { spin: true },
  )
  part('sealDE', 'Dry gas seal', 'Drive end', [-0.6, 1.1, 0], (pb) => {
    pb.cyl(0.33, 0.3, 'silver', [1.72, SHAFT_Y, 0], { axis: 'x', seg: 18 })
    pb.torus(0.33, 0.03, 'bronze', [1.72, SHAFT_Y, 0], { axis: 'x', seg: 18, tubeSeg: 5 })
  })
  part('sealNDE', 'Dry gas seal', 'Non-drive end', [0.6, 1.1, 0], (pb) => {
    pb.cyl(0.33, 0.3, 'silver', [6.28, SHAFT_Y, 0], { axis: 'x', seg: 18 })
    pb.torus(0.33, 0.03, 'bronze', [6.28, SHAFT_Y, 0], { axis: 'x', seg: 18, tubeSeg: 5 })
  })
  const bearing = (x: number) => (pb: Builder) => {
    pb.cyl(0.44, 0.5, 'dark', [x, SHAFT_Y, 0], { axis: 'x', seg: 20 })
    pb.torus(0.3, 0.06, 'bronze', [x - 0.26, SHAFT_Y, 0], { axis: 'x', seg: 18, tubeSeg: 6 })
    pb.torus(0.3, 0.06, 'bronze', [x + 0.26, SHAFT_Y, 0], { axis: 'x', seg: 18, tubeSeg: 6 })
    pb.box(0.52, 0.1, 1.0, 'dark', [x, SHAFT_Y, 0])
    // Proximity probes at 45° either side of top
    for (const s of [-1, 1]) {
      pb.rod([x, SHAFT_Y + 0.3, s * 0.3], [x, SHAFT_Y + 0.5, s * 0.5], 0.028, 'silver', 6)
      pb.rod([x, SHAFT_Y + 0.5, s * 0.5], [x, SHAFT_Y + 0.56, s * 0.56], 0.045, 'steel', 6)
    }
  }
  // The drive-end bearing has a material of its own, so that it can glow as it overheats.
  const hot = cloneMaterial('dark')
  part('bearingDE', 'Journal bearing', 'Drive end', [-1.3, 1.1, 0], bearing(1.4), {
    extra: (g) =>
      g.traverse((o) => {
        const mesh = o as THREE.Mesh
        if (!mesh.isMesh || mesh.material !== MAT.dark) return
        mesh.material = hot
        mesh.userData.base = hot
        mesh.userData.keep = true
      }),
    tick: (_open, _dt, time) => {
      const heat = THREE.MathUtils.clamp((sim.value(id, 'brgT') - 76) / 26, 0, 1)
      const pulse = 0.75 + 0.25 * Math.sin(time * 5)
      hot.emissive.setRGB(2.4 * heat * pulse, 0.32 * heat * pulse, 0.08 * heat * pulse)
    },
    live: () => {
      const temp = sim.value(id, 'brgT')
      const vib = sim.value(id, 'vib')
      return { text: `${fmt(temp, 0)} °C · ${fmt(vib, 1)} mm/s`, state: temp >= 90 || vib >= 4.5 ? 'critical' : temp >= 78 || vib >= 3.2 ? 'warning' : 'normal' }
    },
  })
  part('bearingNDE', 'Journal bearing', 'Non-drive end', [1.3, 1.1, 0], bearing(6.6))

  return base
}

// ---------------------------------------------------------------- registry

type StaticAsset = Exclude<AssetId, TrainId>

const BUILDERS: Record<StaticAsset, (b: Builder, kit: PartKit) => void> = {
  'SC-101': slugCatcher,
  'V-101': separator,
  'E-201': airCooler,
  'C-301': contactor,
  'C-302': regenerator,
  'H-301': heater,
  'V-401': molSieve,
  'X-501': coldBox,
  'C-501': demethanizer,
  'M-901': metering,
  'T-701': spheres,
  'T-801': tanks,
  'FL-001': flare,
  'E-601': condensers,
  'E-602': mche,
  'T-901': lngTanks,
  'L-901': jettyHead,
  LNGC: carrier,
}

const TRAINS: AssetId[] = ['K-201A', 'K-201B', 'K-901', 'K-601', 'K-602']
export const isCompressor = (id: AssetId): id is TrainId => TRAINS.includes(id)

/** An asset as it stands, and the parts of it that move, fade or show up when it is opened. */
export function buildAsset(id: AssetId): { group: THREE.Group; parts: Part[] } {
  const kit = new PartKit()
  let base: THREE.Group
  if (isCompressor(id)) base = compressorTrain(id === 'K-201A' || id === 'K-201B' ? 'motor' : 'turbine', id, kit)
  else {
    const b = new Builder()
    BUILDERS[id](b, kit)
    base = b.build()
  }
  const group = new THREE.Group()
  group.add(base)
  for (const p of kit.parts) group.add(p.group)
  return { group, parts: kit.parts }
}
