import type { Builder, V3 } from './builder'
import type { MatKey } from './materials'

export const TAU = Math.PI * 2

/** Bearing, from +X toward +Z, of a camera at compass bearing `az` degrees: the side of a unit its selection view looks at. */
export const facing = (az: number) => Math.atan2(Math.cos((az * Math.PI) / 180), Math.sin((az * Math.PI) / 180))

/** A point at radius `r` and bearing `a` (from +X toward +Z) about a vertical axis through `c`. */
export const pol = (r: number, a: number, y: number, c: V3 = [0, 0, 0]): V3 => [c[0] + r * Math.cos(a), y, c[2] + r * Math.sin(a)]

/** A flat radial face in the plane at bearing `a`: the end of something that has had a sector cut out of it. */
export function radialFace(b: Builder, a: number, r0: number, r1: number, y0: number, y1: number, mat: MatKey, c: V3 = [0, 0, 0]) {
  b.plate(
    [
      [pol(r0, a, y0, c), pol(r1, a, y0, c)],
      [pol(r0, a, y1, c), pol(r1, a, y1, c)],
    ],
    0.02,
    mat,
  )
}

/** Handrail along an arc. */
export function arcRail(b: Builder, r: number, y: number, a0: number, a1: number, c: V3 = [0, 0, 0], mat: MatKey = 'yellow') {
  const n = Math.max(2, Math.round((Math.abs(a1 - a0) * r) / 4.8))
  const pts: V3[] = []
  for (let i = 0; i <= n; i++) pts.push(pol(r, a0 + ((a1 - a0) * i) / n, y, c))
  b.handrail(pts, mat)
}
