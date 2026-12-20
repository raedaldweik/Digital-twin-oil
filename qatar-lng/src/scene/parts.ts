import * as THREE from 'three'
import { Builder, orient, type Axis, type V3 } from './builder'
import { MAT, cloneMaterial, type MatKey } from './materials'

/**
 * The opened-up views. An asset that can be opened is built as a fixed base
 * plus parts. A part can move away from its place, fade out (a shell cut away
 * to show what is inside), spin, stay hidden until the unit is open, and carry
 * a label that reads live values from the simulation.
 */

const TAU = Math.PI * 2

export interface PartPin {
  /** Where the label is pinned, in the asset frame, before the part moves. */
  at: V3
  dir: 'up' | 'down' | 'left' | 'right'
  /** Length of the stem in pixels. Neighbours get different lengths so that they sit in different rows. */
  len: number
}

export interface PartLive {
  text: string
  state?: 'normal' | 'warning' | 'critical'
}

export interface Part {
  key: string
  label: string
  note: string
  group: THREE.Group
  /** Resting position of the part group. */
  home: V3
  /** Offset applied when the unit is open. */
  explode: V3
  pin?: PartPin
  /** Rotation about an axis through `home`, in radians per second. */
  spin?: { axis: 'x' | 'y'; rate: (open: number, dt: number) => number }
  /** Turn about the vertical, through `home`, that shows the part's face to the viewer once it is out. */
  face?: number
  /** Opacity when open. At 0 the part is removed altogether. */
  fade?: number
  fadeMats: THREE.MeshStandardMaterial[]
  /** Enclosed when the unit is assembled, so only drawn while it is open. */
  inner: boolean
  live?: () => PartLive | null
  tick?: (open: number, dt: number, time: number) => void
}

export interface PartDef {
  key: string
  label?: string
  note?: string
  explode?: V3
  /** Point the part turns about. Needed for a part that spins or turns to face the viewer. */
  pivot?: V3
  pin?: PartPin
  spin?: Part['spin']
  face?: number
  fade?: number
  inner?: boolean
  live?: Part['live']
  tick?: Part['tick']
}

export class PartKit {
  readonly parts: Part[] = []

  /** Build a part, from a builder that is already filled or from a function that fills one. `extra` can add meshes that need a material of their own. */
  add(def: PartDef, fill: Builder | ((pb: Builder) => void), extra?: (group: THREE.Group) => void): Part {
    let pb: Builder
    if (fill instanceof Builder) pb = fill
    else fill((pb = new Builder()))
    const group = pb.build()
    group.name = def.key
    extra?.(group)
    const home: V3 = def.pivot ?? [0, 0, 0]
    if (def.pivot) {
      const seen = new Set<THREE.BufferGeometry>()
      // A sub-assembly marked `jointed` was built about its own joint and is left as it is.
      const shift = (o: THREE.Object3D) => {
        if (o.userData.jointed) return
        const mesh = o as THREE.Mesh
        if (mesh.isMesh && !seen.has(mesh.geometry)) {
          seen.add(mesh.geometry)
          mesh.geometry.translate(-home[0], -home[1], -home[2])
        }
        o.children.forEach(shift)
      }
      shift(group)
      group.position.set(home[0], home[1], home[2])
    }
    const fadeMats: THREE.MeshStandardMaterial[] = []
    if (def.fade !== undefined)
      group.traverse((o) => {
        const mesh = o as THREE.Mesh
        if (!mesh.isMesh || !(mesh.name in MAT)) return
        const mat = cloneMaterial(mesh.name as MatKey)
        mesh.material = mat
        fadeMats.push(mat)
      })
    // A part that both spins and turns to face the viewer spins about its own axis first.
    if (def.face !== undefined) group.rotation.order = 'YXZ'
    if (def.inner) group.visible = false
    const part: Part = {
      key: def.key,
      label: def.label ?? '',
      note: def.note ?? '',
      group,
      home,
      explode: def.explode ?? [0, 0, 0],
      pin: def.pin,
      spin: def.spin,
      face: def.face,
      fade: def.fade,
      fadeMats,
      inner: !!def.inner,
      live: def.live,
      tick: def.tick,
    }
    this.parts.push(part)
    return part
  }

  /** A label on something that is already part of the base or of another part. */
  label(key: string, label: string, note: string, pin: PartPin, live?: Part['live']): Part {
    return this.add({ key, label, note, pin, live }, () => {})
  }
}

/** The stretch of a profile between two heights. Heights must not decrease along the profile. */
function clip(profile: [number, number][], lo: number, hi: number): [number, number][] {
  const out: [number, number][] = []
  const at = (i: number, h: number): [number, number] => {
    const [r0, h0] = profile[i - 1]
    const [r1, h1] = profile[i]
    return [r0 + ((r1 - r0) * (h - h0)) / (h1 - h0), h]
  }
  for (let i = 0; i < profile.length; i++) {
    const [r, h] = profile[i]
    if (i > 0) {
      const ph = profile[i - 1][1]
      if (ph < lo && h > lo) out.push(at(i, lo))
      if (ph < hi && h > hi) out.push(at(i, hi))
    }
    if (h >= lo && h <= hi) out.push([r, h])
  }
  return out
}

export interface CutShell {
  /** Takes the shell that stays. */
  base: Builder
  /** Takes the piece that is cut away. */
  door: Builder
  /** Takes what only shows once the door is gone: the inside face of the shell and the cut edges. */
  inner: Builder
  /** [radius, height] pairs along the axis. */
  profile: [number, number][]
  /** Heights between which the door is cut. */
  band: [number, number]
  /** Angles between which the door is cut, from +X toward +Z before `axis` is applied. */
  sector: [number, number]
  mat: MatKey
  pos: V3
  axis?: Axis
  seg?: number
  /** Wall thickness shown at the cut. */
  wall?: number
  liner?: MatKey
  face?: MatKey
}

/**
 * A shell of revolution with a piece cut out of it. The door is the same
 * surface as the rest, so nothing shows until it is taken away.
 */
export function cutShell(o: CutShell) {
  const [h0, h1] = o.band
  const [a0, a1] = o.sector
  const arc = a1 - a0
  const wall = o.wall ?? 0.05
  const liner = o.liner ?? 'liner'
  const face = o.face ?? 'liner'
  const axis = o.axis ?? 'y'
  const opts = { axis, seg: o.seg }
  const below = clip(o.profile, -Infinity, h0)
  const mid = clip(o.profile, h0, h1)
  const above = clip(o.profile, h1, Infinity)
  const inset = (p: [number, number][]) => p.map(([r, h]) => [Math.max(0.0001, r - wall), h] as [number, number])
  if (below.length > 1) {
    o.base.lathe(below, o.mat, o.pos, opts)
    o.inner.lathe(inset(below), liner, o.pos, opts)
  }
  if (above.length > 1) {
    o.base.lathe(above, o.mat, o.pos, opts)
    o.inner.lathe(inset(above), liner, o.pos, opts)
  }
  o.base.lathe(mid, o.mat, o.pos, { ...opts, start: a1, arc: TAU - arc })
  o.door.lathe(mid, o.mat, o.pos, { ...opts, start: a0, arc })
  o.inner.lathe(inset(mid), liner, o.pos, { ...opts, start: a1, arc: TAU - arc })
  // The thickness of the wall, shown on the four edges of the opening.
  const put = (g: THREE.BufferGeometry) => {
    orient(g, axis)
    g.translate(o.pos[0], o.pos[1], o.pos[2])
    o.inner.add(g, face)
  }
  for (const a of [a0, a1])
    for (let i = 1; i < mid.length; i++) {
      const dh = mid[i][1] - mid[i - 1][1]
      if (dh < 1e-4) continue
      const r = (mid[i][0] + mid[i - 1][0]) / 2
      const g = new THREE.BoxGeometry(wall, dh, 0.012)
      g.translate(r - wall / 2, (mid[i][1] + mid[i - 1][1]) / 2, 0)
      g.rotateY(-a)
      put(g)
    }
  for (const [r, h] of [mid[0], mid[mid.length - 1]]) {
    const g = new THREE.RingGeometry(r - wall, r, Math.max(6, Math.round(arc * 12)), 1, a0, arc)
    g.rotateX(Math.PI / 2)
    g.translate(0, h, 0)
    put(g)
  }
}

/** A mesh with a material of its own, for a part whose look follows the simulation. */
export function ownMesh(geometry: THREE.BufferGeometry, material: THREE.Material, name = 'own'): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = name
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}
