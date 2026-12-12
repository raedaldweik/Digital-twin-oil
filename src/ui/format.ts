import { fmt, sim } from '../sim/engine'
import { ASSET_BY_ID, PLANT } from '../sim/plant'
import type { AssetId, ScenarioId, ScenarioState, TagDef, ViewMode } from '../sim/types'
import type { Tone } from './icons'

/** Plant clock for a simulation time in seconds, as HH:MM:SS (UTC). */
export function plantTime(t: number): string {
  return new Date(PLANT.startTime + t * 1000).toISOString().slice(11, 19)
}

export function mmss(minutes: number): string {
  const s = Math.max(0, Math.round(minutes * 60))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export function compact(value: number): string {
  if (Math.abs(value) >= 10000) return `${(value / 1000).toFixed(1)}K`
  return fmt(value, 0)
}

export function tagValue(tag: TagDef, value: number): string {
  return fmt(value, tag.decimals)
}

/** Unit as shown beside a value. "of 4" style units read better without a gap rule. */
export function unitOf(tag: TagDef): string {
  return tag.unit
}

/** The single live figure shown on an asset label or list row for the current view. */
export function headline(id: AssetId, mode: ViewMode): { value: string; unit: string } {
  const st = sim.assets[id]
  const def = ASSET_BY_ID[id]
  if (mode === 'health') return { value: String(Math.round(st.health)), unit: '' }
  if (mode === 'flow') return { value: `${Math.round(st.util * 100)}`, unit: '%' }
  if (mode === 'thermal') {
    const [a, b] = st.thermal
    const v = Math.abs(a - 35) > Math.abs(b - 35) ? a : b
    return { value: String(Math.round(v)), unit: '°C' }
  }
  if (!st.running) return { value: 'Offline', unit: '' }
  const tag = def.tags.find((t) => t.key === def.primary)!
  return { value: fmt(st.values[tag.key], tag.decimals), unit: tag.unit }
}

/** Assets that a running scenario touches, for routing "Investigate" to the scenario. */
export const AFFECTED: Record<ScenarioId, AssetId[]> = {
  bearing: ['K-201B', 'K-201A', 'FL-001'],
  fan: ['E-201', 'C-301'],
  moisture: ['V-401', 'X-501', 'C-501'],
}

export function scenarioTouches(sc: ScenarioState | null, id: AssetId): boolean {
  return !!sc && sc.phase !== 'resolved' && AFFECTED[sc.id].includes(id)
}

export const PHASE_META: Record<ScenarioState['phase'], { label: string; tone: Tone }> = {
  developing: { label: 'Developing', tone: 'warning' },
  escalated: { label: 'Escalated', tone: 'critical' },
  mitigated: { label: 'Mitigated', tone: 'good' },
  contained: { label: 'Contained', tone: 'good' },
  resolved: { label: 'Resolved', tone: 'good' },
}

/** What the predicted-time figure counts down to, per asset. */
export function rulLabel(id: AssetId): { title: string; note: string } {
  if (id === 'V-401') return { title: 'Cold box alarm predicted in', note: 'Hydrate builds once moisture passes 1 ppmv' }
  if (id === 'C-301') return { title: 'Off-spec gas predicted in', note: 'H₂S reaches the 4 ppm sales limit' }
  return { title: 'Predicted trip in', note: 'At the current rate of change' }
}
