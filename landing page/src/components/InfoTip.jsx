import { useEffect, useId, useRef, useState } from 'react'

const CARD_WIDTH = 280
const GAP = 8

// A small "?" that explains how a number is worked out. It opens on hover,
// focus or tap, and floats over the page so tables can't cut it off.
function InfoTip({ title, children }) {
  const id = useId()
  const button = useRef(null)
  const [place, setPlace] = useState(null)

  function show() {
    const r = button.current.getBoundingClientRect()
    const left = Math.min(Math.max(r.left + r.width / 2 - CARD_WIDTH / 2, GAP), window.innerWidth - CARD_WIDTH - GAP)
    // Below the "?" unless that would run off the bottom of the screen
    const below = r.bottom + GAP + 160 < window.innerHeight
    setPlace(below ? { left, top: r.bottom + GAP } : { left, bottom: window.innerHeight - r.top + GAP })
  }

  const hide = () => setPlace(null)

  useEffect(() => {
    if (!place) return undefined
    const onKey = (e) => { if (e.key === 'Escape') hide() }
    window.addEventListener('scroll', hide, true)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('scroll', hide, true)
      window.removeEventListener('keydown', onKey)
    }
  }, [place])

  return (
    <span className="info-tip" onMouseEnter={show} onMouseLeave={hide}>
      <button
        type="button"
        ref={button}
        aria-label={`How ${title.toLowerCase()} is worked out`}
        aria-describedby={place ? id : undefined}
        onFocus={show}
        onBlur={hide}
        onClick={() => (place ? hide() : show())}
      >
        ?
      </button>
      {place && (
        <span role="tooltip" id={id} className="info-tip-card" style={{ width: CARD_WIDTH, ...place }}>
          <strong>{title}</strong>
          {children}
        </span>
      )}
    </span>
  )
}

// The one line worked example at the bottom of a card
export function TipExample({ children }) {
  return <span className="info-tip-example">{children}</span>
}

export default InfoTip
