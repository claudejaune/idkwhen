// Checks for the ported logic, run with `node web/tests/checks.js`. It loads
// the generated modules the way the browser does (window === global, classic
// scripts in order) and exercises both the pure maths and the exact call
// patterns app.js relies on. Exits non-zero on the first failing group.
"use strict";
global.window = global;
const fs = require("fs");
const path = require("path");
const JS = path.join(__dirname, "..", "js");
for (const f of ["theme", "data", "model", "globe", "sun", "sky", "deeptime", "arc", "greet"]) {
  eval(fs.readFileSync(path.join(JS, f + ".js"), "utf8"));
}
const E = global.EW;
const M = E.Model, G = E.Globe, S = E.Sun, GR = E.Greet, D = E.Data, SK = E.Sky, DT = E.DeepTime, AR = E.Arc, TH = E.Theme;

let fails = 0, checks = 0;
function ok(name, cond) { checks++; if (!cond) { fails++; console.log("  FAIL:", name); } }
function eq(name, a, b) { ok(name + " (" + JSON.stringify(a) + " == " + JSON.stringify(b) + ")", a === b); }
function group(name, fn) { console.log("• " + name); fn(); }

group("zones parse/serialize", () => {
  const z = M.parseZones("Los Angeles|America/Los_Angeles, Tokyo|Asia/Tokyo, Europe/Paris");
  ok("three rows", z.length === 3);
  eq("LA label", z[0].label, "Los Angeles");
  eq("bare label from last segment", z[2].label, "Paris");
  const round = M.parseZones(M.serializeZones(z));
  eq("round-trip count", round.length, 3);
  ok("work flag survives", M.parseZones("X|America/New_York|w")[0].work === true);
});

group("offset labels", () => {
  eq("kathmandu", M.utcOffsetLabel(345), "UTC+5:45");
  eq("utc", M.utcOffsetLabel(0), "UTC");
  eq("negative", M.utcOffsetLabel(-300), "UTC-5");
  ok("relative is a string", typeof M.relativeOffsetLabel(540, 0) === "string");
  eq("relative +9h", M.relativeOffsetLabel(540, 0), "+9h");
});

group("overlap windows (incl. wrap past midnight)", () => {
  // UTC and UTC+1, working 09:00-17:00 local → a real shared window.
  const runs = M.overlapRuns([0, 60], 9 * 60, 17 * 60);
  ok("has overlap", M.overlapMinutes(runs) > 0);
  for (const r of runs) { ok("start<end", r.start < r.end); ok("in day", r.start >= 0 && r.end <= 1440); }
  // A UTC+10 city's local 09-17 crosses UTC midnight; the run is kept circular
  // (end may pass 1440) and localSegments splits it at the day boundary.
  const wrap = M.overlapRuns([600], 9 * 60, 17 * 60);
  for (const r of wrap) ok("wrap sane", r.start >= 0 && r.start < r.end && (r.end - r.start) <= 1440);
  const wsegs = M.localSegments(wrap, 600);
  ok("wrap projects to own day", wsegs.length >= 1 && wsegs.every((s) => s.x0 >= 0 && s.x1 <= 1));
  // Disjoint windows → no overlap.
  eq("disjoint none", M.overlapMinutes(M.overlapRuns([0, 720], 9 * 60, 17 * 60)), 0);
  // localSegments projects a run into a city's own day, clipped to the bar.
  const segs = M.localSegments(M.overlapRuns([0, 60], 540, 1020), 60);
  for (const s of segs) ok("seg in [0,1]", s.x0 >= 0 && s.x1 <= 1 && s.x0 <= s.x1);
});

group("scrub direction", () => {
  // Pointer at the far right (fraction 1) of a city at local noon should move
  // the clock toward that city's midnight, i.e. a positive-ish delta < a day.
  const d = M.scrubDeltaMinutes(1.0, 12 * 60);
  ok("delta within a day", d > -720 && d <= 720);
  // Pointing at the same place the clock already shows is a no-op.
  ok("no-op near zero", Math.abs(M.scrubDeltaMinutes(0.5, 12 * 60)) < 1);
});

group("sun times", () => {
  const dec = new Date(Date.UTC(2025, 11, 21, 12, 0)).getTime(); // solstice
  const london = S.sunTimes(51.51, -0.13, dec, 0);
  eq("london normal", london.kind, "normal");
  ok("london short day in Dec", london.dayMinutes < 8 * 60);
  const svalbardJun = S.sunTimes(78.2, 15.6, new Date(Date.UTC(2025, 5, 21, 12, 0)).getTime(), 60);
  eq("midnight sun", svalbardJun.kind, "midnightSun");
  const svalbardDec = S.sunTimes(78.2, 15.6, dec, 60);
  eq("polar night", svalbardDec.kind, "polarNight");
  ok("litSpans midnight sun full", S.litSpans(svalbardJun).length === 1 && S.litSpans(svalbardJun)[0].x0 === 0);
  ok("litSpans polar night empty", S.litSpans(svalbardDec).length === 0);
  ok("litAt noon london", S.litAt(london, 12 * 60) === true);
  ok("eventMark null off-bar", S.eventMark(-5) === null);
});

group("moon", () => {
  const p = G.moonPhase(Date.now());
  ok("phase in [0,1)", p >= 0 && p < 1);
  ok("phase name", typeof G.moonPhaseName(p) === "string" && G.moonPhaseName(p).length > 0);
  const outline = G.moonLitOutline(0.5, 5, 24); // full-ish
  ok("outline has points", Array.isArray(outline) && outline.length > 2);
});

group("globe projection", () => {
  const c = G.project(0, 0, 0, 0, 100);
  ok("centre visible", c.visible && Math.abs(c.x) < 1e-6 && Math.abs(c.y) < 1e-6);
  const back = G.project(0, 180, 0, 0, 100);
  ok("far side hidden", back.visible === false);
  const sub = G.subsolarPoint(Date.now());
  ok("subsolar lat range", sub.lat >= -23.5 && sub.lat <= 23.5);
  const term = G.terminator(sub, 90);
  ok("terminator points", term.length > 10 && Array.isArray(term[0]));
  const poly = G.clipRingToDisc(D.LAND[0], 20, 0, 100);
  ok("clip returns polygon", Array.isArray(poly));
  const segs = G.visibleSegments([[0, -90], [0, 90]], 0, 0, 100);
  ok("visibleSegments array", Array.isArray(segs));
  const elev = G.solarElevation(sub.lat, sub.lon, sub);
  ok("subsolar elevation ~90", Math.abs(elev - 90) < 1.5);
  ok("isDaylight at subsolar", G.isDaylight(sub.lat, sub.lon, sub) === true);
});

group("deep time", () => {
  const now = DT.clockAt(0);
  eq("now is 23:59:59", [now.hour, now.minute, now.second].join(":"), "23:59:59");
  eq("breadcrumb ends Meghalayan", DT.breadcrumb(0).slice(-1)[0], "Meghalayan");
  eq("four eon bands", DT.bands().length, 4);
  const bands = DT.bands();
  ok("bands contiguous", Math.abs(bands[0].x0) < 1e-9 && Math.abs(bands[bands.length - 1].x1 - 1) < 1e-9);
});

group("greetings coverage", () => {
  const sample = ["Asia/Tokyo", "Europe/Paris", "America/New_York", "Asia/Kolkata", "Europe/Madrid", "Asia/Seoul", "Africa/Cairo"];
  for (const z of sample) {
    const g = GR.greeting(z, 12);
    ok("greeting text for " + z, typeof g.text === "string" && g.text.length > 0);
  }
  eq("tokyo midday", GR.greeting("Asia/Tokyo", 12).text, "こんにちは");
  eq("iceland is icelandic", GR.greeting("Iceland", 9).key, "is");
  // Every language table's bands ascend from 0 with no gaps.
  for (const key of GR.languageKeys()) {
    const bands = GR.bandsOf(key);
    ok(key + " starts at 0", bands[0].from === 0);
    for (let i = 1; i < bands.length; i++) ok(key + " ascending", bands[i].from > bands[i - 1].from);
  }
});

group("arc layout", () => {
  const flat = AR.layout([5, 5, 5], 0, true);
  ok("flat rise 0", flat.height === 0 && flat.chars.every((c) => c.rotation === 0));
  const bent = AR.layout([5, 5, 5], 6, true);
  ok("bent has height", bent.height > 0);
});

group("app.js call patterns", () => {
  const catalog = D.FALLBACK_ZONES.join("\n");
  const opts = M.zoneOptions(catalog, []);
  ok("zoneOptions non-empty", opts.length > 0);
  const matches = M.searchZones(opts, "tok", 6);
  ok("search finds tokyo", matches.some((m) => /Tokyo/.test(m.label)));
  const probe = { "Asia/Tokyo": { abbr: "JST", offsetMinutes: 540 } };
  const rows = M.rows([{ label: "Tokyo", id: "Asia/Tokyo", work: false }], probe, Date.now(), 330, false);
  ok("row ready", rows[0].ready === true && typeof rows[0].time === "string");
  ok("row has phase", ["night", "dawn", "day", "dusk"].indexOf(rows[0].phase) >= 0);
  eq("indexOfZoneKey", M.indexOfZoneKey([{ label: "Tokyo", id: "Asia/Tokyo" }], "Tokyo|Asia/Tokyo"), 0);
  ok("resolveHour24 auto", typeof M.resolveHour24("", true) === "boolean");
  ok("formatMinuteOfDay", typeof M.formatMinuteOfDay(600, false) === "string");
  ok("localMinuteOfDay", typeof M.localMinuteOfDay(600, 60) === "number");
  ok("sky tint hex", /^#[0-9a-f]{6}$/i.test(SK.tint(30)));
  ok("theme solid hex", /^#[0-9a-f]{6}$/i.test(TH.solid(TH.P.fg, TH.P.bgDark, 0.1)));
  // add/remove/move/toggle round-trip.
  let zs = M.parseZones("A|Europe/Paris, B|Asia/Tokyo");
  zs = M.addZone(zs, "America/New_York", "New York");
  eq("added", zs.length, 3);
  zs = M.moveZone(zs, 0, 2);
  eq("moved to end", zs[2].id, "Europe/Paris");
  zs = M.toggleWorkAt(zs, 0);
  ok("work toggled", zs[0].work === true);
  zs = M.removeZoneAt(zs, 0);
  eq("removed", zs.length, 2);
});

console.log("\n" + (fails ? "FAIL " + fails + "/" + checks : "PASS " + checks + " checks"));
process.exit(fails ? 1 : 0);
