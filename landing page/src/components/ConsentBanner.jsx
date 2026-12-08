import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { getConsent, needsChoice, onConsentSettingsOpen, setConsent } from '../tracking/consent'
import './ConsentBanner.css'

function ConsentBanner() {
  const [open, setOpen] = useState(needsChoice)
  const [reopened, setReopened] = useState(false)
  const bannerRef = useRef(null)
  const { pathname } = useLocation()

  useEffect(() => onConsentSettingsOpen(() => {
    setReopened(true)
    setOpen(true)
  }), [])

  // Opened from the footer: move focus to it so keyboard users land on the choice
  useEffect(() => {
    if (open && reopened) bannerRef.current?.focus()
  }, [open, reopened])

  if (!open) return null

  function choose(value) {
    setConsent(value)
    setOpen(false)
  }

  const current = getConsent()
  return (
    <section className="consent-banner" aria-labelledby="consent-title" ref={bannerRef} tabIndex={-1}>
      <div>
        <h2 id="consent-title">Help us improve UniGuide</h2>
        <p>
          With your OK, we record the pages you visit, your searches and where you get stuck.
          We never record what you type into forms.
        </p>
        {reopened && current && (
          <p className="consent-now">
            Right now you have {current === 'granted' ? 'allowed it' : 'said no'}.
            {current === 'granted' && ' Saying no also deletes what we recorded from this browser.'}
          </p>
        )}
      </div>
      <div className="consent-actions">
        <button type="button" className="consent-decline" onClick={() => choose('denied')}>No thanks</button>
        <button type="button" className="consent-allow" onClick={() => choose('granted')}>Allow</button>
        {/* On the privacy page itself the details are already there */}
        {pathname !== '/privacy' && <Link className="consent-more" to="/privacy">More details</Link>}
      </div>
    </section>
  )
}

export default ConsentBanner
