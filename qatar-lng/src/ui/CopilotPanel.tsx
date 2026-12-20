import { useEffect, useMemo, useRef, useState } from 'react'
import { investigate, type CopilotStep } from '../sim/copilot'
import { sim } from '../sim/engine'
import { ASSET_BY_ID } from '../sim/plant'
import { useApp } from '../state/store'
import { MiniTrend } from './charts'
import { PHASE_META } from './format'
import { IconArrow, IconBack, IconCheck, IconClose, IconSpark, IconTarget, IconTrend, ToneIcon } from './icons'

const STEP_MS = 900

function reducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function Step({ step, done }: { step: CopilotStep; done: boolean }) {
  const chartTag = step.chart ? ASSET_BY_ID[step.chart.asset].tags.find((t) => t.key === step.chart!.tag) : undefined
  return (
    <li className="step">
      <span className="step-state">{done ? <IconCheck size={14} /> : <span className="spinner" role="img" aria-label="Running" />}</span>
      <div>
        <div className="step-call">
          <span className="tool">{step.tool}</span> <span className="args">{step.args}</span>
        </div>
        {done && (
          <>
            <p className="step-result">{step.result}</p>
            {step.facts && step.facts.length > 0 && (
              <div className="facts">
                {step.facts.map((f) => (
                  <div className="fact" key={f.label}>
                    <span className="k">{f.label}</span>
                    <span className="v">
                      {f.value}
                      {f.trend && <IconTrend trend={f.trend} />}
                    </span>
                  </div>
                ))}
              </div>
            )}
            {step.chart && chartTag && <MiniTrend asset={step.chart.asset} tag={chartTag} />}
          </>
        )}
      </div>
    </li>
  )
}

export function CopilotPanel() {
  const topic = useApp((s) => s.copilot)
  const run = useApp((s) => s.copilotRun)
  const selected = useApp((s) => s.selected)
  const scenario = useApp((s) => s.scenario)
  const actions = useApp((s) => s.actions)
  const select = useApp((s) => s.select)
  const openCopilot = useApp((s) => s.openCopilot)
  const closeCopilot = useApp((s) => s.closeCopilot)
  const applyAction = useApp((s) => s.applyAction)

  // One investigation per request; figures are read from the simulation at that moment.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const inv = useMemo(() => (topic ? investigate(sim, topic) : null), [run])
  const total = inv?.steps.length ?? 0
  const [done, setDone] = useState(0)
  const bodyRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (reducedMotion()) {
      setDone(total)
      return
    }
    setDone(0)
    let n = 0
    const timer = setInterval(() => {
      n += 1
      setDone(n)
      if (n >= total) clearInterval(timer)
    }, STEP_MS)
    return () => clearInterval(timer)
  }, [run, total])

  useEffect(() => {
    const el = bodyRef.current
    if (el && done > 0 && done <= total && !reducedMotion()) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }, [done, total])

  if (!inv || !topic) return null
  const finished = done >= total
  const live = inv.showActions && scenario && scenario.phase !== 'resolved'
  const phase = scenario ? PHASE_META[scenario.phase] : null

  return (
    <section className="glass panel" aria-label="Twin Copilot">
      <div className="panel-head">
        <div className="panel-head-row">
          {selected && (
            <button className="icon-btn" onClick={closeCopilot} aria-label={`Back to ${selected}`} title={`Back to ${selected}`}>
              <IconBack />
            </button>
          )}
          <div className="copilot-title">
            <span className="mark">
              <IconSpark />
            </span>
            Twin Copilot
          </div>
          <span className="spacer" />
          <button className="icon-btn" onClick={closeCopilot} aria-label="Close copilot" title="Close (Esc)">
            <IconClose />
          </button>
        </div>
        {inv.showActions && scenario && phase && (
          <div className="scenario-line">
            <ToneIcon tone={phase.tone} size={13} />
            <span>
              {scenario.title} on {scenario.asset} · {phase.label}
            </span>
          </div>
        )}
      </div>

      <div className="panel-body scroll" ref={bodyRef} aria-live="polite">
        <div className="question">{inv.question}</div>

        <ol className="steps">
          {inv.steps.slice(0, Math.min(total, done + 1)).map((s, i) => (
            <Step key={`${run}-${i}`} step={s} done={i < done} />
          ))}
        </ol>

        {finished && (
          <>
            <div className="conclusion">
              <div className="section-label">{inv.conclusion.confidence !== null ? 'Most likely cause' : 'Summary'}</div>
              <h3>{inv.conclusion.headline}</h3>
              {inv.conclusion.confidence !== null && (
                <div className="confidence">
                  <span>Confidence</span>
                  <div className="meter">
                    <i style={{ width: `${Math.round(inv.conclusion.confidence * 100)}%` }} />
                  </div>
                  <b>{Math.round(inv.conclusion.confidence * 100)}%</b>
                </div>
              )}
              <p>{inv.conclusion.body}</p>
              {inv.conclusion.impact.length > 0 && (
                <div className="facts">
                  {inv.conclusion.impact.map((f) => (
                    <div className="fact" key={f.label}>
                      <span className="k">{f.label}</span>
                      <span className="v">{f.value}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {inv.showActions && scenario && actions.length > 0 && (
              <div className="section">
                <div className="section-label">Recommended actions</div>
                <div className="actions">
                  {actions.map((a) => (
                    <button key={a.id} className={`action ${a.tone === 'primary' ? 'primary' : ''} ${a.done ? 'done' : ''}`} disabled={!a.enabled} onClick={() => applyAction(a.id)}>
                      <span>
                        <span className="a-label">{a.label}</span>
                        <br />
                        <span className="a-detail">{a.done ? 'Done. ' : !a.enabled && live ? 'Not available right now. ' : ''}{a.detail}</span>
                      </span>
                      {a.done ? <IconCheck /> : <IconArrow />}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="prompts">
              {inv.asset && (
                <button className="chip-btn" onClick={() => select(inv.asset)}>
                  <IconTarget size={14} />
                  Focus {inv.asset}
                </button>
              )}
              {topic.kind !== 'plant' && (
                <button className="chip-btn" onClick={() => openCopilot({ kind: 'plant' })}>
                  Shift briefing
                </button>
              )}
              {selected && !(topic.kind === 'asset' && topic.asset === selected) && (
                <button className="chip-btn" onClick={() => openCopilot({ kind: 'asset', asset: selected })}>
                  Summarise {selected}
                </button>
              )}
              {scenario && scenario.phase !== 'resolved' && topic.kind !== 'scenario' && (
                <button className="chip-btn" onClick={() => openCopilot({ kind: 'scenario' })}>
                  Investigate {scenario.asset} incident
                </button>
              )}
            </div>
          </>
        )}
      </div>

      <div className="panel-foot">Rule-based diagnostics over simulated telemetry. Not connected to a language model.</div>
    </section>
  )
}
