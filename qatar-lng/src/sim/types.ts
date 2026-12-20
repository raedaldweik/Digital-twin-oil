export type AssetId =
  | 'SC-101'
  | 'V-101'
  | 'K-201A'
  | 'K-201B'
  | 'E-201'
  | 'C-301'
  | 'C-302'
  | 'H-301'
  | 'V-401'
  | 'X-501'
  | 'C-501'
  | 'K-901'
  | 'M-901'
  | 'T-701'
  | 'T-801'
  | 'FL-001'
  | 'K-601'
  | 'K-602'
  | 'E-601'
  | 'E-602'
  | 'T-901'
  | 'L-901'
  | 'LNGC'

export type Status = 'healthy' | 'watch' | 'degraded' | 'critical' | 'offline'
/** Lighting of the physical view. */
export type Daylight = 'day' | 'golden' | 'night'

export type ViewMode = 'physical' | 'health' | 'flow' | 'thermal'

/** Which process variable scales a tag with plant load. */
export type Drive = 'none' | 'feed' | 'q' | 'A' | 'B' | 'treat' | 'cryo' | 'export' | 'lng'

export interface TagDef {
  key: string
  label: string
  unit: string
  base: number
  /** Standard deviation of the measurement noise. */
  noise: number
  decimals: number
  drive?: Drive
  /** Sensitivity to the driving variable: value = base * (1 + k * (drive - 1)). */
  k?: number
  /** Value when the owning machine is stopped. */
  off?: number
  lo?: number
  loLo?: number
  hi?: number
  hiHi?: number
}

export interface MaintenanceRecord {
  date: string
  kind: 'Inspection' | 'Preventive' | 'Corrective' | 'Overhaul' | 'Calibration'
  title: string
  note: string
}

export interface AssetDef {
  id: AssetId
  name: string
  kind: string
  area: string
  /** Ground-level origin of the asset in plant coordinates (x east, z south). */
  position: [number, number, number]
  /** Height of the tallest point, used to anchor the floating label. */
  height: number
  /** Camera framing when the asset is selected. */
  view: { az: number; el: number; dist: number; targetY: number }
  description: string
  primary: string
  tags: TagDef[]
  /** Temperatures (°C) at the bottom and top of the asset for the thermal view. */
  thermal: (v: Record<string, number>) => [number, number]
  /** Process variable that represents how loaded the asset is. */
  loadDrive: Drive
  /** Share of design capacity used at nominal plant load. */
  nominalUtil: number
  baseHealth: number
  specs: [string, string][]
  maintenance: MaintenanceRecord[]
  nextService: string
}

export type Service = 'feed' | 'hotoil' | 'sales' | 'ngl' | 'amine' | 'cond' | 'cryo' | 'flare' | 'lng'

export interface StreamDef {
  id: string
  label: string
  service: Service
  from?: AssetId
  to?: AssetId
  radius: number
  points: [number, number, number][]
  /** End treatment: flange (default), tee joint, or nothing. */
  startCap?: 'flange' | 'tee' | 'none'
  endCap?: 'flange' | 'tee' | 'none'
  /** Flow and temperature follow another stream (a spool piece of the same line). */
  alias?: string
  /** Spool removed in the exploded view of this asset. */
  explodeHide?: AssetId
}

export interface StreamState {
  /** Flow relative to design (0 = no flow, 1 = design). */
  flow: number
  temp: number
}

export interface AssetState {
  values: Record<string, number>
  health: number
  status: Status
  running: boolean
  /** Fraction of design capacity in use. */
  util: number
  thermal: [number, number]
  /** Predicted minutes until a protective trip, when a fault is developing. */
  rulMin: number | null
}

export type AlarmLevel = 'hi' | 'hihi' | 'lo' | 'lolo' | 'trip'

export interface Alarm {
  id: string
  asset: AssetId
  tag: string
  label: string
  level: AlarmLevel
  severity: 'warning' | 'critical'
  message: string
  raisedAt: number
  active: boolean
  clearedAt?: number
}

export interface SimEvent {
  id: number
  t: number
  asset?: AssetId
  kind: 'info' | 'alarm' | 'trip' | 'action' | 'recovery'
  text: string
}

export type ScenarioId = 'bearing' | 'fan' | 'moisture'

export interface ScenarioState {
  id: ScenarioId
  title: string
  asset: AssetId
  startedAt: number
  /** 0..1 fault severity. */
  severity: number
  phase: 'developing' | 'escalated' | 'mitigated' | 'contained' | 'resolved'
  actionsTaken: string[]
  detected: boolean
}

/** Where the LNG carrier is in its call at the berth. */
export type ShipPhase = 'arriving' | 'mooring' | 'loading' | 'departing' | 'away'

export interface ShipState {
  phase: ShipPhase
  /** Progress through the current phase, 0 to 1. */
  progress: number
  /** Cargo on board as a fraction of capacity. */
  cargo: number
  /** Loading rate relative to the design rate. */
  rate: number
  /** Loading arms connected, 0 to 4. */
  arms: number
  /** Calls completed since the start. */
  calls: number
}

export interface Kpis {
  feed: number
  /** LNG rundown from the liquefaction train, t/h. */
  lng: number
  /** LNG in the storage tanks, thousand m³. */
  stock: number
  sales: number
  ngl: number
  condensate: number
  flare: number
  power: number
  health: number
  recovery: number
  activeAlarms: number
  criticalAlarms: number
}
