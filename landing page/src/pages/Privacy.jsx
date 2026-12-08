import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { getConsent, onConsentChange, openConsentSettings } from '../tracking/consent'
import './Privacy.css'

const CHOICES = {
  granted: 'You have allowed tracking on this browser.',
  denied: 'You have said no to tracking on this browser.',
}

function Privacy() {
  const [consent, setConsent] = useState(getConsent)

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
    return onConsentChange(setConsent)
  }, [])

  return (
    <main className="privacy-page">
      <article>
        <p className="eyebrow">Privacy</p>
        <h1>What we collect and why</h1>
        <p className="privacy-updated">Last updated 7 December 2026</p>

        <section className="privacy-short" aria-labelledby="short-title">
          <h2 id="short-title">The short version</h2>
          <ul>
            <li>You can browse UniGuide without an account, and we only record your visit if you allow it.</li>
            <li>If you allow it, we record pages, searches, clicks and form errors to see where people get stuck. Never what you type into forms.</li>
            <li>Visit records are deleted after 90 days. We never sell them or use them for ads.</li>
            <li>You can change your mind, or delete your account, at any time.</li>
          </ul>
        </section>

        <section aria-labelledby="choice-title">
          <h2 id="choice-title">Your tracking choice</h2>
          <p>{CHOICES[consent] || 'You haven’t chosen yet, so nothing about your visit is being recorded.'}</p>
          <button type="button" className="privacy-button" onClick={openConsentSettings}>Change my choice</button>
        </section>

        <section aria-labelledby="browse-title">
          <h2 id="browse-title">If you allow tracking</h2>
          <p>To find the places where people struggle, like signing up, logging in or finding a school, we record:</p>
          <ul>
            <li>the pages you open, how long you stay, and which parts of a page you look at</li>
            <li>what you search for and how many results you get</li>
            <li>clicks that don’t do anything, and repeated angry clicks</li>
            <li>which form fields you use, how long they take and how often you correct them, and any error message shown</li>
            <li>whether a form was sent successfully, and errors the page runs into</li>
          </ul>
          <p>
            We keep the words you search for, because searches that find nothing show us what people can’t find.
            <strong> We never record what you type into forms</strong>: not your name, email, password or codes.
            Your browser gets a random ID so repeat visits can be told apart. If you are logged in,
            the visit is linked to your account, and the UniGuide team can see your name and email next to it. They may email
            you to ask what went wrong.
          </p>
          <p>If you say no, nothing about your visit is recorded or stored.</p>
        </section>

        <section aria-labelledby="account-title">
          <h2 id="account-title">If you create an account</h2>
          <ul>
            <li>Your name, email address and whether you verified it.</li>
            <li>Your password, stored only as a one-way hash, so nobody can read it, us included.</li>
            <li>If you turn on two factor login, its secret is stored encrypted, and your backup codes as hashes.</li>
            <li>When you last logged in, and failed login attempts, so we can lock out someone guessing your password.</li>
            <li>When you log in or ask for a password reset, your IP address and browser name are kept with that record until it expires.</li>
          </ul>
        </section>

        <section aria-labelledby="storage-title">
          <h2 id="storage-title">Cookies and browser storage</h2>
          <div className="privacy-table">
            <table>
              <thead>
                <tr><th>Name</th><th>What it is for</th><th>How long</th></tr>
              </thead>
              <tbody>
                <tr><td>uniguide.sid</td><td>Keeps you logged in while you use the site</td><td>Until you log out or are inactive for a few minutes</td></tr>
                <tr><td>uniguide.rt</td><td>Logs you back in when the first cookie runs out</td><td>7 days</td></tr>
                <tr><td>uniguide.pa</td><td>Remembers your password step while you enter a two factor code</td><td>5 minutes</td></tr>
                <tr><td>lastActivity, loggedOutAt</td><td>Lets your open tabs log out together</td><td>Until you clear your browser data</td></tr>
                <tr><td>trackingConsent</td><td>Remembers your tracking choice</td><td>Until you clear your browser data</td></tr>
                <tr><td>visitorId</td><td>The random ID for tracking, only if you allow it</td><td>Until you say no or clear your browser data</td></tr>
                <tr><td>trackSession</td><td>Tells one visit from the next, only if you allow tracking</td><td>Until you close the tab</td></tr>
              </tbody>
            </table>
          </div>
          <p>The first three are only set when you log in. None of them are used for advertising.</p>
        </section>

        <section aria-labelledby="others-title">
          <h2 id="others-title">Other services</h2>
          <ul>
            <li>Our fonts come from Google Fonts and the photo on the home page from Unsplash, so those services see your IP address when the page loads.</li>
            <li>Verification and password reset emails are sent through an email provider, which handles your email address to deliver them.</li>
            <li>When you sign up we check that your email’s domain can receive mail. Only the domain is looked up, not your address.</li>
          </ul>
          <p>We don’t use any outside analytics or advertising services.</p>
        </section>

        <section aria-labelledby="keep-title">
          <h2 id="keep-title">How long we keep things</h2>
          <ul>
            <li>Visit records: 90 days, then deleted automatically.</li>
            <li>Daily totals, like how many visits there were each day and which schools were viewed: kept, but they hold no IDs, names or emails.</li>
            <li>Login records: 7 days. Password reset links: 30 minutes. Email verification links: 24 hours.</li>
            <li>Your account: until you delete it.</li>
          </ul>
        </section>

        <section aria-labelledby="who-title">
          <h2 id="who-title">Who can see it</h2>
          <p>
            Visit records are shown in the UniGuide dashboard. At the moment every account on the site can open that dashboard,
            because accounts don’t have separate roles yet; we plan to limit it to the UniGuide team. We don’t sell or share
            your information with anyone else.
          </p>
        </section>

        <section aria-labelledby="rights-title">
          <h2 id="rights-title">Your choices</h2>
          <ul>
            <li>
              <strong>Stop tracking:</strong> use “Tracking choices” at the bottom of any page. If you had allowed it, saying no
              also deletes every visit record from this browser.
            </li>
            <li>
              <strong>Delete your account:</strong> from your <Link to="/dashboard">dashboard</Link>. Your account and login records
              are removed straight away. Your visit records are no longer linked to your name or email, and go after 90 days.
            </li>
            <li>
              <strong>Ask us:</strong> email <a href="mailto:hello@uniguide.cm">hello@uniguide.cm</a> to find out what we hold about
              you, to correct it or to have it deleted.
            </li>
          </ul>
        </section>

        <section aria-labelledby="changes-title">
          <h2 id="changes-title">Changes</h2>
          <p>If we change what we collect, we will update this page and the date at the top.</p>
        </section>
      </article>
    </main>
  )
}

export default Privacy
