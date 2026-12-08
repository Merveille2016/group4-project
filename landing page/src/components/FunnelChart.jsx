import { useState } from 'react'
import { duration, plural, reachedFilter, stoppedFilter } from '../utils/insights'
import InfoTip, { TipExample } from './InfoTip'
import '../pages/Insights.css'

const FINISHED = '#008300'
// One colour per step people stopped before, in step order. Checked for colour
// blind readers against each neighbour, and around the ring back to green.
const STOPPED = ['#4a3aa7', '#2a78d6', '#eda100', '#e87ba4']

const SIZE = 180
const RADIUS = 66
const RING = 26
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

// Everyone who started ends up in one slice: they finished, or they stopped
// before one of the steps. Clicking a slice, or its line in the legend,
// lists those people.
function Donut({ slices, started, unit, units, onPick }) {
  const [active, setActive] = useState(null)
  const shown = slices.find((s) => s.key === active)
  const finished = slices.find((s) => s.key === 'finished')
  const percent = (n) => Math.round((n / started) * 100)
  // Where each slice starts and how long it is, with a 2px gap between
  // slices unless one slice is the whole ring
  const counted = slices.filter((s) => s.count > 0)
  const gap = counted.length > 1 ? 2 : 0
  const drawn = counted.map((s, i) => ({
    ...s,
    start: counted.slice(0, i).reduce((sum, p) => sum + (p.count / started) * CIRCUMFERENCE, 0),
    dash: Math.max((s.count / started) * CIRCUMFERENCE - gap, 1),
  }))

  return (
    <div className="donut">
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true" onMouseLeave={() => setActive(null)}>
        <g transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}>
          {drawn.map((s) => (
            <circle
              key={s.key}
              cx={SIZE / 2}
              cy={SIZE / 2}
              r={RADIUS}
              fill="none"
              stroke={s.color}
              strokeWidth={s.key === active ? RING + 6 : RING}
              strokeDasharray={`${s.dash} ${CIRCUMFERENCE - s.dash}`}
              strokeDashoffset={-s.start}
              onMouseEnter={() => setActive(s.key)}
              onClick={() => onPick(s.filter)}
            />
          ))}
        </g>
        <text x="50%" y="47%" textAnchor="middle" className="donut-number">
          {shown ? shown.count : `${percent(finished.count)}%`}
        </text>
        <text x="50%" y="60%" textAnchor="middle" className="donut-caption">
          {shown ? (shown.count === 1 ? unit : units) : 'finished'}
        </text>
      </svg>
      <ul className="donut-legend">
        {slices.map((s) => (
          <li key={s.key}>
            <button
              type="button"
              className={s.key === active ? 'active' : undefined}
              onMouseEnter={() => setActive(s.key)}
              onMouseLeave={() => setActive(null)}
              onFocus={() => setActive(s.key)}
              onBlur={() => setActive(null)}
              onClick={() => onPick(s.filter)}
              disabled={s.count === 0}
            >
              <i style={{ background: s.color }} />
              <span>{s.label}</span>
              <span>{s.count} · {percent(s.count)}%</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

// Where people go through a flow like sign up: a donut of where everyone
// ended up, and bars for how many got to each step. Every part opens the
// matching list of visits. Used on the dashboard and the insights page.
function FunnelChart({ funnels, onShow, action }) {
  const [selected, setSelected] = useState(funnels[0].id)
  const funnel = funnels.find((f) => f.id === selected)
  const { steps } = funnel
  const started = steps[0].count
  const last = steps.at(-1)
  const unit = funnel.by === 'visitor' ? 'person' : 'visit'
  const units = funnel.by === 'visitor' ? 'people' : 'visits'
  const width = (n) => `${started ? (n / started) * 100 : 0}%`
  const lostAt = (i) => (i === 0 ? 0 : steps[i - 1].count - steps[i].count)

  // The step that lost the most people
  let worst = null
  steps.slice(1).forEach((step, i) => {
    const lost = lostAt(i + 1)
    if (lost > 0 && (!worst || lost > worst.lost)) worst = { step, lost }
  })

  const slices = [
    { key: 'finished', label: 'Finished', count: last.count, color: FINISHED, filter: stoppedFilter(funnel, steps.length) },
    ...steps.slice(1).map((step, i) => ({
      key: step.name,
      label: `Stopped before “${step.name.toLowerCase()}”`,
      count: lostAt(i + 1),
      color: STOPPED[i % STOPPED.length],
      filter: stoppedFilter(funnel, i + 1),
    })),
  ]

  return (
    <section className="panel funnel-panel" aria-labelledby="funnel-title">
      <div className="panel-heading">
        <h2 id="funnel-title">
          Who made it through
          <InfoTip title="Who made it through">
            The steps of a flow, in order. The % is how many from the step before made this one; “later” is the typical time between them. Every slice of the ring is where people ended up.
            <TipExample>10 opened login, 8 submitted = 80%</TipExample>
          </InfoTip>
        </h2>
        {action}
      </div>
      <div className="funnel-picker" role="group" aria-label="Flow">
        {funnels.map((f) => (
          <button type="button" key={f.id} aria-pressed={f.id === selected} onClick={() => setSelected(f.id)}>
            {f.title}
          </button>
        ))}
      </div>

      {started === 0 ? (
        <p className="funnel-empty">Nobody started this in the chosen period.</p>
      ) : (
        <>
          <p className="funnel-summary">
            <strong>{last.count} of {plural(started, unit, units)}</strong> finished ({last.ofStart}%).
            {worst && <> Most stopped before “{worst.step.name.toLowerCase()}”: {plural(worst.lost, unit, units)}.</>}
            {' '}Click any part of the chart to see who.
          </p>
          <div className="funnel-body">
            <Donut slices={slices} started={started} unit={unit} units={units} onPick={onShow} />
            <ol className="funnel-steps">
              {steps.map((step, i) => {
                const lost = lostAt(i)
                return (
                  <li key={step.name}>
                    <span className="funnel-step-name">{step.name}</span>
                    <span className="funnel-step-count">
                      <strong>{step.count}</strong>
                      {i > 0 && <span> {step.ofPrevious}%</span>}
                      {step.medianMsFromPrevious != null && <small>{duration(step.medianMsFromPrevious)} later</small>}
                    </span>
                    <div className="funnel-track">
                      {step.count > 0 && (
                        <button
                          type="button"
                          className="made-it"
                          style={{ width: width(step.count), background: FINISHED }}
                          aria-label={`${plural(step.count, unit, units)} got as far as “${step.name.toLowerCase()}”: see who`}
                          title={`${plural(step.count, unit, units)} got this far`}
                          onClick={() => onShow(reachedFilter(funnel, i))}
                        />
                      )}
                      {lost > 0 && (
                        <button
                          type="button"
                          className="stopped"
                          style={{ width: width(lost), background: STOPPED[(i - 1) % STOPPED.length] }}
                          aria-label={`${plural(lost, unit, units)} stopped before “${step.name.toLowerCase()}”: see who`}
                          title={`${plural(lost, unit, units)} stopped here`}
                          onClick={() => onShow(stoppedFilter(funnel, i))}
                        />
                      )}
                    </div>
                    {lost > 0 && (
                      <button type="button" className="funnel-lost" onClick={() => onShow(stoppedFilter(funnel, i))}>
                        {plural(lost, unit, units)} stopped here, see who →
                      </button>
                    )}
                  </li>
                )
              })}
            </ol>
          </div>
        </>
      )}
    </section>
  )
}

// Same shape as the chart, shown while its numbers load
export function FunnelSkeleton({ action }) {
  return (
    <section className="panel funnel-panel" aria-labelledby="funnel-title" aria-busy="true">
      <div className="panel-heading">
        <h2 id="funnel-title">Who made it through</h2>
        {action}
      </div>
      <div className="funnel-picker" aria-hidden="true">
        {[96, 140, 64, 76, 128].map((width) => <span key={width} className="skeleton skeleton-pill" style={{ width }} />)}
      </div>
      <p className="funnel-summary funnel-loading">Loading the chart...</p>
      <div className="funnel-body" aria-hidden="true">
        <div className="skeleton-ring" />
        <div className="funnel-steps">
          {[0, 1, 2].map((i) => (
            <div key={i}>
              <span className="skeleton skeleton-line" />
              <span className="skeleton skeleton-bar" />
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

export default FunnelChart
