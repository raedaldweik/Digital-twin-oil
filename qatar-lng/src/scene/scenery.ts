import * as THREE from 'three'
import { Builder, pipePieces, type V3 } from './builder'
import { STREAMS } from '../sim/streams'
import { SITE } from '../sim/site'
import { dressTerminal } from './coast'
import { dressSite } from './dressing'

/**
 * Everything on site that is not a monitored asset: pads, roads, the central
 * pipe rack with its utility lines, pipe supports, buildings, fencing and
 * lighting. Built once and merged per material.
 */

export const RACK = { x0: -76, x1: 252, half: 3.2, l1: 6.5, l2: 9.3, bay: 8 }
export const BEND = (r: number) => Math.max(0.75, r * 2.2)

const ROADS: { x0: number; x1: number; z0: number; z1: number }[] = [
  { x0: -340, x1: 90, z0: -51.5, z1: -44.5 },
  { x0: -85.5, x1: -78.5, z0: -48, z1: 86 },
  { x0: -135.5, x1: 70, z0: 82.5, z1: 89.5 },
  { x0: -135.5, x1: -128.5, z0: -48, z1: 86 },
  // The terminal: the south road carried on east, a road down the east side, the coast road, and two roads through the tank farm
  { x0: 116, x1: 276, z0: 82.5, z1: 89.5 },
  { x0: 269, x1: 276, z0: -60, z1: 215 },
  { x0: -135.5, x1: 276, z0: 208, z1: 215 },
  { x0: -135.5, x1: -128.5, z0: 86, z1: 215 },
  { x0: -27.5, x1: -20.5, z0: 89.5, z1: 208 },
  { x0: 64.5, x1: 71.5, z0: 89.5, z1: 208 },
]

/** High-mast lighting towers, 26 m tall. */
export const MASTS: [number, number][] = [
  [-134, -86],
  [-10, -86],
  [124, -30],
  [-134, 92],
  [-8, 92],
  [124, 90],
  [-50, 34],
  [60, -44],
  [146, -64],
  [258, -64],
  [146, 72],
  [258, 72],
  [-116, 118],
  [160, 200],
  [262, 196],
  [-24, 202],
  [68, 202],
]

const inRoad = (x: number, z: number) => ROADS.some((r) => x > r.x0 - 0.6 && x < r.x1 + 0.6 && z > r.z0 - 0.6 && z < r.z1 + 0.6)
/** Ground that a pipe support must not land on: the sea, and the footprints of units that lines pass over. */
const CLEAR: [number, number, number, number][] = [
  [182, 202.5, 11.5, 26.5],
  [169.5, 186.5, -23, -17],
  [169.5, 186.5, -41, -35],
  [208.4, 219.6, 24.4, 35.6],
  [196.5, 247.5, -40.5, -19.5],
]
const keepClear = (x: number, z: number) =>
  z > SITE.shoreZ - 5 || CLEAR.some(([x0, x1, z0, z1]) => x > x0 && x < x1 && z > z0 && z < z1) || SITE.tankX.some((tx) => Math.hypot(x - tx, z - SITE.tankZ) < SITE.tankR + 3)
const onRack = (x: number, z: number) => x > RACK.x0 - 1 && x < RACK.x1 + 1 && Math.abs(z) < RACK.half + 0.3

function pads(b: Builder) {
  const pad = (x0: number, x1: number, z0: number, z1: number) => b.box(x1 - x0, 0.12, z1 - z0, 'concrete', [(x0 + x1) / 2, 0.0, (z0 + z1) / 2])
  pad(-126, -82, 16, 37)
  pad(-76, -56, 14.5, 25.5)
  pad(-47.5, -24.5, -39, -8)
  pad(-19.5, 3.5, -22, -12)
  pad(6, 58, 11, 30)
  pad(8, 72, -27, -11)
  pad(68, 90, 12, 25)
  pad(91.5, 121, 12.5, 23.5)
  pad(288, 312, -122, -102)
  pad(RACK.x0 - 2, RACK.x1 + 2, -4.4, 4.4)
  // Roads with a centre line
  for (const r of ROADS) {
    b.box(r.x1 - r.x0, 0.1, r.z1 - r.z0, 'road', [(r.x0 + r.x1) / 2, 0.0, (r.z0 + r.z1) / 2])
    const alongX = r.x1 - r.x0 > r.z1 - r.z0
    const len = alongX ? r.x1 - r.x0 : r.z1 - r.z0
    for (let d = 4; d < len - 4; d += 9) {
      if (alongX) b.box(3.5, 0.02, 0.16, 'marking', [r.x0 + d, 0.06, (r.z0 + r.z1) / 2])
      else b.box(0.16, 0.02, 3.5, 'marking', [(r.x0 + r.x1) / 2, 0.06, r.z0 + d])
    }
  }
  // Parking bay beside the control building
  b.box(30, 0.1, 5.5, 'road', [-108, 0.0, -41.2])
  for (let i = 0; i <= 9; i++) b.box(0.12, 0.02, 4.6, 'marking', [-121 + i * 2.9, 0.06, -41.2])
}

function pipeRack(b: Builder) {
  const { x0, x1, half, l1, l2, bay } = RACK
  for (let x = x0; x <= x1 + 0.01; x += bay) {
    for (const z of [-half, half]) {
      b.box(0.9, 0.5, 0.9, 'concrete', [x, 0.25, z])
      b.box(0.36, 10.6, 0.36, 'steel', [x, 5.7, z])
    }
    b.box(0.3, 0.4, half * 2 + 0.6, 'steel', [x, l1 - 0.2, 0])
    b.box(0.3, 0.4, half * 2 + 0.6, 'steel', [x, l2 - 0.2, 0])
  }
  const len = x1 - x0
  const mid = (x0 + x1) / 2
  for (const z of [-half, half]) {
    b.box(len, 0.28, 0.22, 'steel', [mid, 5.2, z])
    b.box(len, 0.28, 0.22, 'steel', [mid, 10.86, z])
    // Braced bays
    for (let x = x0; x < x1 - 0.01; x += bay * 4) {
      b.rod([x, 0.6, z], [x + bay, 5.1, z], 0.07, 'steel')
      b.rod([x + bay, 0.6, z], [x, 5.1, z], 0.07, 'steel')
    }
    // Cable trays along the top
    b.box(len, 0.1, 0.6, 'sDark', [mid, 11.1, z * 0.82])
    // Fittings under the lower beam, every other bay
    for (let x = x0 + bay; x < x1; x += bay * 2) {
      b.box(0.5, 0.08, 0.2, 'sDark', [x, 5.02, z * 1.08])
      b.box(0.44, 0.05, 0.16, 'lamp', [x, 4.96, z * 1.08])
    }
  }
  // Utility lines that share the rack with the process streams
  const util = (y: number, z: number, r: number, mat: 'sWhite' | 'sSilver' | 'sGreen' | 'sRed', from = x0 - 1.5, to = x1 + 1.5) =>
    b.cyl(r, to - from, mat, [(from + to) / 2, y + r, z], { axis: 'x', seg: 10 })
  util(l1, -1.3, 0.3, 'sSilver')
  util(l1, -0.35, 0.2, 'sWhite')
  util(l1, 0.5, 0.34, 'sWhite')
  util(l1, 1.45, 0.16, 'sGreen')
  util(l2, -0.3, 0.38, 'sWhite')
  util(l2, 0.7, 0.2, 'sWhite')
  util(l2, 2.35, 0.22, 'sRed')
}

/** Posts under elevated stream runs and sleepers under ground-level ones. */
function streamSupports(b: Builder) {
  for (const s of STREAMS) {
    for (const piece of pipePieces(s.points, BEND(s.radius))) {
      if (piece.kind !== 'line') continue
      const { a, b: e } = piece
      if (Math.abs(a.y - e.y) > 0.01) continue
      const len = a.distanceTo(e)
      if (len < 3.5) continue
      const elevated = a.y >= 2.3
      // Lines high on a unit are carried by its own steel, and those over the water by the trestle.
      if (a.y > 14) continue
      const step = elevated ? 7 : 6
      const n = Math.max(1, Math.round(len / step))
      const alongX = Math.abs(e.x - a.x) > Math.abs(e.z - a.z)
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n
        const x = a.x + (e.x - a.x) * t
        const z = a.z + (e.z - a.z) * t
        if (onRack(x, z) || inRoad(x, z) || keepClear(x, z)) continue
        if (elevated) {
          const top = a.y - s.radius
          b.box(0.7, 0.3, 0.7, 'concrete', [x, 0.15, z])
          b.box(0.22, top, 0.22, 'steel', [x, top / 2, z])
          b.box(alongX ? 0.3 : 1.0, 0.12, alongX ? 1.0 : 0.3, 'steel', [x, top - 0.06, z])
        } else {
          const top = a.y - s.radius
          b.box(alongX ? 0.5 : s.radius * 3.2, top, alongX ? s.radius * 3.2 : 0.5, 'concrete', [x, top / 2, z])
        }
      }
    }
  }
}

function gantry(b: Builder) {
  // Maintenance gantry over the two inlet compressor trains
  const xs = [-46, -36, -26]
  const zs = [-37.6, -9.4]
  for (const x of xs)
    for (const z of zs) {
      b.box(1.0, 0.4, 1.0, 'concrete', [x, 0.2, z])
      b.box(0.42, 11.6, 0.42, 'steel', [x, 6.0, z])
    }
  for (const z of zs) {
    b.box(20.6, 0.6, 0.36, 'yellow', [-36, 10.6, z])
    b.box(20.4, 0.3, 0.3, 'steel', [-36, 11.75, z])
  }
  for (const x of xs) b.box(0.32, 0.4, 28.4, 'steel', [x, 11.75, -23.5])
  for (const z of zs) {
    b.rod([-46, 0.6, z], [-36, 10.2, z], 0.07, 'steel')
    b.rod([-36, 0.6, z], [-46, 10.2, z], 0.07, 'steel')
  }
  // Bridge crane parked at the west end
  b.box(0.9, 0.9, 28.6, 'yellow', [-43.2, 11.0, -23.5])
  b.box(1.4, 0.7, 1.6, 'sDark', [-43.2, 10.3, -20])
  b.rod([-43.2, 10.0, -20], [-43.2, 8.2, -20], 0.04, 'sDark', 5)
  b.box(0.3, 0.4, 0.3, 'yellow', [-43.2, 8.1, -20])
}

export function building(b: Builder, x: number, z: number, w: number, h: number, d: number, windows = true) {
  b.box(w, h, d, 'bldg', [x, h / 2, z])
  // Wall lights at the corners
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(0.3, 0.14, 0.12, 'lamp', [x + sx * (w / 2 - 0.6), h - 0.5, z + sz * (d / 2 + 0.06)])
  b.box(w + 0.5, 0.3, d + 0.5, 'roof', [x, h + 0.15, z])
  b.box(w + 0.2, 0.3, d + 0.2, 'sDark', [x, 0.15, z])
  // Parapet flashing, rainwater pipes at the corners, a personnel door in the end wall
  for (const s of [-1, 1]) {
    b.box(w + 0.7, 0.12, 0.22, 'sDark', [x, h + 0.32, z + s * (d / 2 + 0.24)])
    b.box(0.22, 0.12, d + 0.7, 'sDark', [x + s * (w / 2 + 0.24), h + 0.32, z])
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.cyl(0.06, h - 0.3, 'sSilver', [x + sx * (w / 2 - 0.25), h / 2 + 0.15, z + sz * (d / 2 + 0.08)], { seg: 8 })
  b.box(0.1, 2.15, 1.05, 'sDark', [x + w / 2 + 0.02, 1.38, z + d / 4])
  b.box(0.5, 0.06, 1.5, 'roof', [x + w / 2 + 0.25, 2.6, z + d / 4])
  b.box(0.9, 0.1, 1.5, 'concrete', [x + w / 2 + 0.45, 0.25, z + d / 4])
  if (!windows) return
  const n = Math.floor(w / 3.4)
  for (let i = 0; i < n; i++) {
    const wx = x - w / 2 + (w / n) * (i + 0.5)
    for (const s of [-1, 1]) {
      b.box(2.2, 1.5, 0.08, 'window', [wx, h * 0.58, z + s * (d / 2 + 0.01)])
      // Frame, sill and a mullion
      b.box(2.4, 0.08, 0.14, 'sDark', [wx, h * 0.58 + 0.79, z + s * (d / 2 + 0.03)])
      b.box(2.5, 0.07, 0.2, 'sWhite', [wx, h * 0.58 - 0.79, z + s * (d / 2 + 0.05)])
      for (const e of [-1.14, 0, 1.14]) b.box(0.07, 1.5, 0.12, 'sDark', [wx + e, h * 0.58, z + s * (d / 2 + 0.03)])
    }
  }
}

function buildings(b: Builder) {
  // Control building
  building(b, -108, -30, 26, 5.2, 14)
  b.box(4.2, 0.25, 2.4, 'roof', [-108, 3.2, -38.2])
  for (const x of [-109.9, -106.1]) b.box(0.16, 3.1, 0.16, 'sDark', [x, 1.55, -39.2])
  b.box(1.9, 2.3, 0.1, 'window', [-108, 1.15, -37.06])
  for (const x of [-116, -110, -104]) {
    b.box(2.6, 1.3, 2.2, 'sSilver', [x, 6.15, -29])
    b.cyl(0.8, 0.1, 'sDark', [x, 6.85, -29], { seg: 16 })
  }
  b.rod([-98, 5.5, -26], [-98, 13.5, -26], 0.09, 'sSilver', 6)
  b.sphere(0.7, 'sWhite', [-98.5, 11.4, -26], [0.35, 1, 1], 12)
  b.sphere(0.5, 'sWhite', [-97.6, 9.6, -26], [0.35, 1, 1], 12)
  // Substation
  building(b, -70.5, -39, 9, 4.4, 5, false)
  for (const x of [-64.5, -61.2]) {
    b.box(2.4, 0.3, 3.2, 'concrete', [x, 0.15, -37])
    b.box(1.8, 2.2, 1.4, 'sDark', [x, 1.4, -37])
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) b.box(0.08, 1.7, 0.5, 'sSilver', [x - 0.7 + i * 0.35, 1.3, -37 + s * 0.95])
    for (let i = 0; i < 3; i++) b.cyl(0.07, 0.8, 'sWhite', [x - 0.5 + i * 0.5, 2.9, -37], { seg: 6 })
  }
  // Workshop and warehouse
  b.box(24, 6, 14, 'bldg', [-104, 3, -68])
  for (const s of [-1, 1]) {
    const g = new THREE.BoxGeometry(24.8, 0.18, 7.5)
    g.rotateX(s * 0.2)
    g.translate(-104, 6.7, -68 + s * 3.55)
    b.add(g, 'roof')
  }
  for (const x of [-111, -104, -97]) {
    b.box(4.4, 4.2, 0.1, 'sDark', [x, 2.1, -60.96])
    b.box(0.5, 0.14, 0.14, 'lamp', [x, 4.75, -60.9])
  }
  // Firewater tank and pump house
  b.cyl(6.4, 0.3, 'concrete', [-118, 0.15, 62], { seg: 32 })
  b.cyl(6, 9, 'sWhite', [-118, 4.8, 62], { seg: 40 })
  b.cyl(6.03, 0.9, 'sRed', [-118, 8.4, 62], { seg: 40 })
  b.lathe([[0.001, 9.9], [6, 9.3]], 'sWhite', [-118, 0, 62], { seg: 40 })
  building(b, -118, 74.5, 9, 3.6, 5, false)
  b.pipe([[-112, 1.0, 62], [-110, 1.0, 62], [-110, 1.0, 74.5], [-113.5, 1.0, 74.5]], 0.25, 'sRed')
  // Gatehouse and barrier
  building(b, -138.5, -41.5, 4, 3, 3.4)
  b.box(0.3, 1.1, 0.3, 'sDark', [-140.5, 0.55, -44.2])
  b.box(0.12, 0.12, 7, 'sRed', [-140.5, 1.1, -47.8])
}

function fenceAndLights(b: Builder) {
  const { x0, x1, z0, z1 } = SITE.fence
  const run = (a: V3, e: V3) => {
    const len = Math.hypot(e[0] - a[0], e[2] - a[2])
    const n = Math.round(len / 6)
    for (let i = 0; i <= n; i++) {
      const t = i / n
      b.box(0.1, 2.6, 0.1, 'sSilver', [a[0] + (e[0] - a[0]) * t, 1.3, a[2] + (e[2] - a[2]) * t])
    }
    for (const y of [0.5, 1.3, 2.1, 2.55]) b.rod([a[0], y, a[2]], [e[0], y, e[2]], 0.025, 'sSilver', 4)
  }
  run([x0, 0, z0], [255, 0, z0])
  run([261, 0, z0], [x1, 0, z0])
  run([x1, 0, z0], [x1, 0, z1])
  // The shore side opens for the lines and the walkway onto the trestle
  run([x1, 0, z1], [209.5, 0, z1])
  run([199.5, 0, z1], [x0, 0, z1])
  run([x0, 0, z1], [x0, 0, 28])
  run([x0, 0, 24], [x0, 0, -43.5])
  run([x0, 0, -52.5], [x0, 0, z0])
  // High-mast lighting
  for (const [x, z] of MASTS) {
    b.box(1.4, 0.4, 1.4, 'concrete', [x, 0.2, z])
    b.cyl(0.3, 26, 'sSilver', [x, 13.2, z], { seg: 10, rTop: 0.14 })
    b.cyl(1.3, 0.25, 'sDark', [x, 26.3, z], { seg: 12 })
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2
      b.box(0.6, 0.3, 0.34, 'lamp', [x + Math.cos(a) * 1.3, 26.0, z + Math.sin(a) * 1.3], -a + Math.PI / 2)
    }
  }
  // Wind sock near the flare
  b.rod([268, 0, -100], [268, 9, -100], 0.07, 'sSilver', 6)
  const sock = new THREE.CylinderGeometry(0.4, 0.16, 2.4, 10, 1, true)
  sock.rotateZ(Math.PI / 2 - 0.25)
  sock.translate(269.2, 8.5, -100)
  b.add(sock, 'sRed')
}

function vehicles(b: Builder) {
  const pickup = (x: number, z: number, rot: number) =>
    b.at([x, 0, z], rot, () => {
      b.box(5.0, 0.75, 1.9, 'sWhite', [0, 0.85, 0])
      b.box(2.1, 0.75, 1.8, 'sWhite', [0.5, 1.55, 0])
      b.box(2.0, 0.5, 1.82, 'glass', [0.5, 1.55, 0])
      for (const wx of [-1.6, 1.6]) for (const wz of [-0.95, 0.95]) b.cyl(0.4, 0.3, 'rubber', [wx, 0.4, wz], { axis: 'z', seg: 12 })
    })
  pickup(-119.5, -41.2, Math.PI / 2)
  pickup(-113.7, -41.2, Math.PI / 2)
  pickup(-102.1, -41.2, -Math.PI / 2)
  pickup(-60, -49.6, 0)
}

/** The small things a working site collects: road lighting, firefighting gear, bollards, cable trays, a laydown yard. */
function siteDetail(b: Builder) {
  // Road lighting columns, arm reaching over the carriageway
  const column = (x: number, z: number, dx: number, dz: number) => {
    b.cyl(0.22, 0.25, 'concrete', [x, 0.12, z], { seg: 8 })
    b.cyl(0.1, 8.6, 'sSilver', [x, 4.5, z], { seg: 8, rTop: 0.06 })
    b.rod([x, 8.7, z], [x + dx * 1.8, 9.05, z + dz * 1.8], 0.045, 'sSilver', 6)
    b.box(dx ? 0.8 : 0.3, 0.12, dz ? 0.8 : 0.3, 'lamp', [x + dx * 2.1, 9.02, z + dz * 2.1])
  }
  for (let x = -128; x <= 84; x += 30) column(x + 9, -53.2, 0, 1)
  for (let x = -120; x <= 60; x += 30) column(x, 91.2, 0, -1)
  for (let z = -30; z <= 70; z += 25) column(-87.2, z, 1, 0)
  // Firewater monitors, each fed from below
  const monitors: [number, number, number][] = [
    [-36, -41.8, 1.2], [8, -41.8, 1.9], [44, -41.8, 1.4], [78, -41.8, 2.0], [-22, 8.5, -1.2], [62, 35, -2.0],
    [-60, 40, -0.8], [-18, 44, -1.6], [72, 4, 0.4], [100, 37.5, -1.6], [-76.5, 8, 0.2], [20, 80.4, -1.4], [-40, 80.4, -1.7],
  ]
  for (const [x, z, a] of monitors) {
    if (inRoad(x, z)) continue
    b.box(0.6, 0.12, 0.6, 'concrete', [x, 0.06, z])
    b.cyl(0.085, 1.0, 'sRed', [x, 0.6, z], { seg: 10 })
    b.cyl(0.14, 0.05, 'sRed', [x, 0.3, z], { seg: 10 })
    b.sphere(0.13, 'sRed', [x, 1.14, z], [1, 1, 1], 10)
    b.rod([x, 1.14, z], [x + Math.cos(a) * 0.75, 1.5, z + Math.sin(a) * 0.75], 0.055, 'sRed', 8)
    b.torus(0.12, 0.018, 'sDark', [x - Math.sin(a) * 0.2, 0.85, z + Math.cos(a) * 0.2], { axis: 'y', seg: 10, tubeSeg: 4 })
  }
  // Bollards where traffic passes close to equipment
  const bollard = (x: number, z: number) => {
    b.cyl(0.09, 1.0, 'yellow', [x, 0.5, z], { seg: 8 })
    b.cyl(0.092, 0.12, 'sDark', [x, 0.78, z], { seg: 8 })
  }
  for (let x = -47; x <= -25; x += 3.6) bollard(x, -41)
  for (let z = 12; z <= 40; z += 4) bollard(-77.4, z)
  for (let x = 10; x <= 70; x += 6) bollard(x, -29.5)
  // Cable trays down both sides of the pipe rack, on brackets off the columns
  const len = RACK.x1 - RACK.x0
  const cx = (RACK.x0 + RACK.x1) / 2
  for (const s of [-1, 1]) {
    b.box(len, 0.1, 0.6, 'sSilver', [cx, RACK.l1 - 0.9, s * (RACK.half + 0.62)])
    for (let x = RACK.x0; x <= RACK.x1 + 0.1; x += RACK.bay) b.box(0.07, 0.07, 0.8, 'steel', [x, RACK.l1 - 1.0, s * (RACK.half + 0.55)])
  }
  // Laydown yard beside the workshop: containers, pipe on sleepers, a row of drums
  const container = (x: number, z: number, rot: number, mat: 'sRed' | 'sGreen' | 'sDark' | 'sWhite') =>
    b.at([x, 0, z], rot, () => {
      b.box(6.06, 2.59, 2.44, mat, [0, 1.42, 0])
      for (let i = 0; i < 22; i++) for (const sz of [-1, 1]) b.box(0.1, 2.3, 0.05, mat, [-2.9 + i * 0.276, 1.42, sz * 1.235])
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(0.16, 2.62, 0.16, 'sDark', [sx * 2.96, 1.42, sz * 1.15])
      for (const sz of [-0.55, -0.2, 0.2, 0.55]) b.rod([3.05, 0.25, sz], [3.05, 2.6, sz], 0.022, 'sSilver', 5)
      for (const sx of [-2.4, 2.4]) b.box(0.3, 0.12, 2.3, 'sDark', [sx, 0.06, 0])
    })
  container(-74, -62, 0, 'sGreen')
  container(-74, -65.1, 0, 'sRed')
  container(-62, -72, Math.PI / 2, 'sDark')
  container(-64.5, -62, 0.06, 'sWhite')
  for (let i = 0; i < 3; i++) b.box(0.25, 0.25, 4.2, 'sDark', [-78 + i * 4.5, 0.125, -81])
  for (let row = 0; row < 3; row++) for (let i = 0; i < 6 - row; i++) b.cyl(0.3, 11.6, 'steel', [-73.5, 0.55 + row * 0.53, -82.6 + (i + row * 0.5) * 0.62], { axis: 'x', seg: 14 })
  for (let i = 0; i < 7; i++) {
    b.cyl(0.29, 0.88, i % 3 === 0 ? 'sRed' : 'sGreen', [-88 + i * 0.7, 0.44, -59.2], { seg: 12 })
  }
}

export function buildScenery(): THREE.Group {
  const b = new Builder()
  pads(b)
  pipeRack(b)
  streamSupports(b)
  buildings(b)
  fenceAndLights(b)
  vehicles(b)
  siteDetail(b)
  dressSite(b, RACK)
  dressTerminal(b)
  const group = b.build()
  group.name = 'scenery'
  return group
}

/** The maintenance shelter over the inlet compressors, built apart so that it can fade out of the way. */
export function buildGantry(): THREE.Group {
  const b = new Builder()
  gantry(b)
  const group = b.build()
  group.name = 'gantry'
  return group
}

/** Displaced sand: flat across the site, rolling into dunes toward the horizon. */
export function buildGroundGeometry(): THREE.BufferGeometry {
  // Cells stay 32.5 m, which the beach profile below is fitted to.
  const size = 7800
  const seg = 240
  const geo = new THREE.PlaneGeometry(size, size, seg, seg)
  geo.rotateX(-Math.PI / 2)
  const pos = geo.attributes.position
  const hash = (x: number, y: number) => {
    const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
    return s - Math.floor(s)
  }
  const noise = (x: number, y: number) => {
    const xi = Math.floor(x)
    const yi = Math.floor(y)
    const xf = x - xi
    const yf = y - yi
    const u = xf * xf * (3 - 2 * xf)
    const w = yf * yf * (3 - 2 * yf)
    return (hash(xi, yi) * (1 - u) + hash(xi + 1, yi) * u) * (1 - w) + (hash(xi, yi + 1) * (1 - u) + hash(xi + 1, yi + 1) * u) * w
  }
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const z = pos.getZ(i)
    // Seaward of the shore line the ground is sea bed: a short beach, then deep water.
    if (z > SITE.shoreZ - 1) {
      const d = z - (SITE.shoreZ - 1)
      pos.setY(i, d < 40 ? -0.02 - 8.5 * (d / 33) : -19)
      continue
    }
    // Distance outside the site, which lies against the shore
    const dx = Math.max(0, Math.abs(x - 76) - 260)
    const dz = Math.max(0, -150 - z)
    const d = Math.hypot(dx, dz)
    const k = Math.min(1, d / 520)
    const ramp = k * k * (3 - 2 * k)
    // The dunes die away toward the beach
    const shore = Math.min(1, (SITE.shoreZ - z) / 260)
    const ridged = 1 - Math.abs(2 * noise(x / 310 + 4.2, z / 190) - 1)
    const h = ramp * shore * (ridged * ridged * 34 + noise(x / 90, z / 70) * 7 - 6)
    pos.setY(i, Math.max(-2, h) - (ramp > 0 ? 0.02 : 0))
  }
  geo.computeVertexNormals()
  return geo
}
