import { create } from 'zustand'
import { sim, type SimAction } from '../sim/engine'
import type { CopilotTopic } from '../sim/copilot'
import { ASSET_IDS } from '../sim/plant'
import type { Alarm, AssetId, Daylight, Kpis, ScenarioId, ScenarioState, SimEvent, Status, ViewMode } from '../sim/types'

const TICK_MS = 500

export interface AppState {
  mode: ViewMode
  /** Time of day in the physical view. */
  daylight: Daylight
  selected: AssetId | null
  hovered: AssetId | null
  /** The selected asset is opened up: exploded, or cut away. */
  exploded: boolean
  /** Whether the asset list was open before a unit was opened up. It makes room, and comes back afterwards. */
  railBefore: boolean | null
  /** Open copilot investigation, or null when the panel is closed. */
  copilot: CopilotTopic | null
  /** Bumped whenever a new investigation is requested, to restart playback. */
  copilotRun: number
  speed: number
  paused: boolean
  /** Increments on every simulation publish; subscribe to re-read live values from `sim`. */
  tick: number
  kpis: Kpis
  statuses: Record<AssetId, Status>
  alarms: Alarm[]
  events: SimEvent[]
  scenario: ScenarioState | null
  actions: SimAction[]
  bottleneck: AssetId | null
  railOpen: boolean
  /** Set once the user has moved the camera, which stops the intro drift. */
  userMoved: boolean

  setMode: (mode: ViewMode) => void
  setDaylight: (daylight: Daylight) => void
  select: (id: AssetId | null) => void
  hover: (id: AssetId | null) => void
  setExploded: (on: boolean) => void
  openCopilot: (topic: CopilotTopic) => void
  closeCopilot: () => void
  setSpeed: (speed: number) => void
  togglePause: () => void
  setRailOpen: (open: boolean) => void
  markUserMoved: () => void
  startScenario: (id: ScenarioId) => void
  resetScenario: () => void
  applyAction: (id: string) => void
}

function statuses(): Record<AssetId, Status> {
  const out = {} as Record<AssetId, Status>
  for (const id of ASSET_IDS) out[id] = sim.assets[id].status
  return out
}

function snapshot() {
  return {
    kpis: sim.kpis,
    alarms: sim.alarms.map((a) => ({ ...a })),
    events: sim.events.slice(),
    scenario: sim.scenario ? { ...sim.scenario, actionsTaken: [...sim.scenario.actionsTaken] } : null,
    actions: sim.actions(),
    bottleneck: sim.bottleneck(),
  }
}

export const useApp = create<AppState>((set, get) => ({
  mode: 'physical',
  daylight: 'golden',
  selected: null,
  hovered: null,
  exploded: false,
  railBefore: null,
  copilot: null,
  copilotRun: 0,
  speed: 1,
  paused: false,
  tick: 0,
  statuses: statuses(),
  railOpen: true,
  userMoved: false,
  ...snapshot(),

  setMode: (mode) => set({ mode }),
  setDaylight: (daylight) => set({ daylight }),
  select: (id) => set((s) => ({ selected: id, userMoved: true, ...(id === s.selected || !s.exploded ? {} : { exploded: false, railOpen: s.railBefore ?? s.railOpen, railBefore: null }) })),
  hover: (id) => {
    if (get().hovered !== id) set({ hovered: id })
  },
  setExploded: (on) =>
    set((s) => {
      if (on === s.exploded) return {}
      return on ? { exploded: true, railBefore: s.railOpen, railOpen: false } : { exploded: false, railOpen: s.railBefore ?? s.railOpen, railBefore: null }
    }),
  openCopilot: (topic) => set((s) => ({ copilot: topic, copilotRun: s.copilotRun + 1 })),
  closeCopilot: () => set({ copilot: null }),
  setSpeed: (speed) => set({ speed, paused: false }),
  togglePause: () => set((s) => ({ paused: !s.paused })),
  setRailOpen: (open) => set({ railOpen: open }),
  markUserMoved: () => {
    if (!get().userMoved) set({ userMoved: true })
  },
  startScenario: (id) => {
    sim.startScenario(id)
    publish()
  },
  resetScenario: () => {
    sim.resetScenario()
    publish()
  },
  applyAction: (id) => {
    sim.applyAction(id)
    publish()
  },
}))

function publish() {
  const prev = useApp.getState()
  const next = statuses()
  const same = ASSET_IDS.every((id) => prev.statuses[id] === next[id])
  useApp.setState({ tick: prev.tick + 1, statuses: same ? prev.statuses : next, ...snapshot() })
}

let timer: ReturnType<typeof setInterval> | null = null

export function startSimulation() {
  if (timer) return
  timer = setInterval(() => {
    const { paused, speed } = useApp.getState()
    if (paused) return
    sim.advance((TICK_MS / 1000) * speed)
    publish()
  }, TICK_MS)
}

export function stopSimulation() {
  if (timer) clearInterval(timer)
  timer = null
}

/** Re-render on every simulation publish. */
export const useTick = () => useApp((s) => s.tick)

/** True when the scene is dark, so the HUD and effects should use their dark set-up. */
export const isDarkScene = (s: Pick<AppState, 'mode' | 'daylight'>) => s.mode === 'flow' || s.mode === 'thermal' || (s.mode === 'physical' && s.daylight === 'night')
