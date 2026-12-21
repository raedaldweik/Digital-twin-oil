import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { OPEN_VIEWS, type OpenView } from '../sim/explode'
import { ASSET_BY_ID } from '../sim/plant'
import type { Daylight, ViewMode } from '../sim/types'
import { useApp } from '../state/store'
import { bakeEnvironments, type EnvKey } from './environment'
import { blendSiteMaterials, setEnvironment, setEnvironmentStrength, setLampLevel, SURFACE } from './materials'
import { loadSkies, SKY_BELOW, type SkyKey } from './textures'

/** A lighting set-up: the three times of day of the physical view, and one per diagram view. */
type LookKey = Daylight | Exclude<ViewMode, 'physical'>

interface Look {
  zenith: string
  horizon: string
  sun: string
  sunI: number
  /** Sun (or moon) elevation in degrees. */
  elevation: number
  /** Compass bearing of the sun, in degrees clockwise from north. North is up the site plan, away from the sea. */
  bearing: number
  /** The last of the day along the western horizon (0 to 1). */
  dusk: number
  /** Camera exposure for this look. */
  exposure: number
  hemiSky: string
  hemiGround: string
  hemiI: number
  env: EnvKey
  envI: number
  /** Strength of the sun disc and its glare in the sky. */
  glow: number
  fogNear: number
  fogFar: number
  stars: number
  cloud: string
  cloudAmt: number
  /** Emissive level of lamp fittings and of building windows. */
  lamps: number
  windows: number
  /** Strength of the site floodlighting (0 to 1). */
  floods: number
  /** How much the flare lights its surroundings (0 to 1). */
  flare: number
  /** Surface wear: on in the physical view, off where colour carries data. */
  weather: number
}

const DIAGRAM = { elevation: 48.5, bearing: 234, dusk: 0, exposure: 1, env: 'day' as EnvKey, stars: 0, cloud: '#000000', cloudAmt: 0, lamps: 0, windows: 0, floods: 0, weather: 0 }

const LOOKS: Record<LookKey, Look> = {
  day: {
    zenith: '#3f78c2', horizon: '#a8c0da', sun: '#fff6ea', sunI: 9.5, elevation: 48.5, bearing: 234, dusk: 0, exposure: 0.42,
    hemiSky: '#bcd3f2', hemiGround: '#e2c79a', hemiI: 1.5, env: 'day', envI: 0.46, glow: 1, fogNear: 170, fogFar: 4300,
    stars: 0, cloud: '#ffffff', cloudAmt: 0.6, lamps: 0, windows: 0, floods: 0, flare: 0.07, weather: 1,
  },
  golden: {
    zenith: '#4f6fb0', horizon: '#f6cfa0', sun: '#ffc288', sunI: 11.5, elevation: 13, bearing: 268, dusk: 0, exposure: 0.88,
    hemiSky: '#aebbd8', hemiGround: '#d2a878', hemiI: 1.5, env: 'golden', envI: 0.65, glow: 1.3, fogNear: 170, fogFar: 4300,
    stars: 0, cloud: '#ffdcb8', cloudAmt: 0.8, lamps: 1.5, windows: 0.55, floods: 0.1, flare: 0.3, weather: 1,
  },
  night: {
    zenith: '#04070e', horizon: '#0f1929', sun: '#a9bde8', sunI: 0.75, elevation: 56, bearing: 234, dusk: 1, exposure: 1,
    hemiSky: '#2c3a59', hemiGround: '#18130f', hemiI: 0.65, env: 'night', envI: 1, glow: 0.5, fogNear: 450, fogFar: 3300,
    stars: 1, cloud: '#1c2942', cloudAmt: 0.55, lamps: 6.5, windows: 2.6, floods: 1, flare: 0.7, weather: 1,
  },
  health: { ...DIAGRAM, zenith: '#e3ded4', horizon: '#eee9de', sun: '#ffffff', sunI: 2.7, hemiSky: '#f4f1ea', hemiGround: '#ddd6c8', hemiI: 1.0, envI: 0.5, glow: 0, fogNear: 900, fogFar: 4200, flare: 0.07 },
  flow: { ...DIAGRAM, zenith: '#070a10', horizon: '#131a24', sun: '#b9c8e2', sunI: 1.4, hemiSky: '#5d6d86', hemiGround: '#1c232e', hemiI: 1.5, envI: 0.45, glow: 0, fogNear: 700, fogFar: 3600, flare: 1 },
  thermal: { ...DIAGRAM, zenith: '#050609', horizon: '#0d0e15', sun: '#9aa0b4', sunI: 0.7, hemiSky: '#444859', hemiGround: '#121319', hemiI: 1.0, envI: 0.16, glow: 0, fogNear: 700, fogFar: 3600, flare: 1 },
}

const LOOK_KEYS = Object.keys(LOOKS) as LookKey[]

// Development only: `?look=golden.bearing:275,golden.sunI:12` tries a lighting value without an edit. Colours are given as `hffc288`.
if (import.meta.env.DEV) {
  const tweak = new URLSearchParams(window.location.search).get('look')
  for (const part of tweak ? tweak.split(',') : []) {
    const [path, v] = part.split(':')
    const [key, field] = path.split('.')
    const look = LOOKS[key as LookKey] as unknown as Record<string, number | string>
    if (look && field in look) look[field] = v.startsWith('h') ? `#${v.slice(1)}` : Number(v)
  }
}

/** Where the sky is still light after sunset. */
const WEST = new THREE.Vector3(Math.sin(THREE.MathUtils.degToRad(285)), 0, -Math.cos(THREE.MathUtils.degToRad(285)))
const SUN_DISTANCE = 460
const SUN_TARGET = new THREE.Vector3(100, 0, 134)
const UP = new THREE.Vector3(0, 1, 0)

/** Shadow map: its half-width on the ground runs from a close-up to the whole site, in half-octave steps. */
// Phones and tablets get a quarter of the shadow texels: their screens are small and their fill rate is not.
const SHADOW_SIZE = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches ? 2048 : 4096
const SHADOW_MIN = 45
const SHADOW_MAX = 360
const SHADOW_LEVELS = 6
/** Height of the tallest thing that must still receive a shadow. */
const TALLEST = 72

const _focus = new THREE.Vector3()
const _right = new THREE.Vector3()
const _up = new THREE.Vector3()
const _weights = new THREE.Vector3()

function sunDirection(elevation: number, bearing: number) {
  const el = THREE.MathUtils.degToRad(elevation)
  const b = THREE.MathUtils.degToRad(bearing)
  return new THREE.Vector3(Math.sin(b) * Math.cos(el), Math.sin(el), -Math.cos(b) * Math.cos(el))
}

/** Lighting state that other parts of the scene follow: flame glow, beacons, smoke. Updated every frame. */
export const ambience = { flare: 0.07, floods: 0, physical: 1, lamps: 0 }

/**
 * Site floodlighting, only lit after dark. Each light stands for a cluster of
 * fittings. They hang high and clear of the steelwork: an unshadowed light
 * close to a surface burns it out.
 */
const FLOODS: { at: [number, number, number]; color: string; power: number; reach: number }[] = [
  // Gas treating
  { at: [-88, 22, 34], color: '#ffc27d', power: 1700, reach: 110 },
  { at: [-20, 24, -14], color: '#e4ecff', power: 1500, reach: 105 },
  { at: [36, 25, 30], color: '#ffc27d', power: 1800, reach: 110 },
  { at: [92, 21, 0], color: '#ffc27d', power: 1500, reach: 100 },
  // Liquefaction
  { at: [176, 27, -8], color: '#e4ecff', power: 2000, reach: 115 },
  { at: [226, 40, 44], color: '#ffcf96', power: 2400, reach: 120 },
  // Tank farm, from between the tanks
  { at: [-24, 34, 132], color: '#ffcf96', power: 2600, reach: 135 },
  { at: [68, 34, 132], color: '#ffcf96', power: 2600, reach: 135 },
  // Loading platform and the ship's cargo deck
  { at: [206, 34, 318], color: '#e9f1ff', power: 2300, reach: 120 },
  { at: [186, 46, 364], color: '#e9f1ff', power: 2600, reach: 150 },
]

type Lamps = NonNullable<OpenView['lamps']>

/**
 * Inspection lamps for a unit that has been opened up. They borrow the two
 * floods farthest from it rather than add lights to the scene: every extra
 * light is paid for by every surface on the site, open or not. A borrowed
 * flood fades out where it hangs, moves, and comes up again as the lamp.
 */
const inspection = { level: 0, lamps: null as Lamps | null, origin: [0, 0, 0] as readonly number[], borrowed: [] as number[] }

function borrowFloods(x: number, z: number): number[] {
  return FLOODS.map((f, i) => ({ i, d: Math.hypot(f.at[0] - x, f.at[2] - z) }))
    .sort((a, b) => b.d - a.d)
    .slice(0, 2)
    .map((f) => f.i)
}

const SKY_VERTEX = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    vec4 p = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.0);
    gl_Position = p.xyww;
  }
`

const SKY_FRAGMENT = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uSun;
  uniform vec3 uSunDir;
  uniform float uGlow;
  uniform float uDusk;
  uniform vec3 uWest;
  uniform float uStars;
  uniform vec3 uCloud;
  uniform float uCloudAmt;
  uniform float uTime;
  uniform float uGain;
  uniform sampler2D uSkyDay;
  uniform sampler2D uSkyGolden;
  uniform sampler2D uSkyNight;
  uniform vec3 uSkyW;
  uniform float uSkySpan;
  varying vec3 vDir;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float a = 0.5;
    float s = 0.0;
    for (int i = 0; i < 4; i++) {
      s += a * noise2(p);
      p = p * 2.03 + 17.0;
      a *= 0.5;
    }
    return s;
  }

  void main() {
    vec3 d = normalize(vDir);
    float h = clamp(d.y, 0.0, 1.0);
    vec3 col = mix(uHorizon, uZenith, pow(h, 0.5));
    float s = max(dot(d, uSunDir), 0.0);

    // The horizon brightens toward the sun.
    float toward = max(dot(normalize(uSunDir.xz), normalize(d.xz + 1e-5)), 0.0);
    col += uSun * pow(toward, 3.0) * pow(1.0 - h, 7.0) * 0.3 * uGlow;

    // High, wind-drawn cloud.
    vec2 cuv = d.xz / (d.y + 0.16);
    float c = fbm(cuv * vec2(0.5, 1.5) + vec2(uTime * 0.003, 0.0));
    c = smoothstep(0.5, 0.86, c) * smoothstep(0.03, 0.32, d.y) * uCloudAmt;
    col = mix(col, uCloud + uSun * pow(s, 5.0) * 0.5, c * 0.72);

    // Photographed sky, one per time of day. The drawn sky above stands in until it loads, and for the diagram views.
    float photo = min(1.0, uSkyW.x + uSkyW.y + uSkyW.z);
    if (photo > 0.001) {
      vec2 suv = vec2(atan(d.z, d.x) * 0.15915494 + 0.5, 1.0 - acos(clamp(d.y, -1.0, 1.0)) / uSkySpan);
      vec3 pic = vec3(0.0);
      if (uSkyW.x > 0.001) pic += texture2D(uSkyDay, suv).rgb * 1.0 * uSkyW.x;
      if (uSkyW.y > 0.001) pic += texture2D(uSkyGolden, suv).rgb * vec3(1.5, 1.4, 1.3) * uSkyW.y;
      if (uSkyW.z > 0.001) {
        // A long exposure, brought back down to what the eye sees: dark and cold, with the band of the galaxy and the glow of distant sites. The stars are drawn over it.
        vec3 nt = texture2D(uSkyNight, suv).rgb;
        float nl = dot(nt, vec3(0.3333));
        pic += mix(vec3(nl), nt, 0.4) * (0.1 + 1.1 * nl) * vec3(0.42, 0.56, 0.86) * uSkyW.z;
      }
      // Dust haze closes the last few degrees above the horizon, where the far ground fades into the same colour.
      pic = mix(pic, uHorizon * photo, smoothstep(0.07, -0.01, d.y) * 0.85);
      col = col * (1.0 - photo) + pic;
      c *= 1.0 - photo;
    }

    // After sunset the west keeps its light for an hour: ember at the horizon, rose above it, then a clear green-blue that fades into the night.
    if (uDusk > 0.001) {
      float west = dot(normalize(d.xz + 1e-5), uWest.xz) * 0.5 + 0.5;
      float up = max(d.y, 0.0);
      float arc = pow(west, 3.0);
      vec3 ember = mix(vec3(1.0, 0.36, 0.1), vec3(0.62, 0.2, 0.3), smoothstep(0.0, 0.13, up));
      vec3 lit = ember * exp(-up * 11.0) * (0.12 + 0.88 * arc) * 0.85;
      lit += vec3(0.04, 0.2, 0.3) * exp(-up * 3.6) * (0.25 + 0.75 * pow(west, 1.5)) * smoothstep(0.02, 0.2, up + 0.06);
      col += lit * uDusk * (1.0 - 0.6 * c);
    }

    // Stars.
    vec3 g = d * 190.0;
    vec3 id = floor(g);
    float hs = hash21(id.xy + id.z * 37.0);
    float star = step(0.9962, hs) * smoothstep(0.34, 0.0, length(fract(g) - 0.5)) * (0.65 + 0.35 * sin(uTime * 1.7 + hs * 600.0));
    col += vec3(0.85, 0.92, 1.0) * star * uStars * smoothstep(0.02, 0.3, d.y) * (1.0 - c) * 2.4;

    // Sun or moon: a disc with glare around it.
    col += uSun * (smoothstep(0.99986, 0.99993, s) * 6.0 + pow(s, 900.0) * 2.0 + pow(s, 40.0) * 0.22 + pow(s, 6.0) * 0.06) * uGlow;
    gl_FragColor = vec4(col * uGain, 1.0);
  }
`

function initialLook(): LookKey {
  const { mode, daylight } = useApp.getState()
  return mode === 'physical' ? daylight : mode
}

export function Atmosphere() {
  const scene = useThree((s) => s.scene)
  const gl = useThree((s) => s.gl)
  const sun = useRef<THREE.DirectionalLight>(null)
  const hemi = useRef<THREE.HemisphereLight>(null)
  const floods = useRef<(THREE.PointLight | null)[]>([])

  const looks = useMemo(() => {
    const out = {} as Record<LookKey, { zenith: THREE.Color; horizon: THREE.Color; sun: THREE.Color; hemiSky: THREE.Color; hemiGround: THREE.Color; cloud: THREE.Color; dir: THREE.Vector3 }>
    for (const key of LOOK_KEYS) {
      const l = LOOKS[key]
      out[key] = {
        zenith: new THREE.Color(l.zenith),
        horizon: new THREE.Color(l.horizon),
        sun: new THREE.Color(l.sun),
        hemiSky: new THREE.Color(l.hemiSky),
        hemiGround: new THREE.Color(l.hemiGround),
        cloud: new THREE.Color(l.cloud),
        dir: sunDirection(l.elevation, l.bearing),
      }
    }
    return out
  }, [])

  // Blended state. It starts on the look in force, so nothing fades in at load.
  const state = useMemo(() => {
    const key = initialLook()
    const l = LOOKS[key]
    return { dir: looks[key].dir.clone(), exposure: l.exposure, level: SHADOW_LEVELS, envI: l.envI, lamps: l.lamps, windows: l.windows, floods: l.floods, flare: l.flare, weather: l.weather, envKey: l.env, envDip: 1 }
  }, [looks])

  const sky = useMemo(() => {
    const key = initialLook()
    const l = LOOKS[key]
    return new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX,
      fragmentShader: SKY_FRAGMENT,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: true,
      fog: false,
      uniforms: {
        uZenith: { value: looks[key].zenith.clone() },
        uHorizon: { value: looks[key].horizon.clone() },
        uSun: { value: looks[key].sun.clone() },
        uSunDir: { value: looks[key].dir.clone() },
        uGlow: { value: l.glow },
        uDusk: { value: l.dusk },
        uWest: { value: WEST },
        uStars: { value: l.stars },
        uCloud: { value: looks[key].cloud.clone() },
        uCloudAmt: { value: l.cloudAmt },
        uTime: { value: 0 },
        uGain: { value: 1 / l.exposure },
        uSkyDay: { value: null as THREE.Texture | null },
        uSkyGolden: { value: null as THREE.Texture | null },
        uSkyNight: { value: null as THREE.Texture | null },
        uSkyW: { value: new THREE.Vector3() },
        uSkySpan: { value: THREE.MathUtils.degToRad(90 + SKY_BELOW) },
      },
    })
  }, [looks])

  const fog = useMemo(() => {
    const l = LOOKS[initialLook()]
    return new THREE.Fog(l.horizon, l.fogNear, l.fogFar)
  }, [])
  const haze = useMemo(() => new THREE.Color(LOOKS[initialLook()].horizon), [])

  const environments = useMemo(() => bakeEnvironments(gl, { day: looks.day.dir, golden: looks.golden.dir, night: looks.night.dir }), [gl, looks])

  useEffect(() => {
    scene.fog = fog
    scene.environment = environments.maps[state.envKey]
    scene.environmentIntensity = state.envI
    setEnvironment(scene.environment)
    return () => {
      scene.fog = null
      scene.environment = null
      setEnvironment(null)
      environments.dispose()
    }
  }, [scene, fog, environments, state])

  // The sky photographs arrive after the first frame. Each one fades in over the drawn sky and re-lights the reflections.
  const photos = useMemo(() => ({ day: false, golden: false, night: false }) as Record<SkyKey, boolean>, [])
  useEffect(() => {
    let live = true
    const held: THREE.Texture[] = []
    const slot: Record<SkyKey, string> = { day: 'uSkyDay', golden: 'uSkyGolden', night: 'uSkyNight' }
    loadSkies((key, texture) => {
      if (!live) return texture.dispose()
      held.push(texture)
      sky.uniforms[slot[key]].value = texture
      photos[key] = true
      environments.setSky(key, texture)
      if (state.envKey === key) {
        scene.environment = environments.maps[key]
        setEnvironment(scene.environment)
      }
    })
    return () => {
      live = false
      held.forEach((t) => t.dispose())
    }
  }, [sky, environments, photos, scene, state])

  useEffect(() => {
    const light = sun.current
    if (!light) return
    const cam = light.shadow.camera
    cam.near = 20
    cam.far = 940
    light.target.position.copy(SUN_TARGET)
    light.target.updateMatrixWorld()
  }, [])

  useFrame(({ clock, camera, controls }, dt) => {
    const { mode, daylight } = useApp.getState()
    const key: LookKey = mode === 'physical' ? daylight : mode
    const target = LOOKS[key]
    const c = looks[key]
    const a = 1 - Math.exp(-dt * 4)
    const u = sky.uniforms

    u.uZenith.value.lerp(c.zenith, a)
    u.uHorizon.value.lerp(c.horizon, a)
    u.uSun.value.lerp(c.sun, a)
    u.uCloud.value.lerp(c.cloud, a)
    u.uGlow.value += (target.glow - u.uGlow.value) * a
    u.uStars.value += (target.stars - u.uStars.value) * a
    u.uDusk.value += (target.dusk - u.uDusk.value) * a
    u.uCloudAmt.value += (target.cloudAmt - u.uCloudAmt.value) * a
    u.uTime.value = clock.elapsedTime
    _weights.set(key === 'day' && photos.day ? 1 : 0, key === 'golden' && photos.golden ? 1 : 0, key === 'night' && photos.night ? 1 : 0)
    u.uSkyW.value.lerp(_weights, a)
    haze.lerp(c.horizon, a)
    fog.near += (target.fogNear - fog.near) * a
    fog.far += (target.fogFar - fog.far) * a

    // The sun travels between looks.
    state.dir.lerp(c.dir, a).normalize()
    u.uSunDir.value.copy(state.dir)
    // The sky and the haze are authored as they should appear, so the exposure is divided back out of them.
    state.exposure += (target.exposure - state.exposure) * a
    gl.toneMappingExposure = state.exposure
    u.uGain.value = 1 / state.exposure
    fog.color.copy(haze).multiplyScalar(1 / state.exposure)
    if (sun.current) {
      const light = sun.current
      light.color.lerp(c.sun, a)
      light.intensity += (target.sunI - light.intensity) * a

      // The shadow map covers only what the camera is looking at, so that a
      // close-up gets shadows several times sharper than the overview does.
      const rig = controls as unknown as { getTarget?: (v: THREE.Vector3) => THREE.Vector3 } | null
      if (rig?.getTarget) rig.getTarget(_focus)
      else _focus.copy(SUN_TARGET)
      // From the camera's feet to well past the point it looks at.
      const reach = Math.max(Math.hypot(camera.position.x - _focus.x, camera.position.z - _focus.z) * 0.85, camera.position.distanceTo(_focus) * 0.45)
      const want = Math.log2(THREE.MathUtils.clamp(reach, SHADOW_MIN, SHADOW_MAX) / SHADOW_MIN) * 2
      if (Math.abs(want - state.level) > 0.7) state.level = Math.round(want)
      const radius = Math.min(SHADOW_MAX, SHADOW_MIN * Math.pow(2, state.level / 2))
      if (radius >= SHADOW_MAX) _focus.copy(SUN_TARGET)
      else {
        _focus.x += (camera.position.x - _focus.x) * 0.2
        _focus.z += (camera.position.z - _focus.z) * 0.2
        _focus.y = 0
        _focus.x = THREE.MathUtils.clamp(_focus.x, Math.min(100, -150 + radius), Math.max(100, 350 - radius))
        _focus.z = THREE.MathUtils.clamp(_focus.z, Math.min(134, -122 + radius), Math.max(134, 390 - radius))
      }
      // Move the map in whole texels, or shadow edges would crawl as the camera moves.
      _right.crossVectors(UP, state.dir).normalize()
      _up.crossVectors(state.dir, _right).normalize()
      const texel = (radius * 2) / SHADOW_SIZE
      _focus.addScaledVector(_right, Math.round(_focus.dot(_right) / texel) * texel - _focus.dot(_right))
      _focus.addScaledVector(_up, Math.round(_focus.dot(_up) / texel) * texel - _focus.dot(_up))
      light.target.position.copy(_focus)
      light.target.updateMatrixWorld()
      light.position.copy(_focus).addScaledVector(state.dir, SUN_DISTANCE)
      const sinEl = state.dir.y
      const cosEl = Math.sqrt(Math.max(0, 1 - sinEl * sinEl))
      const top = radius * sinEl + TALLEST * cosEl
      const bottom = -radius * sinEl - 6 * cosEl
      const cam = light.shadow.camera
      if (Math.abs(cam.right - radius) > 0.01 || Math.abs(cam.top - top) > 0.05 || Math.abs(cam.bottom - bottom) > 0.05) {
        cam.left = -radius
        cam.right = radius
        cam.top = top
        cam.bottom = bottom
        cam.updateProjectionMatrix()
        light.shadow.normalBias = Math.max(0.035, texel * 2.4)
      }
    }
    if (hemi.current) {
      hemi.current.color.lerp(c.hemiSky, a)
      hemi.current.groundColor.lerp(c.hemiGround, a)
      hemi.current.intensity += (target.hemiI - hemi.current.intensity) * a
    }

    // Reflections dip briefly while the environment map is swapped, so the change never pops.
    if (state.envKey !== target.env) {
      state.envDip += (0 - state.envDip) * (1 - Math.exp(-dt * 12))
      if (state.envDip < 0.08) {
        state.envKey = target.env
        scene.environment = environments.maps[state.envKey]
        setEnvironment(scene.environment)
      }
    } else {
      state.envDip += (1 - state.envDip) * (1 - Math.exp(-dt * 5))
    }
    state.envI += (target.envI - state.envI) * a
    scene.environmentIntensity = state.envI * (0.2 + 0.8 * state.envDip)
    setEnvironmentStrength(scene.environmentIntensity)

    state.lamps += (target.lamps - state.lamps) * a
    state.windows += (target.windows - state.windows) * a
    state.floods += (target.floods - state.floods) * a
    state.flare += (target.flare - state.flare) * a
    state.weather += (target.weather - state.weather) * a
    setLampLevel(state.lamps, state.windows)
    SURFACE.uWeather.value = state.weather
    const app = useApp.getState()
    const want = (app.exploded && app.selected && mode === 'physical' && OPEN_VIEWS[app.selected]?.lamps) || null
    // One unit's lamps go out before another's come on.
    if (want !== inspection.lamps && inspection.level < 0.01) {
      inspection.lamps = want
      if (want && app.selected) {
        inspection.origin = ASSET_BY_ID[app.selected].position
        inspection.borrowed = borrowFloods(inspection.origin[0], inspection.origin[2])
      }
    }
    inspection.level += ((want && want === inspection.lamps ? 1 : 0) - inspection.level) * (1 - Math.exp(-dt * 3.2))
    if (inspection.level < 0.004) inspection.level = 0
    FLOODS.forEach((f, i) => {
      const light = floods.current[i]
      if (!light) return
      const lamp = inspection.lamps?.[inspection.borrowed.indexOf(i)]
      if (lamp && inspection.level > 0.5) {
        light.position.set(inspection.origin[0] + lamp.at[0], lamp.at[1], inspection.origin[2] + lamp.at[2])
        light.color.set(lamp.color ?? '#fff0dc')
        light.distance = lamp.reach ?? 34
        light.intensity = lamp.power * (2 * inspection.level - 1)
        return
      }
      light.position.set(f.at[0], f.at[1], f.at[2])
      light.color.set(f.color)
      light.distance = f.reach
      light.intensity = f.power * state.floods * (lamp ? 1 - 2 * inspection.level : 1)
    })
    ambience.flare = state.flare
    ambience.floods = state.floods
    ambience.physical = state.weather
    ambience.lamps = state.lamps

    blendSiteMaterials(mode, a)
  })

  const first = LOOKS[initialLook()]
  return (
    <>
      <mesh material={sky} frustumCulled={false} renderOrder={-10}>
        <sphereGeometry args={[1, 48, 24]} />
      </mesh>
      <hemisphereLight ref={hemi} args={[first.hemiSky, first.hemiGround, first.hemiI]} />
      <directionalLight ref={sun} color={first.sun} intensity={first.sunI} castShadow shadow-mapSize={[SHADOW_SIZE, SHADOW_SIZE]} shadow-bias={-0.0004} shadow-normalBias={0.2} shadow-radius={1.6} />
      {FLOODS.map((f, i) => (
        <pointLight key={i} ref={(l) => void (floods.current[i] = l)} position={f.at} color={f.color} intensity={0} decay={2} distance={f.reach} />
      ))}
    </>
  )
}
