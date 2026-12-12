import { useMemo, useRef, useState } from 'react'
import { fmt, sim } from '../sim/engine'
import type { AssetId, TagDef } from '../sim/types'
import { useTick } from '../state/store'
import type { Tone } from './icons'

/** Average a series down to at most `n` points so tiny charts stay smooth. */
function downsample(data: number[], n: number): number[] {
  if (data.length <= n) return data
  const out: number[] = []
  const size = data.length / n
  for (let i = 0; i < n; i++) {
    const a = Math.floor(i * size)
    const b = Math.max(a + 1, Math.floor((i + 1) * size))
    let s = 0
    for (let j = a; j < b; j++) s += data[j]
    out.push(s / (b - a))
  }
  out[out.length - 1] = data[data.length - 1]
  return out
}

/** Keep a steady signal looking steady: never zoom in closer than ~4% of its level. */
function paddedRange(lo: number, hi: number): [number, number] {
  const mid = (lo + hi) / 2
  const span = Math.max(hi - lo, Math.abs(mid) * 0.04, 1e-6)
  return [mid - span * 0.6, mid + span * 0.6]
}

export function Sparkline({ data, width = 76, height = 24, tone, window = 120 }: { data: number[]; width?: number; height?: number; tone?: Tone; window?: number }) {
  const pts = downsample(data.slice(-window), 48)
  if (pts.length < 2) return <svg className="spark" width={width} height={height} aria-hidden="true" />
  const [lo, hi] = paddedRange(Math.min(...pts), Math.max(...pts))
  const x0 = 2
  const x1 = width - 7
  const y0 = 6
  const y1 = height - 6
  const px = (i: number) => x0 + (i / (pts.length - 1)) * (x1 - x0)
  const py = (v: number) => y1 - ((v - lo) / (hi - lo)) * (y1 - y0)
  const d = pts.map((v, i) => `${i ? 'L' : 'M'}${px(i).toFixed(1)} ${py(v).toFixed(1)}`).join('')
  const end = pts[pts.length - 1]
  return (
    <svg className="spark" width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <path d={d} fill="none" stroke="var(--series)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={px(pts.length - 1)} cy={py(end)} r="4" fill={tone ? `var(--${tone})` : 'var(--series)'} stroke="var(--surface)" strokeWidth="2" />
    </svg>
  )
}

function niceTicks(lo: number, hi: number, count = 4): number[] {
  const span = hi - lo
  if (span <= 0) return [lo]
  const raw = span / count
  const mag = Math.pow(10, Math.floor(Math.log10(raw)))
  const norm = raw / mag
  const step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag
  const ticks: number[] = []
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-6; v += step) ticks.push(Math.abs(v) < step * 1e-6 ? 0 : v)
  return ticks
}

function tickLabel(v: number, step: number): string {
  const decimals = step >= 1 ? 0 : Math.min(3, Math.ceil(-Math.log10(step)))
  if (Math.abs(v) >= 10000) return `${fmt(v / 1000, v % 1000 === 0 ? 0 : 1)}K`
  return fmt(v, decimals)
}

const W = 360
const H = 172
const M = { l: 38, r: 12, t: 12, b: 22 }
const SPAN = 300 // seconds of history shown

interface Limit {
  name: string
  value: number
}

function limitsOf(tag: TagDef): Limit[] {
  const out: Limit[] = []
  if (tag.hiHi !== undefined) out.push({ name: 'High-high', value: tag.hiHi })
  if (tag.hi !== undefined) out.push({ name: 'High', value: tag.hi })
  if (tag.lo !== undefined) out.push({ name: 'Low', value: tag.lo })
  if (tag.loLo !== undefined) out.push({ name: 'Low-low', value: tag.loLo })
  return out
}

export function TrendChart({ asset, tag }: { asset: AssetId; tag: TagDef }) {
  useTick()
  const [hover, setHover] = useState<number | null>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const data = sim.history(`${asset}.${tag.key}`).slice(-SPAN)
  const limits = useMemo(() => limitsOf(tag), [tag])

  if (data.length < 2) return null
  let lo = Math.min(...data)
  let hi = Math.max(...data)
  for (const l of limits) {
    lo = Math.min(lo, l.value)
    hi = Math.max(hi, l.value)
  }
  if (limits.length === 0) [lo, hi] = paddedRange(lo, hi)
  const pad = (hi - lo) * 0.08 || 1
  lo -= pad
  hi += pad
  if (tag.base >= 0 && tag.unit !== '°C' && lo < 0) lo = 0

  const pw = W - M.l - M.r
  const ph = H - M.t - M.b
  const n = data.length
  const px = (i: number) => M.l + pw - ((n - 1 - i) / (SPAN - 1)) * pw
  const py = (v: number) => M.t + ph - ((v - lo) / (hi - lo)) * ph
  const line = data.map((v, i) => `${i ? 'L' : 'M'}${px(i).toFixed(1)} ${py(v).toFixed(1)}`).join('')
  const area = `${line}L${px(n - 1).toFixed(1)} ${M.t + ph}L${px(0).toFixed(1)} ${M.t + ph}Z`
  const ticks = niceTicks(lo, hi, 4)
  const step = ticks.length > 1 ? ticks[1] - ticks[0] : 1

  // Stagger limit labels that would collide.
  const placed: { y: number; x: number }[] = []
  const refs = limits.map((l) => {
    const y = py(l.value)
    let x = M.l + 5
    while (placed.some((p) => Math.abs(p.y - y) < 12 && p.x === x)) x += 92
    placed.push({ y, x })
    return { ...l, y, x }
  })

  const onMove = (e: React.PointerEvent) => {
    const rect = svgRef.current?.getBoundingClientRect()
    if (!rect) return
    const x = ((e.clientX - rect.left) / rect.width) * W
    const fromEnd = Math.round(((M.l + pw - x) / pw) * (SPAN - 1))
    const i = n - 1 - fromEnd
    setHover(i >= 0 && i < n ? i : null)
  }

  const hv = hover !== null && hover < n ? data[hover] : null
  const ago = hover !== null ? n - 1 - hover : 0
  const secTicks = [300, 240, 180, 120, 60, 0]

  return (
    <div className="chart-wrap">
      <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${tag.label} over the last five minutes, in seconds before now`} onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={M.l} x2={W - M.r} y1={py(t)} y2={py(t)} stroke="var(--grid)" strokeWidth="1" />
            <text x={M.l - 6} y={py(t) + 3.5} textAnchor="end">
              {tickLabel(t, step)}
            </text>
          </g>
        ))}
        <line x1={M.l} x2={W - M.r} y1={M.t + ph} y2={M.t + ph} stroke="var(--axis)" strokeWidth="1" />
        {secTicks.map((s) => {
          const x = M.l + pw - (s / (SPAN - 1)) * pw
          return (
            <text key={s} x={x} y={H - 6} textAnchor={s === 300 ? 'start' : s === 0 ? 'end' : 'middle'}>
              {s === 300 ? '300 s' : s === 0 ? 'now' : s}
            </text>
          )
        })}
        {refs.map((r) => (
          <line key={r.name} x1={M.l} x2={W - M.r} y1={r.y} y2={r.y} stroke="var(--ink-2)" strokeWidth="1.5" strokeDasharray="6 4" />
        ))}
        <path d={area} fill="var(--series)" opacity="0.1" />
        <path d={line} fill="none" stroke="var(--series)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {refs.map((r) => (
          <text key={r.name} className="ref" x={r.x} y={r.y - 5}>
            {r.name} {r.value.toLocaleString('en-US', { maximumFractionDigits: 3 })}
          </text>
        ))}
        <circle cx={px(n - 1)} cy={py(data[n - 1])} r="4" fill="var(--series)" stroke="var(--surface)" strokeWidth="2" />
        {hv !== null && hover !== null && (
          <g>
            <line x1={px(hover)} x2={px(hover)} y1={M.t} y2={M.t + ph} stroke="var(--axis)" strokeWidth="1" />
            <circle cx={px(hover)} cy={py(hv)} r="4" fill="var(--series)" stroke="var(--surface)" strokeWidth="2" />
          </g>
        )}
        <rect x={M.l} y={M.t} width={pw} height={ph} fill="transparent" />
      </svg>
      {hv !== null && hover !== null && (
        <div className="chart-tip" style={{ left: `${Math.min(86, Math.max(14, (px(hover) / W) * 100))}%`, top: `${(Math.max(M.t + 8, py(hv) - 10) / H) * 100}%` }}>
          <b>
            {fmt(hv, tag.decimals)} {tag.unit}
          </b>
          <span className="muted"> · {ago === 0 ? 'now' : `${ago} s ago`}</span>
        </div>
      )}
    </div>
  )
}

/** Wide inline trend used inside copilot steps. */
export function MiniTrend({ asset, tag }: { asset: AssetId; tag: TagDef }) {
  useTick()
  const data = downsample(sim.history(`${asset}.${tag.key}`).slice(-SPAN), 100)
  if (data.length < 2) return null
  const [lo, hi] = paddedRange(Math.min(...data), Math.max(...data))
  const w = 320
  const h = 44
  const px = (i: number) => 2 + (i / (data.length - 1)) * (w - 10)
  const py = (v: number) => h - 7 - ((v - lo) / (hi - lo)) * (h - 14)
  const line = data.map((v, i) => `${i ? 'L' : 'M'}${px(i).toFixed(1)} ${py(v).toFixed(1)}`).join('')
  return (
    <div className="mini-trend">
      <div className="mini-trend-head">
        <span>
          {asset} · {tag.label}, last 5 min
        </span>
        <span className="num">
          {fmt(data[data.length - 1], tag.decimals)} {tag.unit}
        </span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
        <path d={`${line}L${px(data.length - 1)} ${h}L${px(0)} ${h}Z`} fill="var(--series)" opacity="0.1" />
        <path d={line} fill="none" stroke="var(--series)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={px(data.length - 1)} cy={py(data[data.length - 1])} r="4" fill="var(--series)" stroke="var(--surface)" strokeWidth="2" />
      </svg>
    </div>
  )
}
