import { useState } from 'react'
import { duration, plural } from '../utils/insights'
import '../pages/Insights.css'

// Bars for each step of a flow like sign up: how many made it, and how many
// stopped just before each step. Used on the dashboard and the insights page.
function FunnelChart({ funnels, onShowStopped, action }) {
  const [selected, setSelected] = useState(funnels[0].id)
  const funnel = funnels.find((f) => f.id === selected)
  const started = funnel.steps[0].count
  const last = funnel.steps.at(-1)
  const unit = funnel.by === 'visitor' ? 'person' : 'visit'
  const units = funnel.by === 'visitor' ? 'people' : 'visits'
  const width = (n) => `${started ? (n / started) * 100 : 0}%`

  // The step that lost the most people
  let worst = null
  funnel.steps.slice(1).forEach((step, i) => {
    const lost = funnel.steps[i].count - step.count
    if (lost > 0 && (!worst || lost > worst.lost)) worst = { step, lost }
  })

  return (
    <section className="panel" aria-labelledby="funnel-title">
      <div className="panel-heading">
        <h2 id="funnel-title">Who made it through</h2>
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
          </p>
          <div className="funnel-legend" aria-hidden="true">
            <span><i className="made-it" /> Made it</span>
            <span><i className="stopped" /> Stopped before this step</span>
          </div>
          <ol className="funnel-steps">
            {funnel.steps.map((step, i) => {
              const lost = i === 0 ? 0 : funnel.steps[i - 1].count - step.count
              return (
                <li key={step.name}>
                  <div className="funnel-label">
                    <span>{step.name}</span>
                    <span>
                      {plural(step.count, unit, units)}
                      {i > 0 && ` · ${step.ofPrevious}%`}
                      {step.medianMsFromPrevious != null && ` · ${duration(step.medianMsFromPrevious)} later`}
                    </span>
                  </div>
                  <div className="funnel-track" aria-hidden="true">
                    <div className="made-it" style={{ width: width(step.count) }} />
                    {lost > 0 && <div className="stopped" style={{ width: width(lost) }} />}
                  </div>
                  {lost > 0 && (
                    <button type="button" className="funnel-lost" onClick={() => onShowStopped(funnel, i)}>
                      {plural(lost, unit, units)} stopped here – see who →
                    </button>
                  )}
                </li>
              )
            })}
          </ol>
        </>
      )}
    </section>
  )
}

export default FunnelChart
