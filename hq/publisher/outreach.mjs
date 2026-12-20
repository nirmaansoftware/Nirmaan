/**
 * The outreach desk (~/Nirmaan/outreach/…/outreach.json) → the snapshot's `outreach` section.
 * Fields are picked one by one, each by its kind: dates and times must parse, links must be
 * http(s), free text has email addresses and phone numbers blanked. Contact details stay on the Mac.
 */

const RESPONSES = ["Received a response", "No response yet", "Asked us to stop", "Email bounced", "Paid"];

/** Blanks email addresses and phone-like runs of 10+ digits (dates and counts have fewer). */
export function scrub(t) {
  return t.replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[address]").replace(/\+?\(?(?:\d[\s\-.()]{0,3}){9,}\d/g, "[number]");
}

const text = (v, max = 300) => (typeof v === "string" ? scrub(v.slice(0, max)) : null);
const num = (v) => (Number.isFinite(v) ? v : 0);
const time = (v) => (typeof v === "string" && Number.isFinite(Date.parse(v)) ? new Date(Date.parse(v)).toISOString() : null);
const day = (v) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
const link = (v) => {
  if (typeof v !== "string") return null;
  try {
    const u = new URL(v);
    return (u.protocol === "https:" || u.protocol === "http:") && !u.username && !u.password ? u.href.slice(0, 300) : null;
  } catch {
    return null;
  }
};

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
