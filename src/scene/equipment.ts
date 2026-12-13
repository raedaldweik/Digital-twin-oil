import * as THREE from 'three'
import { Builder, type V3 } from './builder'
import type { MatKey } from './materials'
import type { AssetId } from '../sim/types'
import { dressColumn } from './dressing'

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

function separator(b: Builder) {
  for (const x of [-3.6, 3.6]) {
    b.box(1.0, 1.7, 3.4, 'concrete', [x, 0.85, 0])
    b.box(0.5, 0.55, 3.0, 'steel', [x, 1.95, 0])
  }
  b.vessel(1.9, 11, 'white', [0, 3.6, 0], { axis: 'x', seg: 32 })
  for (const x of [-5.4, 5.4]) b.torus(1.91, 0.04, 'steel', [x, 3.6, 0], { axis: 'x', seg: 32, tubeSeg: 4 })
  // Liquid boot and outlet
  b.cyl(0.55, 1.3, 'white', [3, 1.3, 0])
  b.sphere(0.55, 'white', [3, 0.66, 0], [1, 0.5, 1], 14)
  b.cyl(0.26, 0.35, 'white', [3, 1.4, 0.55], { axis: 'z', seg: 10 })
  // Top nozzles under the stream flanges
  b.cyl(0.52, 0.5, 'white', [-4.5, 5.3, 0], { seg: 14 })
  b.cyl(0.52, 0.5, 'white', [4, 5.3, 0], { seg: 14 })
  // Manway
  b.cyl(0.45, 0.4, 'white', [-6.6, 3.6, 0], { axis: 'x', seg: 14 })
  b.cyl(0.62, 0.1, 'steel', [-6.85, 3.6, 0], { axis: 'x', seg: 16 })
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
  b.cyl(0.07, 3.2, 'steel', [6.25, 3.6, 1.0], { seg: 6 })
  b.box(0.22, 0.3, 0.22, 'blue', [6.25, 4.6, 1.2])
  b.box(0.22, 0.3, 0.22, 'blue', [6.25, 2.7, 1.2])
  b.box(0.12, 1.4, 0.12, 'steel', [-2, 0.7, 2.4])
  b.box(0.6, 0.8, 0.25, 'white', [-2, 1.6, 2.4])
}

// --------------------------------------------------------------- air cooler

export const FAN_X = [-6.75, -2.25, 2.25, 6.75]
export const FAN_Y = 10.25

function airCooler(b: Builder) {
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
  // Tube bundle and headers
  b.box(18, 0.75, 5.0, 'silver', [0, 8.4, 0])
  for (const z of [-2.56, 2.56]) b.box(18, 0.9, 0.12, 'steel', [0, 8.4, z])
  for (let i = -8; i <= 8; i++) b.box(0.06, 0.8, 5.05, 'steel', [i * 1.05, 8.4, 0])
  for (const s of [-1, 1]) {
    b.box(0.9, 1.0, 5.2, 'white', [s * 9.45, 8.4, 0])
    b.cyl(0.45, 0.5, 'white', [s * 10.15, 8.4, 0], { axis: 'x', seg: 14 })
  }
  // Plenums and fan rings
  for (const fx of FAN_X) {
    b.box(4.3, 1.1, 4.9, 'white', [fx, 9.35, 0])
    b.lathe([[1.86, 0], [2.0, 0], [2.0, 0.7], [1.86, 0.7], [1.86, 0]], 'white', [fx, 9.9, 0], { seg: 32 })
    b.cyl(1.86, 0.04, 'dark', [fx, 9.93, 0], { seg: 32 })
    b.rod([fx - 2, 10.62, 0], [fx + 2, 10.62, 0], 0.035, 'steel', 5)
    b.rod([fx, 10.62, -2], [fx, 10.62, 2], 0.035, 'steel', 5)
  }
  // Walkways and access
  b.platform(19.8, 1.1, [0, 7.7, 3.2], { s: true, e: true, w: true })
  b.platform(19.8, 1.1, [0, 7.7, -3.2], { n: true, e: true, w: true })
  b.ladder(9.0, 3.9, 0, 7.7, 0)
}

export function fanRotor(): THREE.Group {
  const b = new Builder()
  b.cyl(0.34, 0.32, 'steel', [0, 0, 0], { seg: 12 })
  for (let k = 0; k < 6; k++) {
    const g = new THREE.BoxGeometry(1.45, 0.045, 0.44)
    g.rotateX(0.34)
    g.translate(1.05, 0, 0)
    g.rotateY((k * TAU) / 6)
    b.add(g, 'steel')
  }
  return b.build(false)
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
}

function column(b: Builder, spec: ColumnSpec) {
  const first = spec.sections[0]
  const last = spec.sections[spec.sections.length - 1]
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
  b.lathe(profile, spec.mat, [0, 0, 0], { seg: 36 })

  const radiusAt = (y: number) => {
    for (const s of spec.sections) if (y >= s.y0 && y <= s.y1) return s.r
    return y < first.y0 ? first.r : last.r
  }
  for (const s of spec.sections) for (let y = s.y0 + 1.2; y < s.y1 - 0.4; y += 2.6) b.torus(s.r + 0.012, 0.032, 'steel', [0, y, 0], { seg: 36, tubeSeg: 4 })

  let prev = 0.5
  for (const p of spec.platforms) {
    b.ringPlatform(p.y, p.r, p.r + 1.3, p.gap + 0.36, TAU - 0.72)
    const R = p.r + 0.74
    b.ladder(Math.cos(p.gap) * R, Math.sin(p.gap) * R, prev, p.y + 1.1, Math.PI / 2 - p.gap)
    prev = p.y
  }
  for (const m of spec.manways) {
    const r = radiusAt(m.y)
    b.at([0, m.y, 0], -m.az, () => {
      b.cyl(0.36, 0.5, spec.mat, [r + 0.2, 0, 0], { axis: 'x', seg: 14 })
      b.cyl(0.5, 0.1, 'steel', [r + 0.48, 0, 0], { axis: 'x', seg: 16 })
    })
  }
  const top = last.y1 + last.r / 2
  const dx = Math.cos(spec.davitAz) * last.r * 0.7
  const dz = Math.sin(spec.davitAz) * last.r * 0.7
  b.rod([dx, top - 0.4, dz], [dx, top + 2.0, dz], 0.07, 'steel')
  b.rod([dx, top + 2.0, dz], [dx * 2.6, top + 2.0, dz * 2.6], 0.055, 'steel')
  dressColumn(b, { y0: first.y0, y1: last.y1, r: first.r, rMax: Math.max(...spec.sections.map((q) => q.r)), top, bearing: spec.bank, shift: spec.bankShift })
}

function contactor(b: Builder) {
  column(b, {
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
  })
  // Stubs where streams meet the shell
  b.cyl(0.47, 0.5, 'cladding', [-1.75, 6, 0], { axis: 'x', seg: 12 })
  b.cyl(0.3, 0.5, 'cladding', [0, 24, 1.75], { axis: 'z', seg: 12 })
  b.cyl(0.3, 0.4, 'white', [1.7, 2, 0], { axis: 'x', seg: 12 })
  b.pump([4.5, 0, -3.2], 0)
  b.pump([4.5, 0, -5.0], 0)
}

function regenerator(b: Builder) {
  column(b, {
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
}

function demethanizer(b: Builder) {
  column(b, {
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
}

// ------------------------------------------------------------------- heater

function heater(b: Builder) {
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + 0.39
    b.box(0.9, 0.3, 0.9, 'concrete', [Math.cos(a) * 2.9, 0.15, Math.sin(a) * 2.9])
    b.cyl(0.2, 1.9, 'steel', [Math.cos(a) * 2.9, 1.25, Math.sin(a) * 2.9], { seg: 8 })
    b.cyl(0.26, 0.9, 'dark', [Math.cos(a + 0.39) * 1.8, 1.75, Math.sin(a + 0.39) * 1.8], { seg: 10 })
  }
  // Radiant firebox, breeching, convection box and stack
  b.lathe(
    [
      [0.001, 2.0],
      [3.2, 2.0],
      [3.2, 12.0],
      [1.9, 13.8],
      [0.001, 13.8],
    ],
    'white',
    [0, 0, 0],
    { seg: 36 },
  )
  for (const y of [4.5, 7, 9.5, 11.9]) b.torus(3.21, 0.06, 'steel', [0, y, 0], { seg: 36, tubeSeg: 4 })
  b.box(3.6, 4.4, 3.2, 'white', [0, 15.9, 0])
  for (const y of [14.4, 15.9, 17.4]) b.box(3.7, 0.12, 3.3, 'steel', [0, y, 0])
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
    b.at([0, 3.4, 0], -a, () => b.box(0.14, 0.5, 0.5, 'dark', [3.22, 0, 0]))
  }
  // Coil nozzles
  b.cyl(0.33, 0.5, 'white', [-3.1, 5.5, -1.2], { axis: 'x', seg: 12 })
  b.cyl(0.33, 0.5, 'white', [-3.1, 2.6, 1.2], { axis: 'x', seg: 12 })
  // Platforms and ladders
  b.ringPlatform(12.1, 3.2, 4.5, 0.9, TAU - 0.7)
  b.ladder(Math.cos(0.55) * 3.95, Math.sin(0.55) * 3.95, 0, 13.2, Math.PI / 2 - 0.55)
  b.platform(5.4, 1.2, [0, 18.05, 2.2], { s: true, e: true, w: true })
  b.ladder(2.3, 2.95, 12.1, 18.05, 0)
  b.ringPlatform(26.5, 0.85, 1.95, 0.5, TAU - 0.9)
  b.ladder(Math.cos(0.05) * 1.78, Math.sin(0.05) * 1.78, 18.1, 27.6, Math.PI / 2 - 0.05)
  // Fuel gas skid
  b.box(3.2, 0.25, 1.8, 'concrete', [5.6, 0.125, -1.5])
  b.pipe([[4.4, 1.0, -1.5], [6.6, 1.0, -1.5], [6.6, 1.0, 0.6], [3.4, 1.0, 0.6]], 0.12, 'white')
  b.valve([5.4, 1.0, -1.5], 'x', 0.12)
  b.box(0.7, 1.5, 0.4, 'white', [6.7, 1.0, -2.1])
}

// ------------------------------------------------------- mol sieve dehydration

function molSieve(b: Builder) {
  for (const x of [-6, 0, 6]) {
    b.cyl(2.5, 0.4, 'concrete', [x, 0.2, 0], { seg: 8 })
    b.cyl(1.68, 2.6, 'white', [x, 1.6, 0], { seg: 28 })
    b.vessel(1.7, 8, 'cladding', [x, 6.5, 0], { seg: 32 })
    for (const y of [4, 6.5, 9]) b.torus(1.712, 0.032, 'steel', [x, y, 0], { seg: 32, tubeSeg: 4 })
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
}

// ------------------------------------------------- cold box and turboexpander

function coldBox(b: Builder) {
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
  // Lines between the exchanger and the expander
  b.pipe([[cx + 3.0, 3.4, 1.4], [3.4, 3.4, 1.4], [3.4, 2.5, 1.4]], 0.3, 'silver')
  b.pipe([[cx + 3.0, 6.2, 2.0], [6.4, 6.2, 2.0], [6.4, 2.6, 2.0]], 0.3, 'silver')
  b.pipe([[cx + 3.0, 9.0, -1.2], [2.0, 9.0, -1.2], [2.0, 9.0, -4.2], [2.0, 1.0, -4.2]], 0.26, 'silver')
  b.valve([2.0, 4.5, -4.2], 'y', 0.26)
  // Expander-compressor skid
  b.box(6.2, 0.3, 3.8, 'concrete', [5.5, 0.15, 1.6])
  b.box(5.8, 0.25, 3.3, 'steel', [5.5, 0.42, 1.6])
  for (const x of [4.3, 6.7]) b.box(0.5, 0.75, 1.3, 'dark', [x, 0.93, 2.0])
  b.sphere(0.85, 'silver', [4.4, 1.85, 2.0], [0.75, 1, 1], 20)
  b.sphere(0.85, 'silver', [6.5, 1.85, 2.0], [0.75, 1, 1], 20)
  b.cyl(0.42, 1.4, 'dark', [5.45, 1.85, 2.0], { axis: 'x', seg: 16 })
  b.cyl(0.42, 1.5, 'silver', [7.75, 1.8, 2.0], { axis: 'x', seg: 14 })
  b.cyl(0.3, 0.9, 'silver', [3.4, 2.2, 1.4], { seg: 12 })
  b.box(2.2, 1.1, 0.9, 'dark', [5.2, 1.1, 0.25])
  b.cyl(0.25, 1.0, 'blue', [6.9, 1.0, 0.3], { axis: 'x', seg: 10 })
  b.box(0.3, 1.7, 1.1, 'white', [8.2, 1.4, 0.4])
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

export interface CompressorPart {
  key: string
  label: string
  note: string
  group: THREE.Group
  /** Resting position of the part group. */
  home: V3
  /** Offset applied in the exploded view. */
  explode: V3
  /** Where to anchor the part label, in the train's local frame. */
  anchor: V3
  spin?: boolean
}

export const SHAFT_Y = 2.3

/** Compressor train along local X. Returns the fixed skid plus the separable casing internals. */
export function compressorTrain(driver: 'motor' | 'turbine'): { base: THREE.Group; parts: CompressorPart[] } {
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

  const parts: CompressorPart[] = []
  const part = (key: string, label: string, note: string, explode: V3, anchor: V3, fill: (pb: Builder) => void, spin = false) => {
    const pb = new Builder()
    fill(pb)
    const group = pb.build()
    group.name = key
    if (spin) {
      // Re-centre on the shaft so the part can rotate about it.
      group.traverse((o) => (o as THREE.Mesh).isMesh && (o as THREE.Mesh).geometry.translate(0, -SHAFT_Y, 0))
      group.position.y = SHAFT_Y
    }
    parts.push({ key, label, note, group, explode, anchor, spin, home: [0, spin ? SHAFT_Y : 0, 0] })
  }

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

  part('upper', 'Upper casing', 'Lifts off at the horizontal joint', [0, 2.2, 0], [mid, SHAFT_Y + R + 0.2, 0], (pb) => {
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
  part('lower', 'Lower casing', 'Diaphragms and return channels', [0, 0, 0], [mid, SHAFT_Y - 0.7, R + 0.2], (pb) => halfShell(pb, false))
  part(
    'rotor',
    'Rotor',
    'Shaft with five impellers',
    [0, 1.1, 0],
    [mid, SHAFT_Y + 0.7, 0],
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
    true,
  )
  part('sealDE', 'Dry gas seal', 'Drive end', [-0.6, 1.1, 0], [1.72, SHAFT_Y + 0.4, 0], (pb) => {
    pb.cyl(0.33, 0.3, 'silver', [1.72, SHAFT_Y, 0], { axis: 'x', seg: 18 })
    pb.torus(0.33, 0.03, 'bronze', [1.72, SHAFT_Y, 0], { axis: 'x', seg: 18, tubeSeg: 5 })
  })
  part('sealNDE', 'Dry gas seal', 'Non-drive end', [0.6, 1.1, 0], [6.28, SHAFT_Y + 0.4, 0], (pb) => {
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
  part('bearingDE', 'Journal bearing', 'Drive end', [-1.3, 1.1, 0], [1.4, SHAFT_Y + 0.5, 0], bearing(1.4))
  part('bearingNDE', 'Journal bearing', 'Non-drive end', [1.3, 1.1, 0], [6.6, SHAFT_Y + 0.5, 0], bearing(6.6))

  return { base, parts }
}

// ---------------------------------------------------------------- registry

type StaticAsset = Exclude<AssetId, 'K-201A' | 'K-201B' | 'K-901'>

const BUILDERS: Record<StaticAsset, (b: Builder) => void> = {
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
}

export function buildStaticAsset(id: StaticAsset): THREE.Group {
  const b = new Builder()
  BUILDERS[id](b)
  return b.build()
}

export const isCompressor = (id: AssetId): id is 'K-201A' | 'K-201B' | 'K-901' => id === 'K-201A' || id === 'K-201B' || id === 'K-901'
