import { sim } from '../sim/engine'
import { SITE } from '../sim/site'
import { Builder, type V3 } from './builder'
import { ARM_X } from './jetty'
import type { PartKit } from './parts'

/**
 * A membrane LNG carrier, 284 m long, lying along x with her bow to the west.
 * Asset frame: origin on the centre line amidships at site grade, so the
 * water line is at the sea level of the site. The jetty is on the -z side.
 */

const L = 142
const B = 22
const Y_KEEL = -14.5
const Y_WL = SITE.seaY
const Y_PAINT = Y_WL + 1.9
const Y_DECK = 12
const Y_FORE = 15.2
const X_FORE = -116
const TRUNK = { x0: -104, x1: 84, side: 17.5, shoulder: 14.6, top: 19.5, half: 14.4 }
/** Cargo tank centres along the trunk deck. */
const TANKS = [-79.5, -33.5, 12.5, 58.5]

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

/** The shape of the hull at station x: half-breadths at the deck, the water line and the bottom, and the height of the bottom. */
function station(x: number) {
  const u = clamp01((-90 - x) / 52)
  const uw = clamp01((-86 - x) / 50)
  const ub = clamp01((-80 - x) / 52)
  const v = clamp01((x - 96) / 46)
  const bd = B * Math.pow(1 - Math.pow(u, 2.6), 0.62) * (1 - 0.14 * v * v)
  const bw = B * Math.pow(1 - Math.pow(uw, 2.2), 0.7) * (1 - 0.3 * Math.pow(v, 1.5))
  const bb = B * Math.pow(1 - Math.pow(ub, 1.8), 0.8) * (1 - 0.55 * v)
  const yb = Y_KEEL + (Y_WL + 1.2 - Y_KEEL) * Math.pow(v, 1.6)
  /** Half-breadth at height y. */
  const at = (y: number) => (y >= Y_WL ? lerp(bw, bd, (y - Y_WL) / (Y_DECK - Y_WL)) : lerp(bb, bw, Math.sqrt(clamp01((y - yb - 2.4) / Math.max(0.01, Y_WL - yb - 2.4)))))
  return { bd, bw, bb, yb, at }
}

/** Half-breadth of the weather deck at station x. */
export const deckHalf = (x: number) => station(x).at(x < X_FORE ? Y_FORE : Y_DECK)

/** Stations between two ends: close together where the hull curves, far apart along the parallel body. */
function stations(x0: number, x1: number): number[] {
  const out = [x0]
  let x = x0
  while (x < x1 - 0.01) {
    const curve = x < -86 ? (x < -130 ? 1.6 : 4.5) : x >= 96 ? (x > 132 ? 2.2 : 5) : 46
    x = Math.min(x1, x + curve)
    out.push(x)
  }
  return out
}

/** Shell plating between two stations, on one side or both. `s` is +1 for the seaward side (+z), -1 for the jetty side. */
function shell(b: Builder, x0: number, x1: number, sides: (1 | -1)[]) {
  const xs = stations(x0, x1)
  const fore = x0 < X_FORE
  const yd = fore ? Y_FORE : Y_DECK
  for (const s of sides) {
    const lower: V3[][] = []
    const upper: V3[][] = []
    for (const x of xs) {
      const st = station(x)
      const yp = Math.max(Y_PAINT, st.yb + 0.05)
      const rows: [number, number][] = [
        [0, st.yb],
        [Math.max(0, st.bb - 2.4), st.yb],
        [Math.max(0, st.bb - 0.7), Math.min(yp, st.yb + 0.7)],
        [st.at(st.yb + 2.4), Math.min(yp, st.yb + 2.4)],
        [st.at((st.yb + 2.4 + yp) / 2), Math.min(yp, (st.yb + 2.4 + yp) / 2)],
        [st.at(yp), yp],
      ]
      lower.push(rows.map(([w, y]) => [x, y, s * w] as V3))
      const top: [number, number][] = [
        [st.at(yp), yp],
        [st.at(5), 5],
        [st.at(yd), yd],
      ]
      // Bulwark round the forecastle
      if (fore) top.push([st.at(yd) + 0.02, yd + 1.25])
      upper.push(top.map(([w, y]) => [x, y, s * w] as V3))
    }
    b.plate(lower, 0.05, 'antifoul')
    b.plate(upper, 0.05, 'hull')
    // A white line where the two paints meet
    b.plate(
      xs.map((x) => {
        const st = station(x)
        const yp = Math.max(Y_PAINT, st.yb + 0.05)
        return [
          [x, yp - 0.16, s * (st.at(yp - 0.16) + 0.03)],
          [x, yp + 0.16, s * (st.at(yp + 0.16) + 0.03)],
        ] as V3[]
      }),
      0.02,
      'shipwhite',
    )
  }
}

/** Weather deck between two stations, one half or both. */
function deck(b: Builder, x0: number, x1: number, sides: (1 | -1)[]) {
  const y = x0 < X_FORE ? Y_FORE : Y_DECK
  for (const s of sides)
    b.plate(
      stations(x0, x1).map((x) => [
        [x, y, 0],
        [x, y, s * station(x).at(y)],
      ]),
      0.06,
      'shipdeck',
    )
}

/** The raised trunk over the cargo tanks, one half or both. */
function trunk(b: Builder, x0: number, x1: number, sides: (1 | -1)[]) {
  const t = TRUNK
  for (const s of sides) {
    b.plate([[[x0, Y_DECK, s * t.side], [x1, Y_DECK, s * t.side]], [[x0, t.shoulder, s * t.side], [x1, t.shoulder, s * t.side]]], 0.05, 'shipwhite')
    b.plate([[[x0, t.shoulder, s * t.side], [x1, t.shoulder, s * t.side]], [[x0, t.top, s * t.half], [x1, t.top, s * t.half]]], 0.05, 'shipwhite')
    b.plate([[[x0, t.top, s * t.half], [x1, t.top, s * t.half]], [[x0, t.top, 0], [x1, t.top, 0]]], 0.05, 'shipdeck')
  }
}

/** A mooring winch: two drums on a bedplate, with its gearbox. */
function winch(b: Builder, pos: V3, rotY: number) {
  b.at(pos, rotY, () => {
    b.box(4.4, 0.3, 2.2, 'dark', [0, 0.15, 0])
    for (const x of [-1.2, 1.0]) {
      b.cyl(0.55, 1.3, 'dark', [x, 1.05, 0], { axis: 'x', seg: 16 })
      for (const e of [-0.68, 0.68]) b.cyl(0.85, 0.07, 'dark', [x + e, 1.05, 0], { axis: 'x', seg: 18 })
      b.cyl(0.6, 1.2, 'shipwhite', [x, 1.05, 0], { axis: 'x', seg: 16 })
    }
    b.box(0.9, 1.1, 1.3, 'blue', [-0.1, 0.85, 0])
    b.cyl(0.3, 0.9, 'dark', [2.0, 1.05, 0], { axis: 'x', seg: 12 })
  })
}

function bollards(b: Builder, x: number, y: number, z: number) {
  b.box(1.9, 0.12, 0.8, 'dark', [x, y + 0.06, z])
  for (const e of [-0.55, 0.55]) {
    b.cyl(0.24, 0.8, 'dark', [x + e, y + 0.5, z], { seg: 12 })
    b.cyl(0.32, 0.08, 'dark', [x + e, y + 0.92, z], { seg: 12 })
  }
}

function superstructure(b: Builder) {
  const W = 'shipwhite'
  const x0 = 92
  const len = 20
  const wid = 34
  const H = 3.0
  const decks = 5
  const top = Y_DECK + decks * H

  // The house: one plain white block the full height, its decks showing only as a thin line at each level
  b.box(len, decks * H, wid, W, [x0 + len / 2, Y_DECK + (decks * H) / 2, 0])
  for (let d = 1; d <= decks; d++) b.box(len + 0.36, 0.1, wid + 0.36, W, [x0 + len / 2, Y_DECK + d * H, 0])
  // Cabin windows in ruled rows, forward and down both sides
  for (let d = 0; d < decks; d++) {
    const wy = Y_DECK + d * H + 1.72
    for (let z = -wid / 2 + 1.84; z <= wid / 2 - 1.83; z += 2.02) b.box(0.06, 0.84, 0.6, 'window', [x0 - 0.01, wy, z])
    for (const s of [-1, 1]) for (let x = x0 + 1.7; x <= x0 + len - 1.5; x += 2.1) b.box(0.6, 0.84, 0.06, 'window', [x, wy, s * (wid / 2 + 0.01)])
  }
  // Doors onto the main deck, and the inclined ladders up the after end
  for (const s of [-1, 1]) {
    b.box(0.9, 2.0, 0.07, 'dark', [x0 + 4.4, Y_DECK + 1.0, s * (wid / 2 + 0.02)])
    for (let d = 0; d < decks; d++) {
      const y = Y_DECK + d * H
      const up = d % 2 === 0 ? 1 : -1
      b.beam([x0 + len + 0.75, y, s * (9 - up * 2.4)], [x0 + len + 0.75, y + H, s * (9 + up * 2.4)], 0.9, 0.12, W)
      b.box(1.5, 0.1, 9.6, W, [x0 + len + 0.75, y + H, s * 9])
      b.handrail([[x0 + len + 1.45, y + H + 0.05, s * 4.3], [x0 + len + 1.45, y + H + 0.05, s * 13.7]], W)
    }
  }

  // Navigation bridge: glazed right round, wider than the house, with open wings out past the ship's side
  const by = top + 0.05
  const bl = 12.5
  const bw = 36
  const bx = x0 + 0.6 + bl / 2
  b.box(bl, 3.1, bw, W, [bx, by + 1.55, 0])
  b.box(0.08, 1.2, bw - 0.7, 'glass', [bx - bl / 2 - 0.01, by + 1.95, 0])
  b.box(0.08, 1.2, bw - 9, 'glass', [bx + bl / 2 + 0.01, by + 1.95, 0])
  for (const s of [-1, 1]) b.box(bl - 1.6, 1.2, 0.08, 'glass', [bx - 0.3, by + 1.95, s * (bw / 2 + 0.01)])
  for (let z = -bw / 2 + 0.35; z <= bw / 2 - 0.34; z += 1.605) b.box(0.13, 1.24, 0.1, W, [bx - bl / 2 - 0.03, by + 1.95, z])
  for (const s of [-1, 1]) for (let x = bx - bl / 2 + 0.5; x < bx + bl / 2 - 1.3; x += 1.6) b.box(0.1, 1.24, 0.13, W, [x, by + 1.95, s * (bw / 2 + 0.03)])
  // Roof, carried forward as a visor over the front windows
  b.box(bl + 2.0, 0.16, bw + 1.0, W, [bx - 0.6, by + 3.18, 0])
  const wing = deckHalf(x0 + 4) + 0.7
  for (const s of [-1, 1]) {
    const z0 = s * (bw / 2)
    const z1 = s * wing
    const mid = (z0 + z1) / 2
    const span = Math.abs(z1 - z0)
    b.box(5.6, 0.18, span, W, [x0 + 4, by + 0.09, mid])
    b.box(0.1, 1.15, span, W, [x0 + 1.25, by + 0.75, mid])
    b.box(0.1, 1.15, span, W, [x0 + 6.75, by + 0.75, mid])
    b.box(5.6, 1.15, 0.1, W, [x0 + 4, by + 0.75, z1])
    for (const x of [x0 + 2.4, x0 + 5.6]) b.rod([x, by, z1 - s * 0.4], [x, by - 2.9, s * (wid / 2)], 0.11, W, 6)
    // Wing console and a searchlight
    b.box(0.7, 1.0, 0.5, W, [x0 + 2.0, by + 0.68, z1 - s * 0.8])
    b.cyl(0.22, 0.4, 'dark', [x0 + 1.5, by + 1.55, z1 - s * 0.3], { axis: 'x', seg: 10 })
  }

  // Monkey island: the radar mast with its yards and scanners, satellite domes, a rail round the edge
  const my = by + 3.26
  b.handrail([[bx - bl / 2 + 0.3, my, -bw / 2 + 0.6], [bx + bl / 2 - 0.3, my, -bw / 2 + 0.6], [bx + bl / 2 - 0.3, my, bw / 2 - 0.6], [bx - bl / 2 + 0.3, my, bw / 2 - 0.6], [bx - bl / 2 + 0.3, my, -bw / 2 + 0.6]], W)
  const mx = bx + 1
  b.cyl(0.5, 10.5, W, [mx, my + 5.25, 0], { seg: 12, rTop: 0.2 })
  b.box(0.26, 0.26, 8, W, [mx, my + 6.6, 0])
  b.box(0.22, 0.22, 4.6, W, [mx, my + 8.9, 0])
  for (const s of [-1, 1]) {
    b.rod([mx, my + 4.6, 0], [mx, my + 6.6, s * 3.8], 0.06, W, 5)
    b.rod([mx, my + 7.5, 0], [mx, my + 8.9, s * 2.2], 0.05, W, 5)
  }
  for (const [yy, w, dx] of [[4.3, 3.8, -1.3], [7.4, 2.6, -1.1]] as const) {
    b.box(1.5, 0.16, 1.2, W, [mx + dx, my + yy - 0.3, 0])
    b.cyl(0.22, 0.5, W, [mx + dx, my + yy, 0], { seg: 8 })
    b.box(0.26, 0.2, w, W, [mx + dx, my + yy + 0.35, 0], 0.5)
  }
  for (const z of [-9, 9]) {
    b.cyl(0.34, 1.4, W, [bx + 2.5, my + 0.7, z], { seg: 10 })
    b.sphere(1.25, W, [bx + 2.5, my + 2.4, z], [1, 1, 1], 18)
  }
  b.cyl(0.3, 0.9, W, [bx - 3, my + 0.45, 5], { seg: 10 })
  b.sphere(0.6, W, [bx - 3, my + 1.3, 5], [1, 1, 1], 12)
  b.box(0.5, 1.2, 0.5, W, [bx - 3.5, my + 0.6, 0])
  b.box(0.3, 0.2, 0.3, 'lamp', [mx, my + 10.7, 0])
  for (const z of [-3.9, 3.9]) b.box(0.25, 0.16, 0.25, 'lamp', [mx, my + 6.82, z])

  // Engine casing abaft the house, louvred down both sides, with the funnel on top
  const cx = x0 + len + 9.5
  b.box(13, 9, 15, W, [cx, Y_DECK + 4.5, 0])
  b.box(13.4, 0.12, 15.4, W, [cx, Y_DECK + 9.06, 0])
  for (const s of [-1, 1]) {
    for (const x of [cx - 3.6, cx + 1.2]) {
      b.box(3.4, 2.0, 0.08, 'dark', [x, Y_DECK + 6.3, s * 7.52])
      for (let k = 0; k < 6; k++) b.box(3.5, 0.06, 0.16, W, [x, Y_DECK + 5.5 + k * 0.33, s * 7.56])
    }
    b.box(0.9, 2.0, 0.07, 'dark', [cx + 4.6, Y_DECK + 1.0, s * 7.52])
    b.handrail([[cx - 6.5, Y_DECK + 9.12, s * 7.5], [cx + 6.5, Y_DECK + 9.12, s * 7.5]], W)
    // Engine room ventilators
    b.cyl(0.55, 1.6, W, [cx + 4.4, Y_DECK + 9.9, s * 5.6], { seg: 12 })
    b.cyl(0.85, 0.5, W, [cx + 4.4, Y_DECK + 10.9, s * 5.6], { seg: 14, rTop: 0.6 })
    // Provision crane
    b.cyl(0.5, 6.4, W, [x0 + len + 1.4, Y_DECK + 3.2, s * 19.2], { seg: 12 })
    b.cyl(0.8, 1.2, W, [x0 + len + 1.4, Y_DECK + 7.0, s * 19.2], { seg: 12 })
    b.beam([x0 + len + 1.4, Y_DECK + 7.4, s * 19.2], [x0 + len + 14, Y_DECK + 9.6, s * 19.2], 0.5, 0.7, W)
    b.rod([x0 + len + 1.4, Y_DECK + 8.9, s * 19.2], [x0 + len + 13, Y_DECK + 9.9, s * 19.2], 0.04, 'dark', 5)
    b.box(0.5, 1.3, 0.5, W, [x0 + len + 1.4, Y_DECK + 8.2, s * 19.2])
  }
  const fy = Y_DECK + 9.12
  b.loft(
    [0, 1].map((k) => {
      const ring: V3[] = []
      for (let i = 0; i < 28; i++) {
        const a = (i / 28) * Math.PI * 2
        // Rounded at the front, drawn out aft, and leaning back a little toward the top
        const c = Math.cos(a)
        ring.push([cx + k * 1.2 + (c > 0 ? 5.2 : 3.8) * c * (1 - 0.08 * k), fy + k * 13, -Math.sin(a) * 3.4 * (1 - 0.08 * k)])
      }
      return ring
    }),
    'hull',
  )
  b.loft(
    [0, 1].map((k) => {
      const ring: V3[] = []
      for (let i = 0; i < 28; i++) {
        const a = (i / 28) * Math.PI * 2
        const c = Math.cos(a)
        const t = (7.6 + k * 1.7) / 13
        ring.push([cx + t * 1.2 + (c > 0 ? 5.26 : 3.86) * c * (1 - 0.08 * t), fy + 7.6 + k * 1.7, -Math.sin(a) * 3.46 * (1 - 0.08 * t)])
      }
      return ring
    }),
    W,
  )
  for (const [dx, dz] of [[0.4, -1.2], [0.4, 1.2], [3.0, 0]] as const) b.cyl(0.55, 2.4, 'dark', [cx + 1 + dx, fy + 13.9, dz], { seg: 12 })
  b.cyl(0.3, 1.8, 'dark', [cx - 1.6, fy + 13.6, 0], { seg: 10 })
  // Free-fall lifeboat on its ramp over the stern, and a rescue boat davit
  b.at([134.5, Y_DECK, 0], 0, () => {
    for (const z of [-1.6, 1.6]) {
      b.beam([-6.5, 10.2, z], [6, 3.4, z], 0.3, 0.5, 'shipwhite')
      b.box(0.3, 9.8, 0.3, 'shipwhite', [-5.6, 4.9, z])
      b.box(0.3, 4.6, 0.3, 'shipwhite', [1.4, 2.3, z])
      b.rod([-5.6, 0.4, z], [1.4, 4.4, z], 0.1, 'shipwhite', 6)
    }
    b.at([-1.6, 8.3, 0], 0, () => {
      const tilt = Math.atan2(6.8, 12.5)
      const hull: V3[][] = []
      for (let j = 0; j <= 8; j++) {
        const t = j / 8
        const r = 1.75 * Math.pow(Math.sin(Math.PI * Math.min(0.97, Math.max(0.03, t))), 0.55)
        const along = (t - 0.5) * 10.5
        const ring: V3[] = []
        for (let i = 0; i < 14; i++) {
          const a = (i / 14) * Math.PI * 2
          ring.push([along * Math.cos(tilt) + Math.cos(a) * r * 0.95 * Math.sin(tilt), -along * Math.sin(tilt) + Math.cos(a) * r * 0.95 * Math.cos(tilt), -Math.sin(a) * r])
        }
        hull.push(ring)
      }
      b.loft(hull, 'orange')
    })
  })
  b.at([118, Y_DECK, 15.5], 0, () => {
    b.cyl(0.3, 4.2, 'shipwhite', [0, 2.1, 0], { seg: 10 })
    b.beam([0, 4.2, 0], [0, 4.9, 4.6], 0.3, 0.4, 'shipwhite')
    b.sphere(1.0, 'orange', [0, 2.2, 3.6], [2.9, 0.75, 1], 12)
  })
}

function cargoDeck(b: Builder) {
  const top = TRUNK.top
  const py = top + 1.6
  // Headers down the centre line on their supports, with a walkway beside them
  const run = (z: number, r: number, mat: 'cladding' | 'shipwhite' | 'red', from = -100, to = 80) => b.cyl(r, to - from, mat, [(from + to) / 2, py + r - 0.42, z], { axis: 'x', seg: 14 })
  run(-0.95, 0.42, 'cladding')
  run(0.95, 0.46, 'cladding')
  run(-2.15, 0.2, 'shipwhite')
  run(2.3, 0.22, 'shipwhite')
  run(0, 0.14, 'cladding')
  run(3.0, 0.12, 'red', -100, 80)
  for (let x = -99; x <= 80; x += 7.6) {
    b.box(0.16, 0.16, 6.8, 'shipwhite', [x, py - 0.5, 0.3])
    for (const z of [-3.0, 3.6]) b.box(0.16, py - 0.5 - top, 0.16, 'shipwhite', [x, (py - 0.5 + top) / 2, z])
  }
  b.box(180, 0.06, 1.3, 'grating', [-10, top + 0.5, 5.2])
  b.handrail([[-100, top + 0.5, 5.9], [80, top + 0.5, 5.9]], 'shipwhite')
  for (let x = -96; x <= 80; x += 15.2) b.box(0.12, 0.5, 1.2, 'shipwhite', [x, top + 0.25, 5.2])

  for (const xc of TANKS) {
    // Liquid dome, where the pump tower comes up through the deck
    const lx = xc + 13.5
    b.box(5.6, 2.7, 6.4, 'shipwhite', [lx, top + 1.35, -6.8])
    b.box(6.0, 0.12, 6.8, 'shipwhite', [lx, top + 2.76, -6.8])
    b.handrail([[lx - 2.9, top + 2.82, -10.1], [lx + 2.9, top + 2.82, -10.1], [lx + 2.9, top + 2.82, -3.5]], 'shipwhite')
    for (const dx of [-1.5, 0, 1.5]) {
      b.cyl(0.34, 0.9, 'cladding', [lx + dx, top + 3.2, -7.4], { seg: 12 })
      b.pipe([[lx + dx, top + 3.5, -7.4], [lx + dx, py + 1.3, -7.4], [lx + dx, py + 1.3, dx === 0 ? 0 : -0.95], [lx + dx, py + 0.2, dx === 0 ? 0 : -0.95]], dx === 0 ? 0.14 : 0.3, 'cladding', { seg: 10 })
    }
    b.box(1.0, 1.4, 0.7, 'dark', [lx + 1.8, top + 3.5, -5.2])
    // Gas dome with its relief valves, and the vent mast
    const gx = xc - 3
    b.cyl(1.7, 2.2, 'shipwhite', [gx, top + 1.1, 6.2], { seg: 24 })
    b.cyl(1.85, 0.12, 'shipwhite', [gx, top + 2.26, 6.2], { seg: 24 })
    for (const dz of [-0.7, 0.7]) {
      b.cyl(0.22, 1.0, 'cladding', [gx, top + 2.8, 6.2 + dz], { seg: 10 })
      b.box(0.46, 0.5, 0.4, 'red', [gx, top + 3.5, 6.2 + dz])
    }
    b.pipe([[gx, top + 2.3, 6.2], [gx, py + 1.3, 6.2], [gx, py + 1.3, 0.95], [gx, py + 0.4, 0.95]], 0.3, 'cladding', { seg: 10 })
    b.cyl(0.32, 13, 'shipwhite', [gx - 4.6, top + 6.5, 9.4], { seg: 12 })
    b.cyl(0.5, 0.9, 'shipwhite', [gx - 4.6, top + 13.3, 9.4], { seg: 12, rTop: 0.32 })
    for (const a of [0.5, 2.6, 4.7]) b.rod([gx - 4.6, top + 8.6, 9.4], [gx - 4.6 + Math.cos(a) * 3.4, top + 0.1, 9.4 + Math.sin(a) * 3.4], 0.03, 'steel', 4)
    b.pipe([[gx, top + 3.5, 5.5], [gx - 4.6, top + 3.5, 5.5], [gx - 4.6, top + 3.5, 8.9]], 0.16, 'cladding', { seg: 8 })
    // Deck lights along both edges of the trunk
    for (const s of [-1, 1]) for (const dx of [-12, 10]) b.lamp([xc + dx, top, s * (TRUNK.half - 0.6)], 3.4)
  }

  // Midship manifolds on both sides, in line with the loading arms
  for (const s of [-1, 1]) {
    ARM_X.forEach((x, i) => {
      const vapour = i === 0
      const z0 = vapour ? 0.95 : -0.95
      b.pipe([[x, py + 0.3, z0], [x, py + 1.5, z0], [x, py + 1.5, s * 12.9], [x, 16.2, s * 16.9], [x, 16.2, s * 19.6]], vapour ? 0.3 : 0.34, 'cladding', { seg: 12 })
      b.flange([x, 16.2, s * 19.75], 'z', vapour ? 0.3 : 0.34)
      b.valve([x, 16.2, s * 18.3], 'z', vapour ? 0.3 : 0.34)
      b.box(0.3, 16.2 - 0.4 - 15.3, 0.5, 'shipwhite', [x, (16.2 - 0.4 + 15.3) / 2, s * 18.9])
    })
    // Manifold platform, standing off the trunk on the main deck, with the drip tray under the flanges
    b.box(19, 0.1, 4.6, 'grating', [0, 15.25, s * 19.2])
    for (const x of [-9, -3, 3, 9]) for (const z of [17.6, 20.9]) b.box(0.2, 15.2 - Y_DECK, 0.2, 'shipwhite', [x, (15.2 + Y_DECK) / 2, s * z])
    b.box(19, 0.3, 0.16, 'shipwhite', [0, 15.1, s * 21.4])
    b.box(15, 0.5, 1.6, 'silver', [0, 15.0, s * 20.4])
    b.handrail([[-9.5, 15.3, s * 16.95], [-9.5, 15.3, s * 21.4]], 'shipwhite')
    b.handrail([[9.5, 15.3, s * 16.95], [9.5, 15.3, s * 21.4]], 'shipwhite')
    for (const x of [-8.6, 8.6]) b.lamp([x, 15.3, s * 17.4], 3.6)
    // Hose crane beside each manifold
    b.cyl(0.75, 6.2, 'shipwhite', [13.5, top + 3.1, s * 11], { seg: 16 })
    b.box(2.4, 2.2, 2.2, 'shipwhite', [13.5, top + 7.0, s * 11])
    b.box(0.1, 1.0, 1.6, 'glass', [12.28, top + 7.3, s * 11])
    b.beam([14.2, top + 7.6, s * 11], [32, top + 9.4, s * 11], 0.7, 0.9, 'yellow')
    b.rod([13.5, top + 9.6, s * 11], [30.5, top + 9.9, s * 11], 0.05, 'steel', 5)
    b.box(0.3, 1.5, 0.3, 'shipwhite', [13.5, top + 8.85, s * 11])
    b.box(0.5, 3.4, 0.5, 'shipwhite', [31, top + 1.7, s * 11])
  }
  // Cargo machinery room on the trunk, aft
  b.box(17, 4.4, 11, 'shipwhite', [70, top + 2.2, -7])
  b.box(17.8, 0.14, 11.8, 'shipwhite', [70, top + 4.47, -7])
  b.box(0.08, 2.1, 1.1, 'dark', [61.46, top + 1.15, -5])
  for (const x of [64, 68, 72, 76]) b.cyl(0.6, 0.7, 'shipwhite', [x, top + 4.9, -7], { seg: 14 })
  for (let x = 63; x <= 77; x += 3.5) b.box(1.6, 1.0, 0.08, 'dark', [x, top + 3.1, -1.48])
}

export function carrier(b: Builder, kit: PartKit) {
  // Hull, in lengths that follow the forecastle, the parallel body and the stern
  for (const [x0, x1] of [[-L, X_FORE], [X_FORE, 96], [96, L]]) {
    shell(b, x0, x1, [1, -1])
    deck(b, x0, x1, [1, -1])
  }
  // Transom
  const st = station(L)
  const ys = [st.yb, (st.yb + Y_PAINT) / 2, Y_PAINT, 5, Y_DECK]
  b.plate([ys.map((y) => [L, y, -st.at(y)] as V3), ys.map((y) => [L, y, st.at(y)] as V3)], 0.05, 'hull')
  // Break of the forecastle
  const fw = station(X_FORE).at(Y_FORE)
  b.plate([[[X_FORE, Y_DECK, -fw], [X_FORE, Y_DECK, fw]], [[X_FORE, Y_FORE, -fw], [X_FORE, Y_FORE, fw]]], 0.08, 'shipwhite')
  // Bulbous bow, rudder and propeller boss: under water, but there when the sea is drawn flat
  b.sphere(1, 'antifoul', [-133.5, -10.2, 0], [9, 4.2, 4.6], 18)
  b.box(0.7, 9.5, 7.5, 'antifoul', [138.2, -8.6, 0], Math.PI / 2)
  b.cyl(1.3, 4, 'antifoul', [132, -9.6, 0], { axis: 'x', seg: 14, rTop: 0.5 })

  trunk(b, TRUNK.x0, TRUNK.x1, [1, -1])
  // Ends of the trunk: raked forward, plumb aft
  const t = TRUNK
  for (const [x, dx] of [[t.x0, -3.2], [t.x1, 0]] as const) {
    const outline: [number, number][] = [[-t.side, Y_DECK], [-t.side, t.shoulder], [-t.half, t.top], [t.half, t.top], [t.side, t.shoulder], [t.side, Y_DECK]]
    b.plate([outline.map(([z, y]) => [x + (y === Y_DECK ? dx : y === t.shoulder ? dx * 0.66 : 0), y, z] as V3), outline.map(([z]) => [x + dx, Y_DECK, z * 0.999] as V3)], 0.05, 'shipwhite')
  }
  cargoDeck(b)
  superstructure(b)

  // Rails along the weather deck, set just inside the deck edge
  for (const s of [-1, 1]) {
    const pts: V3[] = []
    for (const x of stations(X_FORE, L)) pts.push([x, Y_DECK, s * (station(x).at(Y_DECK) - 0.25)])
    b.handrail(pts, 'shipwhite')
    b.handrail([[L - 0.3, Y_DECK, -s * 0.2], [L - 0.3, Y_DECK, s * (station(L).at(Y_DECK) - 0.25)]], 'shipwhite')
  }
  // Forecastle: windlasses, mooring winches, bollards and the foremast
  for (const z of [-4.2, 4.2]) {
    b.box(3.2, 0.3, 2.6, 'dark', [-128, Y_FORE + 0.15, z])
    b.cyl(0.9, 1.1, 'dark', [-128, Y_FORE + 1.2, z], { axis: 'z', seg: 16 })
    b.box(1.4, 1.2, 1.2, 'blue', [-126.2, Y_FORE + 0.9, z])
    b.rod([-129, Y_FORE + 1.2, z], [-134.5, Y_FORE + 0.3, z * 0.75], 0.14, 'dark', 6)
    b.cyl(0.5, 0.5, 'dark', [-134.8, Y_FORE + 0.25, z * 0.75], { seg: 10 })
  }
  winch(b, [-121, Y_FORE, -7.2], 0.25)
  winch(b, [-121, Y_FORE, 7.2], -0.25)
  for (const [x, z] of [[-131, -7.4], [-131, 7.4], [-124.5, -11.6], [-124.5, 11.6]] as const) bollards(b, x, Y_FORE, z)
  b.cyl(0.36, 11.5, 'shipwhite', [-136.5, Y_FORE + 5.75, 0], { seg: 12, rTop: 0.2 })
  b.box(0.24, 0.24, 3.2, 'shipwhite', [-136.5, Y_FORE + 8.8, 0])
  b.box(0.3, 0.2, 0.3, 'lamp', [-136.5, Y_FORE + 11.6, 0])
  for (const s of [-1, 1]) b.rod([-136.5, Y_FORE + 8.6, 0], [-132.5, Y_FORE + 1.2, s * 5.6], 0.03, 'steel', 4)
  // Anchors in their hawse pipes
  for (const s of [-1, 1]) {
    const hx = -131
    const w = station(hx).at(6)
    b.cyl(0.9, 0.5, 'dark', [hx, 6, s * (w + 0.05)], { axis: 'z', seg: 14 })
    b.box(1.6, 2.6, 0.4, 'dark', [hx, 4.7, s * (w + 0.3)])
  }
  // Weather deck along the trunk: winches fore and aft of the manifold, bollards, lights on posts
  for (const s of [-1, 1]) {
    for (const x of [-108, -62, 46, 88]) winch(b, [x, Y_DECK, s * 19.6], Math.PI / 2 + (s > 0 ? 0 : Math.PI))
    for (const x of [-100, -70, -30, 30, 60, 86]) bollards(b, x, Y_DECK, s * 20.6)
    for (let x = -96; x <= 84; x += 30) b.lamp([x, Y_DECK, s * 18.2], 4.2)
  }
  // Poop deck
  for (const z of [-9, 9]) winch(b, [128, Y_DECK, z], z > 0 ? -0.3 : 0.3)
  for (const [x, z] of [[136, -12.5], [136, 12.5], [139.5, -6], [139.5, 6]] as const) bollards(b, x, Y_DECK, z)
  b.cyl(0.08, 4.4, 'shipwhite', [141.2, Y_DECK + 2.2, 0], { seg: 6 })

  // Mooring lines: drawn only while she is made fast. Head, breast, spring and stern lines, to the hooks on the dolphins.
  const hook = (x: number, z: number): V3 => [x, SITE.deckY + 1.5, z]
  const lines: [V3, V3][] = [
    [[-129.5, Y_FORE + 1.3, -7.6], hook(-125.6, -45.2)],
    [[-124.5, Y_FORE + 1.3, -11.4], hook(-124.4, -45.2)],
    [[-104, Y_DECK + 0.9, -20.4], hook(-80.6, -45.2)],
    [[-100, Y_DECK + 0.9, -20.6], hook(-79.4, -45.2)],
    [[-70, Y_DECK + 0.9, -21.2], hook(-46.2, -27)],
    [[-62, Y_DECK + 0.9, -21.2], hook(-45, -27)],
    [[60, Y_DECK + 0.9, -21.2], hook(45, -27)],
    [[66, Y_DECK + 0.9, -21.2], hook(46.2, -27)],
    [[86, Y_DECK + 0.9, -20.9], hook(79.4, -45.2)],
    [[90, Y_DECK + 0.9, -20.8], hook(80.6, -45.2)],
    [[136, Y_DECK + 0.9, -12.3], hook(124.4, -45.2)],
    [[139.5, Y_DECK + 0.9, -6.2], hook(125.6, -45.2)],
  ]
  let fast = sim.ship.phase === 'loading'
  kit.add(
    {
      key: 'lines',
      tick: () => {
        const s = sim.ship
        const now = s.phase === 'loading' || (s.phase === 'mooring' && s.progress > 0.5) || (s.phase === 'departing' && s.progress < 0.05)
        if (now !== fast) rope.visible = fast = now
      },
    },
    (pb) => {
      for (const [a, e] of lines) {
        let prev = a
        for (let i = 1; i <= 7; i++) {
          const u = i / 7
          const sag = 4 * u * (1 - u) * 0.9
          const p: V3 = [a[0] + (e[0] - a[0]) * u, a[1] + (e[1] - a[1]) * u - sag, a[2] + (e[2] - a[2]) * u]
          pb.rod(prev, p, 0.07, 'shipwhite', 5)
          prev = p
        }
      }
    },
  )
  const rope = kit.parts[kit.parts.length - 1].group
  rope.visible = fast
}

/** The carrier under way, for the sea to draw her wake: where her stem is, and how hard she is going (0 to 1). */
export const shipWake = { x: 0, z: 0, k: 0 }

/** Where the carrier is: her offset along the berth line, how far she has settled, and whether she is in sight at all. */
export function shipPose(): { x: number; y: number; visible: boolean } {
  const s = sim.ship
  const p = s.progress
  const y = -1.5 * s.cargo
  // She leaves to the west and is lost in the haze before she is taken out of the picture; the next one comes in from the east.
  if (s.phase === 'away') return p < 0.4 ? { x: -1800 - 1800 * (p / 0.4), y, visible: true } : { x: 4400, y, visible: false }
  if (s.phase === 'arriving') return { x: 2400 * Math.pow(1 - p, 2.6), y, visible: true }
  if (s.phase === 'departing') return { x: -1800 * Math.pow(p, 2.4), y, visible: true }
  return { x: 0, y, visible: true }
}
