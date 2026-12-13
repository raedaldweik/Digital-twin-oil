import * as THREE from 'three'
import asphaltA from '../assets/textures/asphalt_a.jpg'
import asphaltN from '../assets/textures/asphalt_n.jpg'
import concreteA from '../assets/textures/concrete_a.jpg'
import concreteN from '../assets/textures/concrete_n.jpg'
import duneA from '../assets/textures/dune_a.jpg'
import duneN from '../assets/textures/dune_n.jpg'
import fillA from '../assets/textures/fill_a.jpg'
import fillN from '../assets/textures/fill_n.jpg'
import paintA from '../assets/textures/paint_a.jpg'
import paintN from '../assets/textures/paint_n.jpg'
import sheetA from '../assets/textures/sheet_a.jpg'
import sheetN from '../assets/textures/sheet_n.jpg'
import skyDay from '../assets/textures/sky_day.jpg'
import skyGolden from '../assets/textures/sky_golden.jpg'
import skyNight from '../assets/textures/sky_night.jpg'

/**
 * Photographed surfaces and skies (Poly Haven, CC0; see scripts/fetch-textures.py).
 * Each surface is a base colour and a second image holding the normal in red
 * and green and the roughness in blue. They load after the first frame: until
 * one arrives its place is held by a single texel of its average, so the scene
 * is complete from the start and simply gains its grain a moment later.
 */

export type ScanKey = 'paint' | 'concrete' | 'dune' | 'fill' | 'asphalt' | 'sheet'

/** Average base colour (linear) and roughness of each scan, as printed by the fetch script. */
export const SCAN_MEAN: Record<ScanKey, { rgb: [number, number, number]; rough: number }> = {
  paint: { rgb: [0.188, 0.159, 0.092], rough: 0.82 },
  concrete: { rgb: [0.092, 0.093, 0.087], rough: 0.54 },
  dune: { rgb: [0.288, 0.242, 0.199], rough: 0.61 },
  fill: { rgb: [0.297, 0.163, 0.073], rough: 0.79 },
  asphalt: { rgb: [0.111, 0.11, 0.097], rough: 0.77 },
  sheet: { rgb: [0.411, 0.459, 0.436], rough: 0.7 },
}

const FILES: Record<ScanKey, [string, string]> = {
  paint: [paintA, paintN],
  concrete: [concreteA, concreteN],
  dune: [duneA, duneN],
  fill: [fillA, fillN],
  asphalt: [asphaltA, asphaltN],
  sheet: [sheetA, sheetN],
}

function texel(r: number, g: number, b: number, srgb: boolean) {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1, THREE.RGBAFormat)
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.needsUpdate = true
  return t as THREE.Texture
}

const encode = (v: number) => Math.round(Math.pow(v, 1 / 2.2) * 255)
const loader = new THREE.TextureLoader()

function load(url: string, srgb: boolean, slot: { value: THREE.Texture }) {
  loader.load(url, (t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
    t.anisotropy = 8
    const held = slot.value
    slot.value = t
    held.dispose()
  })
}

/** Shader uniforms for every scan: `a` is the base colour, `n` the normal and roughness. */
export const SCANS = {} as Record<ScanKey, { a: { value: THREE.Texture }; n: { value: THREE.Texture } }>

for (const key of Object.keys(FILES) as ScanKey[]) {
  const mean = SCAN_MEAN[key]
  const a = { value: texel(encode(mean.rgb[0]), encode(mean.rgb[1]), encode(mean.rgb[2]), true) }
  const n = { value: texel(128, 128, Math.round(mean.rough * 255), false) }
  SCANS[key] = { a, n }
  load(FILES[key][0], true, a)
  load(FILES[key][1], false, n)
}

export type SkyKey = 'day' | 'golden' | 'night'

/** The sky strips run from the zenith to this many degrees below the horizon. */
export const SKY_BELOW = 8.4

const SKY_FILES: Record<SkyKey, string> = { day: skyDay, golden: skyGolden, night: skyNight }

/** Load the three sky photographs. `onLoad` runs as each one arrives. */
export function loadSkies(onLoad: (key: SkyKey, texture: THREE.Texture) => void) {
  for (const key of Object.keys(SKY_FILES) as SkyKey[]) {
    loader.load(SKY_FILES[key], (t) => {
      t.wrapS = THREE.RepeatWrapping
      t.wrapT = THREE.ClampToEdgeWrapping
      t.colorSpace = THREE.SRGBColorSpace
      t.minFilter = THREE.LinearFilter
      t.generateMipmaps = false
      onLoad(key, t)
    })
  }
}
