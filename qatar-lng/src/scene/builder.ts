import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { MAT, type MatKey } from './materials'

export type V3 = [number, number, number]
export type Axis = 'x' | 'y' | 'z'

const X = new THREE.Vector3(1, 0, 0)
const Y = new THREE.Vector3(0, 1, 0)

const v = (p: V3) => new THREE.Vector3(p[0], p[1], p[2])

/** Rotate a geometry whose long axis is Y so that it runs along `axis`. */
export function orient(geo: THREE.BufferGeometry, axis: Axis) {
  if (axis === 'x') geo.rotateZ(-Math.PI / 2)
  else if (axis === 'z') geo.rotateX(Math.PI / 2)
  return geo
}

const TAU = Math.PI * 2

/*
 * Texture coordinates are rewritten in metres on every primitive: U runs
 * around a round part or across a flat one, V runs along it. The surface
 * shaders use them to lay out sheet joints, grating bars and wall panels.
 */

function boxUV(g: THREE.BufferGeometry, w: number, h: number, d: number) {
  const uv = g.attributes.uv
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) uv.setXY(f * 4 + k, uv.getX(f * 4 + k) * dims[f][0], uv.getY(f * 4 + k) * dims[f][1])
}

function cylUV(g: THREE.BufferGeometry, r: number, len: number, seg: number) {
  const uv = g.attributes.uv
  const side = (seg + 1) * 2
  for (let i = 0; i < uv.count; i++) {
    if (i < side) uv.setXY(i, uv.getX(i) * TAU * r, uv.getY(i) * len)
    else uv.setXY(i, (uv.getX(i) - 0.5) * 2 * r, (uv.getY(i) - 0.5) * 2 * r)
  }
}

function torusUV(g: THREE.BufferGeometry, R: number, r: number, arc: number) {
  const uv = g.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * TAU * r, uv.getX(i) * R * arc)
}

/** Enough sides that a round part shows no facets at the distance it is usually seen from. */
const roundness = (r: number) => (r >= 2.5 ? 56 : r >= 1.2 ? 44 : r >= 0.6 ? 32 : r >= 0.3 ? 22 : r >= 0.12 ? 14 : 0)

/** The long axis of a box that has the proportions of a rolled steel member, if it has them. */
function memberAxis(w: number, h: number, d: number): Axis | null {
  const dims = [w, h, d]
  const i = w >= h && w >= d ? 0 : h >= d ? 1 : 2
  const a = dims[(i + 1) % 3]
  const b = dims[(i + 2) % 3]
  if (dims[i] < 2.5 * Math.max(a, b) || Math.min(a, b) < 0.16 || Math.max(a, b) > 0.75) return null
  return i === 0 ? 'x' : i === 1 ? 'y' : 'z'
}

export interface PathPiece {
  kind: 'line' | 'arc'
  a: THREE.Vector3
  b: THREE.Vector3
  /** Arc only: centre, radius and the two unit directions (in, out). */
  c?: THREE.Vector3
  r?: number
  d1?: THREE.Vector3
  d2?: THREE.Vector3
}

/** Break an orthogonal polyline into straight runs joined by 90° elbows. */
export function pipePieces(points: V3[], bend: number): PathPiece[] {
  const pts = points.map(v)
  const out: PathPiece[] = []
  let start = pts[0].clone()
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i]
    if (i === pts.length - 1) {
      out.push({ kind: 'line', a: start, b: p.clone() })
      break
    }
    const d1 = p.clone().sub(pts[i - 1])
    const d2 = pts[i + 1].clone().sub(p)
    const l1 = d1.length()
    const l2 = d2.length()
    d1.normalize()
    d2.normalize()
    const cut = Math.min(bend, l1 * 0.45, l2 * 0.45)
    const a = p.clone().addScaledVector(d1, -cut)
    const b = p.clone().addScaledVector(d2, cut)
    out.push({ kind: 'line', a: start, b: a })
    out.push({ kind: 'arc', a, b, c: a.clone().addScaledVector(d2, cut), r: cut, d1, d2 })
    start = b
  }
  return out
}

/** Sample points along a piped route, for flow lines and length measurement. */
export function samplePath(points: V3[], bend: number, perArc = 6): THREE.Vector3[] {
  const out: THREE.Vector3[] = []
  for (const piece of pipePieces(points, bend)) {
    if (piece.kind === 'line') {
      if (!out.length) out.push(piece.a.clone())
      out.push(piece.b.clone())
    } else {
      for (let k = 1; k <= perArc; k++) {
        const t = (k / perArc) * (Math.PI / 2)
        out.push(piece.c!.clone().addScaledVector(piece.d2!, -piece.r! * Math.cos(t)).addScaledVector(piece.d1!, piece.r! * Math.sin(t)))
      }
    }
  }
  return out
}

/**
 * Collects primitives into one merged geometry per material, so that a whole
 * piece of equipment renders in a handful of draw calls.
 */
export class Builder {
  private bins = new Map<MatKey, THREE.BufferGeometry[]>()
  private stack: THREE.Matrix4[] = [new THREE.Matrix4()]

  private get top() {
    return this.stack[this.stack.length - 1]
  }

  /** Run `fn` with a local frame at `pos`, rotated about Y by `rotY`. */
  at(pos: V3, rotY: number, fn: () => void): this {
    const m = new THREE.Matrix4().makeRotationY(rotY).setPosition(pos[0], pos[1], pos[2])
    this.stack.push(this.top.clone().multiply(m))
    fn()
    this.stack.pop()
    return this
  }

  /** Add a geometry already positioned in the current local frame. */
  add(geo: THREE.BufferGeometry, mat: MatKey): this {
    const g = geo.index ? geo.toNonIndexed() : geo
    if (g !== geo) geo.dispose()
    g.applyMatrix4(this.top)
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name)
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((g.attributes.position.count * 2) | 0), 2))
    let bin = this.bins.get(mat)
    if (!bin) this.bins.set(mat, (bin = []))
    bin.push(g)
    return this
  }

  /**
   * Box centred at `pos`. Two kinds of box are drawn as what they stand for:
   * a steel bar with the proportions of a column or beam becomes an H-section,
   * and a concrete block gets its arrises taken off.
   */
  box(w: number, h: number, d: number, mat: MatKey, pos: V3, rotY = 0): this {
    const axis = mat === 'steel' ? memberAxis(w, h, d) : null
    if (axis) return this.section(w, h, d, axis, mat, pos, rotY)
    let g: THREE.BufferGeometry
    if (mat === 'concrete' && Math.min(w, h, d) >= 0.25) g = new RoundedBoxGeometry(w, h, d, 1, Math.min(0.045, Math.min(w, h, d) * 0.12))
    else {
      g = new THREE.BoxGeometry(w, h, d)
      boxUV(g, w, h, d)
    }
    if (rotY) g.rotateY(rotY)
    g.translate(pos[0], pos[1], pos[2])
    return this.add(g, mat)
  }

  /** H-section filling the envelope `w` x `h` x `d`, with its length along `axis`. Columns also get a base plate. */
  private section(w: number, h: number, d: number, axis: Axis, mat: MatKey, pos: V3, rotY: number): this {
    const plate = (pw: number, ph: number, pd: number, off: V3) => {
      const g = new THREE.BoxGeometry(pw, ph, pd)
      boxUV(g, pw, ph, pd)
      g.translate(off[0], off[1], off[2])
      if (rotY) g.rotateY(rotY)
      g.translate(pos[0], pos[1], pos[2])
      this.add(g, mat)
    }
    if (axis === 'y') {
      const tf = Math.max(0.018, d * 0.1)
      const tw = Math.max(0.014, w * 0.07)
      for (const s of [-1, 1]) plate(w, h, tf, [0, 0, s * (d / 2 - tf / 2)])
      plate(tw, h, d - 2 * tf, [0, 0, 0])
      if (pos[1] - h / 2 + this.top.elements[13] < 0.8) plate(w + 0.22, 0.03, d + 0.22, [0, -h / 2 + 0.015, 0])
    } else {
      const tf = Math.max(0.018, h * 0.1)
      const along = axis === 'x'
      const tw = Math.max(0.014, (along ? d : w) * 0.08)
      for (const s of [-1, 1]) plate(w, tf, d, [0, s * (h / 2 - tf / 2), 0])
      plate(along ? w : tw, h - 2 * tf, along ? tw : d, [0, 0, 0])
    }
    return this
  }

  /** Cylinder centred at `pos` with its axis along `axis`. */
  cyl(r: number, len: number, mat: MatKey, pos: V3, opts: { axis?: Axis; rTop?: number; seg?: number; open?: boolean } = {}): this {
    const rTop = opts.rTop ?? r
    // Concrete bases keep the sides they were given: some are meant to be octagons.
    const seg = mat === 'concrete' ? (opts.seg ?? 16) : Math.max(opts.seg ?? 16, roundness(Math.max(r, rTop)))
    const g = new THREE.CylinderGeometry(rTop, r, len, seg, 1, opts.open ?? false)
    cylUV(g, Math.max(r, rTop), len, seg)
    orient(g, opts.axis ?? 'y')
    g.translate(pos[0], pos[1], pos[2])
    return this.add(g, mat)
  }

  sphere(r: number, mat: MatKey, pos: V3, scale: V3 = [1, 1, 1], seg = 20): this {
    const g = new THREE.SphereGeometry(r, seg, Math.max(8, Math.round(seg * 0.6)))
    const uv = g.attributes.uv
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * TAU * r, uv.getY(i) * Math.PI * r)
    g.scale(scale[0], scale[1], scale[2])
    g.translate(pos[0], pos[1], pos[2])
    return this.add(g, mat)
  }

  /** Ring around `axis`. `start`/`arc` are measured from +X toward +Z for a Y-axis ring. */
  torus(R: number, r: number, mat: MatKey, pos: V3, opts: { axis?: Axis; arc?: number; start?: number; seg?: number; tubeSeg?: number } = {}): this {
    const g = new THREE.TorusGeometry(R, r, opts.tubeSeg ?? 6, opts.seg ?? 28, opts.arc ?? Math.PI * 2)
    torusUV(g, R, r, opts.arc ?? TAU)
    const axis = opts.axis ?? 'y'
    if (axis === 'y') {
      g.rotateX(Math.PI / 2)
      if (opts.start) g.rotateY(-opts.start)
    } else if (axis === 'x') {
      if (opts.start) g.rotateZ(opts.start)
      g.rotateY(Math.PI / 2)
    } else if (opts.start) g.rotateZ(opts.start)
    g.translate(pos[0], pos[1], pos[2])
    return this.add(g, mat)
  }

  /**
   * Solid of revolution from [radius, height] pairs, around `axis`, based at `pos`.
   * `start` and `arc` keep only a sector of it, measured from +X toward +Z before `axis` is applied.
   */
  lathe(shape: [number, number][], mat: MatKey, pos: V3, opts: { axis?: Axis; seg?: number; start?: number; arc?: number; crisp?: boolean } = {}): this {
    // A turned part has sharp shoulders: doubling each point keeps the shading from rounding them over.
    const profile = opts.crisp ? shape.flatMap((p, i) => (i > 0 && i < shape.length - 1 ? [p, p] : [p])) : shape
    const widest = profile.reduce((m, [r]) => Math.max(m, r), 0)
    const arc = opts.arc ?? TAU
    const seg = Math.max(3, Math.round((Math.max(opts.seg ?? 28, roundness(widest)) * arc) / TAU))
    const g = new THREE.LatheGeometry(
      profile.map(([r, y]) => new THREE.Vector2(r, y)),
      seg,
      opts.start === undefined && opts.arc === undefined ? 0 : Math.PI / 2 - ((opts.start ?? 0) + arc),
      arc,
    )
    // U around the widest part, V along the profile, both in metres.
    const n = profile.length
    const run = [0]
    for (let j = 1; j < n; j++) run.push(run[j - 1] + Math.hypot(profile[j][0] - profile[j - 1][0], profile[j][1] - profile[j - 1][1]))
    const uv = g.attributes.uv
    for (let i = 0; i <= seg; i++) for (let j = 0; j < n; j++) uv.setXY(i * n + j, (i / seg) * arc * widest, run[j])
    orient(g, opts.axis ?? 'y')
    g.translate(pos[0], pos[1], pos[2])
    return this.add(g, mat)
  }

  /**
   * Skin over a row of closed rings of points, capped at both ends: blades, vanes, anything with a changing section.
   * Every ring has the same number of points, in order anticlockwise as seen looking back from the next ring.
   */
  loft(rings: V3[][], mat: MatKey): this {
    const n = rings[0].length
    const m = rings.length
    const pos: number[] = []
    const uv: number[] = []
    const idx: number[] = []
    rings.forEach((ring, j) =>
      ring.forEach((p, i) => {
        pos.push(p[0], p[1], p[2])
        uv.push(i / n, j / (m - 1))
      }),
    )
    for (let j = 0; j < m - 1; j++)
      for (let i = 0; i < n; i++) {
        const a = j * n + i
        const b = j * n + ((i + 1) % n)
        idx.push(a, b, a + n, b, b + n, a + n)
      }
    for (const end of [0, m - 1]) {
      const ring = rings[end]
      const c = pos.length / 3
      const mid = ring.reduce((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n, s[2] + p[2] / n], [0, 0, 0])
      pos.push(mid[0], mid[1], mid[2])
      uv.push(0.5, 0.5)
      for (const p of ring) {
        pos.push(p[0], p[1], p[2])
        uv.push(0.5, 0.5)
      }
      for (let i = 0; i < n; i++) {
        const a = c + 1 + i
        const b = c + 1 + ((i + 1) % n)
        if (end === 0) idx.push(c, b, a)
        else idx.push(c, a, b)
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    g.setIndex(idx)
    g.computeVertexNormals()
    return this.add(g, mat)
  }

  /** Thin plate through a grid of points, given as rows of equal length. Both faces are drawn, `thick` apart. */
  plate(grid: V3[][], thick: number, mat: MatKey): this {
    const n = grid[0].length
    const flat = new THREE.BufferGeometry()
    flat.setAttribute('position', new THREE.Float32BufferAttribute(grid.flat(2), 3))
    const quads: number[] = []
    for (let j = 0; j < grid.length - 1; j++)
      for (let i = 0; i < n - 1; i++) {
        const a = j * n + i
        quads.push(a, a + 1, a + n, a + 1, a + n + 1, a + n)
      }
    flat.setIndex(quads)
    flat.computeVertexNormals()
    const p = flat.attributes.position
    const nor = flat.attributes.normal
    const count = p.count
    // Where a sheet runs to a point, the corners that meet there belong to no face with any area and get no normal.
    // Left like that they shade as nonsense, so each borrows the normal of whatever shares its position, or failing that of its neighbour.
    const key = (i: number) => `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`
    const shared = new Map<string, [number, number, number]>()
    const bare: number[] = []
    for (let i = 0; i < count; i++) {
      const len = Math.hypot(nor.getX(i), nor.getY(i), nor.getZ(i))
      if (len < 0.5) bare.push(i)
      else {
        const sum = shared.get(key(i)) ?? [0, 0, 0]
        shared.set(key(i), [sum[0] + nor.getX(i), sum[1] + nor.getY(i), sum[2] + nor.getZ(i)])
      }
    }
    for (let pass = 0; pass < 4 && bare.length; pass++) {
      for (const i of bare.splice(0)) {
        let v = shared.get(key(i))
        if (!v) for (const k of [i + 1, i - 1, i + n, i - n]) if (k >= 0 && k < count && Math.hypot(nor.getX(k), nor.getY(k), nor.getZ(k)) > 0.5) v = v ?? [nor.getX(k), nor.getY(k), nor.getZ(k)]
        const len = v ? Math.hypot(v[0], v[1], v[2]) : 0
        if (v && len > 1e-6) nor.setXYZ(i, v[0] / len, v[1] / len, v[2] / len)
        else bare.push(i)
      }
    }
    for (const i of bare) nor.setXYZ(i, 0, 1, 0)
    const pos: number[] = []
    const normal: number[] = []
    const uv: number[] = []
    for (const side of [1, -1])
      for (let i = 0; i < count; i++) {
        pos.push(p.getX(i) + (side * nor.getX(i) * thick) / 2, p.getY(i) + (side * nor.getY(i) * thick) / 2, p.getZ(i) + (side * nor.getZ(i) * thick) / 2)
        normal.push(side * nor.getX(i), side * nor.getY(i), side * nor.getZ(i))
        uv.push((i % n) * 0.1, Math.floor(i / n) * 0.1)
      }
    const idx = [...quads]
    for (let k = 0; k < quads.length; k += 3) idx.push(quads[k] + count, quads[k + 2] + count, quads[k + 1] + count)
    flat.dispose()
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    g.setIndex(idx)
    return this.add(g, mat)
  }

  /** Pressure vessel with 2:1 elliptical heads, centred at `pos`. `tan` is the tangent-to-tangent length. */
  vessel(r: number, tan: number, mat: MatKey, pos: V3, opts: { axis?: Axis; seg?: number } = {}): this {
    const profile: [number, number][] = []
    const n = 7
    const depth = r / 2
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * (Math.PI / 2)
      profile.push([Math.max(0.0001, r * Math.sin(a)), -tan / 2 - depth * Math.cos(a)])
    }
    for (let i = n; i >= 0; i--) {
      const a = (i / n) * (Math.PI / 2)
      profile.push([Math.max(0.0001, r * Math.sin(a)), tan / 2 + depth * Math.cos(a)])
    }
    return this.lathe(profile, mat, pos, opts)
  }

  /** Rectangular bar from `a` to `b`. Keep `a`→`b` in a vertical plane of the local frame to avoid roll. */
  beam(a: V3, b: V3, w: number, h: number, mat: MatKey): this {
    const va = v(a)
    const d = v(b).sub(va)
    const len = d.length()
    const g = new THREE.BoxGeometry(len, h, w)
    boxUV(g, len, h, w)
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(X, d.normalize()))
    g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2)
    return this.add(g, mat)
  }

  /** Round bar from `a` to `b`. */
  rod(a: V3, b: V3, r: number, mat: MatKey, seg = 6): this {
    const va = v(a)
    const d = v(b).sub(va)
    const len = d.length()
    const g = new THREE.CylinderGeometry(r, r, len, seg, 1)
    cylUV(g, r, len, seg)
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, d.normalize()))
    g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2)
    return this.add(g, mat)
  }

  /** Pipe along an orthogonal route with 90° elbows. */
  pipe(points: V3[], r: number, mat: MatKey, opts: { bend?: number; seg?: number } = {}): this {
    const seg = Math.max(opts.seg ?? 12, r >= 0.2 ? 20 : r >= 0.1 ? 14 : 8)
    for (const piece of pipePieces(points, opts.bend ?? r * 2.6)) {
      if (piece.kind === 'line') {
        const d = piece.b.clone().sub(piece.a)
        const len = d.length()
        if (len < 1e-4) continue
        const g = new THREE.CylinderGeometry(r, r, len, seg, 1, true)
        cylUV(g, r, len, seg)
        g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, d.normalize()))
        g.translate((piece.a.x + piece.b.x) / 2, (piece.a.y + piece.b.y) / 2, (piece.a.z + piece.b.z) / 2)
        this.add(g, mat)
      } else {
        const g = new THREE.TorusGeometry(piece.r!, r, seg, 12, Math.PI / 2)
        torusUV(g, piece.r!, r, Math.PI / 2)
        const bx = piece.d2!.clone().negate()
        const by = piece.d1!.clone()
        const bz = new THREE.Vector3().crossVectors(bx, by)
        g.applyMatrix4(new THREE.Matrix4().makeBasis(bx, by, bz).setPosition(piece.c!))
        this.add(g, mat)
      }
    }
    return this
  }

  /** Bolted flange pair, as found where a pipe meets a nozzle. */
  flange(pos: V3, axis: Axis, r: number, mat: MatKey = 'steel'): this {
    const i = axis === 'x' ? 0 : axis === 'y' ? 1 : 2
    const t = Math.max(0.045, r * 0.17)
    for (const s of [-1, 1]) {
      const p: V3 = [...pos]
      p[i] += s * (t / 2 + 0.006)
      this.cyl(r * 1.58, t, mat, p, { axis, seg: 20 })
    }
    const bolts = r < 0.2 ? 6 : r < 0.42 ? 8 : 12
    const br = Math.max(0.016, r * 0.07)
    for (let k = 0; k < bolts; k++) {
      const a = ((k + 0.5) / bolts) * TAU
      const u = Math.cos(a) * r * 1.3
      const w = Math.sin(a) * r * 1.3
      const p: V3 = axis === 'x' ? [pos[0], pos[1] + u, pos[2] + w] : axis === 'y' ? [pos[0] + u, pos[1], pos[2] + w] : [pos[0] + u, pos[1] + w, pos[2]]
      const g = new THREE.CylinderGeometry(br, br, t * 2 + 0.012 + br * 2.6, 6, 1)
      orient(g, axis)
      g.translate(p[0], p[1], p[2])
      this.add(g, mat)
    }
    return this
  }

  /** Short flanged stub from `pos`, pointing along `axis` for `len` (negative for the other way). */
  nozzle(pos: V3, axis: Axis, len: number, r: number, mat: MatKey): this {
    const i = axis === 'x' ? 0 : axis === 'y' ? 1 : 2
    const mid: V3 = [...pos]
    mid[i] += len / 2
    const end: V3 = [...pos]
    end[i] += len
    this.cyl(r, Math.abs(len), mat, mid, { axis, seg: 12 })
    return this.flange(end, axis, r)
  }

  /** Manual valve on a pipe running along `axis`. */
  valve(pos: V3, axis: Axis, r: number): this {
    this.sphere(r * 1.5, 'dark', pos, axis === 'x' ? [1.25, 1, 1] : axis === 'z' ? [1, 1, 1.25] : [1, 1.25, 1], 12)
    const i = axis === 'x' ? 0 : axis === 'y' ? 1 : 2
    for (const s of [-1, 1]) {
      const p: V3 = [...pos]
      p[i] += s * r * 1.9
      this.flange(p, axis, r)
    }
    const up: Axis = axis === 'y' ? 'x' : 'y'
    const j = up === 'y' ? 1 : 0
    const stem: V3 = [...pos]
    stem[j] += r * 2.4
    this.cyl(r * 0.3, r * 2.4, 'steel', stem, { axis: up, seg: 6 })
    const wheel: V3 = [...pos]
    wheel[j] += r * 3.7
    return this.torus(r * 1.5, r * 0.18, 'red', wheel, { axis: up, seg: 16, tubeSeg: 5 })
  }

  /** Handrail along a polyline given at floor level. */
  handrail(points: V3[], mat: MatKey = 'yellow', height = 1.05): this {
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i]
      const b = points[i + 1]
      const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])
      const n = Math.max(1, Math.round(len / 1.6))
      for (let k = 0; k <= n; k++) {
        if (k === 0 && i > 0) continue
        const t = k / n
        const p: V3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
        this.box(0.05, height, 0.05, mat, [p[0], p[1] + height / 2, p[2]])
      }
      this.rod([a[0], a[1] + height, a[2]], [b[0], b[1] + height, b[2]], 0.028, mat, 5)
      this.rod([a[0], a[1] + height * 0.5, a[2]], [b[0], b[1] + height * 0.5, b[2]], 0.02, mat, 5)
    }
    return this
  }

  /** Light fitting on a short pole, standing on a walking surface at `pos`. */
  lamp(pos: V3, height = 2.3): this {
    const [x, y, z] = pos
    this.box(0.06, height, 0.06, 'steel', [x, y + height / 2, z])
    this.box(0.34, 0.1, 0.2, 'sDark', [x, y + height + 0.05, z])
    return this.box(0.3, 0.06, 0.16, 'lamp', [x, y + height - 0.03, z])
  }

  /** Rectangular grating platform centred at `pos` (y = walking surface). */
  platform(w: number, d: number, pos: V3, rails: { n?: boolean; s?: boolean; e?: boolean; w?: boolean } = {}, mat: MatKey = 'grating'): this {
    const [x, y, z] = pos
    this.box(w, 0.08, d, mat, [x, y - 0.04, z])
    this.box(w, 0.18, 0.08, 'steel', [x, y - 0.17, z - d / 2 + 0.04])
    this.box(w, 0.18, 0.08, 'steel', [x, y - 0.17, z + d / 2 - 0.04])
    const x0 = x - w / 2
    const x1 = x + w / 2
    const z0 = z - d / 2
    const z1 = z + d / 2
    // Handrail with a toe plate on each guarded edge
    const guard = (a: V3, e: V3) => {
      this.handrail([a, e])
      this.beam([a[0], y + 0.05, a[2]], [e[0], y + 0.05, e[2]], 0.012, 0.1, 'steel')
    }
    if (rails.n) guard([x0, y, z0], [x1, y, z0])
    if (rails.s) guard([x0, y, z1], [x1, y, z1])
    if (rails.w) guard([x0, y, z0], [x0, y, z1])
    if (rails.e) guard([x1, y, z0], [x1, y, z1])
    // Access platforms are lit: a fitting at each end of the long side.
    if (rails.n || rails.s || rails.e || rails.w) {
      const long = w >= d
      const edge = long ? (rails.n ? z0 + 0.06 : z1 - 0.06) : rails.w ? x0 + 0.06 : x1 - 0.06
      const span = (long ? w : d) / 2 - 0.25
      const far = long ? w : d
      for (const t of far > 9 ? [-span, 0, span] : far > 3.2 ? [-span, span] : [0]) this.lamp(long ? [x + t, y, edge] : [edge, y, z + t])
    }
    return this
  }

  /**
   * Curved platform around a vertical vessel centred on the local origin.
   * Angles are measured from +X toward +Z.
   */
  ringPlatform(y: number, rIn: number, rOut: number, start: number, arc: number): this {
    const sides = Math.max(12, Math.round(arc * 8))
    const g = new THREE.CylinderGeometry(rOut, rOut, 0.08, sides, 1, false, Math.PI / 2 - (start + arc), arc)
    cylUV(g, rOut, 0.08, sides)
    g.translate(0, y - 0.04, 0)
    this.add(g, 'grating')
    this.torus(rOut, 0.03, 'yellow', [0, y + 1.05, 0], { arc, start, seg: Math.round(arc * 8), tubeSeg: 5 })
    this.torus(rOut, 0.022, 'yellow', [0, y + 0.55, 0], { arc, start, seg: Math.round(arc * 8), tubeSeg: 5 })
    this.torus(rOut, 0.05, 'steel', [0, y - 0.1, 0], { arc, start, seg: Math.round(arc * 8), tubeSeg: 4 })
    const posts = Math.max(2, Math.round((arc * rOut) / 1.4))
    for (let i = 0; i <= posts; i++) {
      const a = start + (arc * i) / posts
      this.box(0.05, 1.05, 0.05, 'yellow', [Math.cos(a) * rOut, y + 0.525, Math.sin(a) * rOut])
    }
    for (const t of [0.12, 0.62]) {
      const a = start + arc * t
      this.lamp([Math.cos(a) * (rOut - 0.06), y, Math.sin(a) * (rOut - 0.06)])
    }
    const brackets = Math.max(2, Math.round(arc / 0.8))
    for (let i = 0; i <= brackets; i++) {
      const a = start + (arc * i) / brackets
      this.beam([Math.cos(a) * rIn, y - 0.9, Math.sin(a) * rIn], [Math.cos(a) * (rOut - 0.1), y - 0.12, Math.sin(a) * (rOut - 0.1)], 0.07, 0.07, 'steel')
    }
    return this
  }

  /** Caged ladder at local (x, z), climbing from y0 to y1, with the climber facing `facing` (radians about Y). */
  ladder(x: number, z: number, y0: number, y1: number, facing = 0, mat: MatKey = 'yellow'): this {
    return this.at([x, 0, z], facing, () => {
      const h = y1 - y0
      this.box(0.05, h, 0.05, mat, [-0.24, y0 + h / 2, 0])
      this.box(0.05, h, 0.05, mat, [0.24, y0 + h / 2, 0])
      const rungs = Math.floor(h / 0.32)
      for (let i = 1; i < rungs; i++) this.box(0.46, 0.03, 0.03, mat, [0, y0 + i * 0.32, 0])
      for (let y = y0 + 2.3; y < y1 + 0.2; y += 1.0) {
        const g = new THREE.TorusGeometry(0.36, 0.018, 4, 10, Math.PI)
        g.rotateX(Math.PI / 2)
        g.translate(0, y, 0)
        this.add(g, mat)
      }
      for (const dx of [-0.25, 0, 0.25]) {
        const zz = dx === 0 ? 0.36 : 0.26
        if (h > 2.6) this.box(0.025, h - 2.3, 0.025, mat, [dx, y0 + 2.3 + (h - 2.3) / 2, zz])
      }
    })
  }

  /** Straight stair flight rising along local +X from the current frame origin. */
  flight(run: number, rise: number, width: number): this {
    const hw = width / 2
    this.beam([0, 0, -hw], [run, rise, -hw], 0.06, 0.26, 'steel')
    this.beam([0, 0, hw], [run, rise, hw], 0.06, 0.26, 'steel')
    const n = Math.max(2, Math.round(rise / 0.2))
    for (let i = 1; i <= n; i++) this.box(run / n + 0.04, 0.04, width, 'grating', [(run * (i - 0.5)) / n, (rise * i) / n, 0])
    this.handrail([[0, 0, -hw], [run, rise, -hw]])
    this.handrail([[0, 0, hw], [run, rise, hw]])
    return this
  }

  /**
   * Scissor stair tower. Footprint is 6 m along local X by 2.6 m along local Z.
   * Returns nothing; the top landing is at `levels * 3` above the base.
   */
  stairTower(pos: V3, levels: number, rotY = 0): this {
    return this.at(pos, rotY, () => {
      const rise = 3
      const run = 3.6
      const top = levels * rise
      for (const cx of [-3, 3]) for (const cz of [-1.3, 1.3]) this.box(0.2, top + 1.1, 0.2, 'steel', [cx, (top + 1.1) / 2, cz])
      for (let i = 0; i < levels; i++) {
        const even = i % 2 === 0
        const y0 = i * rise
        this.at([even ? -1.8 : 1.8, y0, even ? -0.62 : 0.62], even ? 0 : Math.PI, () => this.flight(run, rise, 1.1))
        // Landing at the end of this flight, spanning both lanes.
        const lx = even ? 2.4 : -2.4
        this.box(1.2, 0.08, 2.6, 'grating', [lx, y0 + rise - 0.04, 0])
        this.handrail([[lx + (even ? 0.6 : -0.6), y0 + rise, -1.3], [lx + (even ? 0.6 : -0.6), y0 + rise, 1.3]])
        this.box(6, 0.16, 0.1, 'steel', [0, y0 + rise - 0.16, -1.3])
        this.box(6, 0.16, 0.1, 'steel', [0, y0 + rise - 0.16, 1.3])
        this.box(0.3, 0.06, 0.16, 'lamp', [even ? 2.86 : -2.86, y0 + rise + 2.1, 0])
      }
    })
  }

  /** Small motor-driven pump on a base plate, shaft along local X. */
  pump(pos: V3, rotY = 0): this {
    return this.at(pos, rotY, () => {
      this.box(2.2, 0.2, 0.9, 'concrete', [0, 0.1, 0])
      this.cyl(0.32, 0.9, 'blue', [-0.5, 0.6, 0], { axis: 'x', seg: 12 })
      this.cyl(0.4, 0.35, 'dark', [0.55, 0.6, 0], { axis: 'x', seg: 14 })
      this.cyl(0.12, 0.5, 'steel', [0.1, 0.6, 0], { axis: 'x', seg: 8 })
      this.nozzle([0.55, 0.9, 0], 'y', 0.45, 0.13, 'dark')
      this.nozzle([0.75, 0.6, 0], 'x', 0.35, 0.15, 'dark')
    })
  }

  /** Merge everything collected so far into one mesh per material. */
  build(shadows = true): THREE.Group {
    const group = new THREE.Group()
    this.bins.forEach((geos, key) => {
      const merged = mergeGeometries(geos, false)
      geos.forEach((g) => g.dispose())
      if (!merged) return
      merged.computeBoundingBox()
      merged.computeBoundingSphere()
      const mesh = new THREE.Mesh(merged, MAT[key])
      mesh.name = key
      mesh.castShadow = shadows
      mesh.receiveShadow = true
      group.add(mesh)
    })
    this.bins.clear()
    return group
  }
}
