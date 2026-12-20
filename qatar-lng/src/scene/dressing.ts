import * as THREE from 'three'
import { Builder, type V3 } from './builder'
import type { MatKey } from './materials'

/**
 * The second layer of the plant: everything that makes a site read as worked
 * in rather than drawn. Extra lines on the rack with their expansion loops
 * and drops, a firewater ring main, pipe tracks on sleepers out to the tank
 * farms, a utilities area, a truck loading bay, an evaporation pond, site
 * cabins, road kerbs, and the furniture along every pad edge.
 *
 * Site dressing only uses materials that recolour with the view mode, so the
 * diagram views stay clean.
 */

export interface RackSpec {
  x0: number
  x1: number
  half: number
  l1: number
  l2: number
  bay: number
}

interface Rect {
  x0: number
  x1: number
  z0: number
  z1: number
}

/** Shift a route sideways by `d` metres, keeping its corners mitred. Positive is to the right of north-bound travel. */
export function offsetPath(points: V3[], d: number): V3[] {
  const dirs: ([number, number] | null)[] = []
  for (let i = 0; i < points.length - 1; i++) {
    const dx = points[i + 1][0] - points[i][0]
    const dz = points[i + 1][2] - points[i][2]
    const len = Math.hypot(dx, dz)
    dirs.push(len > 1e-6 ? [dx / len, dz / len] : null)
  }
  // A vertical leg keeps the heading of the run before it.
  for (let i = 0; i < dirs.length; i++) if (!dirs[i]) dirs[i] = i > 0 ? dirs[i - 1] : (dirs.find((q) => q) ?? [1, 0])
  return points.map((p, i) => {
    const a = dirs[Math.max(0, i - 1)]!
    const c = dirs[Math.min(dirs.length - 1, i)]!
    const k = Math.max(0.2, 1 + a[1] * c[1] + a[0] * c[0])
    return [p[0] + ((a[1] + c[1]) / k) * d, p[1], p[2] - ((a[0] + c[0]) / k) * d] as V3
  })
}

// ------------------------------------------------------------------ the kit

/** Gate valve with a handwheel, in site colours. */
function siteValve(b: Builder, pos: V3, axis: 'x' | 'y' | 'z', r: number) {
  b.sphere(r * 1.5, 'sDark', pos, axis === 'x' ? [1.25, 1, 1] : axis === 'z' ? [1, 1, 1.25] : [1, 1.25, 1], 10)
  const i = axis === 'x' ? 0 : axis === 'y' ? 1 : 2
  for (const s of [-1, 1]) {
    const p: V3 = [...pos]
    p[i] += s * r * 1.9
    b.cyl(r * 1.55, Math.max(0.05, r * 0.3), 'steel', p, { axis, seg: 12 })
  }
  const up = axis === 'y' ? 'x' : 'y'
  const j = up === 'y' ? 1 : 0
  const stem: V3 = [...pos]
  stem[j] += r * 2.4
  b.cyl(r * 0.3, r * 2.4, 'steel', stem, { axis: up, seg: 6 })
  const wheel: V3 = [...pos]
  wheel[j] += r * 3.7
  b.torus(r * 1.5, r * 0.18, 'sRed', wheel, { axis: up, seg: 14, tubeSeg: 5 })
}

/** Field transmitter on a pipe stand, with impulse tubing down to grade. */
function transmitter(b: Builder, pos: V3, rot = 0, mat: MatKey = 'sBlue') {
  b.at(pos, rot, () => {
    b.box(0.22, 0.02, 0.22, 'steel', [0, 0.01, 0])
    b.cyl(0.03, 1.35, 'steel', [0, 0.675, 0], { seg: 6 })
    b.cyl(0.075, 0.14, mat, [0.11, 1.3, 0], { axis: 'z', seg: 10 })
    b.cyl(0.05, 0.1, mat, [0.11, 1.42, 0], { seg: 8 })
    b.box(0.1, 0.1, 0.09, 'steel', [0.11, 1.16, 0])
    b.rod([0.11, 1.11, 0.025], [0.11, 0.05, 0.07], 0.008, 'steel', 4)
    b.rod([0.11, 1.11, -0.025], [0.11, 0.05, -0.07], 0.008, 'steel', 4)
  })
}

/** Junction box on a stand, with conduit down to grade. */
function junctionBox(b: Builder, pos: V3, rot = 0) {
  b.at(pos, rot, () => {
    for (const x of [-0.22, 0.22]) b.box(0.05, 1.5, 0.05, 'steel', [x, 0.75, 0])
    b.box(0.56, 0.46, 0.18, 'sSilver', [0, 1.25, 0.06])
    b.box(0.5, 0.4, 0.02, 'sDark', [0, 1.25, 0.16])
    for (const x of [-0.14, 0, 0.14]) b.cyl(0.018, 1.0, 'steel', [x, 0.5, 0.06], { seg: 5 })
  })
}

/** Safety shower and eyewash. */
function safetyShower(b: Builder, pos: V3, rot = 0) {
  b.at(pos, rot, () => {
    b.box(0.9, 0.04, 0.9, 'sGreen', [0, 0.02, 0.3])
    b.cyl(0.03, 2.3, 'sGreen', [0, 1.15, 0], { seg: 8 })
    b.rod([0, 2.3, 0], [0, 2.3, 0.45], 0.028, 'sGreen', 6)
    b.cyl(0.13, 0.05, 'yellow', [0, 2.26, 0.45], { seg: 12 })
    b.cyl(0.16, 0.07, 'yellow', [0, 1.05, 0.28], { seg: 12 })
    b.rod([0, 1.0, 0], [0, 1.0, 0.28], 0.02, 'sGreen', 5)
    b.box(0.34, 0.34, 0.02, 'sGreen', [0, 2.55, 0.0])
  })
}

/** A pair of fire extinguishers under a small canopy. */
function extinguishers(b: Builder, pos: V3, rot = 0) {
  b.at(pos, rot, () => {
    b.box(0.05, 1.5, 0.05, 'sRed', [0, 0.75, 0])
    b.box(0.6, 0.03, 0.34, 'sRed', [0, 1.5, 0.1])
    for (const x of [-0.16, 0.16]) {
      b.cyl(0.075, 0.5, 'sRed', [x, 0.75, 0.14], { seg: 10 })
      b.cyl(0.025, 0.1, 'sDark', [x, 1.05, 0.14], { seg: 6 })
    }
  })
}

/** Emergency call point with a beacon, and a gas detector on a pole. */
function callPoint(b: Builder, pos: V3) {
  const [x, y, z] = pos
  b.cyl(0.035, 2.6, 'yellow', [x, y + 1.3, z], { seg: 8 })
  b.box(0.16, 0.2, 0.12, 'sRed', [x, y + 1.35, z + 0.07])
  b.cyl(0.06, 0.12, 'sRed', [x, y + 2.66, z], { seg: 8 })
}
function gasDetector(b: Builder, pos: V3) {
  const [x, y, z] = pos
  b.cyl(0.025, 1.1, 'steel', [x, y + 0.55, z], { seg: 6 })
  b.box(0.14, 0.18, 0.1, 'yellow', [x, y + 1.12, z])
  b.cyl(0.04, 0.09, 'sDark', [x, y + 0.98, z], { seg: 6 })
}

/** A board on two posts: unit names, speed limits, warnings. */
function signBoard(b: Builder, pos: V3, rot: number, w: number, h: number, band: MatKey = 'sBlue', clear = 1.3) {
  b.at(pos, rot, () => {
    for (const x of [-w / 2 + 0.08, w / 2 - 0.08]) b.box(0.05, clear + h, 0.05, 'steel', [x, (clear + h) / 2, 0])
    b.box(w, h, 0.03, 'sWhite', [0, clear + h / 2, 0.04])
    b.box(w, h * 0.26, 0.012, band, [0, clear + h * 0.87, 0.06])
    b.box(w * 0.7, h * 0.08, 0.012, 'sDark', [-w * 0.1, clear + h * 0.5, 0.06])
    b.box(w * 0.5, h * 0.08, 0.012, 'sDark', [-w * 0.2, clear + h * 0.3, 0.06])
  })
}

/** Area light on a tall stanchion. */
function stanchion(b: Builder, pos: V3, rot = 0, height = 5) {
  b.at(pos, rot, () => {
    b.box(0.3, 0.1, 0.3, 'concrete', [0, 0.05, 0])
    b.cyl(0.045, height, 'sSilver', [0, height / 2, 0], { seg: 8 })
    b.rod([0, height, 0], [0.5, height + 0.18, 0], 0.03, 'sSilver', 6)
    b.box(0.36, 0.1, 0.22, 'sDark', [0.62, height + 0.2, 0])
    b.box(0.3, 0.05, 0.18, 'lamp', [0.62, height + 0.13, 0])
  })
}

/**
 * Control valve station on a line running along local X at the frame origin:
 * block valves either side of a diaphragm-actuated valve, and a bypass over the top.
 */
function controlStation(b: Builder, pos: V3, rot: number, r: number, mat: MatKey) {
  b.at(pos, rot, () => {
    siteValve(b, [-1.25, 0, 0], 'x', r)
    siteValve(b, [1.25, 0, 0], 'x', r)
    // Control valve: body, bonnet, yoke, actuator
    b.sphere(r * 1.7, 'sDark', [0, 0, 0], [1.2, 1, 1], 12)
    for (const s of [-1, 1]) b.cyl(r * 1.55, 0.06, 'steel', [s * r * 2.3, 0, 0], { axis: 'x', seg: 12 })
    b.cyl(r * 0.6, r * 2.2, 'sDark', [0, r * 2.2, 0], { seg: 8 })
    for (const s of [-1, 1]) b.box(0.03, r * 3, 0.03, 'steel', [s * r * 0.8, r * 4.6, 0])
    b.lathe([[0.001, 0], [r * 2.3, 0.02], [r * 2.6, r * 0.9], [r * 2.3, r * 1.7], [0.001, r * 2.0]], 'sGreen', [0, r * 6.0, 0], { seg: 16 })
    b.box(0.12, 0.16, 0.1, 'sBlue', [r * 1.2, r * 4.6, 0.1])
    // Bypass
    const h = Math.max(0.75, r * 5)
    b.pipe([[-2.0, 0, 0], [-2.0, 0, 0.55], [-2.0, h, 0.55], [2.0, h, 0.55], [2.0, 0, 0.55], [2.0, 0, 0]], r * 0.7, mat, { bend: r * 1.8 })
    siteValve(b, [0, h, 0.55], 'x', r * 0.7)
    // Supports
    for (const x of [-2.3, 2.3]) {
      b.box(0.3, 0.08, 0.3, 'concrete', [x, -pos[1] + 0.04, 0])
      b.box(0.09, pos[1] - r, 0.09, 'steel', [x, -pos[1] + (pos[1] - r) / 2, 0])
    }
  })
}

/** A group of parallel lines following one route, on concrete sleepers where the route runs at grade. */
function bundle(b: Builder, centre: V3[], lines: { d: number; r: number; mat: MatKey; lead?: V3[] }[]) {
  let width = 0
  let rMax = 0
  for (const l of lines) {
    const path = offsetPath(centre, l.d)
    b.pipe(l.lead ? [...l.lead, ...path.slice(1)] : path, l.r, l.mat, { bend: Math.max(0.3, l.r * 2.4) })
    width = Math.max(width, Math.abs(l.d) * 2)
    rMax = Math.max(rMax, l.r)
  }
  for (let i = 0; i < centre.length - 1; i++) {
    const a = centre[i]
    const e = centre[i + 1]
    if (a[1] !== e[1] || a[1] > 1.2) continue
    const len = Math.hypot(e[0] - a[0], e[2] - a[2])
    const n = Math.max(1, Math.round(len / 4.5))
    const alongX = Math.abs(e[0] - a[0]) > Math.abs(e[2] - a[2])
    const h = a[1] - rMax + 0.02
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n
      b.box(alongX ? 0.32 : width + 0.7, h, alongX ? width + 0.7 : 0.32, 'concrete', [a[0] + (e[0] - a[0]) * t, h / 2, a[2] + (e[2] - a[2]) * t])
    }
  }
}

// ------------------------------------------------------------- the pipe rack

/** More lines on both levels of the rack, expansion loops, flanged joints, and a utility header with hose stations down the flanks. */
function rackFill(b: Builder, R: RackSpec) {
  const { x0, x1, l1, l2, half, bay } = R
  const run = (y: number, z: number, r: number, mat: MatKey, from = x0 - 1.5, to = x1 + 1.5) => {
    b.cyl(r, to - from, mat, [(from + to) / 2, y + r, z], { axis: 'x', seg: r >= 0.2 ? 16 : 8 })
    if (r >= 0.2) for (let x = from + 9; x < to - 4; x += 16) b.flange([x, y + r, z], 'x', r)
  }
  run(l1, -0.78, 0.09, 'sSilver')
  run(l1, 0.0, 0.1, 'yellow')
  run(l1, 1.07, 0.11, 'sSilver')
  run(l1, 1.85, 0.13, 'sWhite')
  run(l1, 2.85, 0.07, 'sGreen', x0 - 1.5, 36)
  run(l1, -2.45, 0.34, 'sWhite', -29, x1 + 1.5)
  run(l1, 2.4, 0.28, 'sSilver', x0 - 1.5, 37)
  run(l2, 0.3, 0.12, 'sGreen')
  run(l2, 1.05, 0.08, 'yellow')
  run(l2, 1.96, 0.1, 'sWhite')
  run(l2, 2.82, 0.12, 'sSilver')
  run(l2, -0.84, 0.07, 'sWhite')
  run(l2, -2.4, 0.3, 'sSilver', x0 - 1.5, -48)

  // Two hot lines on the upper level, each with expansion loops stepping up and across the rack.
  const looped = (z: number, r: number, zOut: number, centres: number[]) => {
    const y = l2 + r
    const pts: V3[] = [[x0 - 1.5, y, z]]
    for (const c of centres) pts.push([c - 3, y, z], [c - 3, y + 1.45, z], [c - 3, y + 1.45, zOut], [c + 3, y + 1.45, zOut], [c + 3, y + 1.45, z], [c + 3, y, z])
    pts.push([x1 + 1.5, y, z])
    b.pipe(pts, r, 'sSilver', { bend: 0.6, seg: 14 })
  }
  looped(-1.25, 0.26, 0.9, [-56, 24])
  looped(1.5, 0.3, -0.6, [-16, 52])

  // Utility header under the cable tray on each flank, with a hose station at every other column.
  for (const s of [-1, 1]) {
    const z = s * (half + 0.3)
    const mats: MatKey[] = ['sSilver', 'sGreen', 'yellow']
    mats.forEach((m, i) => b.cyl(0.04, x1 - x0, m, [(x0 + x1) / 2, 4.5 - i * 0.2, z], { axis: 'x', seg: 6 }))
    for (let x = x0 + bay * 2; x < x1; x += bay * 2) {
      mats.forEach((m, i) => {
        const px = x - 0.34 + i * 0.12
        b.pipe([[px, 4.5 - i * 0.2, z], [px, 4.5 - i * 0.2, z + s * 0.16], [px, 1.25, z + s * 0.16]], 0.03, m, { bend: 0.1, seg: 6 })
        b.sphere(0.055, 'sDark', [px, 1.5, z + s * 0.16], [1, 1, 1], 6)
      })
      b.torus(0.27, 0.06, 'sRed', [x + 0.25, 1.2, z + s * 0.2], { axis: 'z', seg: 14, tubeSeg: 5 })
      b.box(0.5, 0.36, 0.02, 'sWhite', [x - 0.22, 2.0, z + s * 0.2])
    }
  }
}

/** Lines dropping off the rack to grade, each through a valve station, then away into the unit it serves. */
function rackDrops(b: Builder, R: RackSpec) {
  const drops: { x: number; s: 1 | -1; z0: number; end: number; r: number; mat: MatKey; station: boolean }[] = [
    { x: -65, s: 1, z0: 0.5, end: 14, r: 0.16, mat: 'sWhite', station: true },
    { x: 23, s: 1, z0: 1.45, end: 10.6, r: 0.13, mat: 'sGreen', station: true },
    { x: 33, s: 1, z0: 0.5, end: 10.6, r: 0.16, mat: 'sWhite', station: true },
    { x: 49, s: 1, z0: 0.5, end: 10.6, r: 0.18, mat: 'sWhite', station: true },
    { x: 73, s: 1, z0: 1.45, end: 11.6, r: 0.13, mat: 'sGreen', station: true },
    { x: 81, s: 1, z0: 0.5, end: 11.6, r: 0.15, mat: 'sWhite', station: true },
    { x: -41, s: -1, z0: -1.3, end: 7.6, r: 0.14, mat: 'sSilver', station: false },
    { x: -29, s: -1, z0: -0.35, end: 7.6, r: 0.12, mat: 'sWhite', station: false },
    { x: -15, s: -1, z0: -1.3, end: 11.6, r: 0.16, mat: 'sSilver', station: true },
    { x: -1, s: -1, z0: -0.35, end: 11.6, r: 0.13, mat: 'sWhite', station: true },
    { x: 17, s: -1, z0: -1.3, end: 10.6, r: 0.16, mat: 'sSilver', station: true },
    { x: 31, s: -1, z0: -0.35, end: 10.6, r: 0.14, mat: 'sWhite', station: true },
    { x: 47, s: -1, z0: -1.3, end: 10.6, r: 0.18, mat: 'sSilver', station: true },
    { x: 57, s: -1, z0: -0.35, end: 10.6, r: 0.13, mat: 'sWhite', station: true },
  ]
  const top = R.l1 + 1.25
  for (const d of drops) {
    const zc = d.s * 4.75
    const ze = d.s * d.end
    b.pipe([[d.x, R.l1 + 0.3, d.z0], [d.x, top, d.z0], [d.x, top, zc], [d.x, 0.8, zc], [d.x, 0.8, ze], [d.x, -0.15, ze]], d.r, d.mat, { bend: Math.max(0.32, d.r * 2.4) })
    b.box(0.5, 0.08, 0.5, 'concrete', [d.x, 0.04, ze])
    if (d.station) controlStation(b, [d.x, 0.8, d.s * (4.75 + d.end) * 0.5 + d.s * 0.2], d.s > 0 ? -Math.PI / 2 : Math.PI / 2, d.r, d.mat)
    else siteValve(b, [d.x, 0.8, d.s * 6.3], 'z', d.r)
    // Guide back to the rack's lower strut
    b.box(0.06, 0.06, 1.55, 'steel', [d.x, 5.3, d.s * 3.97])
  }
}

// ------------------------------------------------------------- pipe tracks

/** Two pipe tracks leave the rack together and part for the two tank farms, stepping over each bund wall. */
function tankFarmLines(b: Builder, R: RackSpec) {
  const top = R.l1 + 1.25
  const lead = (x: number, z0: number): V3[] => [[x, R.l1 + 0.3, z0], [x, top, z0]]
  bundle(
    b,
    [[-1.05, top, 3.4], [-1.05, top, 4.75], [-1.05, 0.6, 4.75], [-1.05, 0.6, 38], [-40, 0.6, 38], [-40, 0.6, 42.4], [-40, 1.95, 42.4], [-40, 1.95, 47.6], [-40, 0.6, 47.6], [-40, 0.6, 50.2]],
    [
      { d: -0.55, r: 0.16, mat: 'sWhite', lead: lead(-1.6, -1.3) },
      { d: 0, r: 0.12, mat: 'sSilver', lead: lead(-1.05, -0.35) },
      { d: 0.55, r: 0.2, mat: 'sWhite', lead: lead(-0.5, 0.5) },
    ],
  )
  bundle(
    b,
    [[0.325, top, 3.4], [0.325, top, 4.75], [0.325, 0.6, 4.75], [0.325, 0.6, 36.4], [30, 0.6, 36.4], [30, 0.6, 42.4], [30, 1.95, 42.4], [30, 1.95, 47.6], [30, 0.6, 47.6], [30, 0.6, 50.2]],
    [
      { d: -0.275, r: 0.1, mat: 'yellow', lead: lead(0.05, 1.07) },
      { d: 0.275, r: 0.14, mat: 'sGreen', lead: lead(0.6, 1.85) },
    ],
  )
  // Manifolds inside each bund
  for (const [x, w] of [[-40, 1.9], [30, 1.3]] as const) {
    b.cyl(0.2, w + 5, 'sWhite', [x, 0.6, 50.5], { axis: 'x', seg: 14 })
    for (const s of [-1, 1]) {
      b.sphere(0.2, 'sWhite', [x + s * (w + 5) * 0.5, 0.6, 50.5], [0.5, 1, 1], 10)
      b.box(0.5, 0.4, 0.5, 'concrete', [x + s * (w * 0.5 + 1.6), 0.2, 50.5])
      siteValve(b, [x + s * (w * 0.5 + 0.9), 0.6, 50.5], 'x', 0.2)
    }
  }
  // Steps over each bund wall beside the lines
  for (const x of [-37.4, 32.2]) {
    b.at([x, 0, 44.75], -Math.PI / 2, () => b.flight(0.95, 1.3, 0.8))
    b.box(0.8, 0.06, 0.7, 'grating', [x, 1.3, 46])
    b.at([x, 0, 47.25], Math.PI / 2, () => b.flight(0.95, 1.3, 0.8))
  }
}

/** Firewater ring main round the process area, at grade on small sleepers, with hydrants. */
function firewater(b: Builder) {
  const xa = -76.6
  const xb = 125.2
  const za = -42.4
  const zb = 44.4
  const y = 0.42
  b.pipe([[xa, y, 0], [xa, y, za], [xb, y, za], [xb, y, zb], [xa, y, zb], [xa, y, 0]], 0.11, 'sRed', { bend: 0.5, seg: 10 })
  const sleepers = (ax: number, az: number, ex: number, ez: number) => {
    const len = Math.hypot(ex - ax, ez - az)
    const n = Math.round(len / 6)
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n
      b.box(0.34, y - 0.1, 0.34, 'concrete', [ax + (ex - ax) * t, (y - 0.1) / 2, az + (ez - az) * t])
    }
  }
  sleepers(xa, za, xb, za)
  sleepers(xb, za, xb, zb)
  sleepers(xb, zb, xa, zb)
  sleepers(xa, zb, xa, za)
  const hydrant = (x: number, z: number, dx: number, dz: number) => {
    b.cyl(0.09, 0.75, 'sRed', [x, y + 0.42, z], { seg: 10 })
    b.sphere(0.1, 'sRed', [x, y + 0.82, z], [1, 0.8, 1], 8)
    for (const s of [-1, 1]) b.cyl(0.055, 0.16, 'sRed', [x + dz * s * 0.13, y + 0.55, z + dx * s * 0.13], { axis: dz ? 'x' : 'z', seg: 8 })
    for (const s of [-1, 1]) b.cyl(0.04, 0.9, 'yellow', [x + dx * s * 0.6, 0.45, z + dz * s * 0.6], { seg: 6 })
  }
  for (let x = -64; x <= 116; x += 30) {
    hydrant(x, za, 1, 0)
    if (x + 12 < 120) hydrant(x + 12, zb, 1, 0)
  }
  for (const z of [-22, 28]) hydrant(xa, z, 0, 1)
  for (const z of [-20, 4, 30]) hydrant(xb, z, 0, 1)
  // Isolation valves with post indicators at the corners
  for (const [x, z, axis] of [[xa + 6, za, 'x'], [xb - 6, za, 'x'], [xb, zb - 6, 'z'], [xa, zb - 8, 'z']] as const) {
    siteValve(b, [x, y, z], axis, 0.11)
    b.box(0.2, 0.3, 0.2, 'sRed', [x, y + 0.75, z])
  }
}

// ------------------------------------------------------ what stands on pads

const PADS: (Rect & { rack: 1 | -1 | 0; name: boolean })[] = [
  { x0: -126, x1: -82, z0: 16, z1: 37, rack: 0, name: true },
  { x0: -76, x1: -56, z0: 14.5, z1: 25.5, rack: -1, name: true },
  { x0: -47.5, x1: -24.5, z0: -39, z1: -8, rack: 1, name: true },
  { x0: -19.5, x1: 3.5, z0: -22, z1: -12, rack: 1, name: true },
  { x0: 6, x1: 58, z0: 11, z1: 30, rack: -1, name: true },
  { x0: 8, x1: 72, z0: -27, z1: -11, rack: 1, name: true },
  { x0: 68, x1: 90, z0: 12, z1: 25, rack: -1, name: false },
  { x0: 91.5, x1: 121, z0: 12.5, z1: 23.5, rack: 0, name: true },
]

/** Spill kerbs round each paved area, and along their edges the lights, safety gear and instruments a unit needs. */
function padFurniture(b: Builder) {
  PADS.forEach((p, n) => {
    const w = p.x1 - p.x0
    const d = p.z1 - p.z0
    const cx = (p.x0 + p.x1) / 2
    const cz = (p.z0 + p.z1) / 2
    // Kerb, left open for 3 m at two corners for drainage and access
    b.box(w - 6, 0.16, 0.16, 'concrete', [cx, 0.14, p.z0 + 0.08])
    b.box(w - 6, 0.16, 0.16, 'concrete', [cx, 0.14, p.z1 - 0.08])
    b.box(0.16, 0.16, d - 6, 'concrete', [p.x0 + 0.08, 0.14, cz])
    b.box(0.16, 0.16, d - 6, 'concrete', [p.x1 - 0.08, 0.14, cz])
    // Lighting stanchions at the corners and along long edges
    const inset = 0.55
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) stanchion(b, [cx + sx * (w / 2 - inset), 0.06, cz + sz * (d / 2 - inset)], Math.atan2(sz, -sx), 5)
    for (let x = p.x0 + 14; x < p.x1 - 10; x += 14)
      for (const sz of [-1, 1]) {
        // One place is left empty: it stands in the line of sight into the opened expander.
        if (n === 5 && x === 50 && sz < 0) continue
        stanchion(b, [x + 0.7, 0.06, cz + sz * (d / 2 - inset)], sz > 0 ? Math.PI / 2 : -Math.PI / 2, 5)
      }
    // Safety gear on the side away from the rack
    const far = p.rack === 1 ? p.z0 : p.z1
    const out = p.rack === 1 ? -1 : 1
    safetyShower(b, [p.x0 + w * 0.3, 0.06, far - out * 0.8], out > 0 ? Math.PI : 0)
    extinguishers(b, [p.x0 + w * 0.62, 0.06, far - out * 0.5], out > 0 ? Math.PI : 0)
    extinguishers(b, [p.x0 + 0.5, 0.06, cz + d * 0.18], Math.PI / 2)
    callPoint(b, [p.x1 - 0.5, 0.06, cz - d * 0.2])
    callPoint(b, [p.x0 + w * 0.45, 0.06, far - out * 0.4])
    for (const t of [0.14, 0.5, 0.86]) gasDetector(b, [p.x0 + w * t + 0.4, 0.06, cz + (n % 2 ? 1 : -1) * (d / 2 - 0.35)])
    // Instruments and a junction box along the side facing the rack
    if (p.rack) {
      const near = p.rack === 1 ? p.z1 - 0.45 : p.z0 + 0.45
      const rot = p.rack === 1 ? 0 : Math.PI
      for (const t of [0.2, 0.28, 0.62, 0.7]) transmitter(b, [p.x0 + w * t, 0.06, near], rot + (t > 0.5 ? 0.4 : -0.3))
      junctionBox(b, [p.x0 + w * 0.26, 0.06, near - p.rack * 0.5], rot)
      junctionBox(b, [p.x0 + w * 0.7, 0.06, near - p.rack * 0.5], rot)
    }
    // Unit name board facing outward
    if (p.name) signBoard(b, [p.x1 - w * 0.12, 0, far + out * 1.3], out > 0 ? 0 : Math.PI, 2.0, 1.0)
  })
}

// --------------------------------------------------------------- roads

/** Kerbs along the site roads, broken where roads meet, and signs at the junctions. */
function roadFurniture(b: Builder) {
  const kerbX = (z: number, from: number, to: number, gaps: [number, number][]) => {
    let x = from
    for (const [g0, g1] of [...gaps].sort((p, q) => p[0] - q[0]).concat([[to, to]])) {
      if (g0 > x + 0.5) b.box(g0 - x, 0.14, 0.18, 'concrete', [(x + g0) / 2, 0.11, z])
      x = Math.max(x, g1)
    }
  }
  const kerbZ = (x: number, from: number, to: number, gaps: [number, number][]) => {
    let z = from
    for (const [g0, g1] of [...gaps].sort((p, q) => p[0] - q[0]).concat([[to, to]])) {
      if (g0 > z + 0.5) b.box(0.18, 0.14, g0 - z, 'concrete', [x, 0.11, (z + g0) / 2])
      z = Math.max(z, g1)
    }
  }
  kerbX(-44.4, -142, 90, [[-136, -128], [-123.5, -92.5], [-86, -78]])
  kerbX(-51.6, -142, 90, [[-112, -96]])
  kerbZ(-135.6, -44.4, 82.4, [])
  kerbZ(-128.4, -44.4, 82.4, [[24, 28]])
  kerbZ(-85.6, -44.4, 82.4, [[24, 28]])
  kerbZ(-78.4, -44.4, 82.4, [])
  kerbX(82.4, -128.4, 116, [[-86, -78], [-12.5, 2.5], [109.5, 116.5]])
  kerbX(89.6, -128.4, 116, [[-27.6, -20.4], [64.4, 71.6]])
  // Junction signs, a speed limit on each approach
  signBoard(b, [-126.5, 0, -43.2], Math.PI / 2, 0.7, 0.7, 'sRed', 1.7)
  signBoard(b, [-76.5, 0, -43.4], Math.PI / 2, 0.7, 0.7, 'sRed', 1.7)
  signBoard(b, [-87.4, 0, 80.6], -Math.PI / 2, 0.7, 0.7, 'sRed', 1.7)
  signBoard(b, [-137.2, 0, -53.4], -Math.PI / 2, 2.6, 1.4, 'sGreen', 1.6)
  signBoard(b, [-20, 0, -53.2], 0, 1.6, 0.8, 'sBlue', 1.6)
  signBoard(b, [40, 0, -53.2], 0, 1.6, 0.8, 'sBlue', 1.6)
  // Pedestrian crossing at the control building
  for (let i = 0; i < 9; i++) b.box(0.5, 0.02, 3.0, 'marking', [-112 + i * 0.95, 0.065, -48])
}

// ------------------------------------------------------ truck loading bay

function tanker(b: Builder, pos: V3, rot: number) {
  b.at(pos, rot, () => {
    // A semi-trailer left on its landing legs: barrel, hoops, subframe, top walkway and manlids
    b.vessel(1.12, 8.4, 'sSilver', [-0.9, 2.3, 0], { axis: 'x', seg: 28 })
    for (const x of [-4.4, -2.2, 0, 2.2]) b.torus(1.13, 0.03, 'steel', [x - 0.3, 2.3, 0], { axis: 'x', seg: 28, tubeSeg: 4 })
    b.box(9.6, 0.22, 1.1, 'sDark', [-1.4, 1.05, 0])
    b.box(8.6, 0.05, 0.5, 'grating', [-0.9, 3.45, 0])
    for (const x of [-3.4, -0.9, 1.6]) b.cyl(0.3, 0.16, 'sDark', [x, 3.48, 0], { seg: 12 })
    // Outlet manifold box and the kingpin plate under the nose
    b.box(0.5, 0.9, 0.5, 'sDark', [-0.4, 0.55, 0.8])
    b.box(1.5, 0.08, 1.1, 'sDark', [2.6, 0.92, 0])
    for (const s of [-1, 1]) {
      // Landing legs with sand shoes, braced back to the subframe
      b.box(0.14, 0.94, 0.14, 'sDark', [1.2, 0.5, s * 0.5])
      b.box(0.34, 0.05, 0.34, 'sDark', [1.2, 0.03, s * 0.5])
      b.rod([1.2, 0.3, s * 0.5], [0.3, 0.95, s * 0.5], 0.035, 'sDark', 6)
      for (const x of [-5.0, -3.85, -2.7]) {
        b.cyl(0.52, 0.34, 'rubber', [x, 0.52, s * 1.0], { axis: 'z', seg: 16 })
        b.cyl(0.52, 0.3, 'rubber', [x, 0.52, s * 0.64], { axis: 'z', seg: 16 })
        b.cyl(0.2, 0.36, 'steel', [x, 0.52, s * 1.0], { axis: 'z', seg: 12 })
      }
      b.box(3.6, 0.04, 0.72, 'sDark', [-3.85, 1.12, s * 0.86])
      b.box(0.08, 0.2, 0.3, 'sRed', [-6.2, 1.05, s * 0.85])
    }
    b.rod([1.2, 0.62, -0.5], [1.2, 0.62, 0.5], 0.03, 'sDark', 6)
    b.box(0.08, 0.34, 2.4, 'sDark', [-6.15, 0.72, 0])
  })
}

/** Condensate truck loading: a canopy over two bays, loading arms on an island, a parked trailer under them, and the feed from the tank farm. */
function loadingBay(b: Builder) {
  // Apron off the north road
  b.box(15, 0.1, 31, 'road', [-5, 0.0, 67.2])
  for (const x of [-11.9, 1.9]) b.box(0.14, 0.02, 26, 'marking', [x, 0.06, 66])
  for (const x of [-8.6, -1.4]) for (let z = 56; z < 78; z += 4) b.box(0.14, 0.02, 2.2, 'marking', [x, 0.06, z])
  // Canopy
  for (const x of [-12, -5, 2])
    for (const z of [57, 65, 73]) {
      b.box(0.8, 0.3, 0.8, 'concrete', [x, 0.2, z])
      b.box(0.3, 6.6, 0.3, 'steel', [x, 3.6, z])
    }
  for (const z of [57, 65, 73]) b.box(14.6, 0.4, 0.26, 'steel', [-5, 6.9, z])
  for (const x of [-12, -5, 2]) b.box(0.26, 0.36, 16.6, 'steel', [x, 6.5, 65])
  b.box(16, 0.14, 18, 'roof', [-5, 7.2, 65])
  b.box(16.2, 0.5, 0.1, 'sWhite', [-5, 7.0, 56.0])
  b.box(16.2, 0.5, 0.1, 'sWhite', [-5, 7.0, 74.0])
  for (const x of [-8.5, -1.5]) for (const z of [61, 69]) b.box(1.2, 0.08, 0.3, 'lamp', [x, 7.08, z])
  // Loading island with two arms, a meter skid and a grounding reel
  b.box(1.6, 0.25, 15, 'concrete', [-5, 0.13, 65])
  for (const z of [61, 69]) {
    b.cyl(0.11, 3.3, 'sWhite', [-5, 1.9, z], { seg: 10 })
    for (const s of [-1, 1]) {
      b.pipe([[-5, 3.4, z + s * 0.25], [-5 + s * 2.1, 3.4, z + s * 0.25], [-5 + s * 2.1, 3.75, z + s * 0.25]], 0.075, 'sWhite', { bend: 0.2 })
      b.rod([-5 + s * 2.1, 3.75, z + s * 0.25], [-5 + s * 2.6, 3.0, z + s * 0.25], 0.06, 'sSilver', 8)
    }
    b.box(0.5, 1.2, 0.34, 'sSilver', [-5, 0.85, z + 1.3])
    b.box(0.34, 0.28, 0.04, 'sDark', [-5, 1.2, z + 1.48])
    b.torus(0.2, 0.05, 'yellow', [-5, 0.9, z - 1.3], { axis: 'x', seg: 12, tubeSeg: 5 })
    extinguishers(b, [-5, 0.25, z - 2.4], Math.PI / 2)
  }
  for (const z of [56.6, 73.4]) for (const s of [-1, 1]) b.cyl(0.09, 1.1, 'yellow', [-5 + s * 0.6, 0.55, z], { seg: 8 })
  // Feed from the tank farm on sleepers
  bundle(b, [[-28.4, 0.6, 54.5], [-27.2, 0.6, 54.5], [-27.2, 1.95, 54.5], [-24.6, 1.95, 54.5], [-24.6, 0.6, 54.5], [-5, 0.6, 54.5], [-5, 0.6, 57.6]], [
    { d: -0.2, r: 0.13, mat: 'sWhite' },
    { d: 0.2, r: 0.09, mat: 'sGreen' },
  ])
  siteValve(b, [-18, 0.6, 54.7], 'x', 0.13)
  // Operator cabin
  b.box(3.2, 2.6, 2.4, 'sWhite', [3.6, 1.4, 79.2])
  b.box(3.4, 0.1, 2.6, 'sDark', [3.6, 2.75, 79.2])
  b.box(1.6, 0.9, 0.04, 'window', [3.6, 1.7, 77.98])
  b.box(0.04, 1.9, 0.8, 'sDark', [1.98, 1.05, 79.4])
  tanker(b, [-8.6, 0.05, 66], -Math.PI / 2)
}

// ---------------------------------------------------------- utilities area

/** Gas turbine generator package: acoustic enclosure, filter house, exhaust stack, lube oil cooler. */
function generatorSet(b: Builder, pos: V3) {
  b.at(pos, 0, () => {
    b.box(17, 0.4, 4.6, 'concrete', [0, 0.2, 0])
    b.box(8.4, 3.4, 3.4, 'sWhite', [-1.2, 2.1, 0])
    for (let i = 0; i < 4; i++) {
      b.box(0.06, 2.6, 0.05, 'sDark', [-4.6 + i * 2.1, 1.9, 1.73])
      b.box(1.0, 2.2, 0.04, 'sSilver', [-3.9 + i * 2.1, 1.7, 1.725])
      b.box(1.0, 2.2, 0.04, 'sSilver', [-3.9 + i * 2.1, 1.7, -1.725])
    }
    // Ventilation fans on the roof
    for (const x of [-3.8, 0.8]) {
      b.cyl(0.62, 0.7, 'sSilver', [x, 4.15, 0.7], { seg: 16 })
      b.cyl(0.66, 0.06, 'sDark', [x, 4.52, 0.7], { seg: 16 })
    }
    // Generator and its terminal box
    b.box(4.2, 2.8, 3.0, 'sBlue', [5.3, 1.8, 0])
    b.box(1.5, 1.6, 0.7, 'sSilver', [5.3, 1.5, 1.85])
    b.box(4.4, 0.5, 2.2, 'sSilver', [5.3, 3.45, 0])
    // Inlet air filter house on a frame, ducted down to the enclosure
    for (const x of [-7.9, -4.9]) for (const z of [-1.7, 1.7]) b.box(0.22, 5.6, 0.22, 'steel', [x, 3.2, z])
    b.box(3.8, 3.6, 4.4, 'sWhite', [-6.4, 7.8, 0])
    b.box(0.08, 3.0, 4.0, 'sDark', [-8.34, 7.8, 0])
    for (let i = 0; i < 9; i++) b.box(0.12, 0.05, 4.0, 'sSilver', [-8.4, 6.5 + i * 0.33, 0])
    b.box(2.2, 2.6, 2.6, 'sWhite', [-5.2, 4.9, 0])
    b.platform(4.4, 1.0, [-6.4, 5.9, 2.75], { s: true, e: true, w: true })
    b.ladder(-4.0, 3.1, 0.4, 5.9, 0)
    // Exhaust: transition, silencer and stack
    b.box(2.4, 2.4, 2.4, 'sSilver', [1.9, 5.0, 0])
    b.cyl(1.05, 3.4, 'sSilver', [1.9, 7.9, 0], { seg: 24 })
    b.cyl(0.8, 7.2, 'sSilver', [1.9, 13.2, 0], { seg: 24 })
    for (const y of [6.3, 9.5, 13, 16.6]) b.torus(y < 9.6 ? 1.06 : 0.81, 0.04, 'steel', [1.9, y, 0], { seg: 24, tubeSeg: 4 })
    b.cyl(0.86, 0.14, 'sDark', [1.9, 16.82, 0], { seg: 24 })
    // Lube oil cooler alongside
    b.box(3.4, 0.3, 2.2, 'concrete', [-1.5, 0.35, -3.9])
    for (const x of [-2.8, -0.2]) for (const z of [-4.7, -3.1]) b.box(0.1, 1.8, 0.1, 'steel', [x, 1.3, z])
    b.box(3.2, 0.5, 2.0, 'sSilver', [-1.5, 2.35, -3.9])
    for (const x of [-2.3, -0.7]) b.cyl(0.62, 0.3, 'sWhite', [x, 2.75, -3.9], { seg: 16 })
    b.pipe([[-1.5, 2.1, -2.9], [-1.5, 1.0, -2.9], [-1.5, 1.0, -1.8]], 0.08, 'sSilver', { bend: 0.2 })
    // Fuel gas line in, with a shutdown valve
    b.pipe([[-3.0, -0.1, 4.6], [-3.0, 0.9, 4.6], [-3.0, 0.9, 1.8]], 0.09, 'yellow', { bend: 0.25 })
    siteValve(b, [-3.0, 0.9, 3.2], 'z', 0.09)
  })
}

function plainBuilding(b: Builder, x: number, z: number, w: number, h: number, d: number) {
  b.box(w, h, d, 'bldg', [x, h / 2, z])
  b.box(w + 0.5, 0.3, d + 0.5, 'roof', [x, h + 0.15, z])
  for (const s of [-1, 1]) {
    b.box(w + 0.7, 0.12, 0.22, 'sDark', [x, h + 0.32, z + s * (d / 2 + 0.24)])
    b.box(0.22, 0.12, d + 0.7, 'sDark', [x + s * (w / 2 + 0.24), h + 0.32, z])
  }
  b.box(w + 0.2, 0.3, d + 0.2, 'sDark', [x, 0.15, z])
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.cyl(0.06, h - 0.3, 'sSilver', [x + sx * (w / 2 - 0.25), h / 2 + 0.15, z + sz * (d / 2 + 0.08)], { seg: 8 })
  b.box(0.1, 2.15, 1.05, 'sDark', [x - w / 2 - 0.02, 1.38, z + d / 4])
  b.box(0.5, 0.06, 1.5, 'roof', [x - w / 2 - 0.25, 2.6, z + d / 4])
  for (const sz of [-1, 1]) b.box(0.4, 0.14, 0.12, 'lamp', [x, h - 0.5, z + sz * (d / 2 + 0.06)])
}

/** Power generation, instrument air and the stores that go with them, east of the tank farms. */
function utilities(b: Builder) {
  // Access: the north road carries on east, with a spur down to the generators
  b.box(46, 0.1, 7, 'road', [93, 0.0, 86])
  b.box(7, 0.1, 37, 'road', [113, 0.0, 64])
  for (let x = 74; x < 112; x += 9) b.box(3.5, 0.02, 0.16, 'marking', [x, 0.06, 86])
  for (let z = 50; z < 80; z += 9) b.box(0.16, 0.02, 3.5, 'marking', [113, 0.06, z])
  b.box(34, 0.12, 30, 'concrete', [91, 0.0, 62])
  generatorSet(b, [91, 0.06, 55])
  generatorSet(b, [91, 0.06, 68.5])
  // Fuel gas header feeding both sets
  b.pipe([[80.5, 0.5, 49], [80.5, 0.5, 75], [88, 0.5, 75]], 0.1, 'yellow', { bend: 0.3 })
  for (const z of [52, 60, 68]) b.box(0.3, 0.38, 0.3, 'concrete', [80.5, 0.19, z])
  // Switchgear building with cable ladder back toward the plant
  plainBuilding(b, 120.5, 60, 6, 4.6, 16)
  for (const x of [118.8, 120.5, 122.2]) {
    b.box(1.3, 1.1, 1.0, 'sSilver', [x, 0.85, 69.6])
    b.cyl(0.4, 0.06, 'sDark', [x, 1.43, 69.6], { seg: 12 })
  }
  // Instrument air: two receivers, dryer skid and a compressor shelter
  b.box(13, 0.12, 9, 'concrete', [82, 0.0, 38])
  for (const x of [77.6, 80.4]) {
    b.cyl(1.0, 0.25, 'concrete', [x, 0.18, 36], { seg: 16 })
    b.vessel(0.85, 3.6, 'sWhite', [x, 2.9, 36], { seg: 20 })
    for (let i = 0; i < 3; i++) b.box(0.1, 0.8, 0.1, 'steel', [x + Math.cos(i * 2.1) * 0.7, 0.6, 36 + Math.sin(i * 2.1) * 0.7])
    b.cyl(0.05, 0.5, 'sWhite', [x, 5.4, 36], { seg: 6 })
    b.box(0.2, 0.3, 0.2, 'sRed', [x, 5.75, 36])
  }
  for (const x of [83.2, 85]) b.vessel(0.4, 2.0, 'sBlue', [x, 1.9, 35.9], { seg: 14 })
  b.box(3.0, 0.3, 1.4, 'sDark', [84.1, 0.25, 35.9])
  b.pipe([[80.4, 1.4, 36.9], [80.4, 1.4, 37.9], [83.2, 1.4, 37.9], [83.2, 1.4, 36.4]], 0.07, 'sWhite', { bend: 0.2 })
  for (const x of [78.2, 86.2]) for (const z of [38.5, 41.9]) b.box(0.16, 3.6, 0.16, 'steel', [x, 1.8, z])
  b.box(8.8, 0.12, 4.4, 'roof', [82.2, 3.66, 40.2])
  for (const x of [80, 84.4]) {
    b.box(2.6, 1.7, 1.5, 'sBlue', [x, 0.95, 40.2])
    b.box(0.9, 0.6, 0.05, 'sDark', [x, 1.2, 39.43])
    b.cyl(0.3, 0.3, 'sSilver', [x, 1.95, 40.2], { seg: 12 })
  }
  // Diesel day tank in its own bund
  b.box(7, 0.5, 0.2, 'concrete', [112, 0.25, 35.9])
  b.box(7, 0.5, 0.2, 'concrete', [112, 0.25, 40.1])
  b.box(0.2, 0.5, 4.2, 'concrete', [108.5, 0.25, 38])
  b.box(0.2, 0.5, 4.2, 'concrete', [115.5, 0.25, 38])
  for (const x of [110.4, 113.6]) b.box(0.4, 0.9, 1.6, 'concrete', [x, 0.45, 38])
  b.vessel(1.05, 4.4, 'sWhite', [112, 1.9, 38], { axis: 'x', seg: 22 })
  b.cyl(0.05, 1.6, 'sWhite', [113, 3.6, 38], { seg: 6 })
  signBoard(b, [108.6, 0, 49.5], -Math.PI / 2, 2.0, 1.0)
  for (const [x, z] of [[75.5, 49], [75.5, 75], [108, 75], [108, 49]] as const) stanchion(b, [x, 0.06, z], x < 90 ? 0 : Math.PI, 6)
}

// ------------------------------------------------------------- the pond

/** Lined evaporation pond south of the main road, with its inlet line and a pump on the bank. */
function pond(b: Builder) {
  const cx = 22
  const cz = -70.5
  const a = 11
  const sx = 2.3
  const ring = (profile: [number, number][], mat: MatKey) => {
    let g: THREE.BufferGeometry = new THREE.LatheGeometry(
      profile.map(([r, y]) => new THREE.Vector2(r * Math.SQRT2, y)),
      4,
    )
    g.rotateY(Math.PI / 4)
    g.scale(sx, 1, 1)
    g = g.toNonIndexed()
    g.computeVertexNormals()
    const uv = g.attributes.uv
    const pos = g.attributes.position
    for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) * 0.5, pos.getZ(i) * 0.5 + pos.getY(i))
    g.translate(cx, 0, cz)
    b.add(g, mat)
  }
  ring([[a + 2.6, 0], [a + 1.0, 1.1], [a + 0.2, 1.1]], 'pad')
  ring([[a + 0.2, 1.1], [a - 0.1, 1.08], [a - 2.2, -0.2]], 'sDark')
  b.box((a - 0.6) * 2 * sx, 0.02, (a - 0.6) * 2, 'water', [cx, 0.62, cz])
  const W = cx - (a + 2.6) * sx
  const E = cx + (a + 2.6) * sx
  // Inlet line over the west bank
  const xi = cx - (a - 1.2) * sx
  b.pipe([[W - 5, -0.15, cz - 3], [W - 5, 0.5, cz - 3], [W - 0.6, 0.5, cz - 3], [W - 0.6, 1.5, cz - 3], [xi, 1.5, cz - 3], [xi, 0.8, cz - 3]], 0.14, 'sWhite', { bend: 0.34 })
  for (const x of [W - 3.6, W - 1.8]) b.box(0.34, 0.36, 0.5, 'concrete', [x, 0.18, cz - 3])
  b.cyl(0.03, 2.2, 'sWhite', [cx + (a - 1.4) * sx, 1.2, cz + a - 1.4], { seg: 6 })
  // Transfer pump on the east bank
  const xo = cx + (a - 1.2) * sx
  b.box(3.2, 0.2, 2.4, 'concrete', [E + 2.6, 0.1, cz])
  b.box(1.5, 0.7, 0.7, 'sBlue', [E + 3.0, 0.6, cz])
  b.cyl(0.3, 0.5, 'sDark', [E + 1.9, 0.6, cz], { axis: 'x', seg: 12 })
  b.pipe([[E + 1.7, 0.6, cz], [E + 0.6, 0.6, cz], [E + 0.6, 1.5, cz], [xo, 1.5, cz], [xo, 0.8, cz]], 0.09, 'sWhite', { bend: 0.24 })
  // Warning sign, rope fence along the crest
  signBoard(b, [W - 1.6, 0, cz + 6], -Math.PI / 2, 1.6, 0.9, 'sRed')
  for (const s of [-1, 1]) {
    const z = cz + s * (a + 0.7)
    for (let x = cx - a * sx; x <= cx + a * sx + 0.1; x += 4.6) b.box(0.06, 1.0, 0.06, 'yellow', [x, 1.6, z])
    b.rod([cx - a * sx, 2.0, z], [cx + a * sx, 2.0, z], 0.018, 'yellow', 4)
  }
}

// ------------------------------------------------------ cabins and telecoms

/** Site offices in cabins, a water tank, and the telecom mast. */
function camp(b: Builder) {
  const cabin = (x: number, z: number) =>
    b.at([x, 0, z], 0, () => {
      for (const sx of [-4.4, 0, 4.4]) for (const sz of [-1.1, 1.1]) b.box(0.3, 0.4, 0.3, 'concrete', [sx, 0.2, sz])
      b.box(10, 2.7, 2.9, 'sWhite', [0, 1.75, 0])
      b.box(10.2, 0.12, 3.1, 'sSilver', [0, 3.16, 0])
      b.box(10.1, 0.14, 3.0, 'sDark', [0, 0.45, 0])
      for (const wx of [-3.4, 0.6, 3.4]) {
        b.box(1.3, 0.9, 0.05, 'window', [wx, 2.0, 1.46])
        b.box(1.4, 0.06, 0.1, 'sDark', [wx, 1.52, 1.47])
      }
      b.box(0.9, 2.0, 0.05, 'sDark', [-1.5, 1.45, 1.46])
      b.box(1.3, 0.06, 1.0, 'grating', [-1.5, 0.42, 1.95])
      b.box(1.3, 0.05, 0.3, 'grating', [-1.5, 0.22, 2.6])
      for (const ax of [-4.2, 2.2]) b.box(0.8, 0.55, 0.3, 'sSilver', [ax, 2.4, -1.6])
    })
  for (const z of [-12, -6]) for (const x of [-119, -107.5, -96]) cabin(x, z)
  // Covered walkway between the two rows
  for (const x of [-123, -113.5, -101.5, -91]) for (const z of [-10.2, -7.8]) b.box(0.08, 2.9, 0.08, 'steel', [x, 1.45, z])
  b.box(33, 0.06, 2.9, 'roof', [-107, 2.95, -9])
  // Water tank on a stand and a small generator
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(0.14, 3.2, 0.14, 'steel', [-122 + sx * 1.1, 1.6, 2 + sz * 1.1])
  b.box(2.8, 0.12, 2.8, 'steel', [-122, 3.25, 2])
  b.cyl(1.35, 2.2, 'sWhite', [-122, 4.42, 2], { seg: 20 })
  b.cyl(1.38, 0.1, 'sDark', [-122, 5.55, 2], { seg: 20 })
  b.box(3.4, 1.8, 1.5, 'sGreen', [-116, 1.1, 2.4])
  b.box(3.6, 0.2, 1.7, 'concrete', [-116, 0.1, 2.4])
  b.cyl(0.07, 1.3, 'sDark', [-114.9, 2.6, 2.4], { seg: 6 })
  // Telecom mast: lattice tower with dishes and antennas
  const mx = -93
  const mz = 3
  const H = 42
  const w0 = 2.4
  const w1 = 0.55
  const half = (y: number) => (w0 + (w1 - w0) * (y / H)) / 2
  const corners: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]]
  b.box(6, 0.4, 6, 'concrete', [mx, 0.2, mz])
  for (const [sx, sz] of corners) b.rod([mx + sx * half(0), 0.4, mz + sz * half(0)], [mx + sx * half(H), H, mz + sz * half(H)], 0.075, 'sRed', 6)
  const panels = 14
  for (let i = 0; i < panels; i++) {
    const y0 = 0.4 + ((H - 0.4) * i) / panels
    const y1 = 0.4 + ((H - 0.4) * (i + 1)) / panels
    const mat: MatKey = Math.floor(i / 2) % 2 ? 'sWhite' : 'sRed'
    for (let k = 0; k < 4; k++) {
      const [ax, az] = corners[k]
      const [ex, ez] = corners[(k + 1) % 4]
      b.rod([mx + ax * half(y1), y1, mz + az * half(y1)], [mx + ex * half(y1), y1, mz + ez * half(y1)], 0.03, mat, 4)
      const flip = (i + k) % 2 === 0
      b.rod([mx + (flip ? ax : ex) * half(y0), y0, mz + (flip ? az : ez) * half(y0)], [mx + (flip ? ex : ax) * half(y1), y1, mz + (flip ? ez : az) * half(y1)], 0.026, mat, 4)
    }
  }
  for (const [y, a, r] of [[36, 0.5, 0.9], [33, 2.4, 0.6], [30.5, 4.1, 0.75], [38.5, 3.4, 0.45]] as const) {
    const d = half(y) + 0.35
    const g = new THREE.CylinderGeometry(r, r * 0.25, r * 0.4, 18, 1)
    g.rotateZ(Math.PI / 2)
    g.rotateY(Math.PI - a)
    g.translate(mx + Math.cos(a) * d, y, mz + Math.sin(a) * d)
    b.add(g, 'sWhite')
  }
  for (const a of [0.2, 2.3, 4.4]) b.box(0.16, 2.2, 0.3, 'sWhite', [mx + Math.cos(a) * 0.75, 40.4, mz + Math.sin(a) * 0.75], -a)
  b.rod([mx, H, mz], [mx, H + 3, mz], 0.03, 'sSilver', 5)
  b.cyl(0.1, 0.16, 'sRed', [mx, H + 0.2, mz], { seg: 8 })
  b.ladder(mx + half(0) * 0.2, mz + half(0) + 0.05, 0.4, 14, Math.PI, 'sSilver')
  // Equipment shelter at the foot of the mast
  b.box(3, 2.6, 2.4, 'sWhite', [mx - 5.4, 1.4, mz])
  b.box(3.2, 0.1, 2.6, 'sDark', [mx - 5.4, 2.75, mz])
  b.box(0.8, 0.55, 0.3, 'sSilver', [mx - 5.4, 2.0, mz + 1.36])
}

// ------------------------------------------------ chemicals and closed drain

/** Chemical injection, the closed drain drum and an analyser shelter, in the open ground north of the rack. */
function chemicals(b: Builder) {
  b.box(22, 0.12, 14, 'concrete', [-30, 0.0, 21])
  b.box(16, 0.16, 0.16, 'concrete', [-30, 0.14, 14.08])
  b.box(16, 0.16, 0.16, 'concrete', [-30, 0.14, 27.92])
  b.box(0.16, 0.16, 8, 'concrete', [-40.92, 0.14, 21])
  b.box(0.16, 0.16, 8, 'concrete', [-19.08, 0.14, 21])
  // Analyser shelter with its cylinder rack and sample lines
  plainBuilding(b, -36, 24.4, 5, 3.2, 3.6)
  b.box(0.9, 0.6, 0.34, 'sSilver', [-36, 2.4, 22.42])
  for (let i = 0; i < 6; i++) b.cyl(0.115, 1.5, i % 3 === 0 ? 'sGreen' : 'sSilver', [-32.6, 0.85, 23.1 + i * 0.3], { seg: 10 })
  for (const z of [22.9, 24.85]) b.box(0.05, 1.3, 0.05, 'steel', [-32.42, 0.7, z])
  b.rod([-32.42, 1.2, 22.9], [-32.42, 1.2, 24.85], 0.015, 'steel', 4)
  b.pipe([[-33.5, 2.6, 23], [-30, 2.6, 23], [-30, 0.5, 23], [-30, 0.5, 4.75], [-30, 4.1, 4.75], [-30, 4.1, 3.6]], 0.035, 'sSilver', { bend: 0.15, seg: 6 })
  // Tote tanks of inhibitor on a bunded skid, each in its cage
  b.box(8.4, 0.2, 1.7, 'sDark', [-25.4, 0.16, 16.6])
  for (let i = 0; i < 4; i++) {
    const x = -28.4 + i * 2.0
    b.box(1.2, 0.14, 1.0, 'sDark', [x, 0.33, 16.6])
    b.box(1.12, 1.0, 0.92, 'sWhite', [x, 0.9, 16.6])
    b.cyl(0.12, 0.06, 'sDark', [x, 1.43, 16.6], { seg: 10 })
    for (const dx of [-0.58, 0, 0.58]) for (const dz of [-0.48, 0.48]) b.box(0.025, 1.04, 0.025, 'sSilver', [x + dx, 0.9, 16.6 + dz])
    for (const y of [0.6, 0.95, 1.3]) for (const dz of [-0.48, 0.48]) b.box(1.18, 0.022, 0.022, 'sSilver', [x, y, 16.6 + dz])
  }
  // Injection pump skids under a sun shade
  for (const x of [-27.6, -23.6]) {
    b.box(2.6, 0.16, 1.4, 'sDark', [x, 0.14, 19.6])
    for (const dx of [-0.7, 0.2]) {
      b.cyl(0.14, 0.5, 'sBlue', [x + dx, 0.5, 19.6], { axis: 'z', seg: 10 })
      b.box(0.3, 0.3, 0.3, 'sDark', [x + dx, 0.5, 19.2])
      b.sphere(0.11, 'sSilver', [x + dx + 0.3, 0.85, 19.9], [1, 1.3, 1], 10)
      b.cyl(0.03, 0.55, 'sSilver', [x + dx + 0.3, 0.48, 19.9], { seg: 6 })
      b.rod([x + dx, 0.5, 19.85], [x + dx + 0.3, 0.5, 19.9], 0.025, 'sSilver', 5)
    }
    b.box(0.5, 0.9, 0.2, 'sSilver', [x + 1.0, 1.0, 20.2])
    for (const dx of [-1.25, 1.25]) for (const dz of [-0.65, 0.65]) b.box(0.05, 2.3, 0.05, 'steel', [x + dx, 1.3, 19.6 + dz])
    b.box(2.9, 0.05, 1.7, 'roof', [x, 2.47, 19.6])
  }
  b.pipe([[-28.4, 0.45, 17.6], [-21.4, 0.45, 17.6], [-21.4, 0.45, 19.6], [-22.3, 0.45, 19.6]], 0.03, 'sSilver', { bend: 0.12, seg: 6 })
  // Closed drain drum with a vertical pump and a vent
  for (const x of [-27.6, -24.4]) b.box(0.4, 0.9, 1.6, 'concrete', [x, 0.5, 24.6])
  b.vessel(0.95, 4.4, 'sWhite', [-26, 1.85, 24.6], { axis: 'x', seg: 22 })
  b.cyl(0.2, 1.3, 'sBlue', [-25.2, 3.4, 24.6], { seg: 10 })
  b.cyl(0.28, 0.5, 'sDark', [-25.2, 4.2, 24.6], { seg: 10 })
  b.pipe([[-27.2, 2.75, 24.6], [-27.2, 5.6, 24.6], [-27.2, 5.6, 26.4]], 0.06, 'sWhite', { bend: 0.18 })
  b.cyl(0.11, 0.3, 'sSilver', [-27.2, 5.6, 26.5], { axis: 'z', seg: 8 })
  b.pipe([[-23.4, 1.85, 24.6], [-21.6, 1.85, 24.6], [-21.6, 0.5, 24.6], [-21.6, 0.5, 26.2], [-21.6, -0.15, 26.2]], 0.08, 'sWhite', { bend: 0.22 })
  siteValve(b, [-22.5, 1.85, 24.6], 'x', 0.08)
  transmitter(b, [-24.2, 0.06, 26.2], 0.4)
  junctionBox(b, [-39.6, 0.06, 17], Math.PI / 2)
  safetyShower(b, [-20.2, 0.06, 15.4], 0)
  extinguishers(b, [-33.4, 0.06, 14.7], 0)
  signBoard(b, [-30, 0, 29.2], 0, 2.0, 1.0)
  for (const [x, z, r] of [[-40.4, 14.6, -0.8], [-19.6, 14.6, -2.4], [-19.6, 27.4, 2.4], [-40.4, 27.4, 0.8]] as const) stanchion(b, [x, 0.06, z], r, 5)
}

/** Outlet lines from the tanks and spheres to the manifolds at the bund wall. */
function tankLinks(b: Builder) {
  b.pipe([[-39, 0.6, 53.3], [-39, 0.6, 50.7]], 0.16, 'sWhite')
  siteValve(b, [-39, 0.6, 52.2], 'z', 0.16)
  b.pipe([[-65, 0.6, 53.3], [-65, 0.6, 50.5], [-43.3, 0.6, 50.5]], 0.16, 'sWhite', { bend: 0.4 })
  siteValve(b, [-65, 0.6, 52.2], 'z', 0.16)
  for (let x = -62; x < -44; x += 4.5) b.box(0.32, 0.44, 0.6, 'concrete', [x, 0.22, 50.5])
  b.pipe([[30, 0.6, 50.7], [30, 0.6, 55.5], [30, 1.4, 55.5], [30, 1.4, 58.8]], 0.14, 'sWhite', { bend: 0.34 })
  siteValve(b, [30, 0.6, 53], 'z', 0.14)
}

export function dressSite(b: Builder, rack: RackSpec) {
  chemicals(b)
  tankLinks(b)
  rackFill(b, rack)
  rackDrops(b, rack)
  tankFarmLines(b, rack)
  firewater(b)
  padFurniture(b)
  roadFurniture(b)
  loadingBay(b)
  utilities(b)
  pond(b)
  camp(b)
}

// ------------------------------------------------------- columns and vessels

/**
 * What hangs on a column: risers strapped to the shell, a relief valve with
 * its tail pipe, a level bridle at the base, thermowells up the height.
 * `bearing` is the side the pipe bank runs up, a multiple of 90° measured
 * from +X toward +Z; `shift` slides the bank sideways along the shell.
 */
export function dressColumn(b: Builder, opts: { y0: number; y1: number; r: number; rMax: number; top: number; bearing: number; shift?: number; clear?: [number, number] }) {
  const { y0, y1, r, rMax, top, bearing } = opts
  const shift = opts.shift ?? 0
  const c = Math.round(Math.cos(bearing))
  const s = Math.round(Math.sin(bearing))
  const rr = rMax + 0.34
  /** A point `rad` out along the bearing and `off` to its side. */
  const p = (rad: number, y: number, off: number): V3 => [c * rad - s * (off + shift), y, s * rad + c * (off + shift)]
  const line = (off: number, radius: number, yTop: number, reach: number, yFoot: number, inward: number) => {
    b.pipe([p(rr + reach, -0.15, off), p(rr + reach, yFoot, off), p(rr, yFoot, off), p(rr, yTop, off), p(inward, yTop, off)], radius, 'white', { bend: Math.max(0.26, radius * 2.4) })
    for (let y = 4.5 + off; y < Math.min(yTop, y1) - 1; y += 3.6) b.beam(p(rMax - 0.05, y, off), p(rr, y, off), 0.05, 0.07, 'steel')
    b.valve(p(rr + reach * 0.55, yFoot, off), c ? 'x' : 'z', radius)
  }
  line(0, 0.13, y1 - 1.6, 2.6, 0.9, r * 0.6)
  line(0.42, 0.08, y0 + (y1 - y0) * 0.55, 1.9, 0.7, r * 0.6)
  // Relief valve on the top head, with its tail pipe down the shell
  line(-0.4, 0.1, top + 0.5, 1.5, 1.15, r * 0.35 + 0.12)
  const v = p(r * 0.35, top, -0.4)
  b.cyl(0.1, 0.9, 'white', [v[0], top - 0.05, v[2]], { seg: 8 })
  b.box(0.32, 0.5, 0.32, 'red', [v[0], top + 0.55, v[2]])
  b.cyl(0.07, 0.3, 'red', [v[0], top + 0.93, v[2]], { seg: 8 })
  // Level bridle a quarter turn round, with a gauge glass and two transmitters
  const q = bearing + Math.PI / 2
  const at = (a: number, rad: number, y: number): V3 => [Math.cos(a) * rad, y, Math.sin(a) * rad]
  const bx = at(q, r + 0.42, 0)
  b.cyl(0.05, 3.4, 'steel', [bx[0], y0 + 2.0, bx[2]], { seg: 8 })
  for (const y of [y0 + 0.5, y0 + 3.5]) b.rod(at(q, r - 0.05, y), at(q, r + 0.42, y), 0.035, 'steel', 6)
  b.box(0.07, 1.6, 0.07, 'glass', [bx[0] + Math.cos(q) * 0.1, y0 + 2.0, bx[2] + Math.sin(q) * 0.1])
  for (const y of [y0 + 1.0, y0 + 3.0]) b.box(0.2, 0.26, 0.2, 'blue', [bx[0] - Math.sin(q) * 0.18, y, bx[2] + Math.cos(q) * 0.18])
  // Thermowells and pressure tappings up the shell
  for (let y = y0 + 4.2, k = 0; y < y1 - 1; y += 5.2, k++) {
    let a = q + Math.PI + (k % 2 ? 0.5 : -0.4)
    // Kept off the piece of shell that comes away in the cut-away view
    if (opts.clear) {
      const mid = (opts.clear[0] + opts.clear[1]) / 2
      const off = Math.atan2(Math.sin(a - mid), Math.cos(a - mid))
      if (Math.abs(off) < (opts.clear[1] - opts.clear[0]) / 2 + 0.1) a += Math.PI
    }
    b.rod(at(a, r - 0.05, y), at(a, r + 0.3, y), 0.03, 'steel', 6)
    b.cyl(0.07, 0.12, 'blue', at(a, r + 0.36, y + 0.04), { seg: 8 })
  }
}
