import './hud.css'
import { sim } from '../sim/engine'
import { ASSET_BY_ID } from '../sim/plant'
import type { AssetId } from '../sim/types'
import { useApp, useTick } from '../state/store'
import { headline, mmss } from './format'
import { IconClock, STATUS_META } from './icons'

/** Floating pill anchored above an asset in the 3D scene. */
export function AssetLabel({ id }: { id: AssetId }) {
  useTick()
  const mode = useApp((s) => s.mode)
  const isSelected = useApp((s) => s.selected === id)
  const otherSelected = useApp((s) => s.selected !== null && s.selected !== id)
  const isHovered = useApp((s) => s.hovered === id)
  const status = useApp((s) => s.statuses[id])
  const select = useApp((s) => s.select)
  const hover = useApp((s) => s.hover)

  const def = ASSET_BY_ID[id]
  const st = sim.assets[id]
  const meta = STATUS_META[status]
  const h = headline(id, mode)
  const active = isSelected || isHovered
  const urgent = status === 'degraded' || status === 'critical'
  const cls = ['asset-label', status === 'offline' ? 'offline' : '', active ? 'active' : '', isSelected ? 'selected' : '', otherSelected && !isHovered ? 'dim' : '', urgent ? 'pulse' : ''].filter(Boolean).join(' ')

  return (
    <button
      type="button"
      className={cls}
      style={{ '--tone': `var(--${meta.tone})` } as React.CSSProperties}
      aria-label={`${id} ${def.name}, ${meta.label}, ${h.value} ${h.unit}`}
      aria-pressed={isSelected}
      onClick={(e) => {
        e.stopPropagation()
        select(id)
      }}
      onPointerEnter={() => hover(id)}
      onPointerLeave={() => hover(null)}
    >
      <span className="dot" />
      <span className="id">{id}</span>
      {active && <span className="name">{def.name}</span>}
      <span className="val">
        {h.value}
        {h.unit ? ` ${h.unit}` : ''}
      </span>
      {st.rulMin !== null && (
        <span className="rul" title="Predicted time remaining">
          <IconClock size={11} />
          {mmss(st.rulMin)}
        </span>
      )}
    </button>
  )
}
