// One-time codegen: turns the QML plugin's `.pragma library` JS modules (kept
// under src/) into browser-safe classic scripts (each wrapped in an IIFE that
// publishes onto a global `EW` namespace), and inlines the JSON data files as
// JS. Run with `node tools/gen.js` from the repo root. The generated files under
// js/ are committed, so the app needs no toolchain to run.
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.join(ROOT, "js");

function read(p) { return fs.readFileSync(path.join(ROOT, p), "utf8"); }
function write(p, s) { fs.writeFileSync(path.join(OUT, p), s); console.log("wrote", p, s.length, "bytes"); }

// Port a QML JS module: drop the `.pragma`/`.import` directives, wrap the body
// in an IIFE, and auto-export every top-level `function`/`var` (column 0) so
// the module's public surface is derived from the source rather than hand
// listed. `head` is injected inside the closure (e.g. to alias a dependency).
function port(srcFile, nsName, head) {
  const src = read(srcFile);
  const lines = src.split("\n").filter((l) => !/^\s*\.pragma/.test(l) && !/^\s*\.import/.test(l));
  const names = [];
  const seen = new Set();
  for (const l of lines) {
    let m = /^function\s+([A-Za-z0-9_]+)/.exec(l);
    if (!m) m = /^var\s+([A-Za-z0-9_]+)/.exec(l);
    if (m && !seen.has(m[1])) { seen.add(m[1]); names.push(m[1]); }
  }
  const body = lines.join("\n");
  const out =
    `// GENERATED from ${srcFile} by tools/gen.js — do not edit by hand.\n` +
    `window.EW = window.EW || {};\n` +
    `EW.${nsName} = (function () {\n` +
    (head ? head + "\n" : "") +
    body + "\n" +
    `  return { ${names.join(", ")} };\n` +
    `})();\n`;
  write(nsName.toLowerCase() + ".js", out);
}

port("src/Model.js", "Model");
port("src/GlobeModel.js", "Globe");
port("src/Sun.js", "Sun", "  var Solar = EW.Globe;");
port("src/Sky.js", "Sky");
port("src/DeepTime.js", "DeepTime");
port("src/Arc.js", "Arc");
port("src/Greetings.js", "Greet");

// ---- data.js: coastlines, cities, and a zone->coords map ------------------
const land = read("src/world.json").trim();
const cities = read("src/cities.json").trim();

// zone -> {lat, lon} derived from the globe's own city table. Sunrise/sunset
// and sky tint use it; a zone absent from it falls back to the fixed civil band
// (exactly what the original does when a city has no geocode).
const cityRows = JSON.parse(cities);
const coords = {};
for (const r of cityRows) {
  const zone = r[1];
  if (coords[zone] === undefined) coords[zone] = { lat: r[2], lon: r[3] };
}

// A modest fallback IANA list for engines without Intl.supportedValuesOf.
const FALLBACK_ZONES = [
  "Africa/Abidjan","Africa/Cairo","Africa/Johannesburg","Africa/Lagos","Africa/Nairobi",
  "America/Anchorage","America/Argentina/Buenos_Aires","America/Bogota","America/Chicago",
  "America/Caracas","America/Denver","America/Lima","America/Los_Angeles","America/Mexico_City",
  "America/New_York","America/Phoenix","America/Sao_Paulo","America/Santiago","America/Toronto",
  "America/Vancouver","Asia/Bangkok","Asia/Dhaka","Asia/Dubai","Asia/Hong_Kong","Asia/Jakarta",
  "Asia/Jerusalem","Asia/Kabul","Asia/Karachi","Asia/Kathmandu","Asia/Kolkata","Asia/Manila",
  "Asia/Riyadh","Asia/Seoul","Asia/Shanghai","Asia/Singapore","Asia/Tehran","Asia/Tokyo",
  "Asia/Yangon","Atlantic/Reykjavik","Australia/Melbourne","Australia/Perth","Australia/Sydney",
  "Europe/Amsterdam","Europe/Athens","Europe/Berlin","Europe/Brussels","Europe/Dublin",
  "Europe/Helsinki","Europe/Istanbul","Europe/Lisbon","Europe/London","Europe/Madrid","Europe/Moscow",
  "Europe/Oslo","Europe/Paris","Europe/Prague","Europe/Rome","Europe/Stockholm","Europe/Vienna",
  "Europe/Warsaw","Europe/Zurich","Pacific/Auckland","Pacific/Honolulu","UTC",
];

const data =
  `// GENERATED from world.json + cities.json by tools/gen.js — do not edit by hand.\n` +
  `window.EW = window.EW || {};\n` +
  `EW.Data = (function () {\n` +
  `  var LAND = ${land};\n` +
  `  var CITIES = ${cities};\n` +
  `  var ZONE_COORDS = ${JSON.stringify(coords)};\n` +
  `  var FALLBACK_ZONES = ${JSON.stringify(FALLBACK_ZONES)};\n` +
  `  return { LAND: LAND, CITIES: CITIES, ZONE_COORDS: ZONE_COORDS, FALLBACK_ZONES: FALLBACK_ZONES };\n` +
  `})();\n`;
write("data.js", data);

console.log("done.");
