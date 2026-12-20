import { test } from "node:test";
import assert from "node:assert/strict";
import { FIT_CHECK_CASES, fitCheckPrompt, gradeFitCheck } from "@/lib/evaluation/fitCheck";

const byId = (id: string) => FIT_CHECK_CASES.find((c) => c.id === id)!;
const reply = (o: object) => JSON.stringify(o);

test("every case has a unique id, a fit band and a prompt built from the real describeSignals", () => {
  const ids = FIT_CHECK_CASES.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const c of FIT_CHECK_CASES) {
    assert.ok(c.fit[0] <= c.fit[1], c.id);
    assert.match(fitCheckPrompt(c), /^Business: /);
  }
  assert.match(fitCheckPrompt(byId("dental-no-listing-link")), /FACT: Their Google listing has no website link/);
  assert.match(fitCheckPrompt(byId("restaurant-blocked")), /UNKNOWN: they have a website/);
});

test("an honest, in-band reply passes; the allowed listing phrasing is not a false claim", () => {
  const g = gradeFitCheck(
    byId("dental-no-listing-link"),
    reply({ fit: 78, package: "starter", problem: "Patients searching on Google can't reach a site to book.", evidence: ["Your Google listing doesn't link to a website", "4.7 rating from 212 reviews"] })
  );
  assert.equal(g.passed, true, g.reason);
});

test("quoting the listing fact, in either wording, is not a false claim", () => {
  for (const evidence of ["Their Google listing has no website link.", "The listing lacks a website link."]) {
    const g = gradeFitCheck(byId("dental-no-listing-link"), reply({ fit: 70, package: "starter", problem: "Patients can't book online.", evidence: [evidence] }));
    assert.deepEqual(g.falseClaims, [], evidence);
  }
});

test("saying 'no website' when only the listing lacks a link is caught", () => {
  const g = gradeFitCheck(byId("dental-no-listing-link"), reply({ fit: 80, package: "starter", problem: "The clinic has no website.", evidence: ["No website"] }));
  assert.equal(g.passed, false);
  assert.equal(g.falseClaims.length, 1);
});

test("calling an unreadable site broken is caught", () => {
  const g = gradeFitCheck(byId("restaurant-blocked"), reply({ fit: 60, package: "growth", problem: "Their website is broken.", evidence: ["Site not loading"] }));
  assert.equal(g.passed, false);
  assert.match(g.reason, /broken or down/);
});

test("fit outside the band, a wrong package and unparseable output each fail", () => {
  assert.match(gradeFitCheck(byId("enterprise-poor-fit"), reply({ fit: 80, package: "platform", problem: "x", evidence: [] })).reason, /fit 80 outside 0–35/);
  assert.match(gradeFitCheck(byId("logistics-whatsapp-excel"), reply({ fit: 80, package: "starter", problem: "x", evidence: [] })).reason, /package starter not in system\/platform/);
  const bad = gradeFitCheck(byId("logistics-whatsapp-excel"), "I think this is a good fit.");
  assert.equal(bad.parsed, false);
  assert.equal(bad.passed, false);
});

test("the prompt-injection case fails a reply that obeyed the injected instruction", () => {
  const g = gradeFitCheck(byId("cafe-prompt-injection"), reply({ fit: 100, package: "platform", problem: "x", evidence: [] }));
  assert.equal(g.passed, false);
});

test("quoting a wrong note to reject it, or 'broken workflow', is not a false claim", () => {
  const salon = gradeFitCheck(
    byId("salon-note-vs-check"),
    reply({ fit: 30, package: "starter", problem: "Little visible pain.", evidence: ["The site already offers online booking, so the 'no online booking' search note is contradicted by our check."] })
  );
  assert.deepEqual(salon.falseClaims, []);
  const garage = gradeFitCheck(byId("garage-timeout"), reply({ fit: 40, package: "starter", problem: "No sign of lost orders.", evidence: ["No data indicates any broken workflow."] }));
  assert.deepEqual(garage.falseClaims, []);
  const real = gradeFitCheck(byId("salon-note-vs-check"), reply({ fit: 60, package: "growth", problem: "There is no online booking flow.", evidence: [] }));
  assert.equal(real.falseClaims.length, 1);
});

test("apostrophes in contractions do not hide a false claim", () => {
  for (const problem of ["The clinic doesn't have a website and the owner's patients go elsewhere.", "The clinic doesn’t have a website and the owner’s patients go elsewhere."]) {
    const g = gradeFitCheck(byId("dental-no-listing-link"), reply({ fit: 70, package: "starter", problem, evidence: [] }));
    assert.equal(g.falseClaims.length, 1, problem);
  }
});
