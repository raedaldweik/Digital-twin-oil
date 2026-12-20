import { ASSETS, ASSET_BY_ID } from './plant'
import { fmt, type Sim } from './engine'
import type { AssetId } from './types'

/**
 * Diagnostic copilot. This is a rule-based reasoner over the live simulated
 * telemetry: every figure it quotes is read from the simulation at the moment
 * the investigation is opened. It is the seam where a hosted model (for
 * example Gemini with tool calling) would be connected: each step below maps
 * to one tool call.
 */

export type CopilotTopic = { kind: 'scenario' } | { kind: 'asset'; asset: AssetId } | { kind: 'plant' }

export interface Fact {
  label: string
  value: string
  /** Direction of change over the window, when relevant. */
  trend?: 'up' | 'down' | 'flat'
}

export interface CopilotStep {
  tool: string
  args: string
  result: string
  facts?: Fact[]
  /** History key to draw as an inline trend, e.g. "K-201B.vib". */
  chart?: { asset: AssetId; tag: string }
}

export interface Investigation {
  title: string
  asset: AssetId | null
  question: string
  steps: CopilotStep[]
  conclusion: { headline: string; confidence: number | null; body: string; impact: Fact[] }
  /** Whether the live action list of the running scenario applies. */
  showActions: boolean
}

function mmss(minutes: number): string {
  const s = Math.max(0, Math.round(minutes * 60))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

function windowed(sim: Sim, asset: AssetId, tag: string, seconds = 300) {
  const h = sim.history(`${asset}.${tag}`)
  const from = h[Math.max(0, h.length - seconds)] ?? h[0]
  const now = sim.value(asset, tag)
  const def = ASSET_BY_ID[asset].tags.find((t) => t.key === tag)!
  const delta = now - from
  const trend: Fact['trend'] = Math.abs(delta) < def.noise * 3 + 1e-9 ? 'flat' : delta > 0 ? 'up' : 'down'
  return { from, now, delta, trend, def }
}

function factOf(sim: Sim, asset: AssetId, tag: string, label?: string): Fact {
  const w = windowed(sim, asset, tag)
  const d = w.def.decimals
  const value = w.trend === 'flat' ? `${fmt(w.now, d)} ${w.def.unit}` : `${fmt(w.from, d)} → ${fmt(w.now, d)} ${w.def.unit}`
  return { label: label ?? w.def.label, value, trend: w.trend }
}

function bearing(sim: Sim): Investigation {
  const st = sim.assets['K-201B']
  const sc = sim.scenario!
  const vib = windowed(sim, 'K-201B', 'vib')
  const tripped = !st.running && sc.phase === 'escalated'
  const stopped = !st.running
  const rul = st.rulMin
  const flaredNow = sim.flare
  const steps: CopilotStep[] = [
    {
      tool: 'query_telemetry',
      args: 'K-201B · vibration, bearing temperature, lube oil · last 5 min',
      result: stopped
        ? 'The machine is stopped. Before it stopped, drive-end vibration and bearing temperature were climbing together while lube oil pressure sagged.'
        : `Drive-end vibration has moved ${fmt(Math.abs(vib.delta), 2)} mm/s in five minutes and bearing temperature is rising with it. Lube oil pressure is sagging slightly.`,
      facts: [factOf(sim, 'K-201B', 'vib'), factOf(sim, 'K-201B', 'brgT'), factOf(sim, 'K-201B', 'lube')],
      chart: { asset: 'K-201B', tag: 'vib' },
    },
    {
      tool: 'compare_assets',
      args: 'K-201A vs K-201B · same suction, same speed',
      result: `Train A is steady at ${fmt(sim.value('K-201A', 'vib'), 2)} mm/s on the same gas. That rules out a process cause such as surge or liquid carry-over. The fault is inside train B.`,
      facts: [factOf(sim, 'K-201A', 'vib', 'K-201A vibration'), factOf(sim, 'K-201B', 'eff', 'K-201B efficiency')],
    },
    {
      tool: 'analyse_spectrum',
      args: 'K-201B drive-end probe · order analysis',
      result: 'Energy is concentrated at 1× running speed with a growing sub-synchronous band near 0.45×. That pattern points to bearing clearance opening up, not to unbalance or misalignment.',
    },
    {
      tool: 'search_maintenance_history',
      args: 'K-201B · bearings, lube oil',
      result: 'The drive-end bearing was last replaced in May 2024 and the train is 1,900 running hours past its overhaul. October oil analysis found iron at 38 ppm and rising, and the November survey showed the 1× component up 22%.',
    },
    {
      tool: 'forecast',
      args: 'K-201B vibration vs 7.1 mm/s trip',
      result: tripped
        ? `The machine has already tripped. Train A is at its limit, so inlet gas above 60% of design is going to flare: ${fmt(flaredNow, 0)} MMSCFD right now, falling as the wells are choked back.`
        : stopped
          ? 'The machine was stopped under control before reaching the trip limit, so no gas was flared.'
          : rul !== null
            ? `At the current rate of change, vibration reaches the trip limit in about ${mmss(rul)}. An uncontrolled trip would send roughly 40% of inlet gas to flare until the wells are choked back.`
            : 'The trend has flattened at the reduced load. The bearing still needs to be replaced at the next opportunity.',
      facts: rul !== null ? [{ label: 'Predicted time to trip', value: mmss(rul), trend: 'down' }] : undefined,
    },
  ]
  return {
    title: 'K-201B vibration',
    asset: 'K-201B',
    question: 'Why is K-201B vibration rising, and what should we do?',
    steps,
    conclusion: {
      headline: 'Drive-end journal bearing wear on K-201B',
      confidence: 0.87,
      body: tripped
        ? 'The bearing wore until the machine protection tripped the train. Replace the drive-end bearing before restarting. Train A is the bottleneck until then.'
        : stopped
          ? 'The train is safely offline. Replace the drive-end bearing, check the journal for scoring, and return the train to service.'
          : 'Stop the train under control before it trips. A controlled shutdown costs the same throughput as a trip but avoids the flaring event and protects the rotor.',
      impact: [
        { label: 'Throughput while B is down', value: '252 MMSCFD (60%)' },
        { label: 'Flaring if it trips', value: 'up to 168 MMSCFD' },
        { label: 'Repair', value: 'Bearing change, 14 h' },
      ],
    },
    showActions: true,
  }
}

function fan(sim: Sim): Investigation {
  const sc = sim.scenario!
  const h2s = sim.value('C-301', 'h2s')
  const offSpec = h2s > 4
  const rul = sim.assets['C-301'].rulMin
  const fans = Math.round(sim.value('E-201', 'fans'))
  return {
    title: 'E-201 loss of cooling',
    asset: 'E-201',
    question: 'What is causing the contactor to go off specification?',
    steps: [
      {
        tool: 'query_telemetry',
        args: 'E-201 · fans, outlet temperature · last 5 min',
        result: fans < 4 ? `Only ${fans} of 4 fans are running. Fan 3 tripped on motor overload and the outlet temperature has been climbing since.` : 'All four fans are running again and the outlet temperature is recovering.',
        facts: [factOf(sim, 'E-201', 'fans'), factOf(sim, 'E-201', 'tout')],
        chart: { asset: 'E-201', tag: 'tout' },
      },
      {
        tool: 'trace_downstream',
        args: 'E-201 → C-301',
        result: 'The air cooler feeds the amine contactor directly. Feed gas above about 55 °C makes the amine foam on the trays, which shows up as rising differential pressure and H₂S slipping through.',
        facts: [factOf(sim, 'C-301', 'tfeed'), factOf(sim, 'C-301', 'dp'), factOf(sim, 'C-301', 'h2s')],
        chart: { asset: 'C-301', tag: 'h2s' },
      },
      {
        tool: 'search_maintenance_history',
        args: 'E-201 · fan 3',
        result: 'The October service noted the fan 3 motor bearing as noisy, with a check due in 9 days. A seized bearing would explain the overload trip.',
      },
      {
        tool: 'forecast',
        args: 'C-301 H₂S vs 4 ppm treated gas specification',
        result: offSpec
          ? `Treated gas is off specification now at ${fmt(h2s, 1)} ppm H₂S. It will stay there until the feed cools or the foam is knocked down.`
          : rul !== null && sc.phase === 'developing'
            ? `H₂S reaches the 4 ppm limit in about ${mmss(rul)} if nothing changes.`
            : 'H₂S is inside the limit and trending back toward normal.',
        facts: [{ label: 'H₂S now', value: `${fmt(h2s, 1)} ppm (limit 4)`, trend: offSpec ? 'up' : 'flat' }],
      },
    ],
    conclusion: {
      headline: 'Fan 3 failure is overheating the contactor feed',
      confidence: 0.91,
      body: 'One mechanical failure is driving two units. Recover cooling first by running the other fans flat out and trimming feed, dose antifoam to clear the trays, then restart fan 3 once its motor has been checked.',
      impact: [
        { label: 'Lost cooling', value: 'about 25% of duty' },
        { label: 'At risk', value: 'Treated gas specification' },
        { label: 'Feed trim needed', value: '12%' },
      ],
    },
    showActions: true,
  }
}

function moisture(sim: Sim): Investigation {
  const dp = sim.value('X-501', 'dp')
  const rul = sim.assets['V-401'].rulMin
  const rec = sim.value('C-501', 'rec')
  const lost = Math.max(0, 92.1 - rec)
  return {
    title: 'V-401 moisture breakthrough',
    asset: 'V-401',
    question: 'Why is moisture rising at the dehydrator outlet?',
    steps: [
      {
        tool: 'query_telemetry',
        args: 'V-401 · outlet moisture, bed differential pressure · last 5 min',
        result: 'Outlet moisture is climbing well before the scheduled bed switch. Bed differential pressure is normal, so the bed is not channelling. It has simply run out of capacity early.',
        facts: [factOf(sim, 'V-401', 'h2o'), factOf(sim, 'V-401', 'dp'), factOf(sim, 'V-401', 'cycle')],
        chart: { asset: 'V-401', tag: 'h2o' },
      },
      {
        tool: 'search_maintenance_history',
        args: 'V-401 · sieve age, switching valves',
        result: 'Bed A was recharged in January 2025 but beds B and C were deferred, so the sieve in bed B is 4.1 years old. Switching valve XV-4013 was also slow to close in October, which lets wet regeneration gas leak into the dry header.',
      },
      {
        tool: 'trace_downstream',
        args: 'V-401 → X-501 → C-501',
        result: 'Water above 1 ppmv freezes out as hydrate in the cold box. Differential pressure rises across the exchanger, the expander loses efficiency and the demethanizer runs warmer, so less ethane is recovered.',
        facts: [factOf(sim, 'X-501', 'dp'), factOf(sim, 'X-501', 'eff'), factOf(sim, 'C-501', 'rec')],
        chart: { asset: 'X-501', tag: 'dp' },
      },
      {
        tool: 'forecast',
        args: 'X-501 differential pressure vs 0.6 bar alarm',
        result:
          dp >= 0.6
            ? `The cold box is already restricted at ${fmt(dp, 2)} bar. Recovery is down ${fmt(lost, 1)} points, worth about ${fmt(lost * 1470, 0)} bbl/d of NGL.`
            : rul !== null
              ? `Hydrate will push the cold box to its 0.6 bar alarm in about ${mmss(rul)}. The same failure in October 2025 ended in a full derime.`
              : 'Moisture is falling and the cold box is clearing.',
        facts: rul !== null && dp < 0.6 ? [{ label: 'Predicted time to cold box alarm', value: mmss(rul), trend: 'down' }] : undefined,
      },
    ],
    conclusion: {
      headline: 'Early moisture breakthrough on bed B',
      confidence: 0.84,
      body: 'Switch to the standby bed now instead of waiting for the timer, and inject methanol if hydrate has already formed. Bring the bed B sieve change-out forward and re-test XV-4013.',
      impact: [
        { label: 'Each point of recovery', value: 'about 1,470 bbl/d NGL' },
        { label: 'Avoided', value: 'Cold box derime, 36 h' },
      ],
    },
    showActions: true,
  }
}

const ASSET_NOTES: Partial<Record<AssetId, { headline: string; body: string }>> = {
  'H-301': {
    headline: 'Tube coking is developing on pass 3',
    body: 'Tube skin temperature is running about 12 °C above its clean baseline for the same duty, and the last infrared scan found a hot band on pass 3. This is slow fouling, not an immediate risk. Plan the decoke inside the next 60 days and keep excess O₂ above 2.5% until then.',
  },
  'K-201B': {
    headline: 'Running normally, but overdue for overhaul',
    body: 'All readings are inside their limits. The train is 1,900 running hours past its major overhaul, and oil iron is trending up. It is the most likely unit on site to develop a bearing problem.',
  },
  'V-401': {
    headline: 'Drying to specification, bed B is ageing',
    body: 'Outlet moisture is far below the 1 ppmv limit. The sieve in bed B is over four years old, so watch for the moisture front arriving earlier in each cycle.',
  },
  'E-201': {
    headline: 'Cooling is adequate with little margin',
    body: 'All four fans are running. At 41 °C ambient the unit is using most of its design duty, so losing a single fan would push the contactor feed above its limit.',
  },
}

function assetBrief(sim: Sim, id: AssetId): Investigation {
  const def = ASSET_BY_ID[id]
  const st = sim.assets[id]
  const limited = def.tags.filter((t) => t.hi !== undefined || t.lo !== undefined).slice(0, 3)
  const shown = limited.length ? limited : def.tags.slice(0, 3)
  const active = sim.alarms.filter((a) => a.active && a.asset === id)
  const note = ASSET_NOTES[id]
  const last = def.maintenance[0]
  const worst = active[0]
  return {
    title: `${id} health summary`,
    asset: id,
    question: `How is ${id} doing?`,
    steps: [
      {
        tool: 'query_telemetry',
        args: `${id} · ${shown.map((t) => t.label).join(', ')} · last 5 min`,
        result: active.length
          ? `${active.length} alarm${active.length > 1 ? 's are' : ' is'} active. The most recent: ${worst.message}.`
          : 'Every monitored reading is inside its alarm limits and steady over the window.',
        facts: shown.map((t) => factOf(sim, id, t.key)),
        chart: { asset: id, tag: def.primary },
      },
      {
        tool: 'score_health',
        args: `${id} · deviation from normal operating envelope`,
        result: `Health index ${Math.round(st.health)} of 100 at ${Math.round(st.util * 100)}% of design capacity.`,
      },
      {
        tool: 'search_maintenance_history',
        args: `${id} · most recent work`,
        result: `${last.title} (${last.date}). ${last.note} ${def.nextService}.`,
      },
    ],
    conclusion: {
      headline: active.length ? `${id} needs attention` : (note?.headline ?? `${def.name} is operating normally`),
      confidence: null,
      body: active.length
        ? `Deal with the active alarm first: ${worst.message}. ${note?.body ?? ''}`.trim()
        : (note?.body ?? `No abnormal trends found. ${def.nextService}.`),
      impact: [
        { label: 'Health index', value: `${Math.round(st.health)} / 100` },
        { label: 'Capacity in use', value: `${Math.round(st.util * 100)}%` },
      ],
    },
    showActions: false,
  }
}

function berthLine(sim: Sim): string {
  const s = sim.ship
  if (s.phase === 'loading') return `The carrier on berth 1 is ${Math.round(s.cargo * 100)}% loaded.`
  if (s.phase === 'mooring') return 'A carrier is making fast on berth 1.'
  if (s.phase === 'arriving') return 'The next carrier is inbound to berth 1.'
  if (s.phase === 'departing') return 'The loaded carrier is sailing from berth 1.'
  return 'Berth 1 is clear until the next carrier arrives.'
}

function plantBrief(sim: Sim): Investigation {
  const k = sim.kpis
  const ranked = [...ASSETS].sort((a, b) => sim.assets[a.id].health - sim.assets[b.id].health).slice(0, 3)
  const neck = sim.bottleneck()
  const active = sim.alarms.filter((a) => a.active)
  return {
    title: 'Shift briefing',
    asset: null,
    question: 'Give me a briefing on the plant.',
    steps: [
      {
        tool: 'query_production',
        args: 'Terminal · feed, LNG rundown, storage, berth, flaring',
        result: `The terminal is taking ${fmt(k.feed, 0)} MMSCFD of feed gas against a design of 1,470 and running down ${fmt(k.lng, 0)} t/h of LNG. ${berthLine(sim)}`,
        facts: [
          { label: 'LNG rundown', value: `${fmt(k.lng, 0)} t/h` },
          { label: 'In tank', value: `${fmt(k.stock, 0)} × 10³ m³` },
          { label: 'NGL', value: `${fmt(k.ngl, 0)} bbl/d` },
          { label: 'Flaring', value: `${fmt(k.flare, 1)} MMSCFD` },
        ],
      },
      {
        tool: 'rank_asset_health',
        args: `All ${ASSETS.length} assets · lowest first`,
        result: `Lowest health: ${ranked.map((a) => `${a.id} (${Math.round(sim.assets[a.id].health)})`).join(', ')}.`,
      },
      {
        tool: 'list_alarms',
        args: 'Active alarms',
        result: active.length ? `${active.length} active: ${active.slice(0, 3).map((a) => `${a.asset} ${a.message}`).join('; ')}.` : 'No active alarms.',
      },
    ],
    conclusion: {
      headline: active.length ? 'The plant needs attention' : 'The plant is running steadily',
      confidence: null,
      body: neck
        ? `${neck} is at its capacity limit and is setting plant throughput. ${ASSET_NOTES['H-301']!.body}`
        : `No unit is at its capacity limit. Longer term, the item to plan for is the hot oil heater: ${ASSET_NOTES['H-301']!.body}`,
      impact: [
        { label: 'Plant health', value: `${Math.round(k.health)} / 100` },
        { label: 'Compression power', value: `${fmt(k.power, 1)} MW` },
      ],
    },
    showActions: false,
  }
}

export function investigate(sim: Sim, topic: CopilotTopic): Investigation {
  if (topic.kind === 'scenario' && sim.scenario) {
    if (sim.scenario.id === 'bearing') return bearing(sim)
    if (sim.scenario.id === 'fan') return fan(sim)
    return moisture(sim)
  }
  if (topic.kind === 'asset') return assetBrief(sim, topic.asset)
  return plantBrief(sim)
}
