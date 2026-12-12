import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { sim } from '../sim/engine'
import { ASSET_BY_ID } from '../sim/plant'
import { useApp } from '../state/store'
import { FLARE_TIP_Y } from './equipment'

const VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uHeight;
  uniform float uWidth;
  varying float vH;
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    vec3 p = position;
    vH = p.y;
    float wob = sin(uTime * 5.3 + vH * 9.0) * 0.07 + sin(uTime * 9.7 + vH * 17.0) * 0.035;
    p.x = p.x * uWidth * (1.0 + wob);
    p.z = p.z * uWidth * (1.0 - wob);
    p.y *= uHeight;
    // Lean and whip with the wind, more toward the tip.
    float lean = vH * vH * uHeight;
    p.x += lean * (0.34 + 0.07 * sin(uTime * 2.3 + vH * 4.0));
    p.z += lean * 0.06 * sin(uTime * 3.4 + vH * 6.0);
    vec4 world = modelMatrix * vec4(p, 1.0);
    vN = normalize(mat3(modelMatrix) * normal);
    vV = normalize(cameraPosition - world.xyz);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`

const FRAGMENT = /* glsl */ `
  uniform float uTime;
  varying float vH;
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    float facing = pow(abs(dot(normalize(vN), normalize(vV))), 1.2);
    vec3 core = vec3(1.0, 0.84, 0.46) * 1.9;
    vec3 mid = vec3(1.0, 0.4, 0.05) * 1.5;
    vec3 tip = vec3(0.86, 0.2, 0.04);
    vec3 col = mix(core, mid, smoothstep(0.0, 0.4, vH));
    col = mix(col, tip, smoothstep(0.4, 1.0, vH));
    col *= 0.8 + 0.35 * facing;
    float flicker = 0.9 + 0.1 * sin(uTime * 13.0 + vH * 21.0);
    float alpha = (0.62 + 0.38 * facing) * (1.0 - smoothstep(0.68, 1.0, vH)) * flicker;
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
  }
`

/** The flare flame. Its size follows the simulated flaring rate; the pilot always burns. */
export function Flame() {
  const base = ASSET_BY_ID['FL-001'].position
  const light = useRef<THREE.PointLight>(null)
  const size = useRef(2.4)
  const night = useRef(0)

  const geometry = useMemo(() => {
    const pts: THREE.Vector2[] = []
    const n = 22
    for (let i = 0; i <= n; i++) {
      const t = i / n
      const r = 0.16 * (1 - t) + 0.5 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.6)), 0.9) * (1 - 0.3 * t)
      pts.push(new THREE.Vector2(Math.max(0.0001, r), t))
    }
    return new THREE.LatheGeometry(pts, 28)
  }, [])

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
        fog: false,
        uniforms: { uTime: { value: 0 }, uHeight: { value: 2.4 }, uWidth: { value: 1.2 } },
      }),
    [],
  )

  useFrame(({ clock }, dt) => {
    const k = Math.sqrt(Math.min(1, Math.max(0, sim.flare) / 170))
    const target = 2.4 + 27 * k
    size.current += (target - size.current) * (1 - Math.exp(-dt * 1.6))
    const h = size.current
    material.uniforms.uTime.value = clock.elapsedTime
    material.uniforms.uHeight.value = h
    material.uniforms.uWidth.value = 1.0 + 0.2 * h
    // In daylight the flame barely lights the ground; after dark it dominates.
    const mode = useApp.getState().mode
    night.current += ((mode === 'flow' || mode === 'thermal' ? 1 : 0.07) - night.current) * (1 - Math.exp(-dt * 3))
    if (light.current) {
      light.current.intensity = night.current * (500 + 2200 * h) * (0.92 + 0.08 * Math.sin(clock.elapsedTime * 11))
      light.current.position.y = FLARE_TIP_Y + h * 0.4
    }
  })

  return (
    <group position={[base[0], 0, base[2]]}>
      <mesh geometry={geometry} material={material} position={[0, FLARE_TIP_Y, 0]} frustumCulled={false} renderOrder={5} />
      <pointLight ref={light} color="#ff9a4d" position={[0, FLARE_TIP_Y + 1, 0]} decay={2} distance={420} />
    </group>
  )
}
