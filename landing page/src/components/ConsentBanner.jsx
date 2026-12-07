import { useEffect, useRef, useState } from 'react'
import { getConsent, needsChoice, onConsentSettingsOpen, setConsent } from '../tracking/consent'
import './ConsentBanner.css'

function ConsentBanner() {
  const [open, setOpen] = useState(needsChoice)
  const [reopened, setReopened] = useState(false)
  const bannerRef = useRef(null)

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
        <h2 id="consent-title">Help us make UniGuide easier to use</h2>
        <p>
          With your OK we record how you move around the site: the pages you open, your searches, clicks
          that don’t work and which form fields show errors. We never record what you type. It shows us where
          people get stuck. If you log in, it is linked to your account. You can change your mind any time
          from “Tracking choices” at the bottom of the page.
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
      </div>
    </section>
  )
}

export default ConsentBanner
