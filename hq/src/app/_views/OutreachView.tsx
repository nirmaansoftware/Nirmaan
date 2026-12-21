"use client";

import { useNow, useSnapshot } from "../_components/Live";
import { SampleNote } from "../_components/SampleNote";

/** India time "HH:MM" for an ISO moment; "" for a missing or invalid one. */
const ist = (iso: string | null | undefined, part: "time" | "day" = "time") => {
  const t = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(t)) return "";
  const s = new Date(t + 5.5 * 3600_000).toISOString();
  return part === "day" ? s.slice(0, 10) : s.slice(11, 16);
};

type Desk = NonNullable<ReturnType<typeof useSnapshot>["outreach"]>;

/** Why the next email is or isn't coming, in the order the sender checks. */
function sendingLine(o: Desk): string {
  if (o.paused) return "paused (see above)";
  if (!o.today.sendingHours) return "outside sending hours (Mon to Sat, 09:00 to 19:00)";
  if (o.today.sent >= o.today.cap) return `today's ${o.today.cap} sent; more on the next sending day`;
  const next = ist(o.today.nextSendAt);
  return next ? `next around ${next}` : "waiting for approved emails";
}

const modelName = (m: string) => m[0].toUpperCase() + m.slice(1);

/** Which Claude models the pipeline ran: share of tokens and share of plan use, today and the last 7 days. */
function ModelsPanel({ m, day, stale }: { m: NonNullable<Desk["models"]>; day: string; stale: boolean }) {
  // When the desk is old, "today" is the desk's own day: say which day, as the summary above does.
  const today = stale ? `on ${day}` : "today";
  const week = (model: string) => m.week.models.find((w) => w.model === model);
  const weekOnly = m.week.models.filter((w) => !m.today.models.some((t) => t.model === w.model));
  return (
    <section className="panel" aria-labelledby="out-models">
      <div className="panel-head">
        <h2 id="out-models">Models</h2>
        <span className="muted">
          {m.today.calls} calls {today}
        </span>
      </div>
      {m.week.calls === 0 && m.today.calls === 0 ? (
        <p className="empty">
          {m.since ? "No model calls in the last 7 days." : "No model calls recorded yet. The next pipeline run starts the record."}
        </p>
      ) : (
        <>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Model</th>
                  <th className="num">Calls {today}</th>
                  <th className="num">Share of tokens</th>
                  <th className="num">Share of plan use</th>
                  <th className="num">Plan use, last 7 days</th>
                </tr>
              </thead>
              <tbody>
                {m.today.models.map((x) => (
                  <tr key={x.model}>
                    <td>{modelName(x.model)}</td>
                    <td className="mono num">{x.calls}</td>
                    <td className="mono num">{x.share}%</td>
                    <td className="mono num">
                      <b>{x.planShare}%</b>
                    </td>
                    <td className="mono num">{week(x.model) ? `${week(x.model)!.planShare}% (${week(x.model)!.calls} calls)` : "–"}</td>
                  </tr>
                ))}
                {weekOnly.map((w) => (
                  <tr key={w.model}>
                    <td>{modelName(w.model)}</td>
                    <td className="mono num">0</td>
                    <td className="mono num">–</td>
                    <td className="mono num">–</td>
                    <td className="mono num">
                      {w.planShare}% ({w.calls} calls)
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted">
            Plan use weighs each call by what it would cost on the API, so one Opus token counts far more than one Haiku token.
            {m.today.stages.length > 0 && ` ${stale ? `On ${day}` : "Today"} by step: ${m.today.stages.map((s) => `${s.stage} (${modelName(s.model)}) ${s.planShare}%`).join(", ")}.`}
            {m.since && ` Recorded since ${ist(m.since, "day")}.`}
          </p>
        </>
      )}
    </section>
  );
}

/**
 * Demo-site outreach: the emails we've sent, each business's site and demo, and whether they answered,
 * with one short status of today's sending and the limits. Email addresses stay on the Mac's own desk.
 */
export function OutreachView() {
  const o = useSnapshot().outreach;
  const now = useNow(60_000);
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
  // The hq publisher keeps running even if the outreach jobs stop: judge the desk by its own time.
  const age = now - Date.parse(o.generatedAt ?? "");
  const stale = !Number.isFinite(age) || age > 30 * 60_000 || o.today.day !== ist(new Date(now).toISOString(), "day");
  return (
    <>
      <header className="page-head">
        <div>
          <span className="label">Demo websites, emailed to businesses</span>
          <h1>Outreach</h1>
        </div>
      </header>
      <SampleNote />

      {stale && (
        <section className="panel" aria-label="Outreach data is old">
          <span className="badge warn">Not updated since {ist(o.generatedAt, "day")} {ist(o.generatedAt)}</span> The Mac&apos;s outreach jobs may have stopped; the numbers below are from then.
        </section>
      )}

      {o.paused && (
        <section className="panel" aria-label="Sending paused">
          <span className="badge warn">Sending is paused</span> {o.paused}
        </section>
      )}

      <section className="stats" aria-label="Today">
        <div className="stat">
          <span className="label">{stale ? `Sent on ${o.today.day}` : "Sent today"}</span>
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
          <dd>{stale ? "unknown (data is old)" : sendingLine(o)}</dd>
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

      {o.models && <ModelsPanel m={o.models} day={o.today.day} stale={stale} />}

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
                  <tr key={`${r.demo}|${r.business}|${r.sentOn}`}>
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
                      {r.demo ? (
                        <a href={r.demo} target="_blank" rel="noopener noreferrer">
                          Demo
                        </a>
                      ) : (
                        <span className="muted">none</span>
                      )}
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
