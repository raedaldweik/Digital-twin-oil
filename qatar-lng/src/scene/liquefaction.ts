import * as THREE from 'three'
import { fmt, sim } from '../sim/engine'
import { Builder, type V3 } from './builder'
import { fanBlade } from './equipment'
import { TAU, facing, pol, radialFace } from './geom'
import { cutShell, type PartKit, type PartLive } from './parts'

// ------------------------------------------------ main cryogenic exchanger

/** Bearing of the middle of the opening: it faces the selection view. */
const CUT = facing(20)
const SHELL_HALF = 1.1
const WEDGE_HALF = 0.8
const R_WARM = 2.7
const R_COLD = 2.1
const TUBE = 0.11
const PITCH = 0.4
const LAYER = 0.27
const WARM = { y0: 11.6, y1: 24.6, r: 2.42 }
const COLD = { y0: 31.2, y1: 47.6, r: 1.86 }
const CORE = 0.34

/** The outside of a wound bundle: the tubes of the outer layer, as a many-start helix. */
function coilSurface(r: number, y0: number, y1: number, a0: number, arc: number, hand: 1 | -1): THREE.BufferGeometry {
  const starts = Math.round((TAU * r * Math.tan(0.2)) / PITCH)
  const rows = Math.round(((y1 - y0) / PITCH) * 6)
  const seg = Math.max(8, Math.round((arc / TAU) * 84))
  const pos: number[] = []
  const uv: number[] = []
  const idx: number[] = []
  for (let j = 0; j <= rows; j++) {
    const y = y0 + ((y1 - y0) * j) / rows
    for (let i = 0; i <= seg; i++) {
      const a = a0 + (arc * i) / seg
      const rr = r - TUBE * 0.55 + TUBE * 0.55 * Math.cos(TAU * (y / PITCH - (hand * starts * a) / TAU))
      pos.push(rr * Math.cos(a), y, rr * Math.sin(a))
      uv.push(a * r, y)
    }
  }
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < seg; i++) {
      const p = j * (seg + 1) + i
      idx.push(p, p + seg + 1, p + 1, p + 1, p + seg + 1, p + seg + 2)
    }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

/** A coil-wound bundle with a wedge taken out of it, so that the layers show at the cut. */
function bundle(inner: Builder, o: { y0: number; y1: number; r: number }) {
  const a0 = CUT - WEDGE_HALF
  const a1 = CUT + WEDGE_HALF
  inner.add(coilSurface(o.r, o.y0, o.y1, a1, TAU - (a1 - a0), 1), 'machined')
  const layers: number[] = []
  for (let r = o.r - TUBE; r > CORE + TUBE + 0.06; r -= LAYER) layers.push(r)
  // Each cut face: a dark ground, and on it the end of every tube that the cut went through
  for (const [a, flip] of [[a0, false], [a1, true]] as const) {
    radialFace(inner, a, CORE, o.r - 0.02, o.y0, o.y1, 'scale')
    layers.forEach((r, j) => {
      for (let y = o.y0 + TUBE + (j % 2 ? PITCH / 2 : 0); y < o.y1 - TUBE; y += PITCH) {
        const g = new THREE.CircleGeometry(TUBE, 10)
        g.translate(flip ? -r : r, y, 0.035)
        g.rotateY(flip ? Math.PI - a : -a)
        inner.add(g, 'machined')
      }
    })
  }
  // Top and bottom: the last turn of every layer, and the arms that carry the bundle on the mandrel
  for (const y of [o.y0, o.y1]) for (const r of layers) inner.torus(r, TUBE, 'machined', [0, y, 0], { seg: 56, tubeSeg: 6, start: a1, arc: TAU - (a1 - a0) })
  for (let k = 0; k < 8; k++) {
    const a = a1 + ((k + 0.5) / 8) * (TAU - (a1 - a0))
    inner.beam(pol(CORE, a, o.y1 + 0.32), pol(o.r + 0.12, a, o.y1 + 0.32), 0.1, 0.3, 'liner')
    inner.beam(pol(CORE, a, o.y0 - 0.3), pol(o.r + 0.12, a, o.y0 - 0.3), 0.1, 0.26, 'liner')
  }
  // The tubes leave the winding in groups and run to the tubesheets on the shell
  for (let k = 0; k < 4; k++) {
    const a = a1 + ((k + 0.5) / 4) * (TAU - (a1 - a0))
    for (const s of [-1, 1]) {
      const y = s > 0 ? o.y1 : o.y0
      inner.pipe([pol(o.r * 0.62, a, y + s * 0.1), pol(o.r * 0.62, a, y + s * 1.25), pol(o.r + 0.3, a, y + s * 1.25)], 0.2, 'machined', { seg: 10 })
    }
  }
}

/** A ring of spray nozzles that spreads the refrigerant over the top of a bundle. */
function sprayRing(inner: Builder, y: number, r: number, feedAz: number, shellR: number) {
  inner.torus(r, 0.09, 'machined', [0, y, 0], { seg: 48, tubeSeg: 6 })
  inner.torus(r * 0.45, 0.07, 'machined', [0, y, 0], { seg: 32, tubeSeg: 6 })
  for (let k = 0; k < 6; k++) {
    const a = feedAz + (k / 6) * TAU
    inner.rod(pol(CORE, a, y), pol(r, a, y), 0.06, 'machined', 6)
  }
  for (let k = 0; k < 18; k++) {
    const a = (k / 18) * TAU
    inner.cyl(0.05, 0.16, 'bronze', pol(r, a, y - 0.14), { seg: 6 })
    if (k % 2 === 0) inner.cyl(0.05, 0.16, 'bronze', pol(r * 0.45, a, y - 0.14), { seg: 6 })
  }
  inner.pipe([pol(r, feedAz, y), pol(shellR - 0.1, feedAz, y)], 0.12, 'machined', { seg: 8 })
}

/**
 * The main cryogenic heat exchanger: a 47 m aluminium tower in which the gas
 * turns to liquid. Opened up, a third of the shell comes away and a wedge is
 * cut out of each wound bundle, so that the layers of tube show.
 */
export function mche(b: Builder, kit: PartKit) {
  const door = new Builder()
  const inner = new Builder()
  const frame = new Builder()
  // Foundation and skirt
  b.cyl(4.4, 0.6, 'concrete', [0, 0.3, 0], { seg: 8 })
  b.cyl(R_WARM, 5.0, 'white', [0, 3.1, 0], { seg: 40 })
  b.torus(R_WARM + 0.04, 0.09, 'steel', [0, 0.7, 0], { seg: 40, tubeSeg: 5 })
  for (let k = 0; k < 16; k++) b.cyl(0.07, 0.3, 'steel', pol(R_WARM + 0.22, (k / 16) * TAU, 0.75), { seg: 6 })
  b.box(0.1, 2.0, 1.1, 'dark', pol(R_WARM, CUT + Math.PI, 1.9), -(CUT + Math.PI))
  // Shell: bottom head, warm section, reducer, cold section, top head
  const profile: [number, number][] = []
  for (let i = 0; i <= 7; i++) {
    const a = (i / 7) * (Math.PI / 2)
    profile.push([Math.max(0.0001, R_WARM * Math.sin(a)), 6.0 - (R_WARM / 2) * Math.cos(a)])
  }
  profile.push([R_WARM, 26.2], [R_COLD, 29], [R_COLD, 50.4])
  for (let i = 6; i >= 0; i--) {
    const a = (i / 7) * (Math.PI / 2)
    profile.push([Math.max(0.0001, R_COLD * Math.sin(a)), 50.4 + (R_COLD / 2) * Math.cos(a)])
  }
  const s0 = CUT - SHELL_HALF
  const s1 = CUT + SHELL_HALF
  cutShell({ base: b, door, inner, profile, band: [10.6, 49.8], sector: [s0, s1], mat: 'cladding', pos: [0, 0, 0], seg: 48, wall: 0.16, face: 'lag' })
  // Cladding bands
  for (let y = 8.2; y < 50; y += 2.6) {
    const r = (y < 26.2 ? R_WARM : y < 29 ? R_WARM - ((y - 26.2) / 2.8) * (R_WARM - R_COLD) : R_COLD) + 0.012
    const cut = y > 10.6 && y < 49.8
    b.torus(r, 0.03, 'steel', [0, y, 0], cut ? { seg: 40, tubeSeg: 4, start: s1, arc: TAU - (s1 - s0) } : { seg: 40, tubeSeg: 4 })
    if (cut) door.torus(r, 0.03, 'steel', [0, y, 0], { seg: 24, tubeSeg: 4, start: s0, arc: s1 - s0 })
  }
  // Nozzles the streams land on: feed (west), refrigerant in (south) and out (north), LNG off the top
  b.nozzle([-R_WARM + 0.1, 7.2, 0], 'x', 0.7, 0.5, 'cladding')
  b.nozzle([0, 8.4, R_WARM - 0.1], 'z', 0.7, 0.42, 'cladding')
  b.nozzle([0, 8.4, -R_WARM + 0.1], 'z', 0.7, 0.6, 'cladding')
  b.cyl(0.42, 2.0, 'cladding', [0, 52.2, 0], { seg: 16 })
  b.flange([0, 53.2, 0], 'y', 0.42)
  // Expansion valves on the back: the refrigerant leaves the tubes, flashes across a valve and returns to the shell as spray
  const back = CUT + Math.PI
  for (const [y0, y1, r0, r1, off] of [[25.2, 26.6, R_WARM, R_WARM - 0.35, -0.5], [48.4, 49.5, R_COLD, R_COLD, 0.5]] as const) {
    const a = back + off
    const out = (r: number, y: number): V3 => pol(r, a, y)
    b.pipe([out(r0 - 0.1, y0), out(r0 + 1.5, y0), out(r0 + 1.5, y1 + 1.6), out(r1 + 0.6, y1 + 1.6), out(r1 + 0.6, y1), out(r1 - 0.1, y1)], 0.2, 'cladding', { seg: 10 })
    b.at(out(r0 + 1.5, (y0 + y1) / 2 + 0.6), 0, () => b.valve([0, 0, 0], 'y', 0.2))
  }
  // Light refrigerant riser, clamped up the back of the shell from the warm end to the cold end
  b.pipe([pol(R_WARM - 0.1, back + 0.15, 9.2), pol(R_WARM + 0.9, back + 0.15, 9.2), pol(R_WARM + 0.9, back + 0.15, 30.4), pol(R_COLD - 0.1, back + 0.15, 30.4)], 0.24, 'cladding', { seg: 10 })
  b.pipe([pol(R_WARM - 0.1, back - 0.2, 8.0), pol(R_WARM + 1.3, back - 0.2, 8.0), pol(R_WARM + 1.3, back - 0.2, 10.2)], 0.16, 'cladding', { seg: 8 })
  for (let y = 12; y < 30; y += 4.5) b.beam(pol(R_WARM, back + 0.15, y), pol(R_WARM + 0.9, back + 0.15, y), 0.08, 0.08, 'steel')

  // Structure, platforms and stairs. They step out of the way when the unit is opened.
  const lv = [6, 12, 18, 24, 30, 36, 42, 48, 54]
  for (const x of [-5, 5]) for (const z of [-5, 5]) {
    frame.box(1.1, 0.5, 1.1, 'concrete', [x, 0.25, z])
    frame.box(0.44, 54.4, 0.44, 'steel', [x, 27.6, z])
  }
  for (const y of lv) {
    for (const s of [-5, 5]) {
      frame.box(10, 0.4, 0.3, 'steel', [0, y - 0.2, s])
      frame.box(0.3, 0.4, 10, 'steel', [s, y - 0.2, 0])
    }
  }
  for (let i = 0; i < lv.length; i++) {
    const y0 = i === 0 ? 0.5 : lv[i - 1]
    const y1 = lv[i] - 0.4
    // Bracing on the two faces away from the stairs
    frame.rod([-5, y0, -5], [5, y1, -5], 0.07, 'steel')
    frame.rod([5, y0, -5], [-5, y1, -5], 0.07, 'steel')
    frame.rod([5, y0, -5], [5, y1, 5], 0.07, 'steel')
    frame.rod([5, y0, 5], [5, y1, -5], 0.07, 'steel')
  }
  for (const y of [12, 30, 42]) {
    const r = y < 27 ? R_WARM : R_COLD
    frame.ringPlatform(y, r + 0.25, r + 1.9, 0, TAU)
    for (const a of [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4]) frame.beam(pol(r + 1.8, a, y - 0.2), pol(6.9, a, y - 0.2), 0.16, 0.24, 'steel')
    frame.platform(1.4, 2.0, [0, y, 4.1], { e: true, w: true })
    for (const a of [0.4, 2.0, 3.6, 5.2]) frame.lamp(pol(r + 1.7, a, y))
  }
  frame.platform(10.6, 10.6, [0, 54, 0], { n: true, s: true, e: true, w: true })
  for (const x of [-4.6, 4.6]) for (const z of [-4.6, 4.6]) frame.lamp([x, 54, z], 3)
  frame.stairTower([0, 0, 7.5], 18, 0)
  for (const y of [12, 30, 42, 54]) frame.box(1.4, 0.08, 1.4, 'grating', [y % 12 === 6 ? -2.4 : 2.4, y - 0.04, 5.6])
  // Guides that hold the rundown line off the east face
  for (const y of [12, 24, 36, 48]) frame.beam([5, y - 0.2, 0], [6.1, y - 0.2, 0], 0.16, 0.2, 'steel')
  kit.add({ key: 'frame', fade: 0 }, frame)
  kit.add({ key: 'shell', fade: 0 }, door)

  // ---- inside
  inner.cyl(CORE, 42.6, 'liner', [0, 28.5, 0], { seg: 20 })
  bundle(inner, WARM)
  bundle(inner, COLD)
  sprayRing(inner, WARM.y1 + 1.5, 1.5, CUT + Math.PI - 0.35, R_WARM)
  sprayRing(inner, COLD.y1 + 1.35, 1.15, CUT + Math.PI + 0.5, R_COLD)
  // Collector between the bundles: gathers the liquid that falls off the cold bundle and spreads it again
  const c0 = CUT + SHELL_HALF
  inner.cyl(R_COLD - 0.14, 0.08, 'liner', [0, 29.9, 0], { seg: 40 })
  for (let k = 0; k < 10; k++) inner.cyl(0.16, 0.5, 'liner', pol(1.2, c0 + ((k + 0.5) / 10) * TAU, 30.2), { seg: 10 })
  inner.cyl(R_WARM - 0.2, 0.06, 'grating', [0, 10.2, 0], { seg: 40 })
  kit.add({ key: 'inside', inner: true }, inner)

  const state = (v: number, hi: number, hihi: number): PartLive['state'] => (v >= hihi ? 'critical' : v >= hi ? 'warning' : 'normal')
  const v = (tag: string) => sim.value('E-602', tag)
  // Left and right are as the selection view sees them.
  kit.label('cold', 'Cold bundle', 'The gas leaves as liquid at the top', { at: pol(COLD.r, CUT - 0.95, 41), dir: 'right', len: 44 }, () => ({
    text: `LNG out ${fmt(v('tlng'), 1)} °C · approach ${fmt(v('app'), 1)} K`,
    state: state(v('app'), 5, 7),
  }))
  kit.label('warm', 'Warm bundle', 'Precooled gas enters at the bottom', { at: pol(WARM.r, CUT - 0.95, 17), dir: 'right', len: 44 }, () => ({ text: `Feed in ${fmt(v('tfeed'), 1)} °C` }))
  kit.label('tubes', 'Tube layers', 'Aluminium tubes, wound in layers on the mandrel', { at: pol(1.5, CUT + WEDGE_HALF, 37), dir: 'left', len: 56 }, () => ({
    text: `Pressure drop ${fmt(v('dp'), 1)} bar`,
    state: state(v('dp'), 4.1, 4.8),
  }))
  kit.label('spray', 'Refrigerant spray', 'Flashed refrigerant rains down over the tubes', { at: pol(1.15, CUT + 0.4, COLD.y1 + 1.35), dir: 'left', len: 84 }, () => ({ text: `${fmt(v('tmr'), 1)} °C` }))
  kit.label('mandrel', 'Mandrel', 'The core the tubes are wound on', { at: [0, 28, 0], dir: 'left', len: 110 })
  kit.label('mshell', 'Pressure shell', 'Aluminium, under insulation and cladding', { at: pol(R_WARM, CUT + SHELL_HALF, 15), dir: 'left', len: 40 })
}

// ------------------------------------------------------ refrigerant condensers

const BANK_FANS_X = [-21, -15, -9, -3, 3, 9, 15, 21]
const BANK_FANS_Z = [-4.6, 4.6]
const BANK_FAN_Y = 13.0

/**
 * Air-cooled condenser bank on its own structure: sixteen fans in two rows,
 * the mixed refrigerant on the north half and the propane on the south.
 */
export function condensers(b: Builder, kit: PartKit) {
  const colsX = [-24, -12, 0, 12, 24]
  const colsZ = [-9.4, 0, 9.4]
  for (const x of colsX)
    for (const z of colsZ) {
      b.box(1.0, 0.5, 1.0, 'concrete', [x, 0.25, z])
      b.box(0.4, 9.1, 0.4, 'steel', [x, 5.05, z])
    }
  for (const z of colsZ) b.box(48.4, 0.4, 0.3, 'steel', [0, 9.5, z])
  for (let x = -24; x <= 24.01; x += 6) b.box(0.3, 0.4, 19.2, 'steel', [x, 9.5, 0])
  for (const z of [-9.4, 9.4])
    for (const [x0, x1] of [[-24, -12], [12, 24]]) {
      b.rod([x0, 0.6, z], [x1, 9.2, z], 0.08, 'steel')
      b.rod([x1, 0.6, z], [x0, 9.2, z], 0.08, 'steel')
    }
  for (const x of [-24, 24])
    for (const [z0, z1] of [[-9.4, 0], [0, 9.4]]) {
      b.rod([x, 0.6, z0], [x, 9.2, z1], 0.08, 'steel')
      b.rod([x, 0.6, z1], [x, 9.2, z0], 0.08, 'steel')
    }
  for (const bz of BANK_FANS_Z) {
    // Tube bundle: four rows of finned tubes between side frames
    for (let r = 0; r < 4; r++)
      for (let i = 0; i < 52 - (r % 2); i++) {
        const z = bz - 4.08 + i * 0.16 + (r % 2) * 0.08
        b.cyl(0.058, 47.2, 'silver', [0.1, 10.08 + r * 0.2, z], { axis: 'x', seg: 6, open: true })
      }
    for (const s of [-1, 1]) b.box(47.4, 1.0, 0.12, 'steel', [0.1, 10.4, bz + s * 4.24])
    for (let x = -21; x <= 21.01; x += 3) b.box(0.07, 0.9, 8.4, 'steel', [x, 10.4, bz])
    // Headers at both ends, with the nozzles the refrigerant lines land on
    for (const s of [-1, 1]) b.box(0.9, 1.9, 8.6, 'white', [s * 24.05 + 0.1, 10.85, bz])
    b.nozzle([-24.35, 11.6, bz + (bz < 0 ? 1.1 : -1.1)], 'x', 0.5, 0.5, 'white')
    b.nozzle([-24.35, 10.2, bz + (bz < 0 ? -0.9 : 0.9)], 'x', 0.5, 0.4, 'white')
    // Plenum over each fan bay, the fan ring on it, the guard, and the motor under the bundle
    for (const fx of BANK_FANS_X) {
      for (const s of [-1, 1]) {
        b.box(0.05, 1.5, 8.5, 'white', [fx + s * 2.97, 11.75, bz])
        b.box(5.94, 1.5, 0.05, 'white', [fx, 11.75, bz + s * 4.24])
      }
      const plate = new THREE.Shape()
      plate.moveTo(-3, -4.26)
      plate.lineTo(3, -4.26)
      plate.lineTo(3, 4.26)
      plate.lineTo(-3, 4.26)
      plate.closePath()
      const hole = new THREE.Path()
      hole.absarc(0, 0, 2.3, 0, TAU, true)
      plate.holes.push(hole)
      const g = new THREE.ExtrudeGeometry(plate, { depth: 0.05, bevelEnabled: false, curveSegments: 36 })
      g.rotateX(-Math.PI / 2)
      g.translate(fx, 12.5, bz)
      b.add(g, 'white')
      b.lathe([[2.3, 0], [2.46, 0], [2.46, 0.8], [2.3, 0.8], [2.3, 0]], 'white', [fx, 12.55, bz], { seg: 40 })
      b.torus(2.46, 0.035, 'steel', [fx, 13.35, bz], { seg: 40, tubeSeg: 5 })
      for (const r of [0.6, 1.5, 2.42]) b.torus(r, 0.018, 'steel', [fx, 13.42, bz], { seg: 32, tubeSeg: 4 })
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * TAU
        b.rod([fx + Math.cos(a) * 0.6, 13.42, bz + Math.sin(a) * 0.6], [fx + Math.cos(a) * 2.42, 13.42, bz + Math.sin(a) * 2.42], 0.014, 'steel', 4)
      }
      b.cyl(0.32, 0.9, 'blue', [fx, 9.0, bz], { seg: 16 })
      b.box(1.2, 0.08, 1.0, 'steel', [fx, 9.5, bz])
    }
  }
  // Walkways down both sides and across both ends, with access at the east end
  for (const z of [-10.6, 10.6]) for (const x of [-18, -6, 6, 18]) b.platform(12, 1.3, [x, 9.9, z], z < 0 ? { n: true } : { s: true })
  b.platform(1.3, 22.5, [25.6, 9.9, 0], { e: true })
  b.stairTower([28.8, 0, 6], 3, Math.PI / 2)
  b.box(1.2, 0.08, 1.4, 'grating', [26.8, 8.96, 3.6])

  // One speed for the whole bank, eased once a frame by the first fan.
  let speed = 6.4
  BANK_FANS_Z.forEach((bz, row) =>
    BANK_FANS_X.forEach((fx, i) => {
      kit.add(
        {
          key: `fan${row}${i}`,
          pivot: [fx, BANK_FAN_Y, bz],
          spin: {
            axis: 'y',
            rate: (_open, dt) => {
              if (row === 0 && i === 0) speed += ((sim.assets['E-601'].running ? 5.2 + 1.6 * sim.lng : 0) - speed) * Math.min(1, dt * 0.6)
              return (row ? -1 : 1) * speed
            },
          },
        },
        (pb) =>
          pb.at([fx, BANK_FAN_Y, bz], (i * 0.7 + row) % TAU, () => {
            pb.cyl(0.4, 0.28, 'steel', [0, 0, 0], { seg: 16 })
            for (let k = 0; k < 5; k++) fanBlade(pb, (k / 5) * TAU, 1.95)
            pb.cyl(0.06, 3.3, 'silver', [0, -1.9, 0], { seg: 8 })
          }),
      )
    }),
  )
}
