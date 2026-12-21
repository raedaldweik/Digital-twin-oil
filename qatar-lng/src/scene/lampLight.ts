import * as THREE from 'three'

/**
 * Light from the site's lamp fittings, falling on real surfaces.
 *
 * A terminal has close to a thousand fittings, far more than can be lit one
 * by one. So their light is added up once into a coarse box of cells that
 * covers the site, and every surface looks up the light at the place where
 * it stands: how much arrives, what colour, and from which way on average.
 * That gives each pole its pool on the ground, each wall light its wash
 * down the wall, and the tanks their glow from the high masts.
 *
 * The carrier has a box of her own that sails with her.
 */

/** Light above this is clipped when the cells are packed into bytes. */
const E_MAX = 6
// A phone gets a coarser box: a third of the memory, and the pools of light are as soft as before.
const CELL = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches ? 3.4 : 2.5

export interface LampSource {
  pos: THREE.Vector3
  color: THREE.Color
  /** Candela-like strength: the light arriving one metre away, before the soft core. */
  power: number
  /** Distance at which the light has faded to nothing. */
  reach: number
  /** Shines equally all round. A fitting, by default, throws its light down and out. */
  omni?: boolean
}

function blank() {
  const t = new THREE.Data3DTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, 1)
  t.needsUpdate = true
  return t
}

/** Shared by every material that the lamps light. */
export const LAMPLIGHT = {
  uLampLevel: { value: 0 },
  uLampA: { value: blank() as THREE.Data3DTexture },
  uLampB: { value: blank() as THREE.Data3DTexture },
  uLampMin: { value: new THREE.Vector3() },
  uLampInv: { value: new THREE.Vector3(1, 1, 1) },
  uShipA: { value: blank() as THREE.Data3DTexture },
  uShipB: { value: blank() as THREE.Data3DTexture },
  uShipMin: { value: new THREE.Vector3() },
  uShipInv: { value: new THREE.Vector3(1, 1, 1) },
  /** World space to the carrier's own space. */
  uShipWorld: { value: new THREE.Matrix4() },
}

export const LAMP_PARS_VERTEX = /* glsl */ `
  varying vec3 vLampPos;
`

export const LAMP_VERTEX = /* glsl */ `
  vec4 lampW = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    lampW = instanceMatrix * lampW;
  #endif
  vLampPos = (modelMatrix * lampW).xyz;
`

export const LAMP_PARS_FRAGMENT = /* glsl */ `
  varying vec3 vLampPos;
  uniform float uLampLevel;
  uniform highp sampler3D uLampA;
  uniform highp sampler3D uLampB;
  uniform vec3 uLampMin;
  uniform vec3 uLampInv;
  uniform highp sampler3D uShipA;
  uniform highp sampler3D uShipB;
  uniform vec3 uShipMin;
  uniform vec3 uShipInv;
  uniform mat4 uShipWorld;
  // Light arriving on a surface that faces n: the stored total, turned by the mean direction it comes from.
  // Light from all sides has a short mean direction, and lands on every face; a little always arrives by bounce.
  vec3 lampField(highp sampler3D a, highp sampler3D b, vec3 uvw, vec3 n) {
    vec3 e = texture(a, uvw).rgb;
    e *= e * ${E_MAX.toFixed(1)};
    vec3 d = texture(b, uvw).xyz * 2.0 - 1.0;
    return e * (max(dot(n, d), 0.0) + 0.16 * (1.0 - min(length(d), 1.0)) + 0.06);
  }
`

/** Goes after the surface has its final colour and normal. */
export const LAMP_FRAGMENT = /* glsl */ `
  if (uLampLevel > 0.001) {
    vec3 lampN = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
    vec3 lampE = lampField(uLampA, uLampB, (vLampPos - uLampMin) * uLampInv, lampN);
    vec3 lampS = (uShipWorld * vec4(vLampPos, 1.0)).xyz;
    lampE += lampField(uShipA, uShipB, (lampS - uShipMin) * uShipInv, lampN);
    // Bare metal has no matt colour of its own, yet under a hundred lamps it still reads as lit.
    totalEmissiveRadiance += diffuseColor.rgb * (1.0 - 0.45 * metalnessFactor) * lampE * uLampLevel;
  }
`

interface Volume {
  a: THREE.Data3DTexture
  b: THREE.Data3DTexture
  min: THREE.Vector3
  inv: THREE.Vector3
}

function texture(data: Uint8Array, nx: number, ny: number, nz: number) {
  const t = new THREE.Data3DTexture(data, nx, ny, nz)
  t.format = THREE.RGBAFormat
  t.type = THREE.UnsignedByteType
  t.minFilter = THREE.LinearFilter
  t.magFilter = THREE.LinearFilter
  t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping
  t.unpackAlignment = 1
  t.needsUpdate = true
  return t
}

/** Add up the light of every source into a box of cells. `floor` stops the box below the lowest lit surface. */
function bake(lamps: LampSource[], floor: number): Volume | null {
  if (!lamps.length) return null
  const lo = new THREE.Vector3(Infinity, Infinity, Infinity)
  const hi = new THREE.Vector3(-Infinity, -Infinity, -Infinity)
  for (const l of lamps) {
    lo.x = Math.min(lo.x, l.pos.x - l.reach)
    lo.z = Math.min(lo.z, l.pos.z - l.reach)
    hi.x = Math.max(hi.x, l.pos.x + l.reach)
    hi.z = Math.max(hi.z, l.pos.z + l.reach)
    lo.y = Math.min(lo.y, l.pos.y - l.reach)
    hi.y = Math.max(hi.y, l.pos.y + 6)
  }
  lo.y = Math.max(lo.y, floor)
  // One empty cell all round, so that the edge of the box reads as darkness.
  lo.subScalar(CELL)
  hi.addScalar(CELL)
  let cell = CELL
  let nx = 0
  let ny = 0
  let nz = 0
  for (;;) {
    nx = Math.ceil((hi.x - lo.x) / cell)
    ny = Math.ceil((hi.y - lo.y) / cell)
    nz = Math.ceil((hi.z - lo.z) / cell)
    if (nx * ny * nz <= 3_200_000) break
    cell *= 1.15
  }
  const n = nx * ny * nz
  const e = new Float32Array(n * 3)
  const d = new Float32Array(n * 3)
  const w = new Float32Array(n)
  for (const l of lamps) {
    const x0 = Math.max(1, Math.floor((l.pos.x - l.reach - lo.x) / cell))
    const x1 = Math.min(nx - 2, Math.ceil((l.pos.x + l.reach - lo.x) / cell))
    const y0 = Math.max(1, Math.floor((l.pos.y - l.reach - lo.y) / cell))
    const y1 = Math.min(ny - 2, Math.ceil((l.pos.y + l.reach * 0.5 - lo.y) / cell))
    const z0 = Math.max(1, Math.floor((l.pos.z - l.reach - lo.z) / cell))
    const z1 = Math.min(nz - 2, Math.ceil((l.pos.z + l.reach - lo.z) / cell))
    const lum = l.color.r * 0.3 + l.color.g * 0.55 + l.color.b * 0.15
    const r2max = l.reach * l.reach
    for (let iz = z0; iz <= z1; iz++) {
      const dz = lo.z + (iz + 0.5) * cell - l.pos.z
      for (let iy = y0; iy <= y1; iy++) {
        const dy = lo.y + (iy + 0.5) * cell - l.pos.y
        const row = nx * (iy + ny * iz)
        for (let ix = x0; ix <= x1; ix++) {
          const dx = lo.x + (ix + 0.5) * cell - l.pos.x
          const r2 = dx * dx + dy * dy + dz * dz
          if (r2 >= r2max) continue
          const r = Math.sqrt(r2)
          const fade = 1 - r / l.reach
          // A fitting throws its light down and out, and hardly any up.
          const down = -dy / Math.max(r, 0.4)
          const t = Math.min(1, Math.max(0, (down + 0.3) / 0.65))
          const shade = l.omni ? 1 : 0.1 + 0.9 * t * t * (3 - 2 * t)
          const v = (l.power / (r2 + 9)) * fade * fade * shade
          const i = row + ix
          e[i * 3] += l.color.r * v
          e[i * 3 + 1] += l.color.g * v
          e[i * 3 + 2] += l.color.b * v
          const k = (v * lum) / Math.max(r, 0.4)
          d[i * 3] -= dx * k
          d[i * 3 + 1] -= dy * k
          d[i * 3 + 2] -= dz * k
          w[i] += v * lum
        }
      }
    }
  }
  const a = new Uint8Array(n * 4)
  const b = new Uint8Array(n * 4)
  for (let i = 0; i < n; i++) {
    a[i * 4] = Math.round(Math.sqrt(Math.min(1, e[i * 3] / E_MAX)) * 255)
    a[i * 4 + 1] = Math.round(Math.sqrt(Math.min(1, e[i * 3 + 1] / E_MAX)) * 255)
    a[i * 4 + 2] = Math.round(Math.sqrt(Math.min(1, e[i * 3 + 2] / E_MAX)) * 255)
    a[i * 4 + 3] = 255
    const s = w[i] > 1e-6 ? 1 / w[i] : 0
    b[i * 4] = Math.round((d[i * 3] * s * 0.5 + 0.5) * 255)
    b[i * 4 + 1] = Math.round((d[i * 3 + 1] * s * 0.5 + 0.5) * 255)
    b[i * 4 + 2] = Math.round((d[i * 3 + 2] * s * 0.5 + 0.5) * 255)
    b[i * 4 + 3] = 255
  }
  return {
    a: texture(a, nx, ny, nz),
    b: texture(b, nx, ny, nz),
    min: lo.clone(),
    inv: new THREE.Vector3(1 / (nx * cell), 1 / (ny * cell), 1 / (nz * cell)),
  }
}

/** Bake the site's lamps, given in world space, and the carrier's, given in her own space. Returns a clean-up. */
export function bakeLampLight(site: LampSource[], ship: LampSource[]): () => void {
  const made: THREE.Texture[] = []
  const s = bake(site, -4)
  if (s) {
    LAMPLIGHT.uLampA.value = s.a
    LAMPLIGHT.uLampB.value = s.b
    LAMPLIGHT.uLampMin.value.copy(s.min)
    LAMPLIGHT.uLampInv.value.copy(s.inv)
    made.push(s.a, s.b)
  }
  const c = bake(ship, -30)
  if (c) {
    LAMPLIGHT.uShipA.value = c.a
    LAMPLIGHT.uShipB.value = c.b
    LAMPLIGHT.uShipMin.value.copy(c.min)
    LAMPLIGHT.uShipInv.value.copy(c.inv)
    made.push(c.a, c.b)
  }
  return () => made.forEach((t) => t.dispose())
}
