import * as THREE from 'three'
import { sim } from '../sim/engine'
import { SITE } from '../sim/site'
import { Builder, type V3 } from './builder'
import type { PartKit } from './parts'
import { building } from './scenery'

/**
 * The loading platform at the head of the jetty: four marine loading arms,
 * the manifold that feeds them, a gangway tower, fire monitors and a control
 * cabin, on a piled deck. Asset frame: origin on the centre of the platform
 * at site grade, the berth to the south (+z).
 */

const DECK = SITE.deckY
export const ARM_X = [-6, -2, 2, 6]
const ARM_Z = 7.5
/** Height of the trunnion at the top of the riser, and the two arm lengths. */
const PIVOT_Y = 22
const INBOARD = 15
const OUTBOARD = 17
/** Where each arm ends when connected: the presentation flange of the ship's manifold, in this asset's frame. */
export const MANIFOLD = { y: 16.2, z: SITE.berthZ - 19.9 - SITE.headZ }
/** Elevation of the inboard and outboard arms when stowed. */
const STOW = { a1: 1.5, a2: -1.47 }

/** A four-legged lattice tower on the local origin. */
function lattice(b: Builder, half: number, y0: number, y1: number, bay: number) {
  const mat = 'steel'
  for (const x of [-half, half]) for (const z of [-half, half]) b.box(0.18, y1 - y0, 0.18, mat, [x, (y0 + y1) / 2, z])
  for (let y = y0; y < y1 - 0.1; y += bay) {
    const t = Math.min(y1, y + bay)
    for (const s of [-half, half]) {
      b.rod([-half, y, s], [half, t, s], 0.045, mat, 5)
      b.rod([s, y, half], [s, t, -half], 0.045, mat, 5)
      b.rod([-half, t, s], [half, t, s], 0.05, mat, 5)
      b.rod([s, t, -half], [s, t, half], 0.05, mat, 5)
    }
  }
}

/** Two-link reach: the elevations of the inboard and outboard arms that put the end of the outboard arm at (z, y) from the trunnion. */
function reach(z: number, y: number): [number, number] {
  const d = Math.min(INBOARD + OUTBOARD - 0.3, Math.hypot(z, y))
  const a1 = Math.atan2(y, z) + Math.acos((INBOARD * INBOARD + d * d - OUTBOARD * OUTBOARD) / (2 * INBOARD * d))
  const az = INBOARD * Math.cos(a1)
  const ay = INBOARD * Math.sin(a1)
  return [a1, Math.atan2(y - ay, z - az)]
}

function loadingArm(b: Builder, kit: PartKit, index: number) {
  const x = ARM_X[index]
  // Pedestal and riser, with the branch from the manifold coming in at the foot
  b.box(1.9, 0.5, 1.9, 'concrete', [x, DECK + 0.25, ARM_Z])
  b.cyl(0.5, PIVOT_Y - DECK - 0.5, 'white', [x, (PIVOT_Y + DECK + 0.5) / 2, ARM_Z], { seg: 20 })
  b.flange([x, DECK + 1.6, ARM_Z], 'y', 0.5)
  b.cyl(0.62, 0.9, 'white', [x, PIVOT_Y - 0.1, ARM_Z], { seg: 20 })
  // Trunnion housing
  b.cyl(0.55, 1.7, 'dark', [x, PIVOT_Y, ARM_Z], { axis: 'x', seg: 18 })

  // The inboard arm turns about the trunnion; the outboard arm hangs from its far end. Both are built lying along +z.
  const outboard = new Builder()
  outboard.cyl(0.26, OUTBOARD - 0.6, 'white', [0.55, 0, OUTBOARD / 2], { axis: 'z', seg: 14 })
  outboard.box(0.3, 0.42, OUTBOARD - 1.4, 'white', [0, 0, OUTBOARD / 2])
  for (let z = 2; z < OUTBOARD - 1; z += 3) outboard.box(0.7, 0.12, 0.12, 'white', [0.3, 0, z])
  outboard.cyl(0.5, 0.5, 'dark', [0.3, 0, 0], { axis: 'x', seg: 16 })
  outboard.torus(0.9, 0.07, 'dark', [-0.42, 0, 0], { axis: 'x', seg: 28, tubeSeg: 5 })
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI
    outboard.rod([-0.42, Math.cos(a) * 0.9, Math.sin(a) * 0.9], [-0.42, -Math.cos(a) * 0.9, -Math.sin(a) * 0.9], 0.035, 'dark', 5)
  }
  const outGroup = outboard.build()
  outGroup.userData.jointed = true
  outGroup.position.set(0, 0, INBOARD)

  // The swivel joints and coupler stay upright whatever the arms do.
  const coupler = new Builder()
  coupler.pipe([[0.55, 0, 0], [0.55, -1.2, 0], [0.55, -1.2, 0.75]], 0.24, 'white', { seg: 12, bend: 0.5 })
  coupler.torus(0.3, 0.09, 'dark', [0.55, -0.45, 0], { axis: 'y', seg: 16, tubeSeg: 6 })
  coupler.torus(0.3, 0.09, 'dark', [0.55, -1.2, 0.45], { axis: 'z', seg: 16, tubeSeg: 6 })
  coupler.cyl(0.42, 0.3, 'dark', [0.55, -1.2, 0.85], { axis: 'z', seg: 18 })
  coupler.cyl(0.46, 0.08, 'bronze', [0.55, -1.2, 1.0], { axis: 'z', seg: 18 })
  const coupGroup = coupler.build()
  coupGroup.position.set(0, 0, OUTBOARD)
  outGroup.add(coupGroup)

  let k = sim.ship.phase === 'loading' ? 1 : 0
  const target = new THREE.Vector2()
  kit.add(
    {
      key: `arm${index + 1}`,
      pivot: [x, PIVOT_Y, ARM_Z],
      tick: (_open, dt) => {
        const ship = sim.ship
        const want = ship.phase === 'loading' && index < ship.arms ? 1 : 0
        k += (want - k) * Math.min(1, dt * (0.5 - index * 0.05))
        if (Math.abs(want - k) < 0.001) k = want
        const e = k * k * (3 - 2 * k)
        // Connected: the end of the outboard arm sits over the ship's flange and follows the ship as it settles.
        const cz = MANIFOLD.z - ARM_Z - 0.95
        const cy = MANIFOLD.y - 1.5 * ship.cargo + 1.2 - PIVOT_Y
        const sz = INBOARD * Math.cos(STOW.a1) + OUTBOARD * Math.cos(STOW.a2)
        const sy = INBOARD * Math.sin(STOW.a1) + OUTBOARD * Math.sin(STOW.a2)
        // On the way over, the end of the arm swings up clear of the ship's rail.
        target.set(sz + (cz - sz) * e, sy + (cy - sy) * e + 5 * Math.sin(Math.PI * e))
        const [a1, a2] = e <= 0 ? [STOW.a1, STOW.a2] : reach(target.x, target.y)
        arm.rotation.x = -a1
        outGroup.rotation.x = -(a2 - a1)
        coupGroup.rotation.x = a2
      },
    },
    (pb) =>
      pb.at([x, PIVOT_Y, ARM_Z], 0, () => {
        // Boom, with the product line beside it, a counterweight behind the trunnion and the pantograph sheave
        pb.box(0.42, 0.62, INBOARD + 5.4, 'white', [0, 0, (INBOARD - 5.4) / 2])
        pb.cyl(0.28, INBOARD - 0.8, 'white', [0.55, 0, INBOARD / 2 + 0.2], { axis: 'z', seg: 14 })
        for (let z = 2; z < INBOARD - 1; z += 3) pb.box(0.7, 0.12, 0.12, 'white', [0.3, 0, z])
        pb.box(1.5, 1.7, 1.5, 'dark', [0, -0.2, -5.0])
        pb.box(1.1, 1.3, 0.5, 'dark', [0, -0.2, -3.9])
        pb.torus(1.7, 0.09, 'dark', [-0.5, 0, 0], { axis: 'x', seg: 40, tubeSeg: 5 })
        for (let s = 0; s < 6; s++) {
          const a = (s / 6) * Math.PI
          pb.rod([-0.5, Math.cos(a) * 1.7, Math.sin(a) * 1.7], [-0.5, -Math.cos(a) * 1.7, -Math.sin(a) * 1.7], 0.04, 'dark', 5)
        }
        // Pantograph cables from the sheave to the wheel at the apex
        for (const s of [-1, 1]) pb.rod([-0.46, s * 1.7, 0], [-0.46, s * 0.9, INBOARD], 0.03, 'steel', 5)
      }),
    (g) => g.add(outGroup),
  )
  const arm = kit.parts[kit.parts.length - 1].group
  arm.rotation.x = -STOW.a1
}

export function jettyHead(b: Builder, kit: PartKit) {
  const hx = 22
  const hz = 12
  // Deck on pile caps and piles
  b.box(hx * 2, 1.3, hz * 2, 'concrete', [0, DECK - 0.65, 0])
  for (const x of [-19, -9.5, 0, 9.5, 19]) {
    b.box(1.5, 1.2, hz * 2 - 1, 'concrete', [x, DECK - 1.9, 0])
    for (const z of [-9.5, 0, 9.5]) b.cyl(0.62, 16.5, 'sDark', [x, DECK - 2.4 - 8.25, z], { seg: 16 })
  }
  // Edge kerb and handrail, open along the berth face in front of the arms
  const y = DECK
  b.handrail([[-hx + 0.2, y, hz - 0.2], [-hx + 0.2, y, -hz + 0.2], [-2.2, y, -hz + 0.2]])
  b.handrail([[4.6, y, -hz + 0.2], [hx - 0.2, y, -hz + 0.2], [hx - 0.2, y, hz - 0.2]])
  b.handrail([[-hx + 0.2, y, hz - 0.2], [-9.5, y, hz - 0.2]])
  b.handrail([[9.5, y, hz - 0.2], [hx - 0.2, y, hz - 0.2]])
  for (const s of [-1, 1]) b.box(hx * 2, 0.25, 0.3, 'yellow', [0, y + 0.12, s * (hz - 0.15)])

  // Manifold: the loading line lands on a header that feeds the three liquid arms; the vapour arm has a line of its own
  const liquid = 5.2
  b.pipe([[-1, liquid, -7], [-1, liquid, -4]], 0.55, 'cladding')
  b.cyl(0.5, 9.4, 'cladding', [2, liquid, -4], { axis: 'x', seg: 18 })
  for (const s of [-1, 1]) b.sphere(0.5, 'cladding', [2 + s * 4.7, liquid, -4], [0.5, 1, 1], 14)
  for (const i of [1, 2, 3]) {
    const x = ARM_X[i]
    b.pipe([[x, liquid, -4], [x, liquid, ARM_Z - 1.4], [x, liquid + 1.6, ARM_Z - 1.4], [x, liquid + 1.6, ARM_Z - 0.4]], 0.36, 'cladding', { seg: 12 })
    b.valve([x, liquid, -0.6], 'z', 0.36)
    b.valve([x, liquid, 3.1], 'z', 0.36)
    b.box(0.5, liquid - DECK - 0.36, 0.7, 'concrete', [x, (liquid + DECK - 0.36) / 2, 1.2])
  }
  b.pipe([[-3.6, 5.0, -7], [-3.6, 5.0, -1.2], [-6, 5.0, -1.2], [-6, 5.0, ARM_Z - 1.4], [-6, liquid + 1.6, ARM_Z - 1.4], [-6, liquid + 1.6, ARM_Z - 0.4]], 0.3, 'cladding', { seg: 12 })
  b.valve([-6, 5.0, 2.6], 'z', 0.3)
  for (const z of [-5.6, -2.4]) b.box(10.6, liquid - DECK - 0.5, 0.5, 'concrete', [1.6, (liquid + DECK - 0.5) / 2, z])
  // Drip tray under the arms
  b.box(17, 0.16, 4.2, 'silver', [0, DECK + 0.08, ARM_Z + 1.4])
  for (let i = 0; i < 4; i++) loadingArm(b, kit, i)

  // Gangway tower, with the gangway itself landing on the ship's deck while she is alongside
  b.at([15.5, DECK, 6.5], 0, () => {
    lattice(b, 1.7, 0, 17, 3.4)
    b.platform(4.4, 4.4, [0, 10.3, 0], { n: true, e: true, w: true })
    b.platform(4.4, 4.4, [0, 17, 0], { n: true, e: true, w: true, s: true })
    b.ladder(-1.9, -1.9, 0, 10.3, 0)
    b.box(1.6, 2.3, 1.6, 'white', [0, 11.5, -0.9])
  })
  let g = sim.ship.phase === 'loading' ? 1 : 0
  kit.add(
    {
      key: 'gangway',
      pivot: [15.5, DECK + 10.6, 8.6],
      tick: (_open, dt) => {
        const want = sim.ship.phase === 'loading' ? 1 : 0
        g += (want - g) * Math.min(1, dt * 0.4)
        // Lowered, it follows the deck down as the ship takes on cargo.
        gangway.rotation.x = 1.05 * (g * g * (3 - 2 * g) - 1) + 0.15 + 0.11 * sim.ship.cargo
      },
    },
    (pb) =>
      pb.at([15.5, DECK + 10.6, 8.6], 0, () => {
        pb.box(1.3, 0.1, 13.4, 'grating', [0, 0, 6.7])
        for (const s of [-1, 1]) {
          pb.box(0.1, 0.34, 13.4, 'white', [s * 0.68, -0.1, 6.7])
          pb.handrail([[s * 0.68, 0, 0.2], [s * 0.68, 0, 13.2]], 'white')
        }
        pb.box(1.5, 0.12, 1.6, 'grating', [0, -0.5, 13.9])
      }),
  )
  const gangway = kit.parts[kit.parts.length - 1].group

  // Fire monitor towers at two corners, fed by a riser
  for (const [x, z] of [[-19.4, 9.2], [19.6, -9.2]] as const)
    b.at([x, DECK, z], 0, () => {
      lattice(b, 1.2, 0, 21, 3.5)
      b.platform(3.4, 3.4, [0, 21, 0], { n: true, s: true, e: true, w: true })
      b.cyl(0.13, 22, 'red', [0.6, 11, 0.6], { seg: 8 })
      b.cyl(0.2, 0.9, 'red', [0, 21.5, 0], { seg: 10 })
      b.sphere(0.22, 'red', [0, 22.0, 0], [1, 1, 1], 10)
      b.rod([0, 22.0, 0], [0, 22.5, z > 0 ? 1.4 : -1.4], 0.09, 'red', 8)
    })
  // Control cabin, foam skid, hose boxes, bollards
  building(b, -15, -6.6, 8, 3.3, 5)
  b.box(3.4, 1.5, 1.8, 'red', [12.5, DECK + 0.75, -8.6])
  b.cyl(0.7, 2.2, 'red', [15.6, DECK + 1.1, -8.6], { seg: 16 })
  for (const x of [-11, 10.5]) b.box(0.8, 1.0, 0.4, 'red', [x, DECK + 0.9, hz - 0.8])
  for (const x of [-20, -13, 13, 20]) {
    b.cyl(0.28, 0.7, 'dark', [x, DECK + 0.35, hz - 1.2], { seg: 12 })
    b.cyl(0.4, 0.14, 'dark', [x, DECK + 0.72, hz - 1.2], { seg: 12 })
  }
  // Lighting: two masts over the manifold and fittings along the edges
  for (const x of [-11.5, 11.5]) {
    b.cyl(0.2, 17, 'sSilver', [x, DECK + 8.5, -1], { seg: 10, rTop: 0.1 })
    b.box(2.4, 0.2, 0.5, 'sDark', [x, DECK + 17, -1])
    for (const s of [-0.8, 0, 0.8]) b.box(0.6, 0.3, 0.34, 'lamp', [x + s, DECK + 16.8, -0.7])
  }
  for (const x of [-20.5, -14, 14, 20.5]) b.lamp([x, DECK, -hz + 0.5], 3.4)
  for (const z of [-6, 0, 6]) for (const s of [-1, 1]) b.lamp([s * (hx - 0.5), DECK, z], 3.4)
}

/** Presentation flange of the ship's manifold for arm `i`, in the jetty frame: used by anything that has to meet the arms. */
export const armTarget = (i: number): V3 => [ARM_X[i], MANIFOLD.y, MANIFOLD.z]
