import { useEffect, useMemo, useState } from "react";

/**
 * UniGuide Visitor Analytics dashboard panel.
 *
 * Set VITE_API_BASE_URL if your API is hosted separately.
 * The API must expose GET /api/analytics/dashboard?days=30 and protect it
 * with your existing admin authentication.
 */
const API_BASE = import.meta.env.VITE_API_BASE_URL || "";

function formatDuration(seconds = 0) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  const minutes = Math.floor(total / 60);
  const remainingSeconds = total % 60;
  return minutes ? `${minutes}m ${remainingSeconds}s` : `${remainingSeconds}s`;
}

export default function VisitorAnalytics() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function loadAnalytics() {
      setLoading(true);
      setError("");
      try {
        const response = await fetch(
          `${API_BASE}/api/analytics/dashboard?days=${days}`,
          { credentials: "include" }
        );
        if (!response.ok) {
          throw new Error(
            response.status === 401 || response.status === 403
              ? "You must be logged in as an administrator to view analytics."
              : "Could not load visitor analytics."
          );
        }
        const result = await response.json();
        if (!cancelled) setData(result);
      } catch (err) {
        if (!cancelled) setError(err.message || "Something went wrong.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadAnalytics();
    return () => {
      cancelled = true;
    };
  }, [days]);

  const maxHourlyVisits = useMemo(
    () => Math.max(1, ...(data?.hourlyTraffic || []).map((item) => item.visits)),
    [data]
  );

  if (loading) return <section className="va-panel">Loading visitor analytics…</section>;

  return (
    <section className="va-panel">
      <div className="va-heading">
        <div>
          <h2>Visitor Analytics</h2>
          <p>Understand how visitors use UniGuide Cameroon.</p>
        </div>
        <label>
          Period{" "}
          <select value={days} onChange={(event) => setDays(Number(event.target.value))}>
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
          </select>
        </label>
      </div>

      {error && <p className="va-error" role="alert">{error}</p>}

      {data && (
        <>
          <div className="va-cards">
            <article className="va-card">
              <span>Total app visits</span>
              <strong>{data.totalAppVisits ?? 0}</strong>
            </article>
            <article className="va-card">
              <span>School profile visits</span>
              <strong>{data.totalSchoolViews ?? 0}</strong>
            </article>
            <article className="va-card">
              <span>Busiest hour</span>
              <strong className="va-small-value">
                {data.busiestHour?.labelUtc || "Not enough data"}
              </strong>
              <small>{data.busiestHour ? `${data.busiestHour.visits} visits` : ""}</small>
            </article>
          </div>

          <div className="va-section">
            <h3>Average time spent on each school</h3>
            {data.schools?.length ? (
              <div className="va-table-wrap">
                <table className="va-table">
                  <thead>
                    <tr>
                      <th>School</th>
                      <th>Profile visits</th>
                      <th>Average viewing time</th>
                      <th>Total viewing time</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.schools.map((school) => (
                      <tr key={school.schoolId}>
                        <td>{school.schoolName}</td>
                        <td>{school.visits}</td>
                        <td>{formatDuration(school.averageSeconds)}</td>
                        <td>{formatDuration(school.totalSeconds)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="va-muted">No completed school visits in this period yet.</p>
            )}
          </div>

          <div className="va-section">
            <h3>App traffic by hour (UTC)</h3>
            <p className="va-muted">
              The bars show when app visits were recorded. Times are UTC.
            </p>
            <div className="va-bars">
              {(data.hourlyTraffic || []).map((item) => (
                <div className="va-bar-row" key={item.hourUtc}>
                  <span>{item.labelUtc}</span>
                  <div className="va-bar-track">
                    <div
                      className="va-bar"
                      style={{ width: `${(item.visits / maxHourlyVisits) * 100}%` }}
                    />
                  </div>
                  <strong>{item.visits}</strong>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
