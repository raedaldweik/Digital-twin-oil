import * as THREE from 'three'
import type { ViewMode } from '../sim/types'
import { detailTexture } from './detail'
import { LAMPLIGHT, LAMP_FRAGMENT, LAMP_PARS_FRAGMENT, LAMP_PARS_VERTEX, LAMP_VERTEX } from './lampLight'
import { SCANS, SCAN_MEAN, type ScanKey } from './textures'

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

export type Weather = 'paint' | 'fresh' | 'clad' | 'panel' | 'roof' | 'concrete' | 'tank' | 'road' | 'sand' | 'grating' | 'media' | 'balls' | 'pack'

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
  varying mat3 vWxNM;
`

// Patterns are laid out in object space so that wear stays fixed to parts that move or spin.
const WX_VERTEX = /* glsl */ `
  vWxY = (modelMatrix * vec4(transformed, 1.0)).y;
  vWxPos = transformed + vec3(modelMatrix[3].x, 0.0, modelMatrix[3].z) * 0.73;
  vWxNrm = objectNormal;
  vWxUv = uv;
  vWxNM = normalMatrix;
`

const WX_COMMON = /* glsl */ `
  varying vec3 vWxPos;
  varying float vWxY;
  varying vec3 vWxNrm;
  varying vec2 vWxUv;
  varying mat3 vWxNM;
  uniform float uWeather;
  uniform vec3 uDust;
  uniform sampler2D uDetail;
  float wxHash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  // Three projections, one along each axis, blended by which way the surface faces.
  vec3 wxWeights() {
    vec3 w = vWxNrm * vWxNrm;
    w = w * w + 1e-6;
    return w / (w.x + w.y + w.z);
  }
  vec4 wxTri(vec3 p, vec3 w) {
    return texture2D(uDetail, p.zy) * w.x + texture2D(uDetail, p.xz) * w.y + texture2D(uDetail, p.xy) * w.z;
  }
  vec3 wxTriA(sampler2D t, vec3 p, vec3 w) {
    return texture2D(t, p.zy).rgb * w.x + texture2D(t, p.xz).rgb * w.y + texture2D(t, p.xy).rgb * w.z;
  }
  // A scanned normal map through the same three projections. Returns the object-space normal, and the roughness in w.
  vec4 wxTriN(sampler2D t, vec3 p, vec3 w, vec3 n, float k) {
    vec4 sx = texture2D(t, p.zy);
    vec4 sy = texture2D(t, p.xz);
    vec4 sz = texture2D(t, p.xy);
    vec2 tx = (sx.xy * 2.0 - 1.0) * k;
    vec2 ty = (sy.xy * 2.0 - 1.0) * k;
    vec2 tz = (sz.xy * 2.0 - 1.0) * k;
    vec3 nx = vec3(n.x, n.y + tx.y, n.z + tx.x);
    vec3 ny = vec3(n.x + ty.x, n.y, n.z + ty.y);
    vec3 nz = vec3(n.x + tz.x, n.y + tz.y, n.z);
    return vec4(normalize(nx * w.x + ny * w.y + nz * w.z), sx.b * w.x + sy.b * w.y + sz.b * w.z);
  }
  vec3 wxObjectNormal() {
    return vWxNrm / max(length(vWxNrm), 1e-5);
  }
  vec3 wxToView(vec3 n, float facing) {
    vec3 v = normalize(vWxNM * n);
    #ifdef DOUBLE_SIDED
      v *= facing;
    #endif
    return v;
  }
  // A scanned normal map laid out by the texture coordinates, for surfaces whose pattern has a direction.
  vec3 wxUvNormal(vec3 n, vec2 uv, vec2 t) {
    vec3 q0 = dFdx(-vViewPosition);
    vec3 q1 = dFdy(-vViewPosition);
    vec2 st0 = dFdx(uv);
    vec2 st1 = dFdy(uv);
    vec3 q1perp = cross(q1, n);
    vec3 q0perp = cross(n, q0);
    vec3 T = q1perp * st0.x + q0perp * st1.x;
    vec3 B = q1perp * st0.y + q0perp * st1.y;
    float det = max(dot(T, T), dot(B, B));
    float scale = det == 0.0 ? 0.0 : inversesqrt(det);
    return normalize(T * (t.x * scale) + B * (t.y * scale) + n * sqrt(max(1.0 - dot(t, t), 0.05)));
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

const vec3 = (v: [number, number, number]) => `vec3(${v.map((x) => x.toFixed(4)).join(', ')})`
const lum = (v: [number, number, number]) => ((v[0] + v[1] + v[2]) / 3).toFixed(4)

/*
 * Painted and bare metal. The scan is a painted steel sheet going to rust:
 * its orange patches say where paint has failed, the rest how paint fades and
 * what its skin feels like. On top come rain streaks and dust, low down and
 * on flat tops. WX_RUST and WX_STAIN set how much of the failure shows as
 * rust (carbon steel) or only as dull staining (aluminium cladding).
 */
const WX_PAINT = /* glsl */ `
  vec3 wxN = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
  vec3 wxW = wxWeights();
  vec4 wxM = wxTri(vWxPos * 0.14, wxW);
  vec3 wxQ = vWxPos * 0.42;
  vec3 wxT = wxTriA(uPaintA, wxQ, wxW);
  vec4 wxS = wxTriN(uPaintN, wxQ, wxW, wxObjectNormal(), 0.5 * uWeather);
  float wxSide = 1.0 - abs(wxN.y);
  float wxLow = smoothstep(1.8, 0.0, vWxY);
  float wxGrime = clamp(smoothstep(0.55, 0.88, wxM.b) * wxSide * 0.6 + (wxM.g - 0.45) * 0.6, 0.0, 1.0);
  float wxDust = clamp(wxLow * 0.45 + max(wxN.y, 0.0) * 0.28 + (wxM.r - 0.5) * 0.2, 0.0, 1.0) * uWeather;
  float wxOrange = smoothstep(0.02, 0.15, wxT.r - wxT.b * 1.55);
  // Failure takes hold in patches, mostly where rain runs and near the ground, never over a whole machine.
  float wxTaken = smoothstep(0.6, 0.9, wxM.g * 0.55 + wxM.b * 0.45 + wxLow * 0.22) * wxSide * uWeather;
  float wxRust = wxOrange * wxTaken * WX_RUST;
  // Dark paint hides rust until it is far gone.
  wxRust *= 0.35 + 0.65 * smoothstep(0.04, 0.3, dot(diffuseColor.rgb, vec3(0.3333)));
  float wxFade = clamp(dot(wxT, vec3(0.3333)) / 0.19, 0.74, 1.16);
  diffuseColor.rgb *= 1.0 - uWeather * (0.2 * wxGrime + 0.05 * (wxM.r - 0.5)) - wxOrange * wxTaken * WX_STAIN;
  diffuseColor.rgb *= mix(1.0, wxFade, 0.5 * uWeather * (1.0 - wxOrange));
  diffuseColor.rgb = mix(diffuseColor.rgb, wxT * vec3(0.9, 0.78, 0.7), wxRust * 0.8);
  diffuseColor.rgb = mix(diffuseColor.rgb, uDust * (0.5 + 0.5 * dot(diffuseColor.rgb, vec3(0.3333))), wxDust * 0.45);
  roughnessFactor = clamp(roughnessFactor + uWeather * (wxGrime * 0.2 + (wxS.w - 0.8) * 0.5) + wxDust * 0.3 + wxRust * 0.35, 0.04, 1.0);
  metalnessFactor *= 1.0 - wxDust * 0.55 - wxRust * 0.7;
  normal = wxToView(wxS.xyz, faceDirection);
  float wxH = (wxM.g * 0.03 - wxRust * 0.0015) * uWeather;
`

// Sheet-metal cladding: courses of sheets with lapped joints. No sheet is quite flat, so each one reflects a little differently.
const WX_CLAD = /* glsl */ `
  vec2 wxC = vWxUv / vec2(1.25, 1.0);
  vec2 wxCw = fwidth(wxC);
  wxC.x += wxHash(vec2(floor(wxC.y), 7.0));
  vec2 wxCell = floor(wxC);
  vec2 wxFr = fract(wxC);
  float wxId = wxHash(wxCell + 0.5);
  float wxFar = clamp(1.0 - max(wxCw.x, wxCw.y) * 3.0, 0.0, 1.0);
  vec2 wxEdge = min(wxFr, 1.0 - wxFr) * vec2(1.25, 1.0);
  vec2 wxEw = max(wxCw * vec2(1.25, 1.0) * 1.2, vec2(0.012));
  float wxSeam = max(1.0 - smoothstep(0.0, wxEw.x, wxEdge.x), 1.0 - smoothstep(0.0, wxEw.y, wxEdge.y)) * wxFar;
  vec2 wxDome = 1.0 - (wxFr * 2.0 - 1.0) * (wxFr * 2.0 - 1.0);
  wxH += ((wxId - 0.5) * 0.02 * wxDome.x * wxDome.y - wxSeam * 0.004) * wxFar * uWeather;
  diffuseColor.rgb *= 1.0 + uWeather * ((wxHash(wxCell + 19.5) - 0.5) * 0.07 * wxFar - wxSeam * 0.3);
  roughnessFactor = clamp(roughnessFactor + uWeather * ((wxId - 0.5) * 0.14 * wxFar + wxSeam * 0.3), 0.04, 1.0);
`

const WX_BUMP = /* glsl */ `
  normal = wxBump(normal, wxH, faceDirection);
`

// Profiled steel sheeting on walls and roofs, laid out by the texture coordinates so that its ribs run up the wall.
const WX_SHEET = /* glsl */ `
  vec3 wxN = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
  vec3 wxW = wxWeights();
  vec4 wxM = wxTri(vWxPos * 0.14, wxW);
  float wxSide = 1.0 - abs(wxN.y);
  vec2 wxU = vWxUv * WX_PITCH;
  vec3 wxT = texture2D(uSheetA, wxU).rgb / ${vec3(SCAN_MEAN.sheet.rgb)};
  vec4 wxS = texture2D(uSheetN, wxU);
  float wxLow = smoothstep(1.8, 0.0, vWxY);
  float wxGrime = clamp(smoothstep(0.55, 0.88, wxM.b) * wxSide * 0.7 + (wxM.g - 0.45) * 0.6, 0.0, 1.0);
  float wxDust = clamp(wxLow * 0.5 + max(wxN.y, 0.0) * 0.3 + (wxM.r - 0.5) * 0.2, 0.0, 1.0) * uWeather;
  // A horizontal lap where one length of sheet ends and the next begins.
  float wxLapV = vWxUv.y / 3.2;
  float wxLap = (1.0 - smoothstep(0.0, max(fwidth(wxLapV) * 1.5, 0.006), abs(fract(wxLapV + 0.5) - 0.5))) * clamp(1.0 - fwidth(wxLapV) * 6.0, 0.0, 1.0) * wxSide;
  diffuseColor.rgb *= mix(vec3(1.0), clamp(wxT, 0.55, 1.35), uWeather);
  diffuseColor.rgb *= 1.0 - uWeather * (0.22 * wxGrime + 0.3 * wxLap);
  diffuseColor.rgb = mix(diffuseColor.rgb, uDust * (0.5 + 0.5 * dot(diffuseColor.rgb, vec3(0.3333))), wxDust * 0.45);
  roughnessFactor = clamp(roughnessFactor + uWeather * (wxGrime * 0.2 + (wxS.b - ${SCAN_MEAN.sheet.rough.toFixed(2)}) * 0.5) + wxDust * 0.3, 0.04, 1.0);
  metalnessFactor *= 1.0 - wxDust * 0.55;
  normal = wxUvNormal(normal, wxU, (wxS.xy * 2.0 - 1.0) * uWeather);
`

// Concrete: the scan gives the grain, pores and trowel marks; on top come stains, runs, expansion joints on slabs and settled sand.
const WX_CONCRETE = /* glsl */ `
  vec3 wxN = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
  vec3 wxW = wxWeights();
  vec4 wxM = wxTri(vWxPos * 0.09, wxW);
  vec3 wxQ = vWxPos * 0.37;
  vec3 wxT = wxTriA(uConcreteA, wxQ, wxW) / ${lum(SCAN_MEAN.concrete.rgb)};
  vec4 wxS = wxTriN(uConcreteN, wxQ, wxW, wxObjectNormal(), 0.9 * uWeather);
  float wxUp = smoothstep(0.6, 0.9, wxN.y);
  vec2 wxG = vWxPos.xz / 6.0;
  vec2 wxGw = fwidth(wxG);
  vec2 wxGd = abs(fract(wxG + 0.5) - 0.5);
  vec2 wxJ = (1.0 - smoothstep(vec2(0.0), max(wxGw * 1.5, vec2(0.004)), wxGd)) * clamp(1.0 - wxGw * 5.0, 0.0, 1.0);
  float wxJoint = max(wxJ.x, wxJ.y) * wxUp;
  float wxStain = smoothstep(0.55, 0.82, wxM.g);
  float wxRun = smoothstep(0.5, 0.85, wxM.b) * (1.0 - wxUp);
  diffuseColor.rgb *= mix(vec3(1.0), clamp(wxT, 0.5, 1.45), uWeather);
  diffuseColor.rgb *= 1.0 - uWeather * (0.16 * wxStain * wxUp + 0.42 * wxJoint + 0.2 * wxRun + 0.1 * (wxM.r - 0.5));
  diffuseColor.rgb = mix(diffuseColor.rgb, uDust, uWeather * wxUp * (0.08 + 0.24 * wxM.g));
  roughnessFactor = clamp(roughnessFactor + (wxS.w - ${SCAN_MEAN.concrete.rough.toFixed(2)}) * 0.6 * uWeather, 0.3, 1.0);
  normal = wxToView(wxS.xyz, faceDirection);
  normal = wxBump(normal, -wxJoint * 0.012 * uWeather, faceDirection);
`

// A tank wall is cast in lifts, one ring on top of the last. Every joint between two pours shows, and no two pours are quite the same grey.
const WX_LIFTS = /* glsl */ `
  float wxLy = vWxPos.y / 3.7;
  float wxLw = fwidth(wxLy);
  float wxLift = (1.0 - smoothstep(0.0, max(wxLw * 1.5, 0.014), abs(fract(wxLy + 0.5) - 0.5))) * clamp(1.0 - wxLw * 4.0, 0.0, 1.0) * (1.0 - wxUp);
  float wxPour = wxHash(vec2(floor(wxLy), 3.0)) - 0.5;
  diffuseColor.rgb *= 1.0 - uWeather * (0.2 * wxLift + 0.08 * wxPour * (1.0 - wxUp));
  normal = wxBump(normal, -wxLift * 0.01 * uWeather, faceDirection);
`

// Asphalt and road paint. Two laps of the scan at different sizes and angles are traded against each other, so its long cracks never line up.
const WX_ROAD = /* glsl */ `
  vec2 wxP = vWxPos.xz;
  vec4 wxM = texture2D(uDetail, wxP * 0.045);
  vec2 wxP1 = wxP * 0.29;
  vec2 wxP2 = vec2(wxP.x * 0.809 + wxP.y * 0.588, wxP.y * 0.809 - wxP.x * 0.588) * 0.17 + 0.37;
  float wxK = smoothstep(0.38, 0.62, wxM.g);
  vec3 wxT = mix(texture2D(uAsphaltA, wxP1).rgb, texture2D(uAsphaltA, wxP2).rgb, wxK) / ${lum(SCAN_MEAN.asphalt.rgb)};
  vec4 wxS1 = texture2D(uAsphaltN, wxP1);
  vec4 wxS2 = texture2D(uAsphaltN, wxP2);
  vec2 wxT1 = wxS1.xy * 2.0 - 1.0;
  vec2 wxT2 = wxS2.xy * 2.0 - 1.0;
  wxT2 = vec2(wxT2.x * 0.809 - wxT2.y * 0.588, wxT2.x * 0.588 + wxT2.y * 0.809);
  vec2 wxTn = mix(wxT1, wxT2, wxK) * uWeather;
  float wxWisp = texture2D(uDetail, vec2(dot(wxP, vec2(-0.51, 0.86)), dot(wxP, vec2(0.86, 0.51))) * 0.021).b;
  diffuseColor.rgb *= mix(vec3(1.0), clamp(wxT, 0.35, 1.7), uWeather);
  diffuseColor.rgb *= 1.0 + uWeather * 0.14 * (wxM.g - 0.5);
  float wxDrift = 0.06 + 0.07 * smoothstep(0.45, 0.95, wxWisp) + 0.1 * (wxM.g - 0.5);
  diffuseColor.rgb = mix(diffuseColor.rgb, uDust, uWeather * clamp(wxDrift, 0.0, 1.0));
  roughnessFactor = clamp(roughnessFactor + (mix(wxS1.b, wxS2.b, wxK) - ${SCAN_MEAN.asphalt.rough.toFixed(2)}) * 0.5 * uWeather, 0.3, 1.0);
  normal = wxToView(normalize(vec3(wxTn.x, 1.0, wxTn.y)), 1.0);
`

// The ground. Outside the fence, open desert as it looks from the air: pale sand laid out in long wind streaks, greyer gravel
// flats, and ripples a hand's breadth apart that only show from close by. Inside it, scanned gravelly fill.
const WX_SAND = /* glsl */ `
  vec2 wxP = vWxPos.xz;
  vec4 wxL = texture2D(uDetail, wxP * 0.0031);
  vec4 wxM = texture2D(uDetail, wxP * 0.043);
  // Along the wind and across it.
  // The streaks wander: a slow noise bends them, so that no two run alike and nothing repeats.
  vec2 wxWd = vec2(dot(wxP, vec2(0.906, 0.423)), dot(wxP, vec2(-0.423, 0.906))) + (wxL.rg - 0.5) * 260.0;
  vec4 wxSt = texture2D(uDetail, wxWd * vec2(0.00047, 0.0027));
  vec4 wxSu = texture2D(uDetail, vec2(wxWd.x * 0.966 - wxWd.y * 0.259, wxWd.y * 0.966 + wxWd.x * 0.259) * vec2(0.0013, 0.0071) + 0.37);
  // Graded fill covers the whole fenced terminal, from the inlet end to the shore.
  float wxSite = 1.0 - smoothstep(0.0, 18.0, max(abs(wxP.x - 71.0) - 216.0, abs(wxP.y - 64.5) - 158.0));
  // Seen from any distance the ripples average away, as they do in life: big ripples are what make a model look like a model.
  vec2 wxPa = wxP * 0.26;
  vec3 wxDa = texture2D(uDuneA, wxPa).rgb / ${lum(SCAN_MEAN.dune.rgb)};
  vec2 wxDn = (texture2D(uDuneN, wxPa).xy * 2.0 - 1.0) * 0.8;
  vec2 wxPf = wxP * 0.31;
  vec2 wxPg = vec2(wxP.x * 0.766 + wxP.y * 0.643, wxP.y * 0.766 - wxP.x * 0.643) * 0.083 + 0.21;
  float wxK = smoothstep(0.35, 0.65, wxM.r);
  vec3 wxFa = mix(texture2D(uFillA, wxPf).rgb, texture2D(uFillA, wxPg).rgb, wxK) / ${lum(SCAN_MEAN.fill.rgb)};
  vec2 wxF1 = texture2D(uFillN, wxPf).xy * 2.0 - 1.0;
  vec2 wxF2 = texture2D(uFillN, wxPg).xy * 2.0 - 1.0;
  vec2 wxFn = mix(wxF1, vec2(wxF2.x * 0.766 - wxF2.y * 0.643, wxF2.x * 0.643 + wxF2.y * 0.766), wxK);
  // The sand keeps its colour; the scan only shades it.
  float wxDune = clamp(dot(wxDa, vec3(0.3333)), 0.6, 1.4);
  float wxTone = (wxL.g - 0.5) * 0.16 + (wxSt.r - 0.5) * 0.16 + (wxSu.g - 0.5) * 0.07 + (wxM.g - 0.5) * 0.05;
  vec3 wxSandCol = diffuseColor.rgb * (1.0 + uWeather * wxTone) * mix(1.0, wxDune, uWeather);
  // Where the wind has stripped the sand a grey gravel pavement is left.
  float wxGravel = smoothstep(0.46, 0.74, wxL.b * 0.55 + wxSt.b * 0.45) * uWeather;
  wxSandCol = mix(wxSandCol, vec3(dot(wxSandCol, vec3(0.3333))) * vec3(0.98, 0.955, 0.91) * 0.88, wxGravel * 0.6);
  // Graded fill is greyer than the desert, and darker where traffic and spills have worked into it.
  float wxFl = clamp(dot(wxFa, vec3(0.3333)), 0.45, 1.6);
  vec3 wxFillCol = vec3(dot(diffuseColor.rgb, vec3(0.3333))) * vec3(1.0, 0.972, 0.915) * 0.86 * mix(vec3(1.0), mix(vec3(wxFl), clamp(wxFa, 0.3, 1.8), 0.05), uWeather);
  wxFillCol *= 1.0 - uWeather * 0.2 * smoothstep(0.42, 0.75, wxM.g * 0.55 + wxL.r * 0.45);
  diffuseColor.rgb = mix(wxSandCol, wxFillCol, wxSite * mix(0.6, 1.0, uWeather));
  vec2 wxTn = mix(wxDn * (1.0 - 0.6 * wxGravel), wxFn * 1.1, wxSite) * uWeather;
  normal = wxToView(normalize(vec3(wxTn.x, 1.0, wxTn.y)), 1.0);
  // Low swells and drifts, a metre or two high over hundreds of metres.
  float wxH = (wxM.g * 0.06 + wxL.g * 1.3) * (1.0 - wxSite) * uWeather;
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

// Granular fill inside vessels: adsorbent beads, ceramic balls, random packing. The gravel scan gives the grain at
// whatever size WX_GRAIN asks for. Above uWetY the bed is loaded, and takes the colour it is given.
const WX_MEDIA = /* glsl */ `
  vec3 wxW = wxWeights();
  vec3 wxQ = vWxPos * WX_GRAIN;
  vec3 wxT = wxTriA(uFillA, wxQ, wxW);
  vec4 wxS = wxTriN(uFillN, wxQ, wxW, wxObjectNormal(), uWeather);
  float wxL = dot(wxT, vec3(0.3333)) / ${lum(SCAN_MEAN.fill.rgb)};
  float wxGr = mix(1.0, clamp(0.3 + 0.7 * wxL, 0.35, 1.6), uWeather);
  float wxWet = smoothstep(uWetY - 0.3, uWetY + 0.3, vWxPos.y + (wxL - 1.0) * 0.15);
  diffuseColor.rgb = mix(diffuseColor.rgb, uWetTint, wxWet) * wxGr;
  roughnessFactor = clamp(roughnessFactor + (wxS.w - ${SCAN_MEAN.fill.rough.toFixed(2)}) * 0.5 * uWeather, 0.15, 1.0);
  normal = wxToView(wxS.xyz, faceDirection);
`

interface Recipe {
  /** Scans the shader samples. */
  scans: ScanKey[]
  defines?: Record<string, string>
  body: string
  /** Takes a loaded zone: per-material uniforms uWetY and uWetTint. */
  wet?: boolean
}

const RECIPES: Record<Weather, Recipe> = {
  paint: { scans: ['paint'], defines: { WX_RUST: '1.0', WX_STAIN: '0.0' }, body: WX_PAINT + WX_BUMP },
  clad: { scans: ['paint'], defines: { WX_RUST: '0.0', WX_STAIN: '0.22' }, body: WX_PAINT + WX_CLAD + WX_BUMP },
  // Paint that is kept up: a ship's house is washed down and recoated long before it rusts.
  fresh: { scans: ['paint'], defines: { WX_RUST: '0.12', WX_STAIN: '0.0' }, body: WX_PAINT + WX_BUMP },
  panel: { scans: ['sheet'], defines: { WX_PITCH: '1.0' }, body: WX_SHEET },
  roof: { scans: ['sheet'], defines: { WX_PITCH: '1.0' }, body: WX_SHEET },
  concrete: { scans: ['concrete'], body: WX_CONCRETE },
  tank: { scans: ['concrete'], body: WX_CONCRETE + WX_LIFTS },
  road: { scans: ['asphalt'], body: WX_ROAD },
  sand: { scans: ['dune', 'fill'], body: WX_SAND },
  grating: { scans: [], body: WX_GRATING },
  media: { scans: ['fill'], defines: { WX_GRAIN: '3.4' }, body: WX_MEDIA, wet: true },
  balls: { scans: ['fill'], defines: { WX_GRAIN: '1.5' }, body: WX_MEDIA, wet: true },
  pack: { scans: ['fill'], defines: { WX_GRAIN: '1.1' }, body: WX_MEDIA, wet: true },
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1)

const OWN = new WeakMap<THREE.Material, Record<string, THREE.IUniform>>()
/** The uniforms that belong to one material: the loaded zone of a bed, for instance. */
export const ownUniforms = (mat: THREE.Material) => OWN.get(mat) ?? {}

/** Add surface detail to a standard material. Clones need it applied again: three does not copy shader hooks. */
export function applyWeather(mat: THREE.MeshStandardMaterial, kind: Weather) {
  const recipe = RECIPES[kind]
  const pars =
    Object.entries(recipe.defines ?? {})
      .map(([k, v]) => `#define ${k} ${v}`)
      .join('\n') +
    '\n' +
    recipe.scans.map((k) => `uniform sampler2D u${cap(k)}A;\nuniform sampler2D u${cap(k)}N;`).join('\n') +
    (recipe.wet ? '\nuniform float uWetY;\nuniform vec3 uWetTint;' : '')
  mat.userData.weather = kind
  // Uniforms of this material alone. They are made here, never copied: a clone must not share them.
  const own: Record<string, THREE.IUniform> = recipe.wet ? { uWetY: { value: 1e6 }, uWetTint: { value: new THREE.Color(1, 1, 1) } } : {}
  OWN.set(mat, own)
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, SURFACE, own)
    for (const k of recipe.scans) {
      shader.uniforms[`u${cap(k)}A`] = SCANS[k].a
      shader.uniforms[`u${cap(k)}N`] = SCANS[k].n
    }
    Object.assign(shader.uniforms, LAMPLIGHT)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${WX_VERTEX_PARS}\n${LAMP_PARS_VERTEX}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${WX_VERTEX}\n${LAMP_VERTEX}`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${pars}\n${WX_COMMON}\n${LAMP_PARS_FRAGMENT}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${recipe.body}\n${LAMP_FRAGMENT}`)
  }
  mat.customProgramCacheKey = () => `weather-${kind}`
  mat.needsUpdate = true
}

/** Lamp light alone, for a plain material that carries no surface wear. */
export function applyLampLight(mat: THREE.MeshStandardMaterial) {
  mat.userData.lamplit = true
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, LAMPLIGHT)
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${LAMP_PARS_VERTEX}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${LAMP_VERTEX}`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${LAMP_PARS_FRAGMENT}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${LAMP_FRAGMENT}`)
  }
  mat.customProgramCacheKey = () => 'lamplit'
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
  // Bare turned and milled metal inside a machine, and the windings of its magnets
  machined: { color: '#d4d8db', roughness: 0.24, metalness: 1, body: true, envMapIntensity: 1.1 },
  copper: { color: '#c8733a', roughness: 0.38, metalness: 0.9, body: true, envMapIntensity: 0.9 },
  // Inside equipment: seen only when a unit is opened up
  liner: { color: '#8e949a', roughness: 0.7, metalness: 0.25, body: true, side: THREE.DoubleSide, envMapIntensity: 0.4, weather: 'paint' },
  lag: { color: '#e4d9b8', roughness: 0.95, metalness: 0, body: true, side: THREE.DoubleSide, envMapIntensity: 0.2 },
  sieve: { color: '#cbb58d', roughness: 0.85, metalness: 0, body: true, envMapIntensity: 0.25, weather: 'media' },
  ceramic: { color: '#ece8dc', roughness: 0.7, metalness: 0, body: true, envMapIntensity: 0.3, weather: 'balls' },
  packing: { color: '#aab0b5', roughness: 0.42, metalness: 0.8, body: true, envMapIntensity: 0.9, weather: 'pack' },
  brick: { color: '#cfb98f', roughness: 0.95, metalness: 0, body: true, side: THREE.DoubleSide, envMapIntensity: 0.2, weather: 'concrete' },
  scale: { color: '#5b524b', roughness: 0.7, metalness: 0.45, body: true, envMapIntensity: 0.5, weather: 'paint' },
  oil: { color: '#7a5a22', roughness: 0.06, metalness: 0, body: true, transparent: true, opacity: 0.82, envMapIntensity: 1.2 },
  amine: { color: '#cf9f3d', roughness: 0.08, metalness: 0, body: true, transparent: true, opacity: 0.8, envMapIntensity: 1.2 },
  // Water, and the cryogenic liquid in the demethanizer
  clear: { color: '#9fc4d8', roughness: 0.05, metalness: 0, body: true, transparent: true, opacity: 0.7, envMapIntensity: 1.3 },
  // LNG storage and the carrier
  tankwall: { color: '#d9d5cb', roughness: 0.92, metalness: 0, body: true, envMapIntensity: 0.25, weather: 'tank' },
  nickel: { color: '#cdd3d6', roughness: 0.36, metalness: 0.9, body: true, side: THREE.DoubleSide, envMapIntensity: 0.9 },
  shipwhite: { color: '#f3f4f0', roughness: 0.36, metalness: 0.05, body: true, envMapIntensity: 0.6, weather: 'fresh' },
  hull: { color: '#1f3657', roughness: 0.4, metalness: 0.3, body: true, envMapIntensity: 0.75, weather: 'paint' },
  antifoul: { color: '#8c2f25', roughness: 0.62, metalness: 0.1, body: true, envMapIntensity: 0.4, weather: 'paint' },
  shipdeck: { color: '#7c4a3d', roughness: 0.72, metalness: 0.1, body: true, envMapIntensity: 0.35, weather: 'paint' },
  orange: { color: '#e8641b', roughness: 0.5, metalness: 0.1, body: true, envMapIntensity: 0.5, weather: 'paint' },
  // Structure on and around equipment
  steel: { color: clay('#8b929a', '#cfc9bd', '#2b3038', '#1f222b'), roughness: 0.55, metalness: 0.55, envMapIntensity: 0.55, weather: 'paint' },
  yellow: { color: clay('#f0b50c', '#d3ccbd', '#3a3f48', '#272a34'), roughness: 0.5, metalness: 0.2, envMapIntensity: 0.4, weather: 'paint' },
  grating: { color: clay('#8d949a', '#c6c0b4', '#242930', '#1a1d25'), roughness: 0.6, metalness: 0.6, envMapIntensity: 0.5, weather: 'grating' },
  concrete: { color: clay('#c9c5bc', '#e0dbd0', '#1d2127', '#15171d'), roughness: 0.95, metalness: 0, envMapIntensity: 0.22, weather: 'concrete' },
  // Site
  ground: { color: clay('#bfb49c', '#e6dfd1', '#12161b', '#0c0d12'), roughness: 1, metalness: 0, envMapIntensity: 0.1, weather: 'sand' },
  rock: { color: clay('#8c8478', '#cbc5ba', '#14181d', '#0d0e13'), roughness: 1, metalness: 0, envMapIntensity: 0.12, weather: 'concrete' },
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
  sBlue: { color: clay('#2f6f95', '#c9c4b8', '#262c36', '#1b1f28'), roughness: 0.4, metalness: 0.3, envMapIntensity: 0.6, weather: 'paint' },
  water: { color: clay('#39463f', '#bcb8ad', '#10161c', '#0b0d12'), roughness: 0.05, metalness: 0, envMapIntensity: 1.6 },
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
    transparent: spec.transparent ?? false,
    opacity: spec.opacity ?? 1,
  })
  mat.name = key
  mat.userData.body = !!spec.body
  if (spec.emissive) {
    mat.emissive.set(spec.emissive)
    mat.emissiveIntensity = 0
  }
  if (spec.weather) applyWeather(mat, spec.weather)
  // Liquids and glass are seen by what they reflect, and a fitting does not light itself.
  else if (!spec.transparent && !spec.emissive && key !== 'water' && key !== 'glass') applyLampLight(mat)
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

const CLONES: { mat: THREE.MeshStandardMaterial; key: MatKey }[] = []

/**
 * A private copy of a shared material, for a part that fades, glows or carries its own state.
 * It keeps the surface detail and follows the environment and the view mode like the original.
 */
export function cloneMaterial(key: MatKey): THREE.MeshStandardMaterial {
  const spec = SPECS[key] as Spec
  const mat = MAT[key].clone()
  mat.name = key
  mat.userData.body = !!spec.body
  if (spec.weather) applyWeather(mat, spec.weather)
  else if (MAT[key].userData.lamplit) applyLampLight(mat)
  const modes = MODE_COLORS.get(MAT[key])
  if (modes) MODE_COLORS.set(mat, modes)
  CLONES.push({ mat, key })
  return mat
}

/**
 * Give every shared material the environment map explicitly. A material that
 * only inherits scene.environment ignores its own envMapIntensity, and the
 * sand must reflect far less sky than polished cladding does.
 */
export function setEnvironment(texture: THREE.Texture | null) {
  const all = [...(Object.keys(MAT) as MatKey[]).map((key) => MAT[key]), ...CLONES.map((c) => c.mat)]
  for (const mat of all) {
    // Gaining or losing a map changes the shader; swapping one prefiltered map for another does not.
    if (!mat.envMap !== !texture) mat.needsUpdate = true
    mat.envMap = texture
  }
}

/** Scale the reflections of every shared material, keeping their relative strengths. */
export function setEnvironmentStrength(k: number) {
  for (const key of Object.keys(MAT) as MatKey[]) MAT[key].envMapIntensity = ENV_BASE[key] * k
  for (const c of CLONES) c.mat.envMapIntensity = ENV_BASE[c.key] * k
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
