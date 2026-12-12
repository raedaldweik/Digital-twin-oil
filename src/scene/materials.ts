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
  /** Procedural surface wear, shown in the physical view only. */
  weather?: Weather
  emissive?: string
}

export type Weather = 'paint' | 'clad' | 'concrete' | 'road' | 'sand'

/**
 * Surface wear. Flat colours read as a model; a real plant is sun-bleached,
 * rain-streaked and dusty near the ground. The wear is computed in the shader
 * from position, so it costs no textures and never repeats, and it fades out
 * in the diagram views where colour carries data.
 */
export const SURFACE = {
  /** 1 in the physical view, 0 in the diagram views. */
  uWeather: { value: 1 },
  uDust: { value: new THREE.Color('#cdb389') },
}

const WX_VERTEX_PARS = /* glsl */ `
  varying vec3 vWxPos;
  varying float vWxY;
`

// Noise is sampled in object space so that wear stays fixed to parts that move or spin.
const WX_VERTEX = /* glsl */ `
  vWxY = (modelMatrix * vec4(transformed, 1.0)).y;
  vWxPos = transformed + vec3(modelMatrix[3].x, 0.0, modelMatrix[3].z) * 0.73;
`

const WX_COMMON = /* glsl */ `
  varying vec3 vWxPos;
  varying float vWxY;
  uniform float uWeather;
  uniform vec3 uDust;
  float wxHash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float wxNoise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(wxHash(i), wxHash(i + vec3(1.0, 0.0, 0.0)), f.x), mix(wxHash(i + vec3(0.0, 1.0, 0.0)), wxHash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
      mix(mix(wxHash(i + vec3(0.0, 0.0, 1.0)), wxHash(i + vec3(1.0, 0.0, 1.0)), f.x), mix(wxHash(i + vec3(0.0, 1.0, 1.0)), wxHash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
      f.z);
  }
  // Detail finer than a pixel is dropped rather than left to shimmer.
  float wxFade(float freq, float px) {
    return clamp(1.0 - px * freq * 0.8, 0.0, 1.0);
  }
`

// Painted and bare metal: rain streaks down the sides, blotchy fading, dust low down and on top.
const WX_PAINT = /* glsl */ `
  vec3 wxN = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
  float wxPx = length(fwidth(vWxPos));
  float wxSide = 1.0 - abs(wxN.y);
  float wxA = wxNoise(vWxPos * 0.45);
  float wxB = (wxNoise(vWxPos * 2.1 + 7.3) - 0.5) * wxFade(2.1, wxPx);
  float wxStreak = wxNoise(vec3(vWxPos.x * 2.6, vWxPos.y * 0.22, vWxPos.z * 2.6) + 3.1);
  float wxGrime = clamp(smoothstep(0.5, 0.9, wxStreak) * wxSide * 0.65 * wxFade(2.6, wxPx) + (wxA - 0.42) * 0.6, 0.0, 1.0);
  float wxDust = clamp(smoothstep(2.8, 0.1, vWxY) * 0.5 + max(wxN.y, 0.0) * 0.26 + wxB * 0.2, 0.0, 1.0) * uWeather;
  diffuseColor.rgb *= 1.0 - uWeather * (0.17 * wxGrime + 0.07 * wxB);
  diffuseColor.rgb = mix(diffuseColor.rgb, uDust * (0.5 + 0.5 * dot(diffuseColor.rgb, vec3(0.3333))), wxDust * 0.5);
  roughnessFactor = clamp(roughnessFactor + uWeather * (wxGrime * 0.2 + wxB * 0.22) + wxDust * 0.3, 0.04, 1.0);
  metalnessFactor *= 1.0 - wxDust * 0.55;
`

// Insulation cladding: the same wear, plus sheet joints and sheet-to-sheet variation.
const WX_CLAD = /* glsl */ `
  float wxBandY = vWxY / 1.22;
  float wxBandW = fwidth(wxBandY);
  float wxTone = (wxHash(vec3(floor(wxBandY), 1.7, 4.2)) - 0.5) * wxSide * clamp(1.0 - wxBandW * 1.5, 0.0, 1.0);
  float wxSeam = (1.0 - smoothstep(0.0, max(wxBandW * 1.5, 0.014), abs(fract(wxBandY + 0.5) - 0.5))) * clamp(1.0 - wxBandW * 3.0, 0.0, 1.0) * wxSide;
  diffuseColor.rgb *= 1.0 + uWeather * (wxTone * 0.09 - wxSeam * 0.3);
  roughnessFactor = clamp(roughnessFactor + uWeather * (wxTone * 0.12 + wxSeam * 0.25), 0.04, 1.0);
`

// Concrete: mottling, stains, expansion joints on slabs, sand settling on top.
const WX_CONCRETE = /* glsl */ `
  vec3 wxN = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
  float wxPx = length(fwidth(vWxPos));
  float wxUp = smoothstep(0.6, 0.9, wxN.y);
  float wxA = wxNoise(vWxPos * 0.23);
  float wxB = (wxNoise(vWxPos * 1.7 + 11.0) - 0.5) * wxFade(1.7, wxPx);
  float wxC = (wxNoise(vWxPos * 9.0) - 0.5) * wxFade(9.0, wxPx);
  vec2 wxG = vWxPos.xz / 6.0;
  vec2 wxGw = fwidth(wxG);
  vec2 wxGd = abs(fract(wxG + 0.5) - 0.5);
  vec2 wxJ = (1.0 - smoothstep(vec2(0.0), max(wxGw * 1.5, vec2(0.005)), wxGd)) * clamp(1.0 - wxGw * 5.0, 0.0, 1.0);
  float wxJoint = max(wxJ.x, wxJ.y) * wxUp;
  float wxStain = smoothstep(0.6, 0.86, wxA);
  float wxRun = smoothstep(0.5, 0.9, wxNoise(vec3(vWxPos.x * 2.2, vWxPos.y * 0.3, vWxPos.z * 2.2))) * (1.0 - wxUp);
  diffuseColor.rgb *= 1.0 - uWeather * (0.14 * wxB + 0.1 * wxC + 0.15 * wxStain * wxUp + 0.4 * wxJoint + 0.14 * wxRun);
  diffuseColor.rgb = mix(diffuseColor.rgb, uDust, uWeather * wxUp * (0.1 + 0.26 * wxA));
`

// Asphalt and road paint: aggregate grain, patching, sand drifting across.
const WX_ROAD = /* glsl */ `
  float wxPx = length(fwidth(vWxPos));
  float wxA = wxNoise(vWxPos * 0.3);
  float wxB = wxNoise(vWxPos * 2.2 + 4.0);
  float wxC = (wxNoise(vWxPos * 14.0) - 0.5) * wxFade(14.0, wxPx);
  diffuseColor.rgb *= 1.0 + uWeather * (0.3 * wxC + 0.16 * (wxA - 0.5));
  float wxDrift = smoothstep(0.5, 0.78, wxNoise(vWxPos * 0.17 + 5.0) * 0.7 + wxB * 0.3);
  diffuseColor.rgb = mix(diffuseColor.rgb, uDust, uWeather * (0.08 + wxDrift * 0.5));
`

// Sand: broad tonal drifts and wind ripples that catch a low sun. Compacted inside the fence.
const WX_SAND = /* glsl */ `
  vec2 wxP = vWxPos.xz;
  vec2 wxDir = vec2(0.86, 0.51);
  // Drifts are drawn out along the wind, so tone varies in streaks rather than blobs.
  vec2 wxQ = vec2(dot(wxP, wxDir) * 0.45, dot(wxP, vec2(-wxDir.y, wxDir.x)) * 1.5);
  float wxA = wxNoise(vec3(wxQ * 0.02, 1.3));
  float wxB = wxNoise(vec3(wxQ * 0.1, 4.7));
  float wxC = wxNoise(vec3(wxP * 0.9, 9.1));
  float wxPx = length(fwidth(wxP));
  diffuseColor.rgb *= 1.0 + uWeather * ((wxA - 0.5) * 0.17 + (wxB - 0.5) * 0.085 + (wxC - 0.5) * 0.07 * wxFade(0.9, wxPx));
  diffuseColor.rgb *= mix(vec3(1.0), vec3(1.04, 0.985, 0.9), uWeather * smoothstep(0.35, 0.8, wxB));
  float wxSite = 1.0 - smoothstep(0.0, 45.0, max(abs(wxP.x + 6.0) - 142.0, abs(wxP.y - 2.0) - 100.0));
  float wxWarp = (wxB - 0.5) * 9.0 + (wxC - 0.5) * 2.4;
  float wxPh1 = dot(wxP, wxDir) * 9.5 + wxWarp;
  float wxPh2 = dot(wxP, wxDir) * 1.2 + wxWarp * 0.6 + wxA * 6.0;
  float wxSlope = cos(wxPh1) * 0.3 * clamp(1.0 - fwidth(wxPh1) * 0.55, 0.0, 1.0) + cos(wxPh2) * 0.05 * clamp(1.0 - fwidth(wxPh2) * 0.55, 0.0, 1.0);
  wxSlope *= mix(1.0, 0.25, wxSite) * uWeather;
  normal = normalize(normal - mat3(viewMatrix) * vec3(wxDir.x, 0.0, wxDir.y) * wxSlope);
`

const WX_BODY: Record<Weather, string> = {
  paint: WX_PAINT,
  clad: WX_PAINT + WX_CLAD,
  concrete: WX_CONCRETE,
  road: WX_ROAD,
  sand: WX_SAND,
}

/** Add procedural wear to a standard material. Clones need it applied again: three does not copy shader hooks. */
export function applyWeather(mat: THREE.MeshStandardMaterial, kind: Weather) {
  mat.userData.weather = kind
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, SURFACE)
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${WX_VERTEX_PARS}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${WX_VERTEX}`)
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${WX_COMMON}`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${WX_BODY[kind]}`)
  }
  mat.customProgramCacheKey = () => `weather-${kind}`
  mat.needsUpdate = true
}

const clay = (physical: string, health = '#d8d2c6', flow = '#262b33', thermal = '#1b1e26'): ModeColors => ({ physical, health, flow, thermal })

const SPECS = {
  // Equipment bodies
  white: { color: '#eceeea', roughness: 0.42, metalness: 0.15, body: true, envMapIntensity: 0.55, weather: 'paint' },
  cladding: { color: '#c6ccd1', roughness: 0.3, metalness: 0.85, body: true, envMapIntensity: 1.0, weather: 'clad' },
  silver: { color: '#d9dde0', roughness: 0.24, metalness: 0.95, body: true, envMapIntensity: 1.0, weather: 'paint' },
  dark: { color: '#3a4047', roughness: 0.5, metalness: 0.55, body: true, envMapIntensity: 0.7, weather: 'paint' },
  blue: { color: '#2c6a8f', roughness: 0.38, metalness: 0.35, body: true, envMapIntensity: 0.75, weather: 'paint' },
  casing: { color: '#2c6a8f', roughness: 0.38, metalness: 0.35, body: true, side: THREE.DoubleSide, envMapIntensity: 0.75, weather: 'paint' },
  red: { color: '#c63a2f', roughness: 0.45, metalness: 0.25, body: true, envMapIntensity: 0.6, weather: 'paint' },
  bronze: { color: '#b98a4a', roughness: 0.3, metalness: 0.9, body: true, envMapIntensity: 1.0 },
  // Structure on and around equipment
  steel: { color: clay('#8b929a', '#cfc9bd', '#2b3038', '#1f222b'), roughness: 0.55, metalness: 0.55, envMapIntensity: 0.55, weather: 'paint' },
  yellow: { color: clay('#f0b50c', '#d3ccbd', '#3a3f48', '#272a34'), roughness: 0.5, metalness: 0.2, envMapIntensity: 0.4, weather: 'paint' },
  grating: { color: clay('#737a81', '#c6c0b4', '#242930', '#1a1d25'), roughness: 0.7, metalness: 0.5, envMapIntensity: 0.4 },
  concrete: { color: clay('#cfc8ba', '#e0dbd0', '#1d2127', '#15171d'), roughness: 0.95, metalness: 0, envMapIntensity: 0.22, weather: 'concrete' },
  // Site
  ground: { color: clay('#dccaa8', '#e6dfd1', '#12161b', '#0c0d12'), roughness: 1, metalness: 0, envMapIntensity: 0.1, weather: 'sand' },
  pad: { color: clay('#d3c3a6', '#e1dace', '#161a20', '#101116'), roughness: 1, metalness: 0, envMapIntensity: 0.1, weather: 'concrete' },
  road: { color: clay('#6f6a64', '#cfc9be', '#0f1216', '#0a0b0f'), roughness: 0.95, metalness: 0, envMapIntensity: 0.14, weather: 'road' },
  marking: { color: clay('#e9e2d0', '#e9e4da', '#232830', '#191c24'), roughness: 0.9, metalness: 0, envMapIntensity: 0.2, weather: 'road' },
  sWhite: { color: clay('#e9e9e3', '#e4dfd5', '#272c34', '#1c1f27'), roughness: 0.45, metalness: 0.15, envMapIntensity: 0.5, weather: 'paint' },
  sSilver: { color: clay('#c3c9ce', '#d6d1c6', '#2a2f37', '#1e2129'), roughness: 0.3, metalness: 0.85, envMapIntensity: 1.0, weather: 'paint' },
  sDark: { color: clay('#454b52', '#bdb7ab', '#1c2026', '#15171d'), roughness: 0.55, metalness: 0.4, envMapIntensity: 0.5, weather: 'paint' },
  sRed: { color: clay('#c2392f', '#cdc6b9', '#2e2a2e', '#221f25'), roughness: 0.5, metalness: 0.2, envMapIntensity: 0.4, weather: 'paint' },
  sGreen: { color: clay('#5f8f72', '#cbc6b9', '#252b30', '#1b1f26'), roughness: 0.5, metalness: 0.2, envMapIntensity: 0.4, weather: 'paint' },
  bldg: { color: clay('#ece6d8', '#e9e4da', '#20252c', '#181a21'), roughness: 0.8, metalness: 0, envMapIntensity: 0.28, weather: 'paint' },
  roof: { color: clay('#b9bec2', '#d9d4c9', '#1b1f25', '#14161c'), roughness: 0.55, metalness: 0.5, envMapIntensity: 0.6, weather: 'paint' },
  glass: { color: clay('#27323b', '#b9b4a9', '#3d4854', '#262b36'), roughness: 0.12, metalness: 0.9, envMapIntensity: 1.0 },
  rubber: { color: clay('#22252a', '#b3ada1', '#0d0f12', '#0a0b0e'), roughness: 0.9, metalness: 0, envMapIntensity: 0.2 },
  // Things that light up after dark
  lamp: { color: clay('#efeadc', '#e4dfd5', '#272c34', '#1c1f27'), roughness: 0.5, metalness: 0.1, envMapIntensity: 0.4, emissive: '#ffcf94' },
  window: { color: clay('#27323b', '#b9b4a9', '#3d4854', '#262b36'), roughness: 0.12, metalness: 0.9, envMapIntensity: 1.0, emissive: '#ffc885' },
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
  if (spec.emissive) {
    mat.emissive.set(spec.emissive)
    mat.emissiveIntensity = 0
  }
  if (spec.weather) applyWeather(mat, spec.weather)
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
    const mat = MAT[key]
    // Gaining or losing a map changes the shader; swapping one prefiltered map for another does not.
    if (!mat.envMap !== !texture) mat.needsUpdate = true
    mat.envMap = texture
  }
}

/** Scale the reflections of every shared material, keeping their relative strengths. */
export function setEnvironmentStrength(k: number) {
  for (const key of Object.keys(MAT) as MatKey[]) MAT[key].envMapIntensity = ENV_BASE[key] * k
}

/** Brightness of the site lamps and of the lit windows. Zero in daylight and in the diagram views. */
export function setLampLevel(lamps: number, windows: number) {
  MAT.lamp.emissiveIntensity = lamps
  MAT.window.emissiveIntensity = windows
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
