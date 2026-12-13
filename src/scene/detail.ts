import * as THREE from 'three'

/**
 * One tileable detail texture, generated at start-up and shared by every
 * weathered material. Each channel holds a different pattern, and the shaders
 * read it at several scales:
 *
 *   R  fine grain
 *   G  cloudy blotches, from broad to fine
 *   B  streaks drawn out along V (rain runs, brush marks)
 *   A  cells: distance to the nearest scattered point (pores, aggregate, pebbles)
 */

function mulberry(seed: number) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Value noise on a lattice of `px` by `py` cells that wraps at the edges. */
function lattice(px: number, py: number, rnd: () => number) {
  const cells = new Float32Array(px * py)
  for (let i = 0; i < cells.length; i++) cells[i] = rnd()
  return (u: number, v: number) => {
    const x = u * px
    const y = v * py
    const xi = Math.floor(x)
    const yi = Math.floor(y)
    let fx = x - xi
    let fy = y - yi
    fx = fx * fx * (3 - 2 * fx)
    fy = fy * fy * (3 - 2 * fy)
    const x0 = ((xi % px) + px) % px
    const y0 = ((yi % py) + py) % py
    const x1 = (x0 + 1) % px
    const y1 = (y0 + 1) % py
    return (cells[y0 * px + x0] * (1 - fx) + cells[y0 * px + x1] * fx) * (1 - fy) + (cells[y1 * px + x0] * (1 - fx) + cells[y1 * px + x1] * fx) * fy
  }
}

/** Sum of octaves, each on its own wrapping lattice. */
function fbm(px: number, py: number, octaves: number, gain: number, rnd: () => number) {
  const layers = Array.from({ length: octaves }, (_, o) => lattice(px << o, py << o, rnd))
  return (u: number, v: number) => {
    let amp = 1
    let sum = 0
    let norm = 0
    for (const layer of layers) {
      sum += layer(u, v) * amp
      norm += amp
      amp *= gain
    }
    return sum / norm
  }
}

/** Distance to the nearest of a set of jittered points, one per cell, wrapping at the edges. */
function cells(n: number, rnd: () => number) {
  const pts = new Float32Array(n * n * 2)
  for (let i = 0; i < n * n; i++) {
    pts[i * 2] = rnd()
    pts[i * 2 + 1] = rnd()
  }
  return (u: number, v: number) => {
    const x = u * n
    const y = v * n
    const xi = Math.floor(x)
    const yi = Math.floor(y)
    let best = 9
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const cx = (((xi + dx) % n) + n) % n
        const cy = (((yi + dy) % n) + n) % n
        const px = xi + dx + pts[(cy * n + cx) * 2]
        const py = yi + dy + pts[(cy * n + cx) * 2 + 1]
        const d = (px - x) * (px - x) + (py - y) * (py - y)
        if (d < best) best = d
      }
    }
    return Math.sqrt(best)
  }
}

let cached: THREE.DataTexture | null = null

export function detailTexture(): THREE.DataTexture {
  if (cached) return cached
  const size = 512
  const rnd = mulberry(20261213)
  const grain = fbm(48, 48, 3, 0.62, rnd)
  const blotch = fbm(4, 4, 6, 0.56, rnd)
  const streak = fbm(40, 3, 3, 0.55, rnd)
  const cell = cells(22, rnd)
  const data = new Uint8Array(size * size * 4)
  const raw = [new Float32Array(size * size), new Float32Array(size * size), new Float32Array(size * size), new Float32Array(size * size)]
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size
      const v = (y + 0.5) / size
      const i = y * size + x
      raw[0][i] = grain(u, v)
      raw[1][i] = blotch(u, v)
      raw[2][i] = streak(u, v)
      raw[3][i] = cell(u, v)
    }
  }
  // Stretch every channel to the full range, so the shaders can rely on a mean near one half.
  raw.forEach((channel, c) => {
    let lo = Infinity
    let hi = -Infinity
    for (let i = 0; i < channel.length; i++) {
      if (channel[i] < lo) lo = channel[i]
      if (channel[i] > hi) hi = channel[i]
    }
    const k = 255 / (hi - lo)
    for (let i = 0; i < channel.length; i++) data[i * 4 + c] = (channel[i] - lo) * k
  })
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.anisotropy = 8
  tex.colorSpace = THREE.NoColorSpace
  tex.needsUpdate = true
  cached = tex
  return tex
}
