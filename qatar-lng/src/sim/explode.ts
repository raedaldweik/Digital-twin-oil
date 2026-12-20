import type { AssetId } from './types'

/** How the camera frames an asset once it has been opened up. */
export interface OpenView {
  /** What the button in the inspector says. */
  label: string
  /** Point the camera looks at, relative to the asset origin. */
  target: [number, number, number]
  /** Camera bearing in degrees. Defaults to the asset's own. */
  az?: number
  el: number
  /** Half-extents that must fit in the part of the screen the panels leave free. */
  halfW: number
  halfH: number
  /** Closest the camera comes. */
  min: number
  /** Up to two inspection lamps that come on while the unit is open: where they hang, relative to the asset origin, and their strength in candela. */
  lamps?: { at: [number, number, number]; power: number; color?: string; reach?: number }[]
}

const train: OpenView = { label: 'Exploded view', target: [4, 3.5, 0], el: 15, halfW: 4.5, halfH: 3.4, min: 17 }

/** Lamps for a column seen from compass bearing `az`: one high in front that reaches down onto the trays, one level with the middle of the view. */
function column(az: number, y: number): OpenView['lamps'] {
  const x = Math.sin((az * Math.PI) / 180)
  const z = Math.cos((az * Math.PI) / 180)
  return [
    { at: [x * 9, y + 11, z * 9], power: 620 },
    { at: [x * 8, y - 1, z * 8], power: 170 },
  ]
}

/** Every asset that can be opened up. */
export const OPEN_VIEWS: Partial<Record<AssetId, OpenView>> = {
  'K-201A': train,
  'K-201B': train,
  'K-901': train,
  'K-601': train,
  'K-602': train,
  'E-201': { label: 'Exploded view', target: [0, 11.4, 0], az: 222, el: 20, halfW: 9.4, halfH: 5.4, min: 30 },
  'V-101': { label: 'Cutaway view', target: [0, 3.9, 0], el: 14, halfW: 7.4, halfH: 4.2, min: 22, lamps: [{ at: [-2.8, 5.6, 3.6], power: 30 }, { at: [2.8, 5.6, 3.6], power: 30 }] },
  'H-301': { label: 'Cutaway view', target: [0, 8.6, 0], el: 14, halfW: 7.5, halfH: 6.4, min: 30, lamps: [{ at: [0, 4.6, 0], power: 130, color: '#ff9c52' }, { at: [6.6, 11, 9.4], power: 420 }] },
  'V-401': { label: 'Cutaway view', target: [0, 6.7, 0], el: 8, halfW: 11.6, halfH: 6.4, min: 30, lamps: [{ at: [-4, 7.5, -6.5], power: 110 }, { at: [4, 7.5, -6.5], power: 110 }] },
  'C-301': { label: 'Cutaway view', target: [0, 11.5, 0], az: 298, el: 13, halfW: 6.5, halfH: 5.6, min: 24, lamps: column(298, 11.5) },
  'C-302': { label: 'Cutaway view', target: [0, 10.8, 0], el: 13, halfW: 6.5, halfH: 5.6, min: 24, lamps: column(350, 10.8) },
  'C-501': { label: 'Cutaway view', target: [0, 22.5, 0], el: 10, halfW: 7, halfH: 6.6, min: 26, lamps: column(150, 22.5) },
  'E-602': { label: 'Cutaway view', target: [0, 28, 0], az: 20, el: 5, halfW: 9.5, halfH: 20.5, min: 62, lamps: [{ at: [3.4, 41, 9.4], power: 700 }, { at: [3.4, 17, 9.4], power: 700 }] },
  'T-901': {
    label: 'Cutaway view', target: [0, 22, 0], az: 18, el: 13, halfW: 47, halfH: 28, min: 130,
    lamps: [{ at: [19, 40, 62], power: 5200, reach: 170 }, { at: [-34, 26, 52], power: 2200, reach: 130 }],
  },
  'X-501': { label: 'Exploded view', target: [5.75, 3.1, 0.2], az: 164, el: 14, halfW: 3.9, halfH: 2.9, min: 15, lamps: [{ at: [3.4, 6.4, -4.6], power: 90 }, { at: [8.2, 6.4, -4.6], power: 90 }] },
}
