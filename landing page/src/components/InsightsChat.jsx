import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { AuthError, askInsightsRequest, insightQuestionsRequest } from '../api'
import { PERIODS, periodLabel } from '../utils/insights'

// Questions shown before "More questions" is opened
const FIRST_QUESTIONS = 6

function InsightsChat() {
  const { logout } = useAuth()
  // null until the suggested questions have loaded
  const [questions, setQuestions] = useState(null)
  const [messages, setMessages] = useState([])
  const [showAll, setShowAll] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef(null)
  const [draft, setDraft] = useState('')
  const [days, setDays] = useState(7)
  const [loading, setLoading] = useState(false)
  const logRef = useRef(null)

  useEffect(() => {
    let cancelled = false
    insightQuestionsRequest()
      .then((data) => { if (!cancelled) setQuestions(data.questions) })
      .catch((err) => {
        if (cancelled) return
        if (err instanceof AuthError) logout('expired')
        else setQuestions([])
      })
    return () => { cancelled = true }
  }, [logout])

  // The questions dropdown closes on a click elsewhere or Escape
  useEffect(() => {
    if (!menuOpen) return undefined
    const close = (event) => {
      if (event.type === 'keydown' ? event.key === 'Escape' : !menuRef.current?.contains(event.target)) setMenuOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', close)
    }
  }, [menuOpen])

  // Keep the newest message in view without scrolling the whole page
  useEffect(() => {
    const log = logRef.current
    if (log) log.scrollTop = log.scrollHeight
  }, [messages, loading])

  async function ask({ question, intent, label }) {
    if (loading) return
    setMessages((current) => [...current, { from: 'you', lines: [label || question] }])
    setLoading(true)
    try {
      const answer = await askInsightsRequest({ question, intent, days })
      // Say so when the question asked for a different period than the one picked
      const lines = answer.intent && answer.days !== days ? [`${periodLabel(answer.days)}:`, ...answer.lines] : answer.lines
      setMessages((current) => [...current, { from: 'bot', lines }])
    } catch (err) {
      if (err instanceof AuthError) {
        logout('expired')
        return
      }
      setMessages((current) => [...current, { from: 'bot', error: true, lines: [err.message] }])
    } finally {
      setLoading(false)
    }
  }

  function handleSubmit(event) {
    event.preventDefault()
    const question = draft.trim()
    if (!question) return
    setDraft('')
    ask({ question })
  }

  const started = messages.length > 0
  const shown = questions && (started || showAll ? questions : questions.slice(0, FIRST_QUESTIONS))

  return (
    <section className="panel insights-chat" aria-labelledby="insights-title">
      <div className="panel-heading">
        <div>
          <h2 id="insights-title">Ask about your visitors</h2>
          <p className="panel-sub">Plain answers from what visitors did on the site: where they get stuck, what they search for, how sign up and login are going.</p>
        </div>
        <label className="period-select">
          <span className="visually-hidden">Period</span>
          <select value={days} onChange={(e) => setDays(Number(e.target.value))} disabled={loading}>
            {PERIODS.map((p) => <option key={p.days} value={p.days}>{p.label}</option>)}
          </select>
        </label>
      </div>

      {started && (
        <div className="chat-log" ref={logRef} role="log" aria-live="polite">
          {messages.map((message, i) => (
            <div key={i} className={`chat-message ${message.from}${message.error ? ' error' : ''}`}>
              {message.lines.map((line, j) => <p key={j}>{line}</p>)}
            </div>
          ))}
          {loading && <div className="chat-message bot pending"><span className="spinner" aria-hidden="true" /> Looking at the data...</div>}
        </div>
      )}

      {questions === null && <p className="chat-suggestions-loading" aria-busy="true">Loading questions...</p>}
      {!started && shown?.length > 0 && (
        <div className="chat-suggestions">
          {shown.map((q) => (
            <button type="button" key={q.id} onClick={() => ask({ intent: q.id, label: q.label })} disabled={loading}>
              {q.label}
            </button>
          ))}
          {questions.length > FIRST_QUESTIONS && (
            <button type="button" className="chat-more" aria-expanded={showAll} onClick={() => setShowAll((all) => !all)}>
              {showAll ? 'Show fewer' : `More questions (${questions.length - FIRST_QUESTIONS})`}
            </button>
          )}
        </div>
      )}

      <div className="chat-bar">
        <form className="chat-form" onSubmit={handleSubmit}>
          <input
            aria-label="Ask about visitors"
            placeholder="Ask a question about your visitors"
            maxLength={300}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            disabled={loading}
          />
          <button type="submit" className="chat-send" aria-label="Ask" disabled={loading || !draft.trim()}>
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </form>

        {started && questions?.length > 0 && (
          <div className="chat-menu" ref={menuRef}>
            <button
              type="button"
              className="chat-menu-toggle"
              aria-expanded={menuOpen}
              aria-controls="chat-questions"
              onClick={() => setMenuOpen((open) => !open)}
            >
              Suggested questions
              <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            {menuOpen && (
              <ul className="chat-menu-list" id="chat-questions">
                {questions.map((q) => (
                  <li key={q.id}>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => {
                        setMenuOpen(false)
                        ask({ intent: q.id, label: q.label })
                      }}
                    >
                      {q.label}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </section>
  )
}

export default InsightsChat
