import * as THREE from 'three'
import type { Status } from '../sim/types'

export const STATUS_HEX: Record<Status, string> = {
  healthy: '#0aac23',
  watch: '#fbb315',
  degraded: '#f18a59',
  critical: '#dc3c3d',
  offline: '#8a8f98',
}

// On large 3D surfaces the pure "good" green shouts; healthy equipment gets a calmer step of the same hue so that anything off-normal is what draws the eye.
const GOOD = new THREE.Color('#58b368')
const WARN = new THREE.Color(STATUS_HEX.watch)
const SERIOUS = new THREE.Color(STATUS_HEX.degraded)
const CRIT = new THREE.Color(STATUS_HEX.critical)
const OFF = new THREE.Color(STATUS_HEX.offline)

const BY_STATUS: Record<Status, THREE.Color> = { healthy: GOOD, watch: WARN, degraded: SERIOUS, critical: CRIT, offline: OFF }

/** Colour of an asset body in the health view: one step per status, matching the legend. */
export function healthColor(status: Status, out: THREE.Color, alpha = 1): THREE.Color {
  return out.lerp(BY_STATUS[status], alpha)
}

export const THERMAL = { min: -100, mid: 35, max: 350 }
const COLD = new THREE.Color('#2f7fe0')
const MID = new THREE.Color('#4a4f58')
const HOT = new THREE.Color('#e8452f')
const TIP = new THREE.Color('#ffd27a')

/**
 * Diverging temperature scale: blue below ambient, neutral grey at 35 °C, red
 * above, with a yellow-white tip for flame temperatures. Both arms use a
 * square-root-like ramp so moderate departures from ambient stay readable.
 */
export function thermalColor(tempC: number, out: THREE.Color = new THREE.Color()): THREE.Color {
  if (tempC <= THERMAL.mid) {
    const u = Math.pow(Math.min(1, (THERMAL.mid - tempC) / (THERMAL.mid - THERMAL.min)), 0.7)
    return out.copy(MID).lerp(COLD, u)
  }
  const u = Math.pow(Math.min(1, (tempC - THERMAL.mid) / (THERMAL.max - THERMAL.mid)), 0.6)
  out.copy(MID).lerp(HOT, u)
  if (tempC > 300) out.lerp(TIP, Math.min(1, (tempC - 300) / 400))
  return out
}

/** How strongly a surface at this temperature should glow in the thermal view. */
export function thermalGlow(tempC: number): number {
  const d = tempC <= THERMAL.mid ? (THERMAL.mid - tempC) / (THERMAL.mid - THERMAL.min) : (tempC - THERMAL.mid) / (THERMAL.max - THERMAL.mid)
  return 0.78 + 0.95 * Math.min(1.4, d)
}
