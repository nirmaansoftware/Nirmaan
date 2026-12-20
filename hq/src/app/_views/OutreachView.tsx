"use client";

import { useSnapshot } from "../_components/Live";
import { SampleNote } from "../_components/SampleNote";

/** India time "HH:MM" for an ISO moment. */
const ist = (iso: string | null | undefined) => (iso ? new Date(new Date(iso).getTime() + 5.5 * 3600_000).toISOString().slice(11, 16) : "");

/**
 * Demo-site outreach: the emails we've sent, each business's site and demo, and whether they answered,
 * with one short status of today's sending and the limits. Email addresses stay on the Mac's own desk.
 */
export function OutreachView() {
  const o = useSnapshot().outreach;
  if (!o) {
    return (
      <>
        <header className="page-head">
          <div>
            <span className="label">Demo websites, emailed to businesses</span>
            <h1>Outreach</h1>
          </div>
        </header>
        <p className="empty">No outreach data yet. It appears after the Mac&apos;s next send tick.</p>
      </>
    );
  }
  const next = o.today.sendingHours && o.today.sent < o.today.cap && o.today.nextSendAt ? `next around ${ist(o.today.nextSendAt)}` : "outside sending hours (Mon to Sat, 09:00 to 19:00)";
  return (
    <>
      <header className="page-head">
        <div>
          <span className="label">Demo websites, emailed to businesses</span>
          <h1>Outreach</h1>
        </div>
      </header>
      <SampleNote />

      {o.paused && (
        <section className="panel" aria-label="Sending paused">
          <span className="badge warn">Sending is paused</span> {o.paused}
        </section>
      )}

      <section className="stats" aria-label="Today">
        <div className="stat">
          <span className="label">Sent today</span>
          <b>
            {o.today.sent} of {o.today.cap}
          </b>
        </div>
        <div className="stat">
          <span className="label">Sent in all</span>
          <b>{o.totals.sent}</b>
        </div>
        <div className="stat">
          <span className="label">Answered</span>
          <b>{o.totals.answered}</b>
        </div>
        <div className="stat">
          <span className="label">Ready to send</span>
          <b>{o.queue.ready}</b>
        </div>
      </section>

      <section className="panel" aria-labelledby="out-status">
        <div className="panel-head">
          <h2 id="out-status">How it&apos;s running</h2>
          <span className={`badge ${o.healthy ? "good" : "warn"}`}>{o.healthy ? "healthy" : "held back a step"}</span>
        </div>
        <dl className="dl">
          <dt>Sending</dt>
          <dd>{next}</dd>
          <dt>Being made</dt>
          <dd>
            {o.queue.ready} ready (aim {o.queue.target}), {o.queue.researched} researched, {o.queue.qualified} found
          </dd>
          <dt>Google searches</dt>
          <dd>
            {o.searches.used} of {o.searches.allowance} this month
          </dd>
          <dt>Claude</dt>
          <dd>{o.modelsRestingUntil ? `resting until ${ist(o.modelsRestingUntil)} (plan limit)` : "working"}</dd>
          {o.lastRun && (
            <>
              <dt>Last run {ist(o.lastRun.at)}</dt>
              <dd>{o.lastRun.did.join(" · ") || "nothing needed"}</dd>
            </>
          )}
        </dl>
      </section>

      <section className="panel" aria-labelledby="out-sent">
        <div className="panel-head">
          <h2 id="out-sent">Emails sent</h2>
        </div>
        {o.rows.length === 0 ? (
          <p className="empty">Nothing sent yet.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Business</th>
                  <th>Demo</th>
                  <th>Sent on</th>
                  <th>Response</th>
                </tr>
              </thead>
              <tbody>
                {o.rows.map((r) => (
                  <tr key={r.demo}>
                    <td>
                      {r.site ? (
                        <a href={r.site} target="_blank" rel="noopener noreferrer">
                          {r.business}
                        </a>
                      ) : (
                        r.business
                      )}
                      <br />
                      <span className="muted">{r.city}</span>
                    </td>
                    <td>
                      <a href={r.demo} target="_blank" rel="noopener noreferrer">
                        Demo
                      </a>
                    </td>
                    <td className="mono num">
                      {r.sentOn}
                      {r.followUps > 0 && <span className="muted"> +{r.followUps}</span>}
                    </td>
                    <td>{r.answered ? <span className="badge good">{r.response}</span> : r.response}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
