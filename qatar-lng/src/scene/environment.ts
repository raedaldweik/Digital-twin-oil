import * as THREE from 'three'
import { SKY_BELOW } from './textures'

/**
 * Reflection environments, one per time of day. Each is a small sky rendered
 * into a cube map and prefiltered, so polished metal picks up a warm low sun
 * at golden hour and the site lighting after dark. They start out procedural
 * and are baked again with the photographed sky once it has loaded, which
 * puts real cloud into every reflection.
 */

export type EnvKey = 'day' | 'golden' | 'night'

interface EnvSpec {
  skyTop: [number, number, number]
  skyHorizon: [number, number, number]
  groundNear: [number, number, number]
  groundFar: [number, number, number]
  /** Radiance of the sun or moon disc. */
  sun: [number, number, number]
  /** Cosine of the disc's angular radius. */
  sunCos: number
  /** Soft glow around the disc, as a fraction of its radiance. */
  halo: number
  /** A broad soft panel on the camera side, for readable highlights. */
  fill: [number, number, number]
  /** Site floodlights seen low on the horizon. */
  spots: number
  /** How the photographed sky is graded: a gain per channel and a contrast exponent. */
  photo: [number, number, number]
  photoGamma: number
}

const ENVS: Record<EnvKey, EnvSpec> = {
  day: {
    skyTop: [0.5, 0.68, 0.92],
    skyHorizon: [1.25, 1.14, 0.98],
    groundNear: [0.95, 0.8, 0.58],
    groundFar: [0.42, 0.34, 0.24],
    sun: [22, 20.9, 18.9],
    sunCos: 0.9923,
    halo: 0,
    fill: [1.6, 1.6, 1.6],
    spots: 0,
    photo: [1.5, 1.5, 1.5],
    photoGamma: 1,
  },
  golden: {
    skyTop: [0.34, 0.45, 0.72],
    skyHorizon: [1.25, 0.95, 0.66],
    groundNear: [0.8, 0.62, 0.42],
    groundFar: [0.32, 0.25, 0.18],
    sun: [30, 20.5, 11.5],
    sunCos: 0.9945,
    halo: 0.03,
    fill: [0.34, 0.4, 0.56],
    spots: 0,
    photo: [1.5, 1.4, 1.3],
    photoGamma: 1,
  },
  night: {
    skyTop: [0.012, 0.018, 0.04],
    skyHorizon: [0.04, 0.055, 0.1],
    groundNear: [0.1, 0.07, 0.04],
    groundFar: [0.02, 0.016, 0.012],
    sun: [2.4, 2.9, 4.2],
    sunCos: 0.9965,
    halo: 0.02,
    fill: [0, 0, 0],
    spots: 7,
    photo: [0.1, 0.125, 0.18],
    photoGamma: 1.7,
  },
}

const VERTEX = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const FRAGMENT = /* glsl */ `
  uniform vec3 uSkyTop;
  uniform vec3 uSkyHorizon;
  uniform vec3 uGroundNear;
  uniform vec3 uGroundFar;
  uniform vec3 uSun;
  uniform vec3 uSunDir;
  uniform float uSunCos;
  uniform float uHalo;
  uniform vec3 uFill;
  uniform float uSpots;
  uniform sampler2D uPhoto;
  uniform float uPhotoOn;
  uniform vec3 uPhotoGain;
  uniform float uPhotoGamma;
  uniform float uPhotoSpan;
  varying vec3 vDir;
  void main() {
    vec3 d = normalize(vDir);
    vec3 sky = mix(uSkyHorizon, uSkyTop, pow(clamp(d.y, 0.0, 1.0), 0.45));
    if (uPhotoOn > 0.5) {
      vec2 uv = vec2(atan(d.z, d.x) * 0.15915494 + 0.5, 1.0 - acos(clamp(d.y, -1.0, 1.0)) / uPhotoSpan);
      vec3 pic = pow(texture2D(uPhoto, uv).rgb, vec3(uPhotoGamma)) * uPhotoGain;
      // The photograph fades into the haze colour at the horizon, as the sky dome does.
      sky = mix(pic, uSkyHorizon * 0.8, smoothstep(0.07, -0.01, d.y) * 0.85);
    }
    float s = max(dot(d, uSunDir), 0.0);
    sky += uSun * (smoothstep(uSunCos, uSunCos + 0.002, s) + pow(s, 10.0) * uHalo);
    vec3 f = normalize(vec3(0.52, 0.33, 0.66));
    vec3 q = d - f * dot(d, f);
    sky += uFill * smoothstep(0.82, 0.97, dot(d, f) - q.y * q.y * 2.4);
    float az = atan(d.z, d.x);
    float spots = pow(max(0.0, sin(az * 6.0 + 0.6)), 20.0) * (1.0 - smoothstep(0.02, 0.09, abs(d.y - 0.1)));
    sky += vec3(1.0, 0.74, 0.44) * spots * uSpots;
    vec3 ground = mix(uGroundNear, uGroundFar, clamp(-d.y * 1.6, 0.0, 1.0));
    gl_FragColor = vec4(mix(ground, sky, smoothstep(-0.02, 0.03, d.y)), 1.0);
  }
`

export interface Environments {
  maps: Record<EnvKey, THREE.Texture>
  /** Bake one environment again around a photographed sky. */
  setSky: (key: EnvKey, photo: THREE.Texture) => void
  dispose: () => void
}

/** Render and prefilter the three environments. `sunDirs` gives the light direction for each. */
export function bakeEnvironments(gl: THREE.WebGLRenderer, sunDirs: Record<EnvKey, THREE.Vector3>): Environments {
  const material = new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    side: THREE.BackSide,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uSkyTop: { value: new THREE.Vector3() },
      uSkyHorizon: { value: new THREE.Vector3() },
      uGroundNear: { value: new THREE.Vector3() },
      uGroundFar: { value: new THREE.Vector3() },
      uSun: { value: new THREE.Vector3() },
      uSunDir: { value: new THREE.Vector3() },
      uSunCos: { value: 0.99 },
      uHalo: { value: 0 },
      uFill: { value: new THREE.Vector3() },
      uSpots: { value: 0 },
      uPhoto: { value: null as THREE.Texture | null },
      uPhotoOn: { value: 0 },
      uPhotoGain: { value: new THREE.Vector3(1, 1, 1) },
      uPhotoGamma: { value: 1 },
      uPhotoSpan: { value: THREE.MathUtils.degToRad(90 + SKY_BELOW) },
    },
  })
  const geometry = new THREE.SphereGeometry(10, 48, 24)
  const scene = new THREE.Scene()
  scene.add(new THREE.Mesh(geometry, material))
  const target = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: false })
  const camera = new THREE.CubeCamera(0.1, 100, target)
  const pmrem = new THREE.PMREMGenerator(gl)
  const targets = {} as Record<EnvKey, THREE.WebGLRenderTarget>
  const maps = {} as Record<EnvKey, THREE.Texture>
  let disposed = false

  const bake = (key: EnvKey, photo: THREE.Texture | null) => {
    const spec = ENVS[key]
    const u = material.uniforms
    u.uSkyTop.value.fromArray(spec.skyTop)
    u.uSkyHorizon.value.fromArray(spec.skyHorizon)
    u.uGroundNear.value.fromArray(spec.groundNear)
    u.uGroundFar.value.fromArray(spec.groundFar)
    u.uSun.value.fromArray(spec.sun)
    u.uSunDir.value.copy(sunDirs[key])
    u.uSunCos.value = spec.sunCos
    u.uHalo.value = spec.halo
    // Real cloud already gives highlights something to show, so the studio panel can step back.
    u.uFill.value.fromArray(spec.fill).multiplyScalar(photo ? 0.4 : 1)
    u.uSpots.value = spec.spots
    u.uPhoto.value = photo
    u.uPhotoOn.value = photo ? 1 : 0
    u.uPhotoGain.value.fromArray(spec.photo)
    u.uPhotoGamma.value = spec.photoGamma
    camera.update(gl, scene)
    const filtered = pmrem.fromCubemap(target.texture)
    targets[key]?.dispose()
    targets[key] = filtered
    maps[key] = filtered.texture
  }
  for (const key of Object.keys(ENVS) as EnvKey[]) bake(key, null)

  return {
    maps,
    setSky: (key, photo) => {
      if (!disposed) bake(key, photo)
    },
    dispose: () => {
      disposed = true
      pmrem.dispose()
      target.dispose()
      geometry.dispose()
      material.dispose()
      for (const t of Object.values(targets)) t.dispose()
    },
  }
}
