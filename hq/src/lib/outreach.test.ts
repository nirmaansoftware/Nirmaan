import { test } from "node:test";
import assert from "node:assert/strict";
import { outreachSection, scrub } from "../../publisher/outreach.mjs";

test("scrub blanks addresses and phone numbers but keeps dates, times and counts", () => {
  assert.equal(scrub("550 to owner@example.co.in"), "550 to [address]");
  for (const p of ["+91 98765 43210", "(079) 2345 6789", "9876543210", "079-2345-6789"]) assert.equal(scrub(`call ${p} now`), "call [number] now", p);
  assert.equal(scrub(`${"x".repeat(295)} owner@example.in`).includes("@"), false, "scrubbed before any cut");
  for (const keep of ["2026-12-21", "2026-12-21T12:30:00.000Z", "2026-12-21 12:30", "2026-12-21 12:30:05", "Places 104/1000 this month", "6 built, 0 failed"]) assert.equal(scrub(keep), keep);
});

test("the outreach section keeps dates and links, drops what isn't named, and never carries an address", () => {
  const o = outreachSection({
    generatedAt: "2026-12-21T05:00:00.000Z",
    today: { day: "2026-12-21", sent: 3, cap: 20, nextSendAt: "2026-12-21T05:20:00.000Z", sendingHours: true },
    paused: "a send failed for owner@example.in",
    lastRun: { at: "2026-12-21T04:00:00.000Z", did: ["build: stopped, Claude plan limit until 2026-12-21T06:30:00.000Z"] },
    modelsWaitUntil: "not a time",
    rows: [
      { business: "Smile Dental", city: "Rajkot", site: "https://smile.in/", demo: "https://demo.nirmaan.online/abc/", sentOn: "2026-12-21", followUps: 1, response: "Received a response", answered: true, email: "leak@smile.in" },
      { business: "Q", city: "R", site: "https://q.in/contact?mail=owner@q.in#call-9876543210", demo: "https://demo.nirmaan.online/qqq/", sentOn: "2026-12-21" },
      { business: "B", city: "C", site: "javascript:alert(1)", demo: "https://user:pw@x.in/", sentOn: "soon", response: "<b>hi</b>" },
    ],
  });
  assert.equal(o.today.day, "2026-12-21");
  assert.equal(o.today.nextSendAt, "2026-12-21T05:20:00.000Z");
  assert.equal(o.lastRun?.did[0], "build: stopped, Claude plan limit until 2026-12-21T06:30:00.000Z");
  assert.equal(o.modelsRestingUntil, null);
  assert.equal(o.paused, "a send failed for [address]");
  assert.equal(o.rows[0].site, "https://smile.in/");
  assert.equal(o.rows[1].site, "https://q.in/contact", "query and fragment dropped");
  assert.deepEqual([o.rows[2].site, o.rows[2].demo, o.rows[2].sentOn, o.rows[2].response], [null, "", "", "No response yet"]);
  assert.ok(!JSON.stringify(o).includes("@"));
  assert.ok(!("email" in o.rows[0]));
});

test("model shares cross as percentages and call counts only, with known names", () => {
  const o = outreachSection({
    models: {
      since: "2026-12-21T03:00:00.000Z",
      today: {
        calls: 3,
        models: [{ model: "opus", calls: 2, tokens: 4000, tokenShare: 40, planShare: 88.94, costUsd: 0.08 }, { model: "gpt-x", calls: 1, tokenShare: 60, planShare: 150 }],
        stages: [{ stage: "review", model: "opus", planShare: 33.3 }, { stage: "owner@x.in", model: "haiku", planShare: -4 }],
      },
      week: { calls: "many" },
    },
  });
  assert.deepEqual(o.models?.today.models, [{ model: "opus", calls: 2, share: 40, planShare: 88.9 }, { model: "other", calls: 1, share: 60, planShare: 100 }]);
  assert.deepEqual(o.models?.today.stages, [{ stage: "review", model: "opus", planShare: 33.3 }, { stage: "other", model: "haiku", planShare: 0 }]);
  assert.deepEqual(o.models?.week, { calls: 0, models: [], stages: [] });
  assert.equal(o.models?.since, "2026-12-21T03:00:00.000Z");
  assert.ok(!/tokens|cost|@/i.test(JSON.stringify(o.models)));
  assert.equal(outreachSection({}).models, null);
  const two = outreachSection({ models: { today: { models: [{ model: "gpt-x", calls: 1, tokenShare: 10, planShare: 5 }, { model: "groq-y", calls: 2, tokenShare: 20, planShare: 7.5 }] } } });
  assert.deepEqual(two.models?.today.models, [{ model: "other", calls: 3, share: 30, planShare: 12.5 }], "one row per name");
});
