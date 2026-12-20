import * as THREE from 'three'
import type { AssetId } from '../sim/types'
import type { Part } from './parts'

/** Root object of every asset, so that effects can find the meshes to outline. */
export const assetRoots = new Map<AssetId, THREE.Object3D>()

/** The labelled parts of every asset that can be opened up, in the order their markers are numbered. */
export const assetParts = new Map<AssetId, Part[]>()

export function meshesFor(ids: (AssetId | null | undefined)[]): THREE.Object3D[] {
  const out: THREE.Object3D[] = []
  const seen = new Set<AssetId>()
  for (const id of ids) {
    if (!id || seen.has(id)) continue
    seen.add(id)
    assetRoots.get(id)?.traverse((o) => {
      // Handrails and gratings are left out: outlined, they turn into visual noise.
      if ((o as THREE.Mesh).isMesh && !o.userData.proxy && o.name !== 'yellow' && o.name !== 'grating' && o.name !== 'lamp') out.push(o)
    })
  }
  return out
}
