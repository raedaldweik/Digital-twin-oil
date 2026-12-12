import * as THREE from 'three'
import type { ViewMode } from '../sim/types'

/**
 * Shared material palette. Equipment "body" materials are swapped for a
 * per-asset override in the health, flow and thermal views. Every other
 * material carries one colour per view mode and is blended in place, so the
 * whole site changes atmosphere together.
 */

type ModeColors = Record<ViewMode, string>

interface Spec {
  color: string | ModeColors
  roughness: number
  metalness: number
  /** Equipment body: replaced per asset outside the physical view. */
  body?: boolean
  side?: THREE.Side
  transparent?: boolean
  opacity?: number
  envMapIntensity?: number
}

const clay = (physical: string, health = '#d8d2c6', flow = '#262b33', thermal = '#1b1e26'): ModeColors => ({ physical, health, flow, thermal })

const SPECS = {
  // Equipment bodies
  white: { color: '#eceeea', roughness: 0.42, metalness: 0.15, body: true, envMapIntensity: 0.55 },
  cladding: { color: '#c6ccd1', roughness: 0.3, metalness: 0.85, body: true, envMapIntensity: 1.0 },
  silver: { color: '#d9dde0', roughness: 0.24, metalness: 0.95, body: true, envMapIntensity: 1.0 },
  dark: { color: '#3a4047', roughness: 0.5, metalness: 0.55, body: true, envMapIntensity: 0.7 },
  blue: { color: '#2c6a8f', roughness: 0.38, metalness: 0.35, body: true, envMapIntensity: 0.75 },
  casing: { color: '#2c6a8f', roughness: 0.38, metalness: 0.35, body: true, side: THREE.DoubleSide, envMapIntensity: 0.75 },
  red: { color: '#c63a2f', roughness: 0.45, metalness: 0.25, body: true, envMapIntensity: 0.6 },
  bronze: { color: '#b98a4a', roughness: 0.3, metalness: 0.9, body: true, envMapIntensity: 1.0 },
  // Structure on and around equipment
  steel: { color: clay('#8b929a', '#cfc9bd', '#2b3038', '#1f222b'), roughness: 0.55, metalness: 0.55, envMapIntensity: 0.55 },
  yellow: { color: clay('#f0b50c', '#d3ccbd', '#3a3f48', '#272a34'), roughness: 0.5, metalness: 0.2, envMapIntensity: 0.4 },
  grating: { color: clay('#737a81', '#c6c0b4', '#242930', '#1a1d25'), roughness: 0.7, metalness: 0.5, envMapIntensity: 0.4 },
  concrete: { color: clay('#cfc8ba', '#e0dbd0', '#1d2127', '#15171d'), roughness: 0.95, metalness: 0, envMapIntensity: 0.22 },
  // Site
  ground: { color: clay('#dccaa8', '#e6dfd1', '#12161b', '#0c0d12'), roughness: 1, metalness: 0, envMapIntensity: 0.1 },
  pad: { color: clay('#d3c3a6', '#e1dace', '#161a20', '#101116'), roughness: 1, metalness: 0, envMapIntensity: 0.1 },
  road: { color: clay('#6f6a64', '#cfc9be', '#0f1216', '#0a0b0f'), roughness: 0.95, metalness: 0, envMapIntensity: 0.14 },
  marking: { color: clay('#e9e2d0', '#e9e4da', '#232830', '#191c24'), roughness: 0.9, metalness: 0, envMapIntensity: 0.2 },
  sWhite: { color: clay('#e9e9e3', '#e4dfd5', '#272c34', '#1c1f27'), roughness: 0.45, metalness: 0.15, envMapIntensity: 0.5 },
  sSilver: { color: clay('#c3c9ce', '#d6d1c6', '#2a2f37', '#1e2129'), roughness: 0.3, metalness: 0.85, envMapIntensity: 1.0 },
  sDark: { color: clay('#454b52', '#bdb7ab', '#1c2026', '#15171d'), roughness: 0.55, metalness: 0.4, envMapIntensity: 0.5 },
  sRed: { color: clay('#c2392f', '#cdc6b9', '#2e2a2e', '#221f25'), roughness: 0.5, metalness: 0.2, envMapIntensity: 0.4 },
  sGreen: { color: clay('#5f8f72', '#cbc6b9', '#252b30', '#1b1f26'), roughness: 0.5, metalness: 0.2, envMapIntensity: 0.4 },
  bldg: { color: clay('#ece6d8', '#e9e4da', '#20252c', '#181a21'), roughness: 0.8, metalness: 0, envMapIntensity: 0.28 },
  roof: { color: clay('#b9bec2', '#d9d4c9', '#1b1f25', '#14161c'), roughness: 0.55, metalness: 0.5, envMapIntensity: 0.6 },
  glass: { color: clay('#27323b', '#b9b4a9', '#3d4854', '#262b36'), roughness: 0.12, metalness: 0.9, envMapIntensity: 1.0 },
  rubber: { color: clay('#22252a', '#b3ada1', '#0d0f12', '#0a0b0e'), roughness: 0.9, metalness: 0, envMapIntensity: 0.2 },
} satisfies Record<string, Spec>

export type MatKey = keyof typeof SPECS

export const MAT = {} as Record<MatKey, THREE.MeshStandardMaterial>
const ENV_BASE = {} as Record<MatKey, number>
const MODE_COLORS = new Map<THREE.MeshStandardMaterial, Record<ViewMode, THREE.Color>>()

for (const key of Object.keys(SPECS) as MatKey[]) {
  const spec = SPECS[key] as Spec
  const mat = new THREE.MeshStandardMaterial({
    color: typeof spec.color === 'string' ? spec.color : spec.color.physical,
    roughness: spec.roughness,
    metalness: spec.metalness,
    side: spec.side ?? THREE.FrontSide,
    envMapIntensity: spec.envMapIntensity ?? 1,
  })
  mat.name = key
  mat.userData.body = !!spec.body
  MAT[key] = mat
  ENV_BASE[key] = spec.envMapIntensity ?? 1
  if (typeof spec.color !== 'string') {
    MODE_COLORS.set(mat, {
      physical: new THREE.Color(spec.color.physical),
      health: new THREE.Color(spec.color.health),
      flow: new THREE.Color(spec.color.flow),
      thermal: new THREE.Color(spec.color.thermal),
    })
  }
}

export const isBody = (m: THREE.Material) => !!m.userData.body

/**
 * Give every shared material the environment map explicitly. A material that
 * only inherits scene.environment ignores its own envMapIntensity, and the
 * sand must reflect far less sky than polished cladding does.
 */
export function setEnvironment(texture: THREE.Texture | null) {
  for (const key of Object.keys(MAT) as MatKey[]) {
    MAT[key].envMap = texture
    MAT[key].needsUpdate = true
  }
}

/** Scale the reflections of every shared material, keeping their relative strengths. */
export function setEnvironmentStrength(k: number) {
  for (const key of Object.keys(MAT) as MatKey[]) MAT[key].envMapIntensity = ENV_BASE[key] * k
}

/** Blend every site material toward its colour for the given view mode. */
export function blendSiteMaterials(mode: ViewMode, alpha: number) {
  MODE_COLORS.forEach((colors, mat) => mat.color.lerp(colors[mode], alpha))
}

/**
 * Body material for the thermal view: a vertical gradient between the
 * temperatures at the bottom and top of an asset, with matching glow.
 */
export function makeThermalMaterial() {
  const uniforms = {
    uColA: { value: new THREE.Color('#4a4f58') },
    uColB: { value: new THREE.Color('#4a4f58') },
    uY0: { value: 0 },
    uY1: { value: 10 },
    uGlowA: { value: 0.3 },
    uGlowB: { value: 0.3 },
  }
  const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.4 })
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vWorldY;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWorldY = (modelMatrix * vec4(transformed, 1.0)).y;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vWorldY;\nuniform vec3 uColA;\nuniform vec3 uColB;\nuniform float uY0;\nuniform float uY1;\nuniform float uGlowA;\nuniform float uGlowB;')
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat tg = smoothstep(uY0, uY1, vWorldY);\nvec3 tcol = mix(uColA, uColB, tg);\ndiffuseColor.rgb = tcol * 0.4;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance = tcol * mix(uGlowA, uGlowB, tg);')
  }
  mat.customProgramCacheKey = () => 'thermal-gradient'
  return { mat, uniforms }
}

/** A subtle procedural sand texture: fine grain over soft, irregular wind streaks. */
export function makeSandTexture(): THREE.CanvasTexture {
  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  const img = ctx.createImageData(size, size)
  let seed = 7
  const rnd = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  // Tileable low-frequency noise, used to bend the streaks so they do not read as stripes.
  const cells = 8
  const lattice = Array.from({ length: cells * cells }, rnd)
  const smooth = (t: number) => t * t * (3 - 2 * t)
  const warp = (u: number, v: number) => {
    const x = u * cells
    const y = v * cells
    const xi = Math.floor(x)
    const yi = Math.floor(y)
    const fx = smooth(x - xi)
    const fy = smooth(y - yi)
    const at = (i: number, j: number) => lattice[(((j % cells) + cells) % cells) * cells + (((i % cells) + cells) % cells)]
    return (at(xi, yi) * (1 - fx) + at(xi + 1, yi) * fx) * (1 - fy) + (at(xi, yi + 1) * (1 - fx) + at(xi + 1, yi + 1) * fx) * fy
  }
  const TAU = Math.PI * 2
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size
      const v = y / size
      const w = warp(u, v)
      const streak = Math.sin(v * TAU * 7 + w * 5.5 + Math.sin(u * TAU * 2) * 0.9) * 2.1 + Math.sin((v * 3 + u) * TAU + w * 4) * 1.3
      const blotch = (w - 0.5) * 7
      const grain = (rnd() - 0.5) * 15
      const value = 238 + streak + blotch + grain
      const i = (y * size + x) * 4
      img.data[i] = value
      img.data[i + 1] = value
      img.data[i + 2] = value
      img.data[i + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  return tex
}
