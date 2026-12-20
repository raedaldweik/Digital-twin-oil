import { PerformanceMonitor } from '@react-three/drei'
import { Canvas, useFrame } from '@react-three/fiber'
import { Component, useMemo, useRef, useState, type ReactNode } from 'react'
import * as THREE from 'three'
import { sim } from '../sim/engine'
import { useApp } from '../state/store'
import { Assets } from './Assets'
import { Atmosphere } from './Atmosphere'
import { CameraRig } from './CameraRig'
import { Effects } from './Effects'
import { Flame } from './Flame'
import { Life } from './Life'
import { Lights } from './Lights'
import { applyWeather, MAT, type Weather } from './materials'
import { Piping } from './Piping'
import { Sea } from './Sea'
import { buildGantry, buildGroundGeometry, buildScenery } from './scenery'

/** Sand, sea bed, pads, roads, pipe rack, buildings, fence, jetty: everything that is not a tagged asset. */
function Site() {
  const scenery = useMemo(buildScenery, [])
  const ground = useMemo(buildGroundGeometry, [])
  return (
    <>
      <mesh geometry={ground} material={MAT.ground} receiveShadow />
      <primitive object={scenery} />
    </>
  )
}

/** The compressor shelter fades out while one of the machines under it is being inspected. */
function Gantry() {
  const { group, mats } = useMemo(() => {
    const group = buildGantry()
    const mats: { src: THREE.MeshStandardMaterial; own: THREE.MeshStandardMaterial }[] = []
    group.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (!mesh.isMesh) return
      const src = mesh.material as THREE.MeshStandardMaterial
      const own = src.clone()
      if (src.userData.weather) applyWeather(own, src.userData.weather as Weather)
      mesh.material = own
      mats.push({ src, own })
    })
    return { group, mats }
  }, [])
  const shown = useRef(1)
  useFrame((_, dt) => {
    const { selected } = useApp.getState()
    const hide = selected === 'K-201A' || selected === 'K-201B'
    shown.current += ((hide ? 0 : 1) - shown.current) * (1 - Math.exp(-dt * 6))
    const k = shown.current
    const solid = k > 0.985
    group.visible = k > 0.02
    for (const { src, own } of mats) {
      own.color.copy(src.color)
      own.emissiveIntensity = src.emissiveIntensity
      own.envMapIntensity = src.envMapIntensity
      if (own.envMap !== src.envMap || own.transparent === solid) {
        own.envMap = src.envMap
        own.transparent = !solid
        own.needsUpdate = true
      }
      own.opacity = solid ? 1 : k
      own.depthWrite = k > 0.5
    }
  })
  return <primitive object={group} />
}

class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    if (this.state.failed) {
      return <div className="scene-fallback">The 3D view could not start on this device. It needs WebGL 2.</div>
    }
    return this.props.children
  }
}

/** `?dpr=2` pins the render resolution, for taking stills. */
const FORCED_DPR = Number(new URLSearchParams(window.location.search).get('dpr')) || 0

export function Scene() {
  const select = useApp((s) => s.select)
  // Start sharp, and drop to one render pixel per CSS pixel if the device cannot hold the frame rate.
  const [dpr, setDpr] = useState<number | [number, number]>(FORCED_DPR || [1, 1.75])
  const [lite, setLite] = useState(false)
  const declines = useRef(0)
  return (
    <SceneBoundary>
      <Canvas
        shadows="percentage"
        flat
        dpr={dpr}
        gl={{ antialias: false, stencil: false, powerPreference: 'high-performance' }}
        camera={{ fov: 30, near: 2, far: 9000, position: [520, 150, 760] }}
        onCreated={(state) => {
          if (import.meta.env.DEV) Object.assign(window, { __r3f: state, __app: useApp, __sim: sim })
        }}
        onPointerMissed={() => {
          if (useApp.getState().selected) select(null)
        }}
      >
        {!FORCED_DPR && (
          <PerformanceMonitor
            flipflops={2}
            onDecline={() => {
              // A struggling device first loses resolution, then the lens blur.
              declines.current += 1
              setDpr(1)
              if (declines.current > 1) setLite(true)
            }}
          />
        )}
        <Atmosphere />
        <Site />
        <Gantry />
        <Assets />
        <Piping />
        <Flame />
        <Life />
        <CameraRig />
        <Lights />
        <Sea lite={lite} />
        <Effects lite={lite} />
      </Canvas>
    </SceneBoundary>
  )
}
