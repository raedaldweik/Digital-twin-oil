import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { SITE } from '../sim/site'
import { ambience } from './Atmosphere'

/**
 * The plant after dark. Every lamp fitting on the site is a small lit box,
 * which is right close up and vanishes from a distance: at the scale of the
 * overview a fitting is a fraction of a pixel. So each one also carries a
 * point of light that never shrinks below a couple of pixels. Thousands of
 * them are what make a terminal read as a terminal at night, and they are
 * what the sea mirrors.
 */

/** Shared by every lamp point. The sea sets `uScale` again for its mirror pass, which renders at a lower resolution. */
export const lampGlow = {
  uLevel: { value: 0 },
  /** Pixels covered by one metre at a distance of one metre. */
  uScale: { value: 1000 },
  uFog: { value: new THREE.Vector2(300, 3000) },
}

const VERTEX = /* glsl */ `
  attribute vec3 tint;
  uniform float uLevel;
  uniform float uScale;
  uniform vec2 uFog;
  varying vec3 vTint;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float dist = length(mv.xyz);
    // Drawn a little in front of where it hangs, so that its own fitting does not cut the glow in half.
    mv.xyz *= 1.0 - min(0.4, 0.8 / dist);
    gl_Position = projectionMatrix * mv;
    float px = 2.0 * uScale / dist;
    gl_PointSize = clamp(px, 2.8, 40.0);
    // A lamp held at its smallest size gives up brightness instead of area, but never all of it.
    float far = clamp(px / 2.8, 0.35, 1.0);
    float haze = 1.0 - smoothstep(uFog.x, uFog.y, dist);
    vTint = tint * uLevel * far * haze;
  }
`

const FRAGMENT = /* glsl */ `
  varying vec3 vTint;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    float core = smoothstep(0.36, 0.0, r);
    float halo = pow(max(0.0, 1.0 - r), 3.0);
    gl_FragColor = vec4(vTint * (core * 3.0 + halo * 0.45), 1.0);
  }
`

const WARM = new THREE.Color('#ffc98f')
const SODIUM = new THREE.Color('#ffb066')
const WHITE = new THREE.Color('#e9f1ff')

function hash(n: number) {
  const s = Math.sin(n * 127.1) * 43758.5453
  return s - Math.floor(s)
}

/** One point per fitting in a merged lamp mesh: every fitting is a plain box of 36 corners. */
function pointsFor(mesh: THREE.Mesh, material: THREE.ShaderMaterial): THREE.Points | null {
  const src = mesh.geometry.attributes.position
  const count = Math.floor(src.count / 36)
  if (!count) return null
  mesh.updateWorldMatrix(true, false)
  const world = new THREE.Vector3()
  const pos = new Float32Array(count * 3)
  const tint = new Float32Array(count * 3)
  const c = new THREE.Color()
  for (let i = 0; i < count; i++) {
    let x = 0
    let y = 0
    let z = 0
    for (let k = 0; k < 36; k++) {
      x += src.getX(i * 36 + k)
      y += src.getY(i * 36 + k)
      z += src.getZ(i * 36 + k)
    }
    x /= 36
    y /= 36
    z /= 36
    pos.set([x, y, z], i * 3)
    world.set(x, y, z).applyMatrix4(mesh.matrixWorld)
    // White light over the water and on the ship, warmer light on the plant, with a scatter of older sodium fittings.
    const pick = hash(world.x * 3.1 + world.z * 7.7 + world.y)
    c.copy(world.z > SITE.shoreZ - 6 ? WHITE : pick < 0.2 ? SODIUM : pick < 0.42 ? WHITE : WARM)
    c.multiplyScalar(0.75 + 0.5 * hash(pick * 91.7))
    tint.set([c.r, c.g, c.b], i * 3)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('tint', new THREE.BufferAttribute(tint, 3))
  const points = new THREE.Points(geo, material)
  points.name = 'lamp-glow'
  // Never a click target, and never the reason an asset's bounding box grows.
  points.raycast = () => {}
  points.userData.proxy = true
  points.renderOrder = 6
  return points
}

export function Lights() {
  const scene = useThree((s) => s.scene)
  const made = useRef<THREE.Points[]>([])

  useEffect(() => {
    const material = new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: lampGlow,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    })
    const lamps: THREE.Mesh[] = []
    scene.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && o.name === 'lamp') lamps.push(o as THREE.Mesh)
    })
    const list: THREE.Points[] = []
    for (const mesh of lamps) {
      const points = pointsFor(mesh, material)
      if (!points || !mesh.parent) continue
      // It hangs from the same parent as the fittings, so it sails with the ship and swings with an arm.
      points.position.copy(mesh.position)
      points.quaternion.copy(mesh.quaternion)
      points.scale.copy(mesh.scale)
      points.visible = false
      mesh.parent.add(points)
      list.push(points)
    }
    made.current = list
    return () => {
      list.forEach((p) => {
        p.parent?.remove(p)
        p.geometry.dispose()
      })
      material.dispose()
      made.current = []
    }
  }, [scene])

  useFrame(({ size, viewport, camera, scene: s }) => {
    const level = ambience.lamps * ambience.physical
    lampGlow.uLevel.value = level
    const cam = camera as THREE.PerspectiveCamera
    lampGlow.uScale.value = (size.height * viewport.dpr) / (2 * Math.tan((cam.fov * Math.PI) / 360))
    const fog = s.fog as THREE.Fog | null
    if (fog) lampGlow.uFog.value.set(fog.near * 1.5, fog.far * 1.15)
    const on = level > 0.02
    for (const p of made.current) p.visible = on
  })

  return null
}
