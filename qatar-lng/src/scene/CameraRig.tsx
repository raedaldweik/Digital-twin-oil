import { CameraControls } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import type CameraControlsImpl from 'camera-controls'
import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { OPEN_VIEWS } from '../sim/explode'
import { ASSET_BY_ID } from '../sim/plant'
import { useApp } from '../state/store'
import { assetRoots } from './registry'

const DEG = Math.PI / 180
const FOV = 30
// Low enough to put the horizon and the sky in the frame: a site seen against its sky reads as a place, one seen from above as a model.
const OVERVIEW = { az: 40 * DEG, el: 12 * DEG, target: [100, 14, 170] as const }
/** Widths the HUD panels take out of the viewport (see hud.css). */
const RAIL = 304
const PANEL = 424
const BOUNDS = new THREE.Box3(new THREE.Vector3(-150, 0, -125), new THREE.Vector3(350, 60, 400))

function orbit(target: readonly [number, number, number], az: number, el: number, dist: number): [number, number, number] {
  return [target[0] + dist * Math.cos(el) * Math.sin(az), target[1] + dist * Math.sin(el), target[2] + dist * Math.cos(el) * Math.cos(az)]
}

/**
 * Drives the camera: an opening glide into the overview, a fly-to on selection,
 * a close-up for an asset that has been opened up, and a horizontal view shift so that
 * the subject stays centred in the part of the screen the panels leave free.
 */
export function CameraRig() {
  const controls = useRef<CameraControlsImpl>(null)
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera
  const size = useThree((s) => s.size)
  const selected = useApp((s) => s.selected)
  const exploded = useApp((s) => s.exploded)
  const railOpen = useApp((s) => s.railOpen)
  const panelOpen = useApp((s) => s.selected !== null || s.copilot !== null)
  const opened = useApp((s) => s.exploded && s.selected !== null && s.copilot === null)
  const markUserMoved = useApp((s) => s.markUserMoved)

  const wide = size.width >= 900
  const left = wide && railOpen ? RAIL : 0
  const right = wide && panelOpen ? PANEL : 0
  const freeAspect = Math.max(0.35, (size.width - left - right) / size.height)
  // On a narrow screen the bars stack at the top and the inspector is a bottom sheet.
  // An opened unit gets more of it: the figures bar goes and the sheet shrinks to the list of parts.
  const top = wide ? 0 : opened ? 116 : 176
  const bottom = wide ? 0 : opened ? size.height * 0.46 : panelOpen ? size.height * 0.55 : 76
  const freeV = Math.max(0.15, (size.height - top - bottom) / size.height)
  const fitV = wide ? 0.62 : 0.85 * freeV

  const shift = useRef({ x: (right - left) / 2, y: (bottom - top) / 2, tx: 0, ty: 0, w: 0, h: 0, ax: NaN, ay: NaN })
  shift.current.tx = (right - left) / 2
  shift.current.ty = (bottom - top) / 2

  const started = useRef(false)
  const overviewAz = useRef(OVERVIEW.az)
  const boxes = useRef(new Map<string, THREE.Box3>())
  const intro = useRef(0)

  useEffect(() => {
    const c = controls.current
    if (!c) return
    c.minDistance = 12
    c.maxDistance = 1700
    c.minPolarAngle = 0.12
    c.maxPolarAngle = Math.PI / 2 - 0.05
    c.dollyToCursor = true
    c.draggingSmoothTime = 0.12
    c.setBoundary(BOUNDS)
    const onStart = () => markUserMoved()
    c.addEventListener('controlstart', onStart)
    return () => c.removeEventListener('controlstart', onStart)
  }, [markUserMoved])

  useEffect(() => {
    const c = controls.current
    if (!c) return
    const tanHalf = Math.tan((FOV / 2) * DEG)
    if (selected) {
      const def = ASSET_BY_ID[selected]
      const [x, , z] = def.position
      const az = def.view.az * DEG
      const open = exploded ? OPEN_VIEWS[selected] : undefined
      if (open) {
        const target = [x + open.target[0], open.target[1], z + open.target[2]] as const
        // The side margins are there for the labels. A narrow screen shows numbered markers instead, so it can come closer.
        const room = wide ? 1 : 0.78
        const dist = Math.max(open.min, (open.halfW * room) / (0.74 * tanHalf * freeAspect), open.halfH / ((wide ? fitV : fitV * 0.72) * tanHalf))
        const pos = orbit(target, (open.az ?? def.view.az) * DEG, open.el * DEG, dist)
        c.smoothTime = 0.55
        void c.setLookAt(pos[0], pos[1], pos[2], target[0], target[1], target[2], true)
      } else {
        // Frame the asset's own bounding box inside the part of the screen the panels leave free.
        let box = boxes.current.get(selected)
        const root = assetRoots.get(selected)
        if (!box && root) {
          box = new THREE.Box3().setFromObject(root)
          // The carrier moves, so her box is measured afresh each time.
          if (selected !== 'LNGC') boxes.current.set(selected, box)
        }
        const el = def.view.el * DEG
        const sx = box ? box.max.x - box.min.x : 12
        const sy = box ? box.max.y - box.min.y : def.height
        const sz = box ? box.max.z - box.min.z : 12
        const halfW = (Math.abs(sx * Math.cos(az)) + Math.abs(sz * Math.sin(az))) / 2
        const depth = (Math.abs(sx * Math.sin(az)) + Math.abs(sz * Math.cos(az))) / 2
        const halfH = (sy * Math.cos(el)) / 2 + depth * Math.sin(el)
        const dist = Math.max(18, halfW / (0.76 * tanHalf * freeAspect), halfH / (fitV * tanHalf))
        const target = [box ? (box.min.x + box.max.x) / 2 : x, (box ? (box.min.y + box.max.y) / 2 : def.view.targetY) + halfH * 0.1, box ? (box.min.z + box.max.z) / 2 : z] as const
        const pos = orbit(target, az, el, dist)
        c.smoothTime = 0.7
        void c.setLookAt(pos[0], pos[1], pos[2], target[0], target[1], target[2], true)
      }
      started.current = true
      return
    }
    // A portrait screen cannot hold the whole width of the site, so it looks steeper and frames the berth, the tanks and the liquefaction train.
    const portrait = freeAspect < 0.85
    const az = portrait ? 18 * DEG : OVERVIEW.az
    const el = portrait ? 30 * DEG : OVERVIEW.el
    overviewAz.current = az
    const dist = Math.min(1600, Math.max(480, (portrait ? 290 : 480) / (2 * tanHalf * freeAspect), (portrait ? 330 : 240) / (2 * tanHalf * (wide ? 1 : freeV))))
    const pos = orbit(OVERVIEW.target, az, el, dist)
    if (!started.current) {
      // Opening shot: start low and wide, then settle into the overview.
      started.current = true
      // It opens on the horizon, so the first thing seen is the plant under its sky.
      const from = orbit(OVERVIEW.target, az + 34 * DEG, 8 * DEG, dist * 1.2)
      void c.setLookAt(from[0], from[1], from[2], OVERVIEW.target[0], OVERVIEW.target[1], OVERVIEW.target[2], false)
      c.smoothTime = 2.4
      void c.setLookAt(pos[0], pos[1], pos[2], OVERVIEW.target[0], OVERVIEW.target[1], OVERVIEW.target[2], true)
      return
    }
    if (!useApp.getState().userMoved && intro.current < 4) return
    c.smoothTime = 0.8
    void c.setLookAt(pos[0], pos[1], pos[2], OVERVIEW.target[0], OVERVIEW.target[1], OVERVIEW.target[2], true)
  }, [selected, exploded, freeAspect, fitV])

  useFrame((_, dt) => {
    const c = controls.current
    intro.current += dt
    // A slow drift keeps the overview alive until the user takes over.
    if (c && intro.current > 5 && !useApp.getState().userMoved && !useApp.getState().selected) {
      void c.rotateAzimuthTo(overviewAz.current + 7 * DEG * Math.sin((intro.current - 5) * 0.045), true)
    }
    const s = shift.current
    const k = 1 - Math.exp(-dt * 5)
    s.x += (s.tx - s.x) * k
    s.y += (s.ty - s.y) * k
    if (Math.abs(s.tx - s.x) < 0.25) s.x = s.tx
    if (Math.abs(s.ty - s.y) < 0.25) s.y = s.ty
    if (s.ax !== s.x || s.ay !== s.y || s.w !== size.width || s.h !== size.height) {
      s.ax = s.x
      s.ay = s.y
      s.w = size.width
      s.h = size.height
      camera.setViewOffset(size.width, size.height, s.x, s.y, size.width, size.height)
    }
  })

  return <CameraControls ref={controls} makeDefault />
}
