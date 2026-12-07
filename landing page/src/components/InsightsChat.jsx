import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { AuthError, askInsightsRequest, insightQuestionsRequest } from '../api'

const PERIODS = [
  { days: 1, label: 'Last 24 hours' },
  { days: 7, label: 'Last 7 days' },
  { days: 30, label: 'Last 30 days' },
  { days: 90, label: 'Last 90 days' },
]

const periodLabel = (days) => PERIODS.find((p) => p.days === days)?.label || `Last ${days} days`

const WELCOME = {
  from: 'bot',
  lines: ['Ask me how visitors use the site: where they get stuck, how long they stay on each page, how the login and sign up flows are going. Pick a question below or type your own.'],
}

function InsightsChat() {
  const { logout } = useAuth()
  const [questions, setQuestions] = useState([])
  const [messages, setMessages] = useState([WELCOME])
  const [draft, setDraft] = useState('')
  const [days, setDays] = useState(7)
  const [loading, setLoading] = useState(false)
  const logRef = useRef(null)

  useEffect(() => {
    let cancelled = false
    insightQuestionsRequest()
      .then((data) => { if (!cancelled) setQuestions(data.questions) })
      .catch((err) => { if (!cancelled && err instanceof AuthError) logout('expired') })
    return () => { cancelled = true }
  }, [logout])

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

  return (
    <section className="panel insights-chat" aria-labelledby="insights-title">
      <div className="panel-heading">
        <h2 id="insights-title">Visitor insights</h2>
        <label className="period-select">
          <span className="visually-hidden">Period</span>
          <select value={days} onChange={(e) => setDays(Number(e.target.value))} disabled={loading}>
            {PERIODS.map((p) => <option key={p.days} value={p.days}>{p.label}</option>)}
          </select>
        </label>
      </div>

      <div className="chat-log" ref={logRef} role="log" aria-live="polite">
        {messages.map((message, i) => (
          <div key={i} className={`chat-message ${message.from}${message.error ? ' error' : ''}`}>
            {message.lines.map((line, j) => <p key={j}>{line}</p>)}
          </div>
        ))}
        {loading && <div className="chat-message bot pending"><span className="spinner" aria-hidden="true" /> Looking at the data...</div>}
      </div>

      {questions.length > 0 && (
        <div className="chat-suggestions">
          {questions.map((q) => (
            <button type="button" key={q.id} onClick={() => ask({ intent: q.id, label: q.label })} disabled={loading}>
              {q.label}
            </button>
          ))}
        </div>
      )}

      <form className="chat-form" onSubmit={handleSubmit}>
        <input
          aria-label="Ask about visitors"
          placeholder="e.g. Where do people leave the site in the last 30 days?"
          maxLength={300}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          disabled={loading}
        />
        <button type="submit" className="primary-button" disabled={loading || !draft.trim()}>Ask</button>
      </form>
    </section>
  )
}

export default InsightsChat
