import { ASSETS, ASSET_BY_ID, PLANT } from './plant'
import { STREAMS } from './streams'
import type {
  ShipState, Alarm, AlarmLevel, AssetId, AssetState, Drive, Kpis, ScenarioId, ScenarioState, SimEvent, Status, StreamState, TagDef } from './types'

const STEP = 0.5 // seconds of plant time per integration step
const HISTORY_LEN = 360 // one sample per second of plant time

export interface SimAction {
  id: string
  label: string
  detail: string
  tone: 'primary' | 'secondary'
  done: boolean
  enabled: boolean
}

export const SCENARIOS: { id: ScenarioId; title: string; asset: AssetId; blurb: string }[] = [
  { id: 'bearing', title: 'Compressor bearing wear', asset: 'K-201B', blurb: 'Drive-end bearing on K-201B degrades until the machine trips.' },
  { id: 'fan', title: 'Air cooler fan failure', asset: 'E-201', blurb: 'Fan 3 trips. Hot gas reaches the amine contactor and it starts to foam.' },
  { id: 'moisture', title: 'Dehydrator breakthrough', asset: 'V-401', blurb: 'Wet gas slips past bed B and hydrates begin to form in the cold box.' },
]

function mulberry32(seed: number) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

/** Tags driven by inventory balances rather than by plant load. */
const INTEGRATED = new Set(['T-701.levelA', 'T-701.levelB', 'T-801.levelA', 'T-801.levelB', 'V-401.cycle'])

export function statusOf(health: number): Status {
  if (health >= 85) return 'healthy'
  if (health >= 65) return 'watch'
  if (health >= 40) return 'degraded'
  return 'critical'
}

/** 0 at the normal value, 0.5 at the alarm limit, 1 at the trip limit. */
function stressOf(tag: TagDef, value: number): number {
  let s = 0
  if (tag.hi !== undefined && value > tag.base) {
    const trip = tag.hiHi ?? tag.hi + (tag.hi - tag.base)
    s = value < tag.hi ? (0.5 * (value - tag.base)) / (tag.hi - tag.base) : 0.5 + (0.5 * (value - tag.hi)) / (trip - tag.hi)
  }
  if (tag.lo !== undefined && value < tag.base) {
    const trip = tag.loLo ?? tag.lo - (tag.base - tag.lo)
    const l = value > tag.lo ? (0.5 * (tag.base - value)) / (tag.base - tag.lo) : 0.5 + (0.5 * (tag.lo - value)) / (tag.lo - trip)
    s = Math.max(s, l)
  }
  return clamp(s - 0.1, 0, 1.15)
}

export class Sim {
  t = 0
  feedSp = 1
  feedIn = 1
  q = 1
  treat = 1
  cryo = 1
  exportQ = 1
  /** Liquefaction load relative to design. */
  lng = 1
  /** The carrier's call at the berth. Marine operations run in time-lapse: a cargo loads in minutes, not a day. */
  ship: ShipState = { phase: 'loading', progress: 0.42, cargo: 0.42, rate: 1, arms: 4, calls: 0 }
  /** LNG tank levels in percent, and which tank takes rundown and which feeds the loading pumps. */
  tanks = { level: [58, 74, 41], recv: 2, send: 1 }
  /** `limit` is the highest load each train may take, relative to its nominal duty. */
  comp = { A: { running: true, limit: 1.2 }, B: { running: true, limit: 1.2 } }
  loadA = 1
  loadB = 1
  fans = [true, true, true, true]
  fanBoost = false
  antifoam = false
  methanol = false
  flare = 0.4

  assets = {} as Record<AssetId, AssetState>
  streams = {} as Record<string, StreamState>
  alarms: Alarm[] = []
  events: SimEvent[] = []
  scenario: ScenarioState | null = null
  kpis: Kpis = { feed: 1470, lng: 890, stock: 277, sales: 1264, ngl: 134750, condensate: 18200, flare: 0.4, power: 300, health: 94, recovery: 92.1, activeAlarms: 0, criticalAlarms: 0 }

  private fx: Record<string, number> = {}
  /** Values that the marine and storage model sets outright, instead of following a load. */
  private direct: Record<string, number> = {}
  private armT = -158.5
  private lag: Record<string, number> = {}
  private ou: Record<string, number> = {}
  private hist: Record<string, number[]> = {}
  private rand = mulberry32(20261212)
  private eventSeq = 0
  private alarmSeq = 0
  private sampleAcc = 0
  private carry = 0
  private quiet = true
  // scenario internals
  private rate = 0
  private coolDeficit = 0
  private foam = 0
  private ice = 0
  private shutdownRamp = false
  private resolvedAt = -1
  private baseHealthBoost: Partial<Record<AssetId, number>> = {}
  private fillA: Record<string, boolean> = { 'T-701': true, 'T-801': true }

  constructor() {
    for (const a of ASSETS) {
      const values: Record<string, number> = {}
      for (const tag of a.tags) {
        values[tag.key] = tag.base
        this.lag[`${a.id}.${tag.key}`] = tag.base
        this.ou[`${a.id}.${tag.key}`] = 0
        this.hist[`${a.id}.${tag.key}`] = []
      }
      this.assets[a.id] = { values, health: a.baseHealth, status: statusOf(a.baseHealth), running: true, util: a.nominalUtil, thermal: a.thermal(values), rulMin: null }
    }
    for (const s of STREAMS) this.streams[s.id] = { flow: 1, temp: 40 }
    for (const k of ['feed', 'sales', 'flare', 'health', 'ngl', 'power', 'lng', 'stock']) this.hist[`kpi.${k}`] = []
    // Warm up so that trends are populated on first paint.
    for (let i = 0; i < HISTORY_LEN / STEP; i++) this.step(STEP)
    this.quiet = false
    this.log('info', 'Twin synchronised with plant historian. All units in normal operation.')
  }

  /** Advance plant time by `seconds`, in fixed integration steps. */
  advance(seconds: number) {
    this.carry += seconds
    let guard = 0
    while (this.carry >= STEP && guard++ < 400) {
      this.step(STEP)
      this.carry -= STEP
    }
  }

  get clock(): Date {
    return new Date(PLANT.startTime + this.t * 1000)
  }

  history(key: string): number[] {
    return this.hist[key] ?? []
  }

  value(asset: AssetId, tag: string): number {
    return this.assets[asset].values[tag]
  }

  // ---------------------------------------------------------------- scenarios

  startScenario(id: ScenarioId) {
    if (this.scenario && this.scenario.phase !== 'resolved') return
    this.clearScenarioEffects()
    const def = SCENARIOS.find((s) => s.id === id)!
    this.scenario = { id, title: def.title, asset: def.asset, startedAt: this.t, severity: 0, phase: 'developing', actionsTaken: [], detected: false }
    this.resolvedAt = -1
    if (id === 'bearing') this.rate = 1 / 105
    if (id === 'moisture') this.rate = 1 / 95
    if (id === 'fan') {
      this.fans[2] = false
      this.log('trip', 'E-201 fan 3 motor tripped on overload.', 'E-201')
    }
  }

  resetScenario() {
    this.clearScenarioEffects()
    this.scenario = null
    this.log('info', 'Simulation reset to normal operation.')
  }

  private clearScenarioEffects() {
    this.fx = {}
    this.rate = 0
    this.coolDeficit = 0
    this.foam = 0
    this.ice = 0
    this.fans = [true, true, true, true]
    this.fanBoost = false
    this.antifoam = false
    this.methanol = false
    this.shutdownRamp = false
    this.comp.A = { running: true, limit: 1.2 }
    this.comp.B = { running: true, limit: 1.2 }
    this.feedSp = 1
  }

  actions(): SimAction[] {
    const sc = this.scenario
    if (!sc) return []
    const took = (id: string) => sc.actionsTaken.includes(id)
    const live = sc.phase !== 'resolved'
    if (sc.id === 'bearing') {
      const stopped = !this.comp.B.running
      return [
        { id: 'bearing.reduce', label: 'Cut K-201B to 60% load', detail: 'Shifts duty to train A and slows the wear rate. Plant feed drops to about 90%.', tone: 'secondary', done: took('bearing.reduce'), enabled: live && !stopped && !took('bearing.reduce') },
        { id: 'bearing.shutdown', label: 'Controlled shutdown of K-201B', detail: 'Ramps feed down to what train A can carry, then stops B without flaring.', tone: 'primary', done: took('bearing.shutdown'), enabled: live && !stopped && !took('bearing.shutdown') },
        { id: 'bearing.repair', label: 'Replace bearing and restart', detail: 'Fits a new drive-end bearing and returns train B to service.', tone: 'primary', done: took('bearing.repair'), enabled: live && stopped },
      ]
    }
    if (sc.id === 'fan') {
      return [
        { id: 'fan.boost', label: 'Run remaining fans at 100%, cut feed to 88%', detail: 'Recovers most of the lost cooling within about a minute.', tone: 'primary', done: took('fan.boost'), enabled: live && !this.fans[2] && !took('fan.boost') },
        { id: 'fan.antifoam', label: 'Dose antifoam into C-301', detail: 'Collapses foam on the contactor trays and restores H₂S removal.', tone: 'secondary', done: took('fan.antifoam'), enabled: live && !took('fan.antifoam') },
        { id: 'fan.restart', label: 'Reset and restart fan 3', detail: 'Clears the motor overload and brings the fan back online.', tone: 'primary', done: took('fan.restart'), enabled: live && !this.fans[2] },
      ]
    }
    return [
      { id: 'moisture.switch', label: 'Switch to standby bed C now', detail: 'Takes bed B offline for regeneration ahead of schedule.', tone: 'primary', done: took('moisture.switch'), enabled: live && !took('moisture.switch') },
      { id: 'moisture.methanol', label: 'Inject methanol at the cold box', detail: 'Dissolves hydrate already formed in the exchanger passes.', tone: 'secondary', done: took('moisture.methanol'), enabled: live && !took('moisture.methanol') },
    ]
  }

  applyAction(id: string) {
    const sc = this.scenario
    if (!sc) return
    const act = this.actions().find((a) => a.id === id)
    if (!act || !act.enabled) return
    sc.actionsTaken.push(id)
    this.log('action', `Operator action: ${act.label}.`, sc.asset)
    switch (id) {
      case 'bearing.reduce':
        this.comp.B.limit = 0.6
        this.rate *= 0.3
        sc.phase = 'mitigated'
        break
      case 'bearing.shutdown':
        this.feedSp = 0.6
        this.shutdownRamp = true
        this.rate = 0
        break
      case 'bearing.repair':
        this.comp.B = { running: true, limit: 1.2 }
        this.feedSp = 1
        this.rate = 0
        sc.severity = 0
        this.baseHealthBoost['K-201B'] = 8
        // Bring the train straight back to running values so the restart raises no start-up alarms.
        for (const tag of ASSET_BY_ID['K-201B'].tags) this.lag[`K-201B.${tag.key}`] = tag.base
        this.finish(sc, 'K-201B returned to service with a new drive-end bearing.')
        break
      case 'fan.boost':
        this.fanBoost = true
        this.feedSp = 0.88
        sc.phase = 'mitigated'
        break
      case 'fan.antifoam':
        this.antifoam = true
        break
      case 'fan.restart':
        this.fans[2] = true
        this.fanBoost = false
        this.feedSp = 1
        sc.phase = 'mitigated'
        break
      case 'moisture.switch':
        this.rate = -1 / 9
        sc.phase = 'mitigated'
        break
      case 'moisture.methanol':
        this.methanol = true
        break
    }
  }

  private finish(sc: ScenarioState, text: string) {
    sc.phase = 'resolved'
    this.resolvedAt = this.t
    this.log('recovery', text, sc.asset)
  }

  private updateScenario(dt: number) {
    const sc = this.scenario
    if (!sc) return
    const fx = this.fx
    if (sc.phase === 'resolved') {
      if (this.t - this.resolvedAt > 20) {
        this.scenario = null
        this.fx = {}
      }
      return
    }

    if (sc.id === 'bearing') {
      const B = this.comp.B
      if (B.running) sc.severity = clamp(sc.severity + this.rate * dt, 0, 1.05)
      const s = sc.severity
      const loadFactor = 0.5 + 0.5 * Math.min(1, this.loadB)
      fx['K-201B.vib'] = B.running ? 5.15 * Math.pow(s, 1.5) * loadFactor : 0
      fx['K-201B.brgT'] = B.running ? 33 * Math.pow(s, 1.2) * loadFactor : 0
      fx['K-201B.eff'] = B.running ? -5.5 * s : 0
      fx['K-201B.lube'] = B.running ? -0.3 * s : 0
      fx['K-201B.power'] = B.running ? 0.4 * s : 0
      if (this.shutdownRamp && B.running) {
        // Unload B only as fast as the inlet feed comes down, so nothing is flared.
        B.limit = clamp(2 * this.feedIn - 1.2 + 0.02, 0, B.limit)
        if (this.feedIn <= 0.606) {
          B.running = false
          this.shutdownRamp = false
          sc.phase = 'contained'
          this.log('recovery', 'K-201B stopped under control. No gas flared. Train A carrying 60% of design feed.', 'K-201B')
        }
      }
      if (B.running && (this.value('K-201B', 'vib') >= 7.1 || this.value('K-201B', 'brgT') >= 105)) {
        B.running = false
        sc.phase = 'escalated'
        this.raiseTrip('K-201B', 'vib', 'K-201B tripped on high-high bearing vibration (VAHH-2012).')
      }
    }

    if (sc.id === 'fan') {
      const off = this.fans.filter((f) => !f).length
      const target = Math.max(0, off * 21 * this.q - (this.fanBoost ? 13 : 0) - (1 - this.q) * 30)
      this.coolDeficit += (target - this.coolDeficit) * Math.min(1, dt / 34)
      const tfeed = 48 + this.coolDeficit
      if (tfeed > 55 && !this.antifoam) this.foam = clamp(this.foam + ((tfeed - 55) / 10) * (dt / 70), 0, 1)
      else this.foam = clamp(this.foam - dt / (this.antifoam ? 14 : 40), 0, 1)
      fx['E-201.tout'] = this.coolDeficit
      fx['E-201.fanSpeed'] = this.fanBoost ? 18 : 0
      fx['C-301.dp'] = 0.31 * this.foam
      fx['C-301.h2s'] = 6.4 * Math.pow(this.foam, 1.3) + 0.06 * this.coolDeficit
      fx['C-301.amine'] = -40 * this.foam
      sc.severity = clamp(Math.max(this.coolDeficit / 22, this.foam), 0, 1)
      if (sc.phase === 'developing' && this.value('C-301', 'h2s') > 4) {
        sc.phase = 'escalated'
        this.log('alarm', 'Treated gas is off specification: H₂S above 4 ppm at the contactor outlet.', 'C-301')
      }
      if (this.fans[2] && this.coolDeficit < 0.8 && this.foam < 0.04) this.finish(sc, 'E-201 back to four fans. Contactor feed temperature and H₂S are back in range.')
    }

    if (sc.id === 'moisture') {
      sc.severity = clamp(sc.severity + this.rate * dt, 0, 1)
      const s = sc.severity
      const h2o = 0.08 + 4.3 * s * s
      if (h2o > 1 && !this.methanol) this.ice = clamp(this.ice + ((h2o - 1) / 3.2) * (dt / 30), 0, 1)
      else if (this.methanol) this.ice = clamp(this.ice - dt / 18, 0, 1)
      else if (h2o < 0.6) this.ice = clamp(this.ice - dt / 150, 0, 1)
      fx['V-401.h2o'] = 4.3 * s * s
      fx['X-501.dp'] = 0.5 * this.ice
      fx['X-501.eff'] = -7 * this.ice
      fx['X-501.tout'] = 9.5 * this.ice
      fx['C-501.rec'] = -8.2 * this.ice
      fx['C-501.ttop'] = 7 * this.ice
      // Water that gets past the cold box freezes in the main exchanger's tubes as well.
      fx['E-602.dp'] = 0.75 * this.ice
      fx['E-602.app'] = 2.6 * this.ice
      fx['E-602.tlng'] = 4.6 * this.ice
      if (sc.phase === 'developing' && this.value('X-501', 'dp') > 0.6) {
        sc.phase = 'escalated'
        this.log('alarm', 'Hydrate restriction in the cold box. Ethane recovery is falling.', 'X-501')
      }
      if (this.rate < 0 && s < 0.03 && this.ice < 0.03) this.finish(sc, 'Bed C online and dry. Cold box differential pressure back to baseline.')
    }

    if (!sc.detected && sc.severity > 0.16) {
      sc.detected = true
      const where = sc.id === 'fan' ? 'E-201 and C-301' : sc.asset
      this.log('alarm', `Twin flagged an abnormal trend on ${where}, ahead of the fixed alarm limits.`, sc.asset)
    }
  }

  private raiseTrip(asset: AssetId, tag: string, message: string) {
    this.alarms.unshift({ id: `${asset}.${tag}#${++this.alarmSeq}`, asset, tag, label: 'Machine trip', level: 'trip', severity: 'critical', message, raisedAt: this.t, active: true })
    this.log('trip', message, asset)
  }

  private log(kind: SimEvent['kind'], text: string, asset?: AssetId) {
    if (this.quiet) return
    this.events.unshift({ id: ++this.eventSeq, t: this.t, kind, text, asset })
    if (this.events.length > 60) this.events.length = 60
  }

  // --------------------------------------------------------------------- step

  private gauss(): number {
    let u = 0
    let v = 0
    while (u === 0) u = this.rand()
    while (v === 0) v = this.rand()
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
  }

  private step(dt: number) {
    this.t += dt
    this.updateScenario(dt)

    // Compression capacity sets what the plant can take.
    const { A, B } = this.comp
    const capA = A.running ? A.limit : 0
    const capB = B.running ? B.limit : 0
    const capacity = 0.5 * (capA + capB)
    const feedTarget = Math.min(this.feedSp, capacity)
    this.feedIn += (feedTarget - this.feedIn) * Math.min(1, dt / (this.shutdownRamp ? 8 : feedTarget < this.feedIn ? 26 : 14))
    const want = Math.min(this.feedIn, capacity) * 2
    const targetB = Math.min(want / 2, capB)
    const targetA = Math.min(want - targetB, capA)
    const targetB2 = Math.min(want - targetA, capB)
    this.loadA += (targetA - this.loadA) * Math.min(1, dt / 3)
    this.loadB += (targetB2 - this.loadB) * Math.min(1, dt / (B.running ? 3 : 1.2))
    this.q = 0.5 * (this.loadA + this.loadB)
    this.treat += (this.q - this.treat) * Math.min(1, dt / 6)
    this.cryo += (this.treat - this.cryo) * Math.min(1, dt / 8)
    this.exportQ += (this.cryo - this.exportQ) * Math.min(1, dt / 8)
    // The liquefaction train takes what the front end sends it, less what a fouled exchanger cannot condense.
    this.lng += (this.exportQ * (1 - 0.22 * this.ice) - this.lng) * Math.min(1, dt / 10)
    // The berth holds still while the trends are being warmed up, so the first view finds a carrier loading.
    this.updateMarine(this.quiet ? 0 : dt)
    // Gas that compression cannot take is relieved to flare until the wells are choked back.
    const excess = Math.max(0, this.feedIn - capacity)
    this.flare = 0.4 + PLANT.designFeed * excess

    const drive: Record<Drive, number> = { none: 1, feed: this.feedIn, q: this.q, A: this.loadA, B: this.loadB, treat: this.treat, cryo: this.cryo, export: this.exportQ, lng: this.lng }

    // Automatic couplings between units.
    const auto: Record<string, number> = {
      'SC-101.p': 16 * excess,
      'V-101.p': 15 * excess,
      'K-201A.ps': 15 * excess,
      'K-201B.ps': 15 * excess,
      'SC-101.level': 60 * excess,
      'FL-001.flow': this.flare - 0.4,
      'FL-001.rad': 0.0031 * (this.flare - 0.4),
      'FL-001.ko': 0.034 * (this.flare - 0.4),
      'E-201.fans': this.fans.filter(Boolean).length - 4,
      'C-301.tfeed': this.fx['E-201.tout'] ?? 0,
      'C-501.ngl': (134750 * this.cryo * (this.fx['C-501.rec'] ?? 0)) / 92.1,
      'E-602.tfeed': 0.55 * ((this.assets['E-601']?.values.tout ?? 47.5) - 47.5),
    }

    for (const a of ASSETS) {
      const st = this.assets[a.id]
      st.running = a.id === 'K-201A' ? A.running : a.id === 'K-201B' ? B.running : a.id === 'LNGC' ? this.ship.phase !== 'away' : true
      let maxStress = 0
      let sumStress = 0
      for (const tag of a.tags) {
        const key = `${a.id}.${tag.key}`
        const d = drive[tag.drive ?? 'none']
        const set = this.direct[key]
        const target = st.running || tag.off === undefined ? tag.base * (1 + (tag.k ?? 0) * (d - 1)) : tag.off
        if (set !== undefined) this.lag[key] = set
        else if (!INTEGRATED.has(key)) this.lag[key] += (target - this.lag[key]) * Math.min(1, dt / 2.5)
        if (tag.noise > 0) this.ou[key] += (-this.ou[key] * dt) / 4 + tag.noise * Math.sqrt((2 * dt) / 4) * this.gauss()
        // A reading that is set outright is as noisy as it is large: an idle loading line reads a steady zero.
        const quiet = set !== undefined && tag.base !== 0 ? Math.min(1, Math.abs(set / tag.base) * 1.2) : 1
        const noise = (st.running || tag.off === undefined ? this.ou[key] : this.ou[key] * 0.15) * quiet
        let v = this.lag[key] + (this.fx[key] ?? 0) + (auto[key] ?? 0) + noise
        if (tag.unit === '%' || tag.unit.startsWith('of ')) v = clamp(v, 0, 100)
        if (tag.base >= 0 && tag.unit !== '°C') v = Math.max(0, v)
        st.values[tag.key] = v
        const s = st.running ? stressOf(tag, v) : 0
        maxStress = Math.max(maxStress, s)
        sumStress += s
      }
      this.integrate(a.id, st, dt)
      st.thermal = a.thermal(st.values)
      st.util = st.running ? a.nominalUtil * drive[a.loadDrive] : 0
      const base = Math.min(99, a.baseHealth + (this.baseHealthBoost[a.id] ?? 0))
      const target = clamp(base - 74 * Math.pow(maxStress, 1.2) - 5 * (sumStress - maxStress), 4, 99)
      st.health += (target - st.health) * Math.min(1, dt / 2)
      st.status = st.running ? statusOf(st.health) : 'offline'
      st.rulMin = null
    }

    this.estimateRul()
    this.updateStreams()
    this.updateAlarms()
    this.updateKpis()

    this.sampleAcc += dt
    if (this.sampleAcc >= 1) {
      this.sampleAcc -= 1
      for (const a of ASSETS) for (const tag of a.tags) this.push(`${a.id}.${tag.key}`, this.assets[a.id].values[tag.key])
      this.push('kpi.feed', this.kpis.feed)
      this.push('kpi.sales', this.kpis.sales)
      this.push('kpi.flare', this.kpis.flare)
      this.push('kpi.health', this.kpis.health)
      this.push('kpi.ngl', this.kpis.ngl)
      this.push('kpi.power', this.kpis.power)
      this.push('kpi.lng', this.kpis.lng)
      this.push('kpi.stock', this.kpis.stock)
    }
  }

  private push(key: string, v: number) {
    const h = this.hist[key]
    h.push(v)
    if (h.length > HISTORY_LEN) h.shift()
  }

  /** Slow inventory dynamics: tank levels and the dehydrator cycle timer. */
  private integrate(id: AssetId, st: AssetState, dt: number) {
    if (id === 'T-701' || id === 'T-801') {
      // One vessel receives rundown while the other is pumped out, then they swap.
      const rate = id === 'T-701' ? 0.022 * this.cryo : 0.016 * this.q
      const a = `${id}.levelA`
      const b = `${id}.levelB`
      if (this.fillA[id] && this.lag[a] >= 78) this.fillA[id] = false
      else if (!this.fillA[id] && this.lag[b] >= 78) this.fillA[id] = true
      const fill = this.fillA[id] ? a : b
      const drain = this.fillA[id] ? b : a
      this.lag[fill] = clamp(this.lag[fill] + rate * dt, 10, 90)
      this.lag[drain] = clamp(this.lag[drain] - rate * 0.9 * dt, 15, 90)
    }
    if (id === 'V-401') {
      const key = 'V-401.cycle'
      this.lag[key] -= dt / 60
      if (this.lag[key] <= 0) this.lag[key] = 480
    }
  }

  /**
   * The berth and the tank farm. A carrier arrives, is made fast, has its arms
   * connected and cooled down, loads, and leaves; the next one follows. The
   * tanks fill from the rundown line and empty into the ship.
   */
  private updateMarine(dt: number) {
    const ship = this.ship
    const T = this.tanks
    const DURATION = { arriving: 80, mooring: 24, departing: 70, away: 60 }
    const next = (phase: ShipState['phase']) => {
      ship.phase = phase
      ship.progress = 0
    }
    if (ship.phase === 'loading') {
      const p = ship.cargo
      const want = clamp(Math.min(1, (p - 0.03) / 0.05 + 0.15, (0.985 - p) / 0.06 + 0.1), 0, 1)
      ship.rate += (want - ship.rate) * Math.min(1, dt / 4)
      ship.cargo = Math.min(0.985, p + (ship.rate * dt) / 350)
      ship.progress = (ship.cargo - 0.03) / 0.955
      ship.arms = 4
      if (ship.cargo >= 0.9849) {
        ship.rate = 0
        ship.calls += 1
        this.log('info', `Cargo complete: ${fmt(PLANT.shipVolume * 0.955, 0)} m³ loaded. Arms draining and disconnecting.`, 'L-901')
        next('departing')
      }
    } else {
      ship.rate += (0 - ship.rate) * Math.min(1, dt / 2)
      ship.progress = Math.min(1, ship.progress + dt / DURATION[ship.phase])
      if (ship.phase === 'arriving') {
        ship.arms = 0
        if (ship.progress >= 1) {
          this.log('info', 'Carrier all fast on berth 1. Gangway landed, ship-shore link connected.', 'LNGC')
          next('mooring')
        }
      } else if (ship.phase === 'mooring') {
        ship.arms = Math.min(4, Math.floor(ship.progress * 5.2))
        if (ship.progress >= 1) {
          this.log('info', 'Loading arms connected and cooled down. Loading started.', 'L-901')
          ship.arms = 4
          next('loading')
        }
      } else if (ship.phase === 'departing') {
        ship.arms = Math.max(0, 4 - Math.floor(ship.progress * 14))
        if (ship.progress >= 1) {
          this.log('info', 'Carrier has sailed. Berth 1 is clear for the next arrival.', 'LNGC')
          ship.cargo = 0
          next('away')
        }
      } else if (ship.progress >= 1) {
        ship.cargo = 0.03
        this.log('info', 'Next carrier is inbound with tugs made fast.', 'LNGC')
        next('arriving')
      }
    }

    // Tank farm, in percent of one tank per second. Over a full call the rundown replaces what the ship takes.
    const perCall = (PLANT.shipVolume * 0.955) / PLANT.tankVolume
    const inflow = ((100 * perCall) / 565) * this.lng
    const outflow = ship.phase === 'loading' ? ((100 * PLANT.shipVolume) / PLANT.tankVolume) * (ship.rate / 350) : 0
    const others = (i: number) => [0, 1, 2].filter((k) => k !== i)
    if (T.level[T.recv] >= 90) T.recv = others(T.recv).filter((k) => k !== T.send || ship.phase !== 'loading').sort((a, b) => T.level[a] - T.level[b])[0]
    if (T.level[T.send] <= 10 || T.send === T.recv) T.send = others(T.recv).sort((a, b) => T.level[b] - T.level[a])[0]
    T.level[T.recv] = clamp(T.level[T.recv] + inflow * dt, 3, 97)
    T.level[T.send] = clamp(T.level[T.send] - outflow * dt, 3, 97)

    const alongside = ship.phase === 'loading' || (ship.phase === 'mooring' && ship.progress > 0.55) || (ship.phase === 'departing' && ship.progress < 0.12)
    this.armT += ((alongside ? -158.5 : 34) - this.armT) * Math.min(1, dt / (alongside ? 5 : 14))
    const d = this.direct
    d['T-901.levelA'] = T.level[0]
    d['T-901.levelB'] = T.level[1]
    d['T-901.levelC'] = T.level[2]
    d['T-901.stock'] = ((T.level[0] + T.level[1] + T.level[2]) / 100) * (PLANT.tankVolume / 1000)
    d['T-901.p'] = 118 + 34 * ship.rate
    d['T-901.bog'] = 9.6 + 8.4 * ship.rate
    d['L-901.rate'] = PLANT.loadRate * ship.rate
    d['L-901.arms'] = ship.arms
    d['L-901.tarm'] = this.armT
    d['L-901.p'] = 0.9 + 3.7 * ship.rate
    d['L-901.vap'] = 21 * ship.rate
    d['LNGC.cargo'] = 100 * ship.cargo
    d['LNGC.p'] = ship.phase === 'away' ? 0 : 104 + 20 * ship.rate
    d['LNGC.draft'] = 9.6 + 2.4 * ship.cargo
    d['LNGC.moor'] = ship.phase === 'loading' || ship.phase === 'mooring' ? 27 + 5 * ship.rate : 0
    d['LNGC.heel'] = ship.phase === 'loading' ? 0.1 : 0
  }

  private estimateRul() {
    const sc = this.scenario
    if (!sc || sc.phase === 'resolved' || sc.phase === 'contained') return
    if (sc.id === 'bearing' && this.comp.B.running && this.rate > 0 && sc.severity > 0.08) {
      this.assets['K-201B'].rulMin = Math.max(0, (1 - sc.severity) / this.rate / 60)
    }
    if (sc.id === 'moisture' && this.rate > 0 && sc.severity > 0.08) {
      // Time until the cold box reaches its high differential-pressure alarm.
      const dp = this.value('X-501', 'dp')
      const toAlarm = sc.severity < 0.48 ? (0.48 - sc.severity) / this.rate + 55 : Math.max(0, (0.6 - dp) / 0.004)
      this.assets['V-401'].rulMin = toAlarm / 60
    }
    if (sc.id === 'fan' && !this.fans[2] && sc.phase === 'developing') {
      const h2s = this.value('C-301', 'h2s')
      if (h2s < 4) this.assets['C-301'].rulMin = Math.max(0, ((4 - h2s) / 0.05 + (this.foam < 0.02 ? 30 : 0)) / 60)
    }
  }

  private updateStreams() {
    const v = (a: AssetId, k: string) => this.assets[a].values[k]
    const set = (id: string, flow: number, temp: number) => {
      const s = this.streams[id]
      s.flow = Math.max(0, flow)
      s.temp = temp
    }
    const tA = v('K-201A', 'td')
    const tB = v('K-201B', 'td')
    const mix = this.loadA + this.loadB > 0.01 ? (tA * this.loadA + tB * this.loadB) / (this.loadA + this.loadB) : 44
    set('inlet', this.feedIn, v('SC-101', 't'))
    set('sc-sep', this.feedIn, v('SC-101', 't'))
    set('suction', this.q, v('V-101', 't'))
    set('suction-a', this.loadA, v('V-101', 't'))
    set('suction-b', this.loadB, v('V-101', 't'))
    set('discharge-a', this.loadA, tA)
    set('discharge-b', this.loadB, tB)
    set('discharge', this.q, mix)
    set('cooled', this.q, v('E-201', 'tout'))
    set('sweet', this.treat, v('C-301', 'tfeed') + 3)
    set('dry', this.treat, v('V-401', 't'))
    set('cold', this.cryo, v('X-501', 'tout'))
    set('residue', this.cryo, 34)
    set('export', this.exportQ, 58)
    set('lng-feed', this.exportQ, v('M-901', 't'))
    set('rundown', this.lng, v('E-602', 'tlng'))
    set('loading', this.ship.rate, v('L-901', 'tarm'))
    set('bog', 0.35 + 0.65 * this.ship.rate, -120)
    set('mr-warm', this.lng, v('K-602', 'td'))
    set('mr-cold', this.lng, -36)
    set('c3-warm', this.lng, v('K-601', 'td'))
    set('c3-cold', this.lng, -30)
    set('ngl', (this.cryo * v('C-501', 'rec')) / 92.1, v('C-501', 'tbot'))
    set('condensate', this.q, v('V-101', 't'))
    set('lean', v('C-301', 'amine') / 1085, 52)
    set('rich', v('C-301', 'amine') / 1085, 68)
    set('hotoil-s', 0.2 + 0.8 * this.treat, v('H-301', 'tout'))
    set('hotoil-r', 0.2 + 0.8 * this.treat, v('H-301', 'tout') - 53)
    set('flare', Math.min(1.3, this.flare / 245), 40 + Math.min(60, this.flare * 0.15))
    for (const def of STREAMS) if (def.alias) set(def.id, this.streams[def.alias].flow, this.streams[def.alias].temp)
  }

  private updateAlarms() {
    const rank: Record<AlarmLevel, number> = { lo: 1, hi: 1, lolo: 2, hihi: 2, trip: 3 }
    for (const a of ASSETS) {
      const st = this.assets[a.id]
      for (const tag of a.tags) {
        const val = st.values[tag.key]
        const existing = this.alarms.find((x) => x.active && x.asset === a.id && x.tag === tag.key && x.level !== 'trip')
        // An alarm that is already standing clears only once the value is back inside a deadband.
        const band = (limit: number, held: boolean) => (held ? 0.07 * Math.abs(limit - tag.base) : 0)
        let level: AlarmLevel | null = null
        if (st.running) {
          if (tag.hiHi !== undefined && val >= tag.hiHi - band(tag.hiHi, existing?.level === 'hihi')) level = 'hihi'
          else if (tag.hi !== undefined && val >= tag.hi - band(tag.hi, !!existing)) level = 'hi'
          else if (tag.loLo !== undefined && val <= tag.loLo + band(tag.loLo, existing?.level === 'lolo')) level = 'lolo'
          else if (tag.lo !== undefined && val <= tag.lo + band(tag.lo, !!existing)) level = 'lo'
        }
        if (!level) {
          if (existing) {
            existing.active = false
            existing.clearedAt = this.t
          }
          continue
        }
        if (existing && existing.level === level) continue
        const severity = level === 'hihi' || level === 'lolo' ? 'critical' : 'warning'
        const limit = level === 'hihi' ? tag.hiHi : level === 'hi' ? tag.hi : level === 'lolo' ? tag.loLo : tag.lo
        const word = level === 'hihi' ? 'high-high' : level === 'hi' ? 'high' : level === 'lolo' ? 'low-low' : 'low'
        const message = tag.unit.startsWith('of ') ? `${tag.label}: ${Math.round(val)} ${tag.unit}` : `${tag.label} ${word} (limit ${limit} ${tag.unit})`
        if (existing) {
          const worse = rank[level] > rank[existing.level]
          existing.level = level
          existing.severity = severity
          existing.message = message
          if (worse) this.log('alarm', `${a.id} ${message}.`, a.id)
        } else {
          this.alarms.unshift({ id: `${a.id}.${tag.key}#${++this.alarmSeq}`, asset: a.id, tag: tag.key, label: tag.label, level, severity, message, raisedAt: this.t, active: true })
          this.log('alarm', `${a.id} ${message}.`, a.id)
        }
      }
    }
    for (const al of this.alarms) {
      if (al.active && al.level === 'trip' && this.assets[al.asset].running) {
        al.active = false
        al.clearedAt = this.t
      }
    }
    if (this.alarms.length > 40) this.alarms.length = 40
  }

  private updateKpis() {
    const v = (a: AssetId, k: string) => this.assets[a].values[k]
    let h = 0
    for (const a of ASSETS) h += this.assets[a.id].health
    const active = this.alarms.filter((a) => a.active)
    this.kpis = {
      feed: PLANT.designFeed * this.feedIn,
      lng: v('E-602', 'flow'),
      stock: v('T-901', 'stock'),
      sales: v('M-901', 'flow'),
      ngl: v('C-501', 'ngl'),
      condensate: v('V-101', 'cond'),
      flare: this.flare,
      power: v('K-201A', 'power') + v('K-201B', 'power') + v('K-901', 'power') + v('K-601', 'power') + v('K-602', 'power') + 11,
      health: h / ASSETS.length,
      recovery: v('C-501', 'rec'),
      activeAlarms: active.length,
      criticalAlarms: active.filter((a) => a.severity === 'critical').length,
    }
  }

  /** The unit currently limiting throughput, if any is at its capacity. */
  bottleneck(): AssetId | null {
    let best: AssetId | null = null
    let top = 0.965
    for (const a of ASSETS) {
      const u = this.assets[a.id].util
      if (u > top) {
        top = u
        best = a.id
      }
    }
    return best
  }
}

export const sim = new Sim()

export function fmt(value: number, decimals: number): string {
  return value.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
}

export function fmtTag(asset: AssetId, key: string): string {
  const tag = ASSET_BY_ID[asset].tags.find((t) => t.key === key)!
  return fmt(sim.assets[asset].values[key], tag.decimals)
}
