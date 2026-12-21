/**
 * The outreach desk (~/Nirmaan/outreach/…/outreach.json) → the snapshot's `outreach` section.
 * Fields are picked one by one, each by its kind: dates and times must parse, links must be
 * http(s), free text has email addresses and phone numbers blanked. Contact details stay on the Mac.
 */

const RESPONSES = ["Received a response", "No response yet", "Asked us to stop", "Email bounced", "Paid"];

/** Blanks email addresses and phone-like runs of 10+ digits; dates and times (ISO or "YYYY-MM-DD HH:MM") survive. */
export function scrub(t) {
  const kept = [];
  const held = t.replace(/\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?Z?)?/g, (m) => `\u0000${kept.push(m) - 1}\u0000`);
  return held
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[address]")
    .replace(/\+?\(?(?:\d[\s\-.()]{0,3}){9,}\d/g, "[number]")
    .replace(/\u0000(\d+)\u0000/g, (_, i) => kept[Number(i)]);
}

// Scrub the whole string first, then cut: a cut first could leave half an address that no longer matches.
const text = (v, max = 300) => (typeof v === "string" ? scrub(v).slice(0, max) : null);
const num = (v) => (Number.isFinite(v) ? v : 0);
const time = (v) => (typeof v === "string" && Number.isFinite(Date.parse(v)) ? new Date(Date.parse(v)).toISOString() : null);
const day = (v) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
/** http(s) links only, no credentials, and only origin + path: queries and fragments can carry contact details. */
const link = (v) => {
  if (typeof v !== "string") return null;
  try {
    const u = new URL(v);
    if ((u.protocol !== "https:" && u.protocol !== "http:") || u.username || u.password) return null;
    const path = scrub(decodeURIComponent(u.pathname)) === decodeURIComponent(u.pathname) ? u.pathname : "/";
    return (u.origin + path).slice(0, 300);
  } catch {
    return null;
  }
};

const MODELS = ["fable", "opus", "sonnet", "haiku"];
const STAGES = ["research", "build", "review", "pipeline"];
const pct = (v) => (Number.isFinite(v) ? Math.min(100, Math.max(0, Math.round(v * 10) / 10)) : 0);
const family = (v) => (MODELS.includes(v) ? v : "other");
const list = (v, n) => (Array.isArray(v) ? v : []).slice(0, n);
/** Per-model shares as percentages and call counts only: the desk's raw token and price figures stay on the Mac. */
/** Rows that land on the same name (two unknown models both become "other") are added together. */
const merge = (rows, key, fields) => {
  const out = new Map();
  for (const r of rows) {
    const k = key(r);
    const have = out.get(k);
    if (!have) out.set(k, r);
    else for (const f of fields) have[f] = f === "calls" ? have[f] + r[f] : pct(have[f] + r[f]);
  }
  return [...out.values()];
};
const shares = (s) => ({
  calls: num(s?.calls),
  models: merge(list(s?.models, 8).map((m) => ({ model: family(m?.model), calls: num(m?.calls), share: pct(m?.tokenShare), planShare: pct(m?.planShare) })), (m) => m.model, ["calls", "share", "planShare"]),
  stages: merge(list(s?.stages, 12).map((x) => ({ stage: STAGES.includes(x?.stage) ? x.stage : "other", model: family(x?.model), planShare: pct(x?.planShare) })), (x) => `${x.stage}|${x.model}`, ["planShare"]),
});

export function outreachSection(d) {
  return {
    generatedAt: time(d.generatedAt),
    today: { day: day(d.today?.day), sent: num(d.today?.sent), cap: num(d.today?.cap), nextSendAt: time(d.today?.nextSendAt), sendingHours: !!d.today?.sendingHours },
    totals: { sent: num(d.totals?.sent), answered: num(d.totals?.answered) },
    paused: text(d.paused),
    healthy: d.healthy !== false,
    queue: { ready: num(d.queue?.ready), target: num(d.queue?.target), researched: num(d.queue?.researched), qualified: num(d.queue?.qualified) },
    searches: { used: num(d.places?.usedMonth), allowance: num(d.places?.monthly) },
    modelsRestingUntil: time(d.modelsWaitUntil),
    models: d.models ? { since: time(d.models.since), today: shares(d.models.today), week: shares(d.models.week) } : null,
    lastRun: d.lastRun ? { at: time(d.lastRun.at), did: (Array.isArray(d.lastRun.did) ? d.lastRun.did : []).slice(0, 8).map((x) => text(x) ?? "") } : null,
    rows: (Array.isArray(d.rows) ? d.rows : []).slice(0, 300).map((r) => ({
      business: text(r.business, 120) ?? "",
      city: text(r.city, 60) ?? "",
      site: link(r.site),
      demo: link(r.demo) ?? "",
      sentOn: day(r.sentOn) ?? "",
      followUps: num(r.followUps),
      response: RESPONSES.includes(r.response) ? r.response : "No response yet",
      answered: !!r.answered,
    })),
  };
}
