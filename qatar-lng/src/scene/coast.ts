import * as THREE from 'three'
import { SITE } from '../sim/site'
import { Builder, type V3 } from './builder'
import { building } from './scenery'

/**
 * What the terminal adds to the gas plant, apart from its monitored units:
 * the shore protection, the pipe trestle out to the loading platform, the
 * berthing and mooring dolphins with their walkways, and the smaller plant
 * that stands round the liquefaction train and the tank farm.
 */

const DECK = SITE.deckY
const SEABED = -18

const hash = (x: number, y: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return s - Math.floor(s)
}

/** Rock armour along the front of the site, with a concrete capping beam at its crest. */
function revetment(b: Builder) {
  const x0 = -176
  const x1 = 318
  const z0 = SITE.shoreZ - 2
  const z1 = SITE.shoreZ + 17
  const nx = Math.round((x1 - x0) / 1.7)
  const nz = 12
  const pos: number[] = []
  const at = (i: number, j: number): V3 => {
    const t = j / nz
    const x = x0 + ((x1 - x0) * i) / nx + (hash(i, j) - 0.5) * 0.9
    const z = z0 + (z1 - z0) * t + (hash(j, i + 7) - 0.5) * 0.8
    // The armour runs out into the sand at both ends
    const end = Math.min(1, (x - x0) / 14, (x1 - x) / 14)
    const y = 0.45 - 8.4 * Math.pow(t, 0.9) + (hash(i * 1.7, j * 2.3) - 0.5) * 1.1 * Math.min(1, t * 6) - (1 - Math.max(0, end)) * 2.5
    return [x, y, z]
  }
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nz; j++) {
      const a = at(i, j)
      const c = at(i + 1, j)
      const d = at(i, j + 1)
      const e = at(i + 1, j + 1)
      pos.push(...a, ...d, ...c, ...c, ...d, ...e)
    }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  b.add(g, 'rock')
  b.box(x1 - x0 - 30, 0.9, 1.4, 'concrete', [(x0 + x1) / 2, 0.35, SITE.shoreZ - 2.4])
}

/** A pile from the sea bed up to `top`, leaning by `lean` metres over its length. */
function pile(b: Builder, x: number, z: number, top: number, lean: [number, number] = [0, 0], r = 0.6) {
  b.rod([x + lean[0], SEABED, z + lean[1]], [x, top, z], r, 'sDark', 14)
  // Splash-zone coating
  b.cyl(r + 0.04, 3.4, 'yellow', [x + lean[0] * 0.12, SITE.seaY + 0.4, z + lean[1] * 0.12], { seg: 14 })
}

/** Steel pipe trestle from the shore to the loading platform: girders on piled bents, the lines on cross beams, a walkway down one side. */
function trestle(b: Builder) {
  const za = SITE.shoreZ - 2
  const zb = SITE.headZ - 12
  const len = zb - za
  const mid = (za + zb) / 2
  for (const x of [200.5, 207.5]) b.box(0.4, 1.0, len, 'steel', [x, 3.5, mid])
  for (let z = za + 2; z < zb - 1; z += 4.3) {
    b.box(7.4, 0.25, 0.25, 'steel', [204, 4.125, z])
    b.box(0.5, 0.4, 0.34, 'steel', [205, 4.45, z])
    b.box(0.34, 0.45, 0.34, 'steel', [202.4, 4.47, z])
  }
  // Wind bracing in the plane of the cross beams
  for (let z = za + 2; z < zb - 6; z += 8.6) {
    b.rod([200.6, 3.95, z], [207.4, 3.95, z + 4.3], 0.05, 'steel', 5)
    b.rod([207.4, 3.95, z + 4.3], [200.6, 3.95, z + 8.6], 0.05, 'steel', 5)
  }
  for (const z of [236, 257.5, 279, 300.5]) {
    b.box(8.4, 0.9, 1.3, 'concrete', [204, 2.55, z])
    for (const s of [-1, 1]) pile(b, 204 + s * 2.9, z, 2.1, [s * 1.6, 0])
    b.rod([201.3, 1.9, z], [206.9, -1.2, z], 0.12, 'sDark', 8)
    b.rod([206.7, 1.9, z], [201.1, -1.2, z], 0.12, 'sDark', 8)
  }
  // Lines that are not process streams: firewater, the recirculation line that keeps the loading line cold, a cable tray
  b.cyl(0.16, len + 6, 'sRed', [203.6, 4.41, mid - 3], { axis: 'z', seg: 10 })
  b.cyl(0.2, len + 6, 'sSilver', [201.2, 4.45, mid - 3], { axis: 'z', seg: 12 })
  b.box(0.5, 0.1, len, 'sSilver', [200.9, 5.0, mid])
  for (let z = za + 4; z < zb; z += 8.6) b.box(0.06, 0.8, 0.06, 'steel', [200.72, 4.6, z])
  // Walkway
  b.box(1.4, 0.08, len, 'grating', [206.9, 4.29, mid])
  b.handrail([[206.25, 4.33, za], [206.25, 4.33, zb]])
  b.handrail([[207.55, 4.33, za], [207.55, 4.33, zb]])
  for (let z = za + 5; z < zb; z += 10.2) b.lamp([207.5, 4.33, z], 2.8)
  // Abutment, and the stair from grade up to the walkway
  b.box(9.4, 4.4, 4.6, 'concrete', [204, 1.4, za - 1.6])
  b.at([206.9, 0, za - 9.6], -Math.PI / 2, () => b.flight(5.6, 4.33, 1.3))
  b.platform(1.4, 2.4, [206.9, 4.33, za - 2.9], { e: true, w: true })
  b.box(1.4, 0.3, 0.9, 'grating', [206.9, 4.15, zb + 0.45])
}

/** A dolphin: a concrete cap on raked piles, with quick-release hooks. A breasting dolphin also carries a fender for the ship to lie against. */
function dolphin(b: Builder, x: number, z: number, size: number, breasting: boolean) {
  const h = size / 2
  b.box(size, 2.2, size, 'concrete', [x, DECK - 1.1, z])
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) pile(b, x + sx * (h - 1.1), z + sz * (h - 1.1), DECK - 2.1, [sx * 2.2, sz * 2.2], 0.65)
  // Hooks, their capstan, and a light
  b.box(2.6, 0.4, 1.3, 'sDark', [x, DECK + 0.2, z + (breasting ? 1.2 : 0.8)])
  for (const e of [-0.7, 0.7]) {
    b.box(0.34, 0.6, 1.1, 'sRed', [x + e, DECK + 0.7, z + (breasting ? 1.6 : 1.2)])
    b.cyl(0.2, 0.34, 'sDark', [x + e, DECK + 0.7, z + (breasting ? 2.1 : 1.7)], { axis: 'x', seg: 10 })
  }
  b.cyl(0.32, 0.9, 'sDark', [x, DECK + 0.85, z - 0.5], { seg: 12 })
  b.cyl(0.42, 0.14, 'sDark', [x, DECK + 1.3, z - 0.5], { seg: 12 })
  b.handrail([[x - h + 0.2, DECK, z + h - 0.2], [x - h + 0.2, DECK, z - h + 0.2], [x + h - 0.2, DECK, z - h + 0.2], [x + h - 0.2, DECK, z + h - 0.2]])
  b.lamp([x - h + 0.6, DECK, z - h + 0.6], 4.4)
  b.lamp([x + h - 0.6, DECK, z - h + 0.6], 4.4)
  if (breasting) {
    for (const e of [-1.5, 1.5]) b.cyl(0.9, 1.5, 'rubber', [x + e, DECK - 1.0, z + h + 0.75], { axis: 'z', seg: 20, rTop: 1.25 })
    b.box(6.4, 6.2, 0.45, 'sDark', [x, DECK - 1.6, z + h + 1.7])
    b.box(6.2, 6.0, 0.08, 'sWhite', [x, DECK - 1.6, z + h + 1.96])
    for (const e of [-2.6, 2.6]) b.rod([x + e, DECK + 0.4, z + h - 0.3], [x + e, DECK + 1.0, z + h + 1.6], 0.05, 'sDark', 5)
  }
}

/** Walkway between two points on a pair of girders, with a prop to the sea bed under a long span. */
function catwalk(b: Builder, a: V3, e: V3) {
  const dx = e[0] - a[0]
  const dz = e[2] - a[2]
  const len = Math.hypot(dx, dz)
  b.at(a, -Math.atan2(dz, dx), () => {
    b.box(len, 0.06, 1.2, 'grating', [len / 2, -0.03, 0])
    for (const s of [-1, 1]) {
      b.box(len, 0.5, 0.16, 'steel', [len / 2, -0.33, s * 0.58])
      b.handrail([[0, 0, s * 0.62], [len, 0, s * 0.62]])
    }
    for (let x = 3; x < len - 2; x += 3.2) b.box(0.1, 0.1, 1.2, 'steel', [x, -0.4, 0])
    for (let x = 7; x < len - 5; x += 14) b.lamp([x, 0, 0.56], 2.8)
  })
  if (len > 30) {
    const mx = (a[0] + e[0]) / 2
    const mz = (a[2] + e[2]) / 2
    pile(b, mx, mz, a[1] - 0.6, [0, 0], 0.45)
    b.box(1.6, 0.4, 1.6, 'steel', [mx, a[1] - 0.75, mz])
  }
}

function berth(b: Builder) {
  const x = SITE.jettyX
  const zB = SITE.berthZ - 28.5
  const zM = SITE.berthZ - 45
  dolphin(b, x - 45, zB, 9, true)
  dolphin(b, x + 45, zB, 9, true)
  for (const d of [-125, -80, 80, 125]) dolphin(b, x + d, zM, 7, false)
  const y = DECK + 0.02
  for (const s of [-1, 1]) {
    catwalk(b, [x + s * 121.5, y, zM], [x + s * 83.5, y, zM])
    catwalk(b, [x + s * 77, y, zM + 2.5], [x + s * 49.5, y, zB - 2])
    catwalk(b, [x + s * 40.5, y, zB - 1], [x + s * 22, y, SITE.headZ + 4])
  }
}

/** A horizontal drum on saddles. */
function drum(b: Builder, pos: V3, r: number, len: number, axis: 'x' | 'z', mat: 'sWhite' | 'sSilver' = 'sSilver') {
  const [x, y, z] = pos
  b.vessel(r, len, mat, [x, y, z], { axis, seg: 28 })
  for (const s of [-1, 1]) {
    const o = s * len * 0.32
    b.box(axis === 'x' ? 0.5 : r * 1.7, y - r * 0.3, axis === 'x' ? r * 1.7 : 0.5, 'concrete', [x + (axis === 'x' ? o : 0), (y - r * 0.3) / 2, z + (axis === 'x' ? 0 : o)])
  }
}

/** Propane chillers: the feed gas runs through three kettles in series, each boiling propane at a lower pressure than the last. */
function chillers(b: Builder) {
  const zs = [13.5, 18, 22.5]
  const yc = 2.9
  for (const z of zs) {
    b.cyl(0.75, 1.8, 'sSilver', [184.3, yc, z], { axis: 'x', seg: 20 })
    b.cyl(0.75, 1.8, 'sSilver', [199.7, yc, z], { axis: 'x', seg: 20 })
    for (const x of [183.4, 185.2, 198.8, 200.6]) b.flange([x, yc, z], 'x', 0.75, 'steel')
    // Kettle: the shell swells above the tube bundle to give the vapour room to leave
    b.lathe([[0.75, 0], [1.3, 1.2], [1.3, 12.4], [0.75, 13.6]], 'sSilver', [185.2, yc + 0.45, z], { axis: 'x', seg: 28 })
    for (const x of [188, 196]) b.box(0.6, yc - 0.6, 2.2, 'concrete', [x, (yc - 0.6) / 2, z])
    // Vapour outlet to the collector, level bridle, relief valve
    b.pipe([[194, yc + 1.7, z], [194, 6.0, z]], 0.3, 'sSilver')
    b.cyl(0.07, 1.6, 'sSilver', [190, yc + 0.5, z + 1.42], { seg: 8 })
    b.cyl(0.12, 0.9, 'sSilver', [197, yc + 2.1, z], { seg: 8 })
    b.box(0.3, 0.34, 0.3, 'sRed', [197, yc + 2.7, z])
  }
  b.pipe([[194, 6.0, zs[2]], [194, 6.0, zs[0]]], 0.42, 'sSilver')
  b.sphere(0.42, 'sSilver', [194, 6.0, zs[2]], [1, 1, 0.5], 12)
  // Gas crossovers between the kettles, and the propane cascading down from one to the next
  b.pipe([[200.6, yc, zs[0]], [201.6, yc, zs[0]], [201.6, yc, zs[1]], [200.6, yc, zs[1]]], 0.45, 'sSilver', { bend: 0.9 })
  b.pipe([[183.4, yc, zs[1]], [182.6, yc, zs[1]], [182.6, yc, zs[2]], [183.4, yc, zs[2]]], 0.45, 'sSilver', { bend: 0.9 })
  for (let i = 0; i < 2; i++) b.pipe([[188.5, yc - 0.6, zs[i] + 1.1], [188.5, yc - 0.6, zs[i + 1] - 1.1]], 0.14, 'sSilver')
  // Access platform across the three, reached by a ladder
  b.platform(13, 1.2, [192, 5.1, 25.3], { s: true, e: true, w: true })
  for (const x of [186.2, 197.8]) b.box(0.16, 5.0, 0.16, 'steel', [x, 2.5, 25.8])
  b.ladder(199.2, 25.3, 0, 5.1, Math.PI / 2)
}

/** A vertical vessel on a skirt, with a platform at its head. */
function tower(b: Builder, x: number, z: number, r: number, height: number, mat: 'sWhite' | 'sSilver') {
  b.cyl(r + 0.5, 0.4, 'concrete', [x, 0.2, z], { seg: 8 })
  b.cyl(r, 2.4, 'sWhite', [x, 1.6, z], { seg: 24 })
  b.vessel(r, height - 3.2 - r, mat, [x, 2.8 + (height - 2.8) / 2, z], { seg: 28 })
  b.at([x, 0, z], 0, () => {
    b.ringPlatform(height - 2.2, r + 0.1, r + 1.4, 0.4, 4.6)
    b.ladder(r + 0.5, 0, 0, height - 2.2, Math.PI / 2)
  })
  b.cyl(0.14, 1.4, mat, [x, height + 0.4, z], { seg: 8 })
}

function liquefactionBlock(b: Builder) {
  const pad = (x0: number, x1: number, z0: number, z1: number) => b.box(x1 - x0, 0.12, z1 - z0, 'concrete', [(x0 + x1) / 2, 0.0, (z0 + z1) / 2])
  pad(166, 190, -43.5, -13.5)
  pad(195, 252, -42, -18)
  pad(178, 226, 8, 42)
  pad(140, 174, 8, 40)
  chillers(b)
  // Propane accumulator and suction drums beside the propane compressor; the mixed refrigerant separator by the exchanger
  drum(b, [157, 3.4, 15], 1.7, 13, 'x')
  b.pipe([[157, 5.1, 15], [157, 8.4, 15], [157, 8.4, 4.8]], 0.3, 'sSilver')
  drum(b, [150, 2.6, 28], 1.2, 8, 'x', 'sWhite')
  drum(b, [163, 2.6, 28], 1.2, 8, 'x', 'sWhite')
  tower(b, 170, 34, 1.4, 21, 'sSilver')
  tower(b, 227, 43, 1.7, 13, 'sSilver')
  b.pipe([[227, 13.2, 43], [227, 14.4, 43], [221.5, 14.4, 43], [221.5, 14.4, 35.6]], 0.3, 'sSilver')
  // Rundown pumps at the foot of the exchanger, and the fuel gas skid of the two turbines
  for (const z of [21, 24]) b.pump([212, 0.06, z], 0)
  b.box(6, 0.2, 3, 'concrete', [160, 0.1, -29])
  for (const x of [158.4, 161.6]) b.vessel(0.5, 2.4, 'sSilver', [x, 1.9, -29], { seg: 16 })
  b.box(5, 0.9, 0.5, 'yellow', [160, 0.8, -27.6])
  // Substation and analyser house for the train
  building(b, 150, -34, 9, 4.6, 16, false)
  for (const z of [-40, -36, -32, -28]) b.box(1.5, 1.2, 1.1, 'sSilver', [144.3, 0.9, z])
  building(b, 236, 24, 6, 3.2, 4, false)
  // Lube oil coolers beside each turbine
  for (const z of [-25.5, -43.5]) {
    b.box(5, 0.2, 2.4, 'concrete', [174, 0.1, z])
    b.box(4.4, 1.6, 1.8, 'sSilver', [174, 1.1, z])
    for (const x of [172.9, 175.1]) b.cyl(0.7, 0.1, 'sDark', [x, 1.95, z], { seg: 16 })
  }
  // Lights on posts round the paved areas
  for (const [x, z] of [[166.5, -44], [190, -44], [166.5, -13], [196, -43], [251, -43], [251, -17.5], [178.5, 8.5], [226, 8.5], [226, 41.5], [178.5, 41.5], [141, 8.5], [141, 39.5]] as const) b.lamp([x, 0.06, z], 6.5)
}

function tankFarm(b: Builder) {
  // Paved ring round each tank
  for (const x of SITE.tankX) b.cyl(SITE.tankR + 5, 0.1, 'concrete', [x, 0.02, SITE.tankZ], { seg: 72 })
  // Boil-off gas compressors in their house, east of the tanks, with the coolers on the roof
  building(b, 176, 146, 12, 7.4, 22, false)
  for (const z of [139, 146, 153]) {
    b.box(4.6, 1.3, 4.6, 'sSilver', [176, 8.4, z])
    b.cyl(1.9, 0.14, 'sDark', [176, 9.1, z], { seg: 24 })
  }
  b.pipe([[202.4, 7.8, 118], [196, 7.8, 118], [196, 7.8, 146], [182.2, 7.8, 146]], 0.26, 'sSilver')
  b.pipe([[176, 7.6, 134.8], [176, 9.6, 134.8], [176, 9.6, 118], [190, 9.6, 118]], 0.2, 'sSilver')
  for (const z of [124, 132, 140]) {
    b.box(0.2, 7.4, 0.2, 'steel', [196, 3.7, z])
    b.box(1.0, 0.14, 0.3, 'steel', [196, 7.44, z])
  }
  // Marine building at the root of the jetty, with a few parking bays
  building(b, 236, 196, 16, 5.0, 9)
  b.box(22, 0.1, 6, 'road', [236, 0.0, 204.5])
  for (let i = 0; i <= 7; i++) b.box(0.12, 0.02, 4.8, 'marking', [226.5 + i * 2.75, 0.06, 204.3])
  // Substation for the tank farm
  building(b, -112, 196, 8, 4.4, 12, false)
  for (const z of [192, 196, 200]) b.box(1.5, 1.3, 1.1, 'sSilver', [-106.2, 0.9, z])
}

/** Lighting columns along the roads that the terminal adds. */
function roadLights(b: Builder) {
  const column = (x: number, z: number, dx: number, dz: number) => {
    b.cyl(0.22, 0.25, 'concrete', [x, 0.12, z], { seg: 8 })
    b.cyl(0.1, 8.6, 'sSilver', [x, 4.5, z], { seg: 8, rTop: 0.06 })
    b.rod([x, 8.7, z], [x + dx * 1.8, 9.05, z + dz * 1.8], 0.045, 'sSilver', 6)
    b.box(dx ? 0.8 : 0.3, 0.12, dz ? 0.8 : 0.3, 'lamp', [x + dx * 2.1, 9.02, z + dz * 2.1])
  }
  for (let x = 132; x <= 262; x += 26) column(x, 91.2, 0, -1)
  for (let x = -120; x <= 262; x += 27.3) column(x, 216.7, 0, -1)
  for (let z = -50; z <= 200; z += 27.8) column(277.7, z, -1, 0)
  for (let z = 104; z <= 200; z += 32) {
    column(-137.2, z, 1, 0)
    column(-18.8, z, -1, 0)
    column(73.2, z, -1, 0)
  }
}

export function dressTerminal(b: Builder) {
  revetment(b)
  trestle(b)
  berth(b)
  liquefactionBlock(b)
  tankFarm(b)
  roadLights(b)
}
