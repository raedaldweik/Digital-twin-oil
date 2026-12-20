import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { SITE } from '../sim/site'
import type { ViewMode } from '../sim/types'
import { useApp } from '../state/store'
import { ambience } from './Atmosphere'
import { shipWake } from './carrier'
import { lampGlow } from './Lights'

/**
 * The sea in front of the terminal.
 *
 * The surface is one flat sheet. What makes it water is done per pixel: three
 * layers of travelling ripples tilt the surface, the colour runs from sandy
 * turquoise over the shallows to deep blue past the berth, a line of foam
 * works along the shore, and the surface mirrors the scene. The mirror is a
 * second, smaller render of the site from below the water line, taken every
 * frame, so the ship, the jetty, the tanks, the flare and every lamp stand
 * on their own reflection.
 */

const TAU = Math.PI * 2

/** `?mirror=0` switches the live reflection off, for slow machines and quick test shots. */
const MIRROR = new URLSearchParams(window.location.search).get('mirror') !== '0'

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

/**
 * A tile of wind ripples that repeats without a seam. Red and green hold the
 * slope of the surface east and south, blue its height (used for foam and
 * for the patchiness of the shallows).
 */
function rippleTexture(): THREE.DataTexture {
  const n = 256
  const rnd = mulberry(4471)
  const waves: { kx: number; ky: number; amp: number; phase: number }[] = []
  while (waves.length < 34) {
    // Mostly down one wind, with a spread either side of it.
    const dir = 0.9 + (rnd() + rnd() + rnd() - 1.5) * 1.5
    const k = 1 + Math.pow(rnd(), 1.5) * 13
    const kx = Math.round(k * Math.cos(dir))
    const ky = Math.round(k * Math.sin(dir))
    if (!kx && !ky) continue
    waves.push({ kx, ky, amp: 1 / Math.pow(Math.hypot(kx, ky), 1.15), phase: rnd() * TAU })
  }
  const h = new Float32Array(n * n)
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      let v = 0
      for (const w of waves) v += w.amp * Math.sin(TAU * ((w.kx * i) / n + (w.ky * j) / n) + w.phase)
      // Crests a little sharper than troughs.
      h[j * n + i] = v + 0.22 * v * Math.abs(v)
    }
  let lo = Infinity
  let hi = -Infinity
  let steep = 0
  const sx = new Float32Array(n * n)
  const sy = new Float32Array(n * n)
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const at = (x: number, y: number) => h[((y + n) % n) * n + ((x + n) % n)]
      const k = j * n + i
      sx[k] = at(i + 1, j) - at(i - 1, j)
      sy[k] = at(i, j + 1) - at(i, j - 1)
      steep = Math.max(steep, Math.abs(sx[k]), Math.abs(sy[k]))
      lo = Math.min(lo, h[k])
      hi = Math.max(hi, h[k])
    }
  const data = new Uint8Array(n * n * 4)
  for (let k = 0; k < n * n; k++) {
    data[k * 4] = Math.round(127.5 + (127.5 * sx[k]) / steep)
    data[k * 4 + 1] = Math.round(127.5 + (127.5 * sy[k]) / steep)
    data[k * 4 + 2] = Math.round((255 * (h[k] - lo)) / (hi - lo))
    data[k * 4 + 3] = 255
  }
  const tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.generateMipmaps = true
  tex.anisotropy = 8
  tex.needsUpdate = true
  return tex
}

/** Water line against the rock armour and against the open beach either side of it (see scenery.ts and coast.ts). */
const LINE_ROCK = SITE.shoreZ + 5.1
const LINE_BEACH = SITE.shoreZ + 10.6

const PARS = /* glsl */ `
  uniform sampler2D uRipples;
  uniform sampler2D uMirror;
  uniform mat4 uMirrorMatrix;
  uniform float uTime;
  uniform float uMirrorOn;
  uniform float uCalm;
  uniform vec3 uShallow;
  uniform vec3 uDeep;
  uniform vec3 uEdge;
  uniform float uDusk;
  uniform vec3 uWake;
  varying vec3 vSeaPos;
`

const SURFACE = /* glsl */ `
  float seaDist = distance(cameraPosition, vSeaPos);
  vec2 seaP = vSeaPos.xz;
  // Three scales of ripple, each on its own heading. Far away the small ones average out, as they do to the eye.
  vec2 seaS = (texture2D(uRipples, seaP / 19.0 + uTime * vec2(0.016, 0.027)).rg - 0.5) * 0.62;
  vec2 seaB = texture2D(uRipples, vec2(seaP.y, -seaP.x) / 57.0 + uTime * vec2(-0.011, 0.014)).rg - 0.5;
  seaS += vec2(-seaB.y, seaB.x) * 0.52;
  seaS += (texture2D(uRipples, seaP / 171.0 + uTime * vec2(0.005, -0.004)).rg - 0.5) * 0.36;
  // Wind does not ruffle the sea evenly: it comes in patches, with slicks of smoother water between them.
  float seaGust = smoothstep(0.2, 0.8, texture2D(uRipples, seaP / 640.0 + uTime * vec2(0.0016, 0.0009) + 0.57).b);
  seaS *= 0.62 * uCalm * mix(0.4, 1.2, seaGust);

  // Depth of water: none at the shore, deep past the loading platform.
  float seaRock = smoothstep(-179.0, -161.0, seaP.x) * (1.0 - smoothstep(303.0, 321.0, seaP.x));
  float seaShore = seaP.y - mix(${LINE_BEACH.toFixed(1)}, ${LINE_ROCK.toFixed(1)}, seaRock);
  float seaBars = texture2D(uRipples, seaP / 430.0 + 0.31).b;
  float seaDeep = 1.0 - exp(-max(seaShore, 0.0) / 52.0);
  seaDeep = clamp(seaDeep + (seaBars - 0.5) * 0.5 * (1.0 - seaDeep) * seaDeep * 4.0, 0.0, 1.0);
  vec3 seaBody = mix(uShallow, uDeep, seaDeep);
  // In the last few metres the sand shows through.
  seaBody = mix(seaBody, uEdge, exp(-max(seaShore, 0.0) / 7.0) * 0.8);

  // Foam where the water works against the shore: a broken line that moves in and out.
  float seaLap = sin(uTime * 0.7 + seaP.x * 0.071) * 0.5 + sin(uTime * 0.43 - seaP.x * 0.023) * 0.6;
  float seaLace = texture2D(uRipples, seaP / 9.0 + uTime * vec2(0.012, 0.03)).b;
  float seaFoam = smoothstep(2.4, 0.0, seaShore - 1.4 - seaLap + (seaLace - 0.5) * 3.4) * 0.8 * uCalm;
  seaFoam += smoothstep(0.62, 0.9, seaLace) * smoothstep(9.0, 2.0, seaShore - seaLap) * 0.5 * uCalm;
  // The carrier under way: the two arms of her bow wave, and a churned lane astern.
  vec2 seaW = vec2(seaP.x - uWake.x, abs(seaP.y - uWake.y));
  if (uWake.z > 0.01 && seaW.x > 0.0) {
    float seaAstern = seaW.x - 284.0;
    float seaLane = smoothstep(-8.0, 12.0, seaAstern) * exp(-max(seaAstern, 0.0) / 300.0) * smoothstep(19.0 + max(seaAstern, 0.0) * 0.05, 3.0, seaW.y);
    float seaArm = exp(-pow((seaW.y - 5.0 - seaW.x * 0.33) / (1.9 + seaW.x * 0.02), 2.0)) * exp(-seaW.x / 320.0);
    // Broken water, not a painted line: the foam comes and goes with the ripples.
    float seaChurn = smoothstep(0.34, 0.78, seaLace) * (0.45 + 0.55 * texture2D(uRipples, seaP / 31.0 - uTime * vec2(0.01, 0.004)).b);
    seaFoam += min(0.7, uWake.z * (seaLane * (0.14 + 1.3 * seaChurn) + seaArm * (0.3 + 1.5 * seaChurn))) * uCalm;
  }
  seaFoam = clamp(seaFoam, 0.0, 1.0);
  // After dark the body of the water gives almost nothing back; what is seen is what it mirrors.
  diffuseColor.rgb = mix(seaBody * uDusk, vec3(0.86, 0.9, 0.9), seaFoam);
`

const ROUGH = /* glsl */ `
  #include <roughnessmap_fragment>
  // Far water is a blur of ripples too small to see, which behaves like a rougher surface.
  roughnessFactor = mix(roughnessFactor, 0.34, smoothstep(140.0, 2600.0, seaDist));
  roughnessFactor = mix(roughnessFactor, 0.85, seaFoam);
`

const NORMAL = /* glsl */ `
  #include <normal_fragment_maps>
  normal = normalize(mat3(viewMatrix) * normalize(vec3(-seaS.x, 1.0, -seaS.y)));
`

const REFLECT = /* glsl */ `
  #include <lights_fragment_maps>
  #if defined( RE_IndirectSpecular )
  {
    vec4 seaM = uMirrorMatrix * vec4(vSeaPos, 1.0);
    vec2 seaUv = seaM.xy / seaM.w;
    // A tilted patch of water throws its reflection up or down the picture far more than sideways, which is what draws lights out into streaks.
    vec2 seaAhead = normalize(seaP - cameraPosition.xz + 1e-4);
    float seaAlong = dot(seaS, seaAhead);
    float seaAcross = dot(seaS, vec2(-seaAhead.y, seaAhead.x));
    seaUv += vec2(seaAcross * 0.12, seaAlong * 0.55);
    float seaBlur = clamp(log2(max(seaDist, 1.0) / 260.0) + 0.5, 0.0, 3.0);
    vec3 seaMirror = texture2D(uMirror, clamp(seaUv, 0.002, 0.998), seaBlur).rgb;
    radiance = mix(radiance, seaMirror, uMirrorOn * (1.0 - seaFoam));
  }
  #endif
`

/** Colour of shallow water, of deep water and of the sandy fringe in each view. The diagram views flatten the sea into a plain field. */
const WATER: Record<ViewMode, [string, string, string]> = {
  physical: ['#4f968f', '#0b2c45', '#a9b79a'],
  health: ['#cfd6d6', '#c2cbcd', '#d6dad6'],
  flow: ['#0c1420', '#080e17', '#0c1420'],
  thermal: ['#090b12', '#06080d', '#090b12'],
}

const _plane = new THREE.Plane()
const _clip = new THREE.Vector4()
const _q = new THREE.Vector4()
const _eye = new THREE.Vector3()
const _look = new THREE.Vector3()
const _target = new THREE.Vector3()
const _rot = new THREE.Matrix4()
const _frustum = new THREE.Frustum()
const _vp = new THREE.Matrix4()
const NORMAL_UP = new THREE.Vector3(0, 1, 0)

export function Sea({ lite = false }: { lite?: boolean }) {
  const gl = useThree((s) => s.gl)
  const mesh = useRef<THREE.Mesh>(null)

  const { material, uniforms, geometry, target, mirrorCamera, bounds } = useMemo(() => {
    const [shallow, deep, edge] = WATER[useApp.getState().mode]
    const uniforms = {
      uRipples: { value: rippleTexture() },
      uMirror: { value: null as THREE.Texture | null },
      uMirrorMatrix: { value: new THREE.Matrix4() },
      uTime: { value: 0 },
      uMirrorOn: { value: 0 },
      uCalm: { value: 1 },
      uShallow: { value: new THREE.Color(shallow) },
      uDeep: { value: new THREE.Color(deep) },
      uEdge: { value: new THREE.Color(edge) },
      uDusk: { value: 1 },
      uWake: { value: new THREE.Vector3() },
    }
    const material = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.09, metalness: 0, ior: 1.333, envMapIntensity: 1 })
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSeaPos;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSeaPos = (modelMatrix * vec4(transformed, 1.0)).xyz;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + PARS)
        .replace('#include <color_fragment>', SURFACE)
        .replace('#include <roughnessmap_fragment>', ROUGH)
        .replace('#include <normal_fragment_maps>', NORMAL)
        .replace('#include <lights_fragment_maps>', REFLECT)
    }
    // One sheet from under the beach out past where the haze closes.
    const x0 = -9000
    const x1 = 9000
    const z0 = SITE.shoreZ - 8
    const z1 = 9000
    const geometry = new THREE.PlaneGeometry(x1 - x0, z1 - z0, 1, 1)
    geometry.rotateX(-Math.PI / 2)
    geometry.translate((x0 + x1) / 2, SITE.seaY, (z0 + z1) / 2)
    const target = new THREE.WebGLRenderTarget(512, 256, {
      type: THREE.HalfFloatType,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
    })
    uniforms.uMirror.value = target.texture
    const bounds = new THREE.Box3(new THREE.Vector3(x0, SITE.seaY - 0.5, SITE.shoreZ), new THREE.Vector3(x1, SITE.seaY + 0.5, z1))
    return { material, uniforms, geometry, target, mirrorCamera: new THREE.PerspectiveCamera(), bounds }
  }, [])

  useEffect(
    () => () => {
      material.dispose()
      geometry.dispose()
      target.dispose()
      uniforms.uRipples.value.dispose()
    },
    [material, geometry, target, uniforms],
  )

  const colours = useMemo(() => {
    const out = {} as Record<ViewMode, THREE.Color[]>
    for (const key of Object.keys(WATER) as ViewMode[]) out[key] = WATER[key].map((c) => new THREE.Color(c))
    return out
  }, [])

  useFrame(({ scene, camera, clock, size, viewport }, dt) => {
    const sea = mesh.current
    if (!sea) return
    const { mode } = useApp.getState()
    const a = 1 - Math.exp(-dt * 4)
    uniforms.uTime.value = clock.elapsedTime
    uniforms.uShallow.value.lerp(colours[mode][0], a)
    uniforms.uDeep.value.lerp(colours[mode][1], a)
    uniforms.uEdge.value.lerp(colours[mode][2], a)
    uniforms.uCalm.value = 0.3 + 0.7 * ambience.physical
    uniforms.uDusk.value = 1 - 0.78 * ambience.floods * ambience.physical
    uniforms.uWake.value.set(shipWake.x, shipWake.z, shipWake.k)

    const cam = camera as THREE.PerspectiveCamera
    cam.updateMatrixWorld()
    _vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
    _frustum.setFromProjectionMatrix(_vp)
    const want = MIRROR && !lite && cam.position.y > SITE.seaY + 0.5 && _frustum.intersectsBox(bounds)
    uniforms.uMirrorOn.value += ((want ? 1 : 0) - uniforms.uMirrorOn.value) * (1 - Math.exp(-dt * 6))
    if (!want) return

    // Half the picture's resolution is plenty for something seen through ripples.
    const w = Math.max(64, Math.min(1280, Math.round((size.width * viewport.dpr) / 2)))
    const h = Math.max(64, Math.min(800, Math.round((size.height * viewport.dpr) / 2)))
    if (target.width !== w || target.height !== h) target.setSize(w, h)

    // The camera's twin below the water line, looking up at the same scene.
    _eye.copy(cam.position)
    _eye.y = 2 * SITE.seaY - _eye.y
    _rot.extractRotation(cam.matrixWorld)
    _look.set(0, 0, -1).applyMatrix4(_rot).add(cam.position)
    _target.copy(_look)
    _target.y = 2 * SITE.seaY - _target.y
    mirrorCamera.position.copy(_eye)
    mirrorCamera.up.set(0, 1, 0).applyMatrix4(_rot)
    mirrorCamera.up.y *= -1
    mirrorCamera.lookAt(_target)
    mirrorCamera.near = cam.near
    mirrorCamera.far = cam.far
    mirrorCamera.updateMatrixWorld()
    mirrorCamera.projectionMatrix.copy(cam.projectionMatrix)
    mirrorCamera.projectionMatrixInverse.copy(cam.projectionMatrixInverse)

    uniforms.uMirrorMatrix.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(mirrorCamera.projectionMatrix).multiply(mirrorCamera.matrixWorldInverse)

    // Nothing below the water line belongs in the mirror: the near plane of the twin is laid along the surface.
    _plane.setFromNormalAndCoplanarPoint(NORMAL_UP, _look.set(0, SITE.seaY, 0)).applyMatrix4(mirrorCamera.matrixWorldInverse)
    _clip.set(_plane.normal.x, _plane.normal.y, _plane.normal.z, _plane.constant)
    const p = mirrorCamera.projectionMatrix.elements
    _q.set((Math.sign(_clip.x) + p[8]) / p[0], (Math.sign(_clip.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14])
    _clip.multiplyScalar(2 / _clip.dot(_q))
    p[2] = _clip.x
    p[6] = _clip.y
    p[10] = _clip.z + 1 - 0.003
    p[14] = _clip.w

    // Lamps are drawn larger and brighter in the mirror than they are: a point of light on rippled water spreads into a streak, and the ripples would otherwise lose it.
    const scale = lampGlow.uScale.value
    const level = lampGlow.uLevel.value
    lampGlow.uScale.value = scale * (h / (size.height * viewport.dpr)) * 1.7
    lampGlow.uLevel.value = level * 2.6
    const shadows = gl.shadowMap.autoUpdate
    const previous = gl.getRenderTarget()
    sea.visible = false
    gl.shadowMap.autoUpdate = false
    gl.setRenderTarget(target)
    gl.state.buffers.depth.setMask(true)
    gl.clear()
    gl.render(scene, mirrorCamera)
    gl.setRenderTarget(previous)
    gl.shadowMap.autoUpdate = shadows
    sea.visible = true
    lampGlow.uScale.value = scale
    lampGlow.uLevel.value = level
  })

  return <mesh ref={mesh} geometry={geometry} material={material} receiveShadow frustumCulled={false} renderOrder={-2} />
}
