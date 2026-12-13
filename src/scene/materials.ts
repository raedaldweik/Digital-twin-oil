import * as THREE from 'three'
import type { ViewMode } from '../sim/types'
import { detailTexture } from './detail'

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

export type Weather = 'paint' | 'clad' | 'panel' | 'roof' | 'concrete' | 'road' | 'sand' | 'grating'

/**
 * Surface wear. Flat colours read as a model; a real plant is sun-bleached,
 * rain-streaked, dented and dusty. The wear is computed in the shader from
 * position and from one shared detail texture, so nothing is downloaded and
 * nothing repeats visibly, and it fades out in the diagram views where colour
 * carries data.
 */
export const SURFACE = {
  /** 1 in the physical view, 0 in the diagram views. */
  uWeather: { value: 1 },
  uDust: { value: new THREE.Color('#c8b592') },
  uDetail: { value: detailTexture() as THREE.Texture },
}

const WX_VERTEX_PARS = /* glsl */ `
  varying vec3 vWxPos;
  varying float vWxY;
  varying vec3 vWxNrm;
  varying vec2 vWxUv;
`

// Patterns are laid out in object space so that wear stays fixed to parts that move or spin.
const WX_VERTEX = /* glsl */ `
  vWxY = (modelMatrix * vec4(transformed, 1.0)).y;
  vWxPos = transformed + vec3(modelMatrix[3].x, 0.0, modelMatrix[3].z) * 0.73;
  vWxNrm = objectNormal;
  vWxUv = uv;
`

const WX_COMMON = /* glsl */ `
  varying vec3 vWxPos;
  varying float vWxY;
  varying vec3 vWxNrm;
  varying vec2 vWxUv;
  uniform float uWeather;
  uniform vec3 uDust;
  uniform sampler2D uDetail;
  float wxHash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  // The detail texture projected along each axis and blended by which way the surface faces.
  vec3 wxWeights() {
    vec3 w = vWxNrm * vWxNrm;
    w = w * w + 1e-6;
    return w / (w.x + w.y + w.z);
  }
  vec4 wxTri(vec3 p, vec3 w) {
    return texture2D(uDetail, p.zy) * w.x + texture2D(uDetail, p.xz) * w.y + texture2D(uDetail, p.xy) * w.z;
  }
  // Tilt the shading normal by the slope of a height field given in metres.
  vec3 wxBump(vec3 n, float h, float facing) {
    vec3 p = -vViewPosition;
    vec3 dpdx = dFdx(p);
    vec3 dpdy = dFdy(p);
    vec3 r1 = cross(dpdy, n);
    vec3 r2 = cross(n, dpdx);
    float det = dot(dpdx, r1) * facing;
    vec3 grad = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
    // A surface seen exactly edge-on has no slope to work with; one bad pixel there would bloom across the frame.
    vec3 v = abs(det) * n - grad;
    float len = dot(v, v);
    return len > 0.0 && len < 1e30 ? v * inversesqrt(len) : n;
  }
`

// Painted and bare metal: rain streaks, blotchy fading, rust blooms, dust low down and on top, a slightly uneven skin.
const WX_PAINT = /* glsl */ `
  vec3 wxN = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
  vec3 wxW = wxWeights();
  vec4 wxM = wxTri(vWxPos * 0.14, wxW);
  vec4 wxF = wxTri(vWxPos * 0.9, wxW);
  float wxSide = 1.0 - abs(wxN.y);
  float wxGrime = clamp(smoothstep(0.55, 0.88, wxM.b) * wxSide * 0.6 + (wxM.g - 0.45) * 0.6, 0.0, 1.0);
  float wxLow = smoothstep(1.8, 0.0, vWxY);
  float wxDust = clamp(wxLow * 0.45 + max(wxN.y, 0.0) * 0.28 + (wxF.g - 0.5) * 0.25, 0.0, 1.0) * uWeather;
  // Rust comes as clusters of small chips, mostly where rain runs and near the ground, never as whole panels.
  float wxRust = smoothstep(0.6, 0.78, wxF.g) * smoothstep(0.66, 0.9, wxM.g * 0.55 + wxM.b * 0.45 + wxLow * 0.2) * wxSide * uWeather;
  // Dark paint hides rust until it is far gone.
  wxRust *= 0.3 + 0.7 * smoothstep(0.04, 0.3, dot(diffuseColor.rgb, vec3(0.3333)));
  diffuseColor.rgb *= 1.0 - uWeather * (0.2 * wxGrime + 0.1 * (wxF.g - 0.5) + 0.05 * (wxF.r - 0.5));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.27, 0.15, 0.085) * (0.7 + 0.6 * wxF.r), wxRust * 0.42);
  diffuseColor.rgb = mix(diffuseColor.rgb, uDust * (0.5 + 0.5 * dot(diffuseColor.rgb, vec3(0.3333))), wxDust * 0.45);
  roughnessFactor = clamp(roughnessFactor + uWeather * (wxGrime * 0.2 + (wxF.g - 0.5) * 0.3 + (wxF.r - 0.5) * 0.12) + wxDust * 0.3 + wxRust * 0.35, 0.04, 1.0);
  metalnessFactor *= 1.0 - wxDust * 0.55 - wxRust * 0.6;
  float wxH = (wxF.g * 0.0028 + wxF.r * 0.0008 + wxM.g * 0.03 - wxRust * 0.0015) * uWeather;
`

// Sheet-metal cladding: courses of sheets with lapped joints. No sheet is quite flat, so each one reflects a little differently.
const WX_CLAD = /* glsl */ `
  vec2 wxS = vWxUv / vec2(1.25, 1.0);
  vec2 wxSw = fwidth(wxS);
  wxS.x += wxHash(vec2(floor(wxS.y), 7.0));
  vec2 wxCell = floor(wxS);
  vec2 wxFr = fract(wxS);
  float wxId = wxHash(wxCell + 0.5);
  float wxFar = clamp(1.0 - max(wxSw.x, wxSw.y) * 3.0, 0.0, 1.0);
  vec2 wxEdge = min(wxFr, 1.0 - wxFr) * vec2(1.25, 1.0);
  vec2 wxEw = max(wxSw * vec2(1.25, 1.0) * 1.2, vec2(0.012));
  float wxSeam = max(1.0 - smoothstep(0.0, wxEw.x, wxEdge.x), 1.0 - smoothstep(0.0, wxEw.y, wxEdge.y)) * wxFar;
  vec2 wxDome = 1.0 - (wxFr * 2.0 - 1.0) * (wxFr * 2.0 - 1.0);
  wxH += ((wxId - 0.5) * 0.02 * wxDome.x * wxDome.y - wxSeam * 0.004) * wxFar * uWeather;
  diffuseColor.rgb *= 1.0 + uWeather * ((wxHash(wxCell + 19.5) - 0.5) * 0.07 * wxFar - wxSeam * 0.3);
  roughnessFactor = clamp(roughnessFactor + uWeather * ((wxId - 0.5) * 0.14 * wxFar + wxSeam * 0.3), 0.04, 1.0);
`

// Wall panels: a joint every 1.2 m.
const WX_PANEL = /* glsl */ `
  float wxPj = vWxUv.x / 1.2;
  float wxPw = fwidth(wxPj);
  float wxPs = (1.0 - smoothstep(0.0, max(wxPw * 1.5, 0.012), abs(fract(wxPj + 0.5) - 0.5))) * clamp(1.0 - wxPw * 4.0, 0.0, 1.0) * wxSide;
  diffuseColor.rgb *= 1.0 - uWeather * wxPs * 0.32;
  wxH -= wxPs * 0.006 * uWeather;
`

// Standing-seam roof sheet.
const WX_ROOF = /* glsl */ `
  float wxRj = vWxUv.x / 0.45;
  float wxRw = fwidth(wxRj);
  float wxRs = (1.0 - smoothstep(0.0, max(wxRw * 1.5, 0.05), abs(fract(wxRj + 0.5) - 0.5))) * clamp(1.0 - wxRw * 3.0, 0.0, 1.0);
  diffuseColor.rgb *= 1.0 + uWeather * wxRs * 0.14;
  wxH += wxRs * 0.02 * uWeather;
`

const WX_BUMP = /* glsl */ `
  normal = wxBump(normal, wxH, faceDirection);
`

// Concrete: mottling, pores, stains, hairline cracks, expansion joints on slabs, sand settling on top.
const WX_CONCRETE = /* glsl */ `
  vec3 wxN = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
  vec3 wxW = wxWeights();
  vec4 wxM = wxTri(vWxPos * 0.09, wxW);
  vec4 wxF = wxTri(vWxPos * 0.7, wxW);
  float wxUp = smoothstep(0.6, 0.9, wxN.y);
  vec2 wxG = vWxPos.xz / 6.0;
  vec2 wxGw = fwidth(wxG);
  vec2 wxGd = abs(fract(wxG + 0.5) - 0.5);
  vec2 wxJ = (1.0 - smoothstep(vec2(0.0), max(wxGw * 1.5, vec2(0.004)), wxGd)) * clamp(1.0 - wxGw * 5.0, 0.0, 1.0);
  float wxJoint = max(wxJ.x, wxJ.y) * wxUp;
  float wxStain = smoothstep(0.55, 0.82, wxM.g);
  float wxRun = smoothstep(0.5, 0.85, wxM.b) * (1.0 - wxUp);
  float wxPore = (1.0 - smoothstep(0.0, 0.1, wxF.a)) * smoothstep(0.35, 0.7, wxM.r);
  float wxCrack = (1.0 - smoothstep(0.0, 0.016, abs(wxM.g - 0.47))) * smoothstep(0.6, 0.8, wxM.b);
  diffuseColor.rgb *= 1.0 - uWeather * (0.22 * (wxF.g - 0.5) + 0.08 * (wxF.r - 0.5) + 0.16 * wxStain * wxUp + 0.42 * wxJoint + 0.18 * wxRun + 0.3 * wxCrack + 0.14 * wxPore);
  diffuseColor.rgb = mix(diffuseColor.rgb, uDust, uWeather * wxUp * (0.08 + 0.24 * wxM.g));
  float wxH = (wxF.g * 0.005 + wxF.r * 0.0015 - wxPore * 0.003 - wxJoint * 0.012 - wxCrack * 0.004) * uWeather;
  normal = wxBump(normal, wxH, faceDirection);
`

// Asphalt and road paint: aggregate, worn wheel paths, hairline cracks, a little sand blown across in long wisps.
const WX_ROAD = /* glsl */ `
  vec2 wxP = vWxPos.xz;
  vec4 wxM = texture2D(uDetail, wxP * 0.045);
  vec4 wxF = texture2D(uDetail, wxP * 0.55);
  float wxWisp = texture2D(uDetail, vec2(dot(wxP, vec2(-0.51, 0.86)), dot(wxP, vec2(0.86, 0.51))) * 0.021).b;
  float wxCrack = (1.0 - smoothstep(0.0, 0.012, abs(wxM.g - 0.5))) * smoothstep(0.6, 0.85, wxM.b);
  diffuseColor.rgb *= 1.0 + uWeather * (0.34 * (wxF.a - 0.45) + 0.16 * (wxF.r - 0.5) + 0.14 * (wxM.g - 0.5) - 0.45 * wxCrack);
  float wxDrift = 0.06 + 0.07 * smoothstep(0.45, 0.95, wxWisp) + 0.1 * (wxM.g - 0.5) + 0.05 * (wxF.g - 0.5);
  diffuseColor.rgb = mix(diffuseColor.rgb, uDust, uWeather * clamp(wxDrift, 0.0, 1.0));
  float wxH = (wxF.a * 0.005 + wxF.r * 0.0015 - wxCrack * 0.005) * uWeather;
  normal = wxBump(normal, wxH, 1.0);
`

// The ground: wind-rippled sand outside the fence, compacted stony fill inside it.
const WX_SAND = /* glsl */ `
  vec2 wxP = vWxPos.xz;
  vec2 wxDir = vec2(0.86, 0.51);
  vec4 wxL = texture2D(uDetail, wxP * 0.0031);
  vec4 wxM = texture2D(uDetail, wxP * 0.043);
  vec4 wxF = texture2D(uDetail, wxP * 0.61);
  float wxSite = 1.0 - smoothstep(0.0, 30.0, max(abs(wxP.x + 6.0) - 142.0, abs(wxP.y - 2.0) - 100.0));
  diffuseColor.rgb *= 1.0 + uWeather * ((wxL.g - 0.5) * 0.22 + (wxM.g - 0.5) * 0.12 + (wxF.g - 0.5) * 0.12 + (wxF.r - 0.5) * 0.1);
  // Graded fill is greyer than the dunes, and darker where traffic and spills have worked into it.
  vec3 wxFill = vec3(dot(diffuseColor.rgb, vec3(0.3333))) * vec3(1.0, 0.985, 0.95) * 0.86;
  diffuseColor.rgb = mix(diffuseColor.rgb, wxFill, wxSite * 0.6 * uWeather);
  diffuseColor.rgb *= 1.0 - uWeather * wxSite * 0.18 * smoothstep(0.42, 0.75, wxM.g * 0.55 + wxL.r * 0.45);
  float wxStone = 1.0 - smoothstep(0.03, 0.16, wxF.a);
  diffuseColor.rgb *= 1.0 - uWeather * wxStone * mix(0.1, 0.42, wxSite);
  float wxPh = dot(wxP, wxDir) * 7.0 + (wxM.g - 0.5) * 16.0 + (wxF.g - 0.5) * 3.0;
  float wxRip = cos(wxPh) * clamp(1.0 - fwidth(wxPh) * 0.5, 0.0, 1.0) * (1.0 - wxSite);
  float wxH = (wxF.g * 0.03 + wxF.r * 0.006 - wxStone * 0.012 * wxSite + wxRip * 0.012 + (wxM.g * 0.3 + wxL.g * 1.8) * (1.0 - wxSite)) * uWeather;
  normal = wxBump(normal, wxH, 1.0);
`

// Open bar grating: bearing bars with cross rods, dark where you see through it.
const WX_GRATING = /* glsl */ `
  vec2 wxS = vWxUv / vec2(0.1, 0.036);
  vec2 wxSw = fwidth(wxS);
  vec2 wxFr = abs(fract(wxS) - 0.5);
  float wxSlot = (1.0 - smoothstep(0.34 - wxSw.x, 0.34 + wxSw.x, wxFr.x)) * (1.0 - smoothstep(0.3 - wxSw.y, 0.3 + wxSw.y, wxFr.y));
  wxSlot = mix(wxSlot, 0.41, clamp(max(wxSw.x, wxSw.y) * 1.6, 0.0, 1.0)) * uWeather;
  diffuseColor.rgb *= 1.0 - wxSlot * 0.88;
  roughnessFactor = min(1.0, roughnessFactor + wxSlot * 0.3);
  metalnessFactor *= 1.0 - wxSlot;
`

const WX_BODY: Record<Weather, string> = {
  paint: WX_PAINT + WX_BUMP,
  clad: WX_PAINT + WX_CLAD + WX_BUMP,
  panel: WX_PAINT + WX_PANEL + WX_BUMP,
  roof: WX_PAINT + WX_ROOF + WX_BUMP,
  concrete: WX_CONCRETE,
  road: WX_ROAD,
  sand: WX_SAND,
  grating: WX_GRATING,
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
  silver: { color: '#d9dde0', roughness: 0.24, metalness: 0.95, body: true, envMapIntensity: 1.0, weather: 'clad' },
  dark: { color: '#59626c', roughness: 0.55, metalness: 0.3, body: true, envMapIntensity: 0.7, weather: 'paint' },
  blue: { color: '#2c6a8f', roughness: 0.38, metalness: 0.35, body: true, envMapIntensity: 0.75, weather: 'paint' },
  casing: { color: '#2c6a8f', roughness: 0.38, metalness: 0.35, body: true, side: THREE.DoubleSide, envMapIntensity: 0.75, weather: 'paint' },
  red: { color: '#c63a2f', roughness: 0.45, metalness: 0.25, body: true, envMapIntensity: 0.6, weather: 'paint' },
  bronze: { color: '#b98a4a', roughness: 0.3, metalness: 0.9, body: true, envMapIntensity: 1.0 },
  // Structure on and around equipment
  steel: { color: clay('#8b929a', '#cfc9bd', '#2b3038', '#1f222b'), roughness: 0.55, metalness: 0.55, envMapIntensity: 0.55, weather: 'paint' },
  yellow: { color: clay('#f0b50c', '#d3ccbd', '#3a3f48', '#272a34'), roughness: 0.5, metalness: 0.2, envMapIntensity: 0.4, weather: 'paint' },
  grating: { color: clay('#8d949a', '#c6c0b4', '#242930', '#1a1d25'), roughness: 0.6, metalness: 0.6, envMapIntensity: 0.5, weather: 'grating' },
  concrete: { color: clay('#c9c5bc', '#e0dbd0', '#1d2127', '#15171d'), roughness: 0.95, metalness: 0, envMapIntensity: 0.22, weather: 'concrete' },
  // Site
  ground: { color: clay('#bfb49c', '#e6dfd1', '#12161b', '#0c0d12'), roughness: 1, metalness: 0, envMapIntensity: 0.1, weather: 'sand' },
  pad: { color: clay('#cfc8b9', '#e1dace', '#161a20', '#101116'), roughness: 1, metalness: 0, envMapIntensity: 0.1, weather: 'concrete' },
  road: { color: clay('#56534f', '#cfc9be', '#0f1216', '#0a0b0f'), roughness: 0.95, metalness: 0, envMapIntensity: 0.14, weather: 'road' },
  marking: { color: clay('#e9e2d0', '#e9e4da', '#232830', '#191c24'), roughness: 0.9, metalness: 0, envMapIntensity: 0.2, weather: 'road' },
  sWhite: { color: clay('#e9e9e3', '#e4dfd5', '#272c34', '#1c1f27'), roughness: 0.45, metalness: 0.15, envMapIntensity: 0.5, weather: 'paint' },
  sSilver: { color: clay('#c3c9ce', '#d6d1c6', '#2a2f37', '#1e2129'), roughness: 0.3, metalness: 0.85, envMapIntensity: 1.0, weather: 'clad' },
  sDark: { color: clay('#454b52', '#bdb7ab', '#1c2026', '#15171d'), roughness: 0.55, metalness: 0.4, envMapIntensity: 0.5, weather: 'paint' },
  sRed: { color: clay('#c2392f', '#cdc6b9', '#2e2a2e', '#221f25'), roughness: 0.5, metalness: 0.2, envMapIntensity: 0.4, weather: 'paint' },
  sGreen: { color: clay('#5f8f72', '#cbc6b9', '#252b30', '#1b1f26'), roughness: 0.5, metalness: 0.2, envMapIntensity: 0.4, weather: 'paint' },
  bldg: { color: clay('#ece6d8', '#e9e4da', '#20252c', '#181a21'), roughness: 0.8, metalness: 0, envMapIntensity: 0.28, weather: 'panel' },
  roof: { color: clay('#b9bec2', '#d9d4c9', '#1b1f25', '#14161c'), roughness: 0.55, metalness: 0.5, envMapIntensity: 0.6, weather: 'roof' },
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
