import * as THREE from 'three'
import { fmt, sim } from '../sim/engine'
import { Builder, type V3 } from './builder'
import { TAU, arcRail, facing, pol, radialFace } from './geom'
import { cloneMaterial } from './materials'
import { cutShell, ownMesh, type PartKit } from './parts'

/**
 * Three full-containment LNG tanks. Outside: a prestressed concrete wall and
 * dome, a stair tower, the risers and the pipe bridge to the pump platform on
 * the crown. The middle tank opens up in steps: concrete, then the perlite in
 * the annulus, then the nickel-steel inner tank, so that every layer shows at
 * the cut, with the liquid standing at the level the simulation gives.
 */

const R = 36
const H = 38
const RISE = 8.5
const SLAB = 1.0
const DOME_R = (R * R + RISE * RISE) / (2 * RISE)
const domeY = (d: number) => H + Math.sqrt(DOME_R * DOME_R - d * d) - (DOME_R - RISE)

const TANK_DX = [-92, 0, 92]
/** Bearing of the middle of the opening: it faces the selection view. */
const CUT = facing(18)
/** Half-width of the cut through each layer, in radians. */
const HALF = { wall: 0.7, fill: 0.6, inner: 0.48 }
/** The dome is cut back to this distance from the crown. */
const DOME_CUT = 13
const RI = 34.2
const Y_BOTTOM = 1.75
const Y_INNER_TOP = 36
const Y_DECK = 36.5
const LIQUID_FULL = 33.6
/** Walking level on the crown, and the level the roof pipes run at. */
const Y_ROOF = 48
const Y_PIPE = 49.3
const COLUMN_X = [3, 6, 9]
const COLUMN_Z = -1.5

/** The dome between two distances from the crown, as a profile that runs up the outside. */
function domeProfile(d0: number, d1: number, drop = 0): [number, number][] {
  const n = Math.max(3, Math.round((d1 - d0) / 2.4))
  const out: [number, number][] = []
  for (let i = 0; i <= n; i++) {
    const d = d1 + ((d0 - d1) * i) / n
    out.push([Math.max(0.0001, d), domeY(d) - drop])
  }
  return out
}

function outside(b: Builder, door: Builder | null, inner: Builder | null, dx: number) {
  const O: V3 = [dx, 0, 0]
  const a0 = CUT - HALF.wall
  const a1 = CUT + HALF.wall
  const rest = { seg: 120, start: a1, arc: TAU - (a1 - a0) }
  const gone = { seg: 120, start: a0, arc: a1 - a0 }
  const whole = { seg: 120 }

  b.cyl(R + 1.8, SLAB, 'concrete', [dx, SLAB / 2, 0], { seg: 96 })
  // Wall, with the thickening at its foot and the ring beam that carries the dome
  if (door && inner) cutShell({ base: b, door, inner, profile: [[R, SLAB], [R, H]], band: [SLAB, H], sector: [a0, a1], mat: 'tankwall', pos: O, seg: 120, wall: 0.8, liner: 'liner', face: 'tankwall' })
  else b.lathe([[R, SLAB], [R, H]], 'tankwall', O, whole)
  const bands = (t: Builder, o: typeof whole) => {
    t.lathe([[R + 0.45, SLAB], [R + 0.45, SLAB + 1.3], [R, SLAB + 2.3]], 'tankwall', O, o)
    t.lathe([[R, H - 2.6], [R + 0.5, H - 2.1], [R + 0.5, H], [R - 0.4, H + 0.25]], 'tankwall', O, o)
  }
  if (door) {
    bands(b, rest)
    bands(door, gone)
  } else bands(b, whole)
  // Buttresses that anchor the prestressing tendons
  for (const k of [-3, -1, 1, 3]) {
    const a = CUT + (k * Math.PI) / 4
    b.at([dx + Math.cos(a) * (R + 0.35), 0, Math.sin(a) * (R + 0.35)], -a, () => {
      b.box(1.1, H - SLAB, 3.6, 'tankwall', [0, (H + SLAB) / 2, 0])
      for (let y = 4; y < H - 2; y += 2.2) for (const s of [-1, 1]) b.cyl(0.14, 0.12, 'dark', [0.58, y, s * 1.2], { axis: 'x', seg: 8 })
    })
  }
  // Dome
  if (door && inner) {
    b.lathe(domeProfile(DOME_CUT, R - 0.4), 'white', O, rest)
    b.lathe(domeProfile(0, DOME_CUT), 'white', O, whole)
    door.lathe(domeProfile(DOME_CUT, R - 0.4), 'white', O, gone)
    // What the cut shows: the steel liner under the concrete, and the thickness of the dome
    inner.lathe(domeProfile(DOME_CUT, R - 0.9, 0.5), 'liner', O, rest)
    inner.lathe(domeProfile(0, DOME_CUT, 0.5), 'liner', O, whole)
    for (const a of [a0, a1]) {
      const top: V3[] = []
      const bottom: V3[] = []
      for (let d = DOME_CUT; d <= R - 0.4 + 1e-6; d += (R - 0.4 - DOME_CUT) / 10) {
        top.push(pol(d, a, domeY(d), O))
        bottom.push(pol(d, a, domeY(d) - 0.5, O))
      }
      inner.plate([top, bottom], 0.02, 'tankwall')
    }
    const lip: V3[][] = [[], []]
    for (let i = 0; i <= 12; i++) {
      const a = a0 + ((a1 - a0) * i) / 12
      lip[0].push(pol(DOME_CUT, a, domeY(DOME_CUT), O))
      lip[1].push(pol(DOME_CUT, a, domeY(DOME_CUT) - 0.5, O))
    }
    inner.plate(lip, 0.02, 'tankwall')
  } else b.lathe(domeProfile(0, R - 0.4), 'white', O, whole)
  // Handrail and lighting round the edge of the roof
  if (door) {
    arcRail(b, R - 0.3, H + 0.25, a1, a0 + TAU, O)
    arcRail(door, R - 0.3, H + 0.25, a0, a1, O)
  } else arcRail(b, R - 0.3, H + 0.25, 0, TAU, O)
  for (let k = 0; k < 16; k++) {
    const a = CUT + ((k + 0.5) / 16) * TAU
    const inDoor = door && Math.abs(Math.atan2(Math.sin(a - CUT), Math.cos(a - CUT))) < HALF.wall
    ;(inDoor ? door! : b).lamp(pol(R - 0.7, a, H + 0.25, O), 2.6)
  }

  // Pump platform on the crown
  b.platform(15, 9, [dx + 4.5, Y_ROOF, 0.5], { n: true, s: true, e: true, w: true })
  for (const px of [-2.6, 4.5, 11.6])
    for (const pz of [-3.6, 4.6]) {
      const d = Math.hypot(px, pz)
      b.box(0.16, Y_ROOF - 0.2 - domeY(d), 0.16, 'steel', [dx + px, (Y_ROOF - 0.2 + domeY(d)) / 2, pz])
    }
  // Heads of the pump columns, each with its junction box, and the spool that joins them to the loading line
  COLUMN_X.forEach((cx, i) => {
    b.cyl(0.5, Y_ROOF + 0.3 - 46.2, 'cladding', [dx + cx, (Y_ROOF + 0.3 + 46.2) / 2, COLUMN_Z], { seg: 20 })
    b.flange([dx + cx, Y_ROOF + 0.3, COLUMN_Z], 'y', 0.5)
    b.box(0.5, 0.7, 0.4, 'dark', [dx + cx + 0.75, Y_ROOF + 0.8, COLUMN_Z + 0.9])
    b.cyl(0.05, 0.9, 'steel', [dx + cx + 0.75, Y_ROOF + 0.45, COLUMN_Z + 0.9], { seg: 6 })
    if (i > 0) b.pipe([[dx + cx, Y_ROOF + 0.3, COLUMN_Z], [dx + cx, Y_PIPE, COLUMN_Z], [dx + cx - 2.5, Y_PIPE, COLUMN_Z]], 0.34, 'cladding')
  })
  b.cyl(0.42, 2.0, 'cladding', [dx, Y_ROOF - 0.7, COLUMN_Z], { seg: 18 })
  // Relief valves with their tail pipes, a stilling well for the level gauges, and the hoist that lifts a pump out of its column
  for (let i = 0; i < 4; i++) {
    const x = dx - 1.6 + i * 1.3
    b.cyl(0.2, 1.3, 'cladding', [x, Y_ROOF + 0.65, 3.6], { seg: 12 })
    b.box(0.5, 0.5, 0.42, 'red', [x, Y_ROOF + 1.5, 3.6])
    b.pipe([[x, Y_ROOF + 1.5, 3.8], [x, Y_ROOF + 1.5, 4.5], [x, Y_ROOF + 4.2, 4.5]], 0.14, 'cladding')
  }
  b.cyl(0.26, 1.8, 'white', [dx + 5.2, Y_ROOF + 0.9, 3.4], { seg: 14 })
  b.box(0.5, 0.45, 0.5, 'dark', [dx + 5.2, Y_ROOF + 2.0, 3.4])
  b.cyl(0.24, 6.4, 'yellow', [dx + 11.2, Y_ROOF + 3.2, 3.9], { seg: 12 })
  b.beam([dx + 11.2, Y_ROOF + 6.2, 3.9], [dx + 4.6, Y_ROOF + 6.2, -1.9], 0.26, 0.42, 'yellow')
  b.rod([dx + 11.2, Y_ROOF + 7.2, 3.9], [dx + 6.4, Y_ROOF + 6.4, -0.3], 0.04, 'steel', 5)
  b.box(0.5, 0.5, 0.6, 'dark', [dx + 6, Y_ROOF + 5.85, -0.66])

  // Pipe bridge and walkway from the rim to the platform
  b.platform(1.5, 36.3, [dx - 1.9, Y_ROOF, -22.15], { e: true, w: true })
  for (const z of [-35.2, -28.4, -21.6, -14.8, -8]) {
    for (const x of [-2.95, 4.05]) {
      const foot = domeY(Math.min(R - 0.6, Math.hypot(x, z)))
      b.box(0.2, Y_PIPE - 0.5 - foot, 0.2, 'steel', [dx + x, (Y_PIPE - 0.5 + foot) / 2, z])
    }
    b.box(7.2, 0.24, 0.22, 'steel', [dx + 0.55, Y_PIPE - 0.56, z])
    for (const x of [-2.95, 4.05]) b.rod([dx + x, Y_ROOF - 1.6, z], [dx + (x < 0 ? -0.6 : 1.8), Y_PIPE - 0.6, z], 0.05, 'steel', 5)
  }
  // Risers up the wall, held off it by a frame, and the stair tower beside them
  for (const x of [-1.4, 4.4]) b.box(0.36, Y_PIPE + 0.4, 0.36, 'steel', [dx + x, (Y_PIPE + 0.4) / 2, -38.05])
  for (let y = 5.5; y < Y_PIPE; y += 7.3) {
    b.box(6.1, 0.26, 0.2, 'steel', [dx + 1.5, y, -38.5])
    for (const x of [-1.4, 4.4]) b.beam([dx + x, y, -38.05], [dx + x, y, -Math.sqrt(R * R - x * x) + 0.05], 0.2, 0.26, 'steel')
  }
  // Vapour line: from the boil-off header, up the wall and into the roof
  b.pipe([[dx + 1.5, 7.8, -48], [dx + 1.5, 7.8, -37.8], [dx + 1.5, Y_PIPE, -37.8], [dx + 1.5, Y_PIPE, -7], [dx + 1.5, Y_ROOF - 1.2, -7]], 0.22, 'cladding')
  b.valve([dx + 1.5, 7.8, -43], 'z', 0.22)
  b.stairTower([dx - 7.2, 0, -39.0], 16, Math.PI)
  b.platform(2.2, 2.6, [dx - 3.55, Y_ROOF, -39.0], { n: true })
  for (let y = 12; y < Y_ROOF; y += 12) b.beam([dx - 7.2, y - 0.16, -37.7], [dx - 7.2, y - 0.16, -Math.sqrt(R * R - 7.2 * 7.2) + 0.05], 0.2, 0.22, 'steel')
}

export function lngTanks(b: Builder, kit: PartKit) {
  const door = new Builder()
  const shown = new Builder()
  TANK_DX.forEach((dx, i) => (i === 1 ? outside(b, door, shown, dx) : outside(b, null, null, dx)))

  // ---- inside the middle tank
  const inner = shown
  // Roof steel: rafters and ring purlins under the liner, and the hangers that carry the deck
  for (let k = 0; k < 36; k++) {
    const a = (k / 36) * TAU
    let prev = pol(1.2, a, domeY(1.2) - 0.8)
    for (let d = 7; d <= 34.5; d += 5.5) {
      const next = pol(d, a, domeY(d) - 0.8)
      inner.beam(prev, next, 0.16, 0.5, 'steel')
      prev = next
    }
  }
  for (const d of [1.2, 12, 23, 34]) inner.torus(d, 0.12, 'steel', [0, domeY(d) - 0.85, 0], { seg: 96, tubeSeg: 5 })
  for (const [d, n] of [[8, 8], [16, 14], [24, 20], [31.5, 26]] as const)
    for (let k = 0; k < n; k++) {
      const a = ((k + 0.5) / n) * TAU
      inner.rod(pol(d, a, Y_DECK + 0.6), pol(d, a, domeY(d) - 0.9), 0.05, 'machined', 5)
    }
  // Suspended deck: aluminium, hung from the roof, with the insulation lying on it
  inner.cyl(RI - 0.25, 0.12, 'machined', [0, Y_DECK, 0], { seg: 96 })
  inner.cyl(RI - 0.25, 0.55, 'lag', [0, Y_DECK + 0.34, 0], { seg: 96 })
  for (let k = 0; k < 18; k++) {
    const a = (k / 18) * TAU
    inner.beam(pol(2, a, Y_DECK - 0.2), pol(RI - 0.5, a, Y_DECK - 0.2), 0.12, 0.28, 'machined')
  }
  // Perlite in the annulus, cut back a little less than the wall
  const f0 = CUT - HALF.fill
  const f1 = CUT + HALF.fill
  const pr0 = RI + 0.06
  const pr1 = R - 0.84
  inner.lathe([[pr0, Y_BOTTOM], [pr1, Y_BOTTOM], [pr1, 36.3], [pr0, 36.3], [pr0, Y_BOTTOM]], 'lag', [0, 0, 0], { seg: 120, start: f1, arc: TAU - (f1 - f0) })
  for (const a of [f0, f1]) radialFace(inner, a, pr0, pr1, Y_BOTTOM, 36.3, 'lag')
  // Inner tank: nickel steel, open at the top, stiffened near the rim
  const i0 = CUT - HALF.inner
  const i1 = CUT + HALF.inner
  const innerArc = { seg: 120, start: i1, arc: TAU - (i1 - i0) }
  inner.lathe([[RI, Y_BOTTOM], [RI, Y_INNER_TOP]], 'nickel', [0, 0, 0], innerArc)
  for (const y of [27, 31, 34.5, Y_INNER_TOP - 0.15]) inner.lathe([[RI, y - 0.1], [RI + 0.3, y - 0.1], [RI + 0.3, y + 0.1], [RI, y + 0.1]], 'nickel', [0, 0, 0], innerArc)
  for (const a of [i0, i1]) radialFace(inner, a, RI - 0.05, RI + 0.05, Y_BOTTOM, Y_INNER_TOP, 'machined')
  // Floor: cellular glass blocks on the slab, the ring beam under the shell, then the bottom plate
  inner.cyl(RI - 1.2, 0.7, 'brick', [0, SLAB + 0.35, 0], { seg: 96 })
  inner.lathe([[RI - 1.2, SLAB], [RI + 0.5, SLAB], [RI + 0.5, Y_BOTTOM - 0.05], [RI - 1.2, Y_BOTTOM - 0.05]], 'concrete', [0, 0, 0], { seg: 96 })
  inner.cyl(RI + 0.02, 0.05, 'nickel', [0, Y_BOTTOM - 0.025, 0], { seg: 96 })
  // Pump columns with a pump at the foot of each, the fill line, an instrument well, and the cool-down spray ring
  for (const cx of COLUMN_X) {
    inner.cyl(0.42, 46.2 - 5.2, 'machined', [cx, (46.2 + 5.2) / 2, COLUMN_Z], { seg: 20 })
    inner.cyl(0.6, 3.0, 'dark', [cx, 3.9, COLUMN_Z], { seg: 20 })
    inner.lathe([[0.42, 5.4], [0.6, 5.2], [0.6, 2.6], [0.75, 2.2], [0.5, 2.05]], 'machined', [cx, 0, COLUMN_Z], { seg: 20 })
    for (const y of [12, 22, 32]) inner.torus(0.5, 0.06, 'machined', [cx, y, COLUMN_Z], { seg: 16, tubeSeg: 5 })
  }
  for (const y of [12, 22, 32]) inner.box(6.4, 0.14, 0.14, 'machined', [6, y, COLUMN_Z])
  inner.cyl(0.34, 46.2 - 3.4, 'machined', [0, (46.2 + 3.4) / 2, COLUMN_Z], { seg: 16 })
  inner.cyl(1.1, 0.08, 'machined', [0, 2.9, COLUMN_Z], { seg: 20 })
  inner.cyl(0.12, 44, 'machined', [1.5, 24, 3.6], { seg: 8 })
  inner.torus(17, 0.11, 'machined', [0, Y_DECK - 0.9, 0], { seg: 72, tubeSeg: 6 })
  for (let k = 0; k < 20; k++) {
    const p = pol(17, (k / 20) * TAU, Y_DECK - 1.15)
    inner.cyl(0.05, 0.4, 'machined', p, { seg: 6 })
  }
  inner.rod([0, Y_DECK - 0.9, COLUMN_Z], [0, Y_DECK - 0.9, -17], 0.1, 'machined', 6)

  kit.add({ key: 'shell', fade: 0 }, door)

  // The liquid is a mesh of its own, so that its height can follow the level in the tank.
  const liquidMat = cloneMaterial('clear')
  liquidMat.color.set('#bfe6f5')
  liquidMat.opacity = 0.6
  liquidMat.roughness = 0.04
  liquidMat.depthWrite = false
  const lg = new THREE.CylinderGeometry(RI - 0.06, RI - 0.06, 1, 96)
  lg.translate(0, 0.5, 0)
  const liquid = ownMesh(lg, liquidMat, 'clear')
  liquid.castShadow = false
  liquid.userData.keep = true
  liquid.position.y = Y_BOTTOM + 0.02
  liquid.renderOrder = 3
  const level = () => sim.value('T-901', 'levelB')
  let h = (level() / 100) * LIQUID_FULL
  liquid.scale.y = h
  kit.add(
    {
      key: 'inside',
      inner: true,
      tick: (_open, dt) => {
        h += ((level() / 100) * LIQUID_FULL - h) * Math.min(1, dt * 2)
        liquid.scale.y = Math.max(0.2, h)
      },
    },
    inner,
    (g) => g.add(liquid),
  )

  // Labels. Left and right are as the selection view sees them.
  const left = CUT + HALF.wall
  const right = CUT - HALF.wall
  kit.label('wall', 'Outer tank', 'Prestressed concrete, 0.8 m, steel-lined', { at: pol(R - 0.4, left, 24), dir: 'left', len: 34 })
  kit.label('perlite', 'Insulation', 'Perlite fills the annulus', { at: pol(R - 1.3, CUT + (HALF.wall + HALF.fill) / 2, 13), dir: 'left', len: 76 })
  kit.label('inner', 'Inner tank', '9 % nickel steel, open at the top', { at: pol(RI, CUT + (HALF.fill + HALF.inner) / 2, 31), dir: 'left', len: 120 })
  kit.label('lng', 'LNG', '', { at: pol(RI - 0.1, CUT - 0.4, 15), dir: 'right', len: 150 }, () => ({ text: `${fmt(level(), 0)} % full · ${fmt(sim.value('T-901', 't'), 1)} °C` }))
  kit.label('deck', 'Suspended deck', 'Hung from the roof, insulated on top', { at: pol(RI - 0.6, right + 0.1, Y_DECK + 0.6), dir: 'right', len: 40 })
  kit.label('pumps', 'In-tank pumps', 'One at the foot of each column', { at: [COLUMN_X[2], 3.6, COLUMN_Z], dir: 'down', len: 34 }, () => {
    if (sim.tanks.send === 1 && sim.ship.rate > 0.05) return { text: `Loading out · ${fmt(sim.value('L-901', 'rate'), 0)} m³/h` }
    return { text: sim.tanks.recv === 1 ? 'Stopped · tank is receiving' : 'Stopped' }
  })
  kit.label('base', 'Base insulation', 'Cellular glass under the bottom plate', { at: pol(RI - 0.4, CUT + 0.36, SLAB + 0.4), dir: 'left', len: 130 })
  kit.label('roof', 'Roof', 'Concrete dome on a steel liner', { at: pol(DOME_CUT + 9, right - 0.25, domeY(DOME_CUT + 9)), dir: 'up', len: 34 })
}
