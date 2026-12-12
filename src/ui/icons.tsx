import type { ReactNode } from 'react'
import type { Status } from '../sim/types'

type P = { size?: number }

function Svg({ size = 16, children }: P & { children: ReactNode }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  )
}

export const IconSun = (p: P) => (
  <Svg {...p}>
    <circle cx="8" cy="8" r="2.8" />
    <path d="M8 1.6v1.6M8 12.8v1.6M1.6 8h1.6M12.8 8h1.6M3.5 3.5l1.1 1.1M11.4 11.4l1.1 1.1M3.5 12.5l1.1-1.1M11.4 4.6l1.1-1.1" />
  </Svg>
)
export const IconSunset = (p: P) => (
  <Svg {...p}>
    <path d="M4.6 10.6a3.4 3.4 0 0 1 6.8 0M1.8 10.6h12.4M4 13.2h8M8 3v1.8M3.2 5.6l1.2 1.2M12.8 5.6l-1.2 1.2" />
  </Svg>
)
export const IconMoon = (p: P) => (
  <Svg {...p}>
    <path d="M13 9.4A5.4 5.4 0 0 1 6.6 3 5.4 5.4 0 1 0 13 9.4z" />
  </Svg>
)
export const IconClose = (p: P) => (
  <Svg {...p}>
    <path d="M4 4l8 8M12 4l-8 8" />
  </Svg>
)
export const IconBack = (p: P) => (
  <Svg {...p}>
    <path d="M9.5 3.5L5 8l4.5 4.5" />
  </Svg>
)
export const IconPause = (p: P) => (
  <Svg {...p}>
    <path d="M5.5 3.5v9M10.5 3.5v9" />
  </Svg>
)
export const IconPlay = (p: P) => (
  <Svg {...p}>
    <path d="M5 3.2l7.5 4.8L5 12.8z" fill="currentColor" stroke="none" />
  </Svg>
)
export const IconSpark = (p: P) => (
  <Svg {...p}>
    <path d="M8 1.8l1.5 4.2 4.2 1.5-4.2 1.5L8 13.2 6.5 9 2.3 7.5 6.5 6z" fill="currentColor" stroke="none" />
    <path d="M12.8 11.4v2.8M11.4 12.8h2.8" />
  </Svg>
)
export const IconBolt = (p: P) => (
  <Svg {...p}>
    <path d="M9 1.5L3.5 9H8l-1 5.5L12.5 7H8z" />
  </Svg>
)
export const IconSearch = (p: P) => (
  <Svg {...p}>
    <circle cx="7" cy="7" r="4.2" />
    <path d="M10.2 10.2l3.3 3.3" />
  </Svg>
)
export const IconLayers = (p: P) => (
  <Svg {...p}>
    <path d="M8 2l6 3-6 3-6-3zM2.5 8.2L8 11l5.5-2.8M2.5 11.2L8 14l5.5-2.8" />
  </Svg>
)
export const IconTarget = (p: P) => (
  <Svg {...p}>
    <circle cx="8" cy="8" r="4.5" />
    <path d="M8 1.5v3M8 11.5v3M1.5 8h3M11.5 8h3" />
  </Svg>
)
export const IconList = (p: P) => (
  <Svg {...p}>
    <path d="M5.5 4h8M5.5 8h8M5.5 12h8" />
    <path d="M2.5 4h.01M2.5 8h.01M2.5 12h.01" strokeWidth="2" />
  </Svg>
)
export const IconBell = (p: P) => (
  <Svg {...p}>
    <path d="M4 11V7.5a4 4 0 018 0V11l1.2 1.5H2.8zM6.6 14h2.8" />
  </Svg>
)
export const IconClock = (p: P) => (
  <Svg {...p}>
    <circle cx="8" cy="8" r="5.8" />
    <path d="M8 4.8V8l2.2 1.4" />
  </Svg>
)
export const IconWrench = (p: P) => (
  <Svg {...p}>
    <path d="M10.4 2.2a3.4 3.4 0 00-3.2 4.6L2.5 11.5a1.4 1.4 0 002 2l4.7-4.7a3.4 3.4 0 004.6-3.2l-2 2-1.9-.5-.5-1.9z" />
  </Svg>
)
export const IconCheck = (p: P) => (
  <Svg {...p}>
    <path d="M3.5 8.4l3 3 6-6.6" />
  </Svg>
)
export const IconArrow = (p: P) => (
  <Svg {...p}>
    <path d="M3.5 8h9M9 4.5L12.5 8 9 11.5" />
  </Svg>
)
export const IconSidebar = (p: P) => (
  <Svg {...p}>
    <rect x="2" y="3" width="12" height="10" rx="2.2" />
    <path d="M6.2 3v10" />
  </Svg>
)
export const IconInfo = (p: P) => (
  <Svg {...p}>
    <circle cx="8" cy="8" r="5.8" />
    <path d="M8 7.4v3.4M8 5.2h.01" />
  </Svg>
)

export function IconTrend({ trend, size = 12 }: { trend: 'up' | 'down' | 'flat'; size?: number }) {
  const d = trend === 'up' ? 'M3.5 12L12 3.5M6 3.5h6v6' : trend === 'down' ? 'M3.5 4L12 12.5M6 12.5h6v-6' : 'M3 8h10'
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" role="img" aria-label={trend === 'up' ? 'rising' : trend === 'down' ? 'falling' : 'steady'}>
      <path d={d} />
    </svg>
  )
}

export type Tone = 'good' | 'warning' | 'serious' | 'critical' | 'offline'

export const STATUS_META: Record<Status, { label: string; tone: Tone }> = {
  healthy: { label: 'Healthy', tone: 'good' },
  watch: { label: 'Watch', tone: 'warning' },
  degraded: { label: 'Degraded', tone: 'serious' },
  critical: { label: 'Critical', tone: 'critical' },
  offline: { label: 'Offline', tone: 'offline' },
}

/** A distinct shape per tone, so that state never depends on colour alone. */
export function ToneIcon({ tone, size = 14, title }: { tone: Tone; size?: number; title?: string }) {
  const fill = `var(--${tone})`
  const glyph = tone === 'warning' ? '#0b0b0b' : '#ffffff'
  const common = { stroke: glyph, strokeWidth: 1.7, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' }
  return (
    <svg className="status-icon" width={size} height={size} viewBox="0 0 16 16" role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      {tone === 'good' && (
        <>
          <circle cx="8" cy="8" r="7" fill={fill} />
          <path d="M4.8 8.3l2.2 2.2 4.2-4.6" {...common} />
        </>
      )}
      {tone === 'warning' && (
        <>
          <path d="M8 1.6c.5 0 .9.25 1.15.7l5.3 9.6c.5.9-.15 2-1.15 2H2.7c-1 0-1.65-1.1-1.15-2l5.3-9.6c.25-.45.65-.7 1.15-.7z" fill={fill} />
          <path d="M8 6v3.4M8 11.6h.01" {...common} />
        </>
      )}
      {tone === 'serious' && (
        <>
          <rect x="2.6" y="2.6" width="10.8" height="10.8" rx="2" transform="rotate(45 8 8)" fill={fill} />
          <path d="M8 4.9v3.6M8 10.9h.01" {...common} />
        </>
      )}
      {tone === 'critical' && (
        <>
          <path d="M5.2 1.2h5.6l4 4v5.6l-4 4H5.2l-4-4V5.2z" fill={fill} />
          <path d="M5.7 5.7l4.6 4.6M10.3 5.7l-4.6 4.6" {...common} />
        </>
      )}
      {tone === 'offline' && (
        <>
          <circle cx="8" cy="8" r="6.2" fill="none" stroke={fill} strokeWidth="1.6" />
          <path d="M5.2 8h5.6" stroke={fill} strokeWidth="1.7" strokeLinecap="round" fill="none" />
        </>
      )}
    </svg>
  )
}

export function StatusIcon({ status, size, title }: { status: Status; size?: number; title?: boolean }) {
  const meta = STATUS_META[status]
  return <ToneIcon tone={meta.tone} size={size} title={title ? meta.label : undefined} />
}

export function StatusPill({ status }: { status: Status }) {
  return (
    <span className="pill">
      <StatusIcon status={status} />
      {STATUS_META[status].label}
    </span>
  )
}

export function BrandMark({ size = 30 }: P) {
  return (
    <svg className="brand-mark" width={size} height={size} viewBox="0 0 30 30" aria-hidden="true">
      <rect width="30" height="30" rx="8.5" fill="var(--accent)" />
      <path d="M6 20.5c3-3.6 5.6-3.6 8.2-1.4 2.4 2 4.6 2.2 7.6-1.1M6 14.8c2.6-2.8 5-2.9 7.3-1.1 2.3 1.8 4.6 1.9 7-.4" fill="none" stroke="var(--accent-ink)" strokeWidth="1.9" strokeLinecap="round" />
      <circle cx="21.4" cy="8.6" r="2.3" fill="var(--accent-ink)" />
    </svg>
  )
}
