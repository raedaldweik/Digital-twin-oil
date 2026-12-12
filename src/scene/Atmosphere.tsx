import { Environment, Lightformer } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { ViewMode } from '../sim/types'
import { useApp } from '../state/store'
import { blendSiteMaterials, setEnvironment, setEnvironmentStrength } from './materials'

interface Look {
  zenith: string
  horizon: string
  sun: string
  sunI: number
  hemiSky: string
  hemiGround: string
  hemiI: number
  env: number
  glow: number
  fogNear: number
  fogFar: number
}

/** One lighting set-up per view mode. The scene blends between them. */
const LOOKS: Record<ViewMode, Look> = {
  physical: { zenith: '#9dbcd6', horizon: '#eee0c6', sun: '#fff0d8', sunI: 3.5, hemiSky: '#dfe9f6', hemiGround: '#d6bd93', hemiI: 0.7, env: 0.9, glow: 1, fogNear: 700, fogFar: 2700 },
  health: { zenith: '#e3ded4', horizon: '#eee9de', sun: '#ffffff', sunI: 2.7, hemiSky: '#f4f1ea', hemiGround: '#ddd6c8', hemiI: 1.0, env: 0.5, glow: 0, fogNear: 600, fogFar: 2400 },
  flow: { zenith: '#070a10', horizon: '#131a24', sun: '#b9c8e2', sunI: 1.4, hemiSky: '#5d6d86', hemiGround: '#1c232e', hemiI: 1.5, env: 0.45, glow: 0, fogNear: 450, fogFar: 2000 },
  thermal: { zenith: '#050609', horizon: '#0d0e15', sun: '#9aa0b4', sunI: 0.7, hemiSky: '#444859', hemiGround: '#121319', hemiI: 1.0, env: 0.16, glow: 0, fogNear: 450, fogFar: 2000 },
}

export const SUN_POSITION = new THREE.Vector3(-150, 210, 110)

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
  varying vec3 vDir;
  void main() {
    vec3 d = normalize(vDir);
    float h = clamp(d.y, 0.0, 1.0);
    vec3 col = mix(uHorizon, uZenith, pow(h, 0.5));
    float s = max(dot(d, uSunDir), 0.0);
    col += uSun * (pow(s, 900.0) * 5.0 + pow(s, 40.0) * 0.22 + pow(s, 6.0) * 0.06) * uGlow;
    gl_FragColor = vec4(col, 1.0);
  }
`

const ENV_FRAGMENT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vec3 d = normalize(vDir);
    vec3 sky = mix(vec3(1.25, 1.14, 0.98), vec3(0.50, 0.68, 0.92), pow(clamp(d.y, 0.0, 1.0), 0.45));
    vec3 ground = mix(vec3(0.95, 0.80, 0.58), vec3(0.42, 0.34, 0.24), clamp(-d.y * 1.6, 0.0, 1.0));
    gl_FragColor = vec4(mix(ground, sky, smoothstep(-0.02, 0.03, d.y)), 1.0);
  }
`

const ENV_VERTEX = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

export function Atmosphere() {
  const scene = useThree((s) => s.scene)
  const sun = useRef<THREE.DirectionalLight>(null)
  const hemi = useRef<THREE.HemisphereLight>(null)
  const applied = useRef<THREE.Texture | null>(null)

  const looks = useMemo(() => {
    const out = {} as Record<ViewMode, { zenith: THREE.Color; horizon: THREE.Color; sun: THREE.Color; hemiSky: THREE.Color; hemiGround: THREE.Color }>
    for (const key of Object.keys(LOOKS) as ViewMode[]) {
      const l = LOOKS[key]
      out[key] = { zenith: new THREE.Color(l.zenith), horizon: new THREE.Color(l.horizon), sun: new THREE.Color(l.sun), hemiSky: new THREE.Color(l.hemiSky), hemiGround: new THREE.Color(l.hemiGround) }
    }
    return out
  }, [])

  const sky = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: SKY_VERTEX,
        fragmentShader: SKY_FRAGMENT,
        side: THREE.BackSide,
        depthWrite: false,
        depthTest: true,
        fog: false,
        uniforms: {
          uZenith: { value: new THREE.Color(LOOKS.physical.zenith) },
          uHorizon: { value: new THREE.Color(LOOKS.physical.horizon) },
          uSun: { value: new THREE.Color(LOOKS.physical.sun) },
          uSunDir: { value: SUN_POSITION.clone().normalize() },
          uGlow: { value: 1 },
        },
      }),
    [],
  )

  const fog = useMemo(() => new THREE.Fog(LOOKS.physical.horizon, LOOKS.physical.fogNear, LOOKS.physical.fogFar), [])

  useEffect(() => {
    scene.fog = fog
    scene.environmentIntensity = LOOKS.physical.env
    return () => {
      scene.fog = null
    }
  }, [scene, fog])

  useEffect(() => {
    const light = sun.current
    if (!light) return
    const cam = light.shadow.camera
    cam.left = -215
    cam.right = 215
    cam.top = 175
    cam.bottom = -175
    cam.near = 20
    cam.far = 720
    cam.updateProjectionMatrix()
    light.target.position.set(0, 0, -4)
    light.target.updateMatrixWorld()
  }, [])

  useFrame((_, dt) => {
    const mode = useApp.getState().mode
    const target = LOOKS[mode]
    const c = looks[mode]
    const a = 1 - Math.exp(-dt * 4)
    sky.uniforms.uZenith.value.lerp(c.zenith, a)
    sky.uniforms.uHorizon.value.lerp(c.horizon, a)
    sky.uniforms.uSun.value.lerp(c.sun, a)
    sky.uniforms.uGlow.value += (target.glow - sky.uniforms.uGlow.value) * a
    fog.color.lerp(c.horizon, a)
    fog.near += (target.fogNear - fog.near) * a
    fog.far += (target.fogFar - fog.far) * a
    if (sun.current) {
      sun.current.color.lerp(c.sun, a)
      sun.current.intensity += (target.sunI - sun.current.intensity) * a
    }
    if (hemi.current) {
      hemi.current.color.lerp(c.hemiSky, a)
      hemi.current.groundColor.lerp(c.hemiGround, a)
      hemi.current.intensity += (target.hemiI - hemi.current.intensity) * a
    }
    scene.environmentIntensity += (target.env - scene.environmentIntensity) * a
    if (scene.environment !== applied.current) {
      applied.current = scene.environment
      setEnvironment(scene.environment)
    }
    setEnvironmentStrength(scene.environmentIntensity)
    blendSiteMaterials(mode, a)
  })

  return (
    <>
      <mesh material={sky} frustumCulled={false} renderOrder={-10}>
        <sphereGeometry args={[1, 48, 24]} />
      </mesh>
      <hemisphereLight ref={hemi} args={[LOOKS.physical.hemiSky, LOOKS.physical.hemiGround, LOOKS.physical.hemiI]} />
      <directionalLight
        ref={sun}
        position={SUN_POSITION}
        color={LOOKS.physical.sun}
        intensity={LOOKS.physical.sunI}
        castShadow
        shadow-mapSize={[4096, 4096]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.28}
        shadow-radius={2.2}
      />
      <Environment frames={1} resolution={256} background={false}>
        <mesh scale={60}>
          <sphereGeometry args={[1, 48, 24]} />
          <shaderMaterial side={THREE.BackSide} vertexShader={ENV_VERTEX} fragmentShader={ENV_FRAGMENT} />
        </mesh>
        <Lightformer form="circle" intensity={22} color="#fff2dc" position={[-15, 21, 11]} scale={7} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={1.6} color="#ffffff" position={[14, 9, 18]} scale={[26, 9, 1]} target={[0, 0, 0]} />
      </Environment>
    </>
  )
}
