// A headless smoke test: a small DOM + canvas stub sufficient to run app.js's
// init(), a clock tick, the search, and globe mode, so runtime wiring errors
// surface without a browser. Run with `node web/tests/dom_smoke.js`.
"use strict";
global.window = global;
const fs = require("fs");
const path = require("path");
const JS = path.join(__dirname, "..", "js");

// ---- canvas 2d stub -------------------------------------------------------
function ctxStub() {
  const noop = () => {};
  return {
    setTransform: noop, clearRect: noop, save: noop, restore: noop, translate: noop,
    rotate: noop, scale: noop, beginPath: noop, closePath: noop, moveTo: noop,
    lineTo: noop, arc: noop, fill: noop, stroke: noop, clip: noop, fillRect: noop,
    fillText: noop, strokeText: noop,
    measureText: () => ({ width: 7 }),
    createRadialGradient: () => ({ addColorStop: noop }),
    createLinearGradient: () => ({ addColorStop: noop }),
    fillStyle: "", strokeStyle: "", lineWidth: 1, font: "", textBaseline: "", globalAlpha: 1,
  };
}

// ---- element stub ---------------------------------------------------------
const DUMMY = { style: {}, classList: mkClassList(), appendChild() {}, querySelector: () => null };
function mkClassList() {
  const set = new Set();
  return {
    _set: set,
    add: (c) => set.add(c), remove: (c) => set.delete(c),
    contains: (c) => set.has(c),
    toggle: (c, f) => { if (f === undefined) { set.has(c) ? set.delete(c) : set.add(c); } else { f ? set.add(c) : set.delete(c); } },
  };
}
let qsMemo = new WeakMap();
class El {
  constructor(tag) {
    this.tagName = (tag || "div").toUpperCase();
    this.children = []; this.style = {}; this._listeners = {}; this._attrs = {};
    this._text = ""; this._html = ""; this.classList = mkClassList();
    this.clientWidth = 320; this.clientHeight = 320; this.offsetHeight = 44; this.offsetWidth = 320;
    this.value = ""; this.type = ""; this.checked = false;
    if (this.tagName === "CANVAS") this.getContext = () => ctxStub();
  }
  set className(v) { this._cls = String(v || "").split(/\s+/).filter(Boolean); this._cls.forEach((c) => this.classList.add(c)); }
  get className() { return Array.from(this.classList._set).join(" "); }
  set textContent(v) { this._text = v; } get textContent() { return this._text; }
  set innerHTML(v) { this._html = v; this.children = []; } get innerHTML() { return this._html; }
  appendChild(c) { this.children.push(c); if (c) c.parentNode = this; return c; }
  insertBefore(node, ref) {
    const i = this.children.indexOf(ref);
    if (i < 0) this.children.push(node); else this.children.splice(i, 0, node);
    if (node) node.parentNode = this;
    return node;
  }
  removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); return c; }
  querySelector(sel) {
    let m = qsMemo.get(this); if (!m) { m = {}; qsMemo.set(this, m); }
    if (!m[sel]) { const tag = /canvas/i.test(sel) ? "canvas" : "div"; m[sel] = new El(tag); m[sel].parentNode = this; }
    return m[sel];
  }
  querySelectorAll() { return []; }
  addEventListener(t, fn) { (this._listeners[t] = this._listeners[t] || []).push(fn); }
  removeEventListener(t, fn) { const a = this._listeners[t] || []; const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); }
  setPointerCapture() {} releasePointerCapture() {} focus() {}
  getBoundingClientRect() { return { left: 0, top: 0, width: this.clientWidth, height: this.clientHeight, right: this.clientWidth, bottom: this.clientHeight }; }
  closest() { return null; }
  getAttribute(k) { return this._attrs[k]; } setAttribute(k, v) { this._attrs[k] = v; }
  fire(t, ev) { (this._listeners[t] || []).slice().forEach((fn) => fn(ev || { preventDefault() {}, stopPropagation() {}, target: this })); }
}
El.prototype.parentNode = DUMMY;

// ---- document / window globals -------------------------------------------
const docRoot = new El("html");
const store = {};
const intervals = [], timeouts = [];
let rafQueue = [], rafId = 0, clock = 0;
const docListeners = {};
global.document = {
  body: new El("body"),
  documentElement: docRoot,
  readyState: "complete",
  createElement: (t) => new El(t),
  querySelector: (s) => docRoot.querySelector(s),
  querySelectorAll: () => [],
  addEventListener: (t, fn) => { (docListeners[t] = docListeners[t] || []).push(fn); },
  removeEventListener: () => {},
  activeElement: null,
};
global.getComputedStyle = () => ({ fontFamily: "monospace" });
global.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
global.performance = { now: () => clock };
global.requestAnimationFrame = (cb) => { rafQueue.push(cb); return ++rafId; };
global.cancelAnimationFrame = () => {};
global.setInterval = (fn) => { intervals.push(fn); return intervals.length; };
global.setTimeout = (fn) => { timeouts.push(fn); return timeouts.length; };
global.clearInterval = () => {}; global.clearTimeout = () => {};
global.window.devicePixelRatio = 1;
global.window.addEventListener = () => {};

function pump() { for (let i = 0; i < 60 && rafQueue.length; i++) { const q = rafQueue; rafQueue = []; clock += 100000; q.forEach((cb) => cb(clock)); } }
function runIntervals() { intervals.slice().forEach((fn) => fn()); }
function runTimeouts() { timeouts.slice().forEach((fn) => fn()); }

// ---- load the app ---------------------------------------------------------
for (const f of ["theme", "data", "model", "globe", "sun", "sky", "deeptime", "arc", "greet", "app"]) {
  eval(fs.readFileSync(path.join(JS, f + ".js"), "utf8"));
}

let step = "init";
try {
  pump();
  // Regression guard: rows must actually be inserted into #rows (they used to be
  // built but never appended, so the list rendered empty).
  const rowsEl = global.document.querySelector("#rows");
  if (!rowsEl.children.length) throw new Error("no rows rendered into #rows after init");
  const beforeAdd = rowsEl.children.length;
  step = "tick"; runIntervals(); pump();
  // Drive the real add flow: open the adder, focus the input, type, press Enter.
  const si = global.document.querySelector("#searchInput");
  step = "add open"; global.document.querySelector("#addBtn").fire("click"); pump();
  global.document.activeElement = si;
  step = "search input"; si.value = "sydney"; si.fire("input"); pump();
  step = "search enter"; (docListeners.keydown || []).forEach((fn) => fn({ key: "Enter", preventDefault() {} })); pump();
  global.document.activeElement = null;
  if (global.document.querySelector("#rows").children.length <= beforeAdd) throw new Error("added city did not append a row");
  step = "globe on"; global.document.querySelector(".hero-globe").fire("click", { shiftKey: false }); pump();
  step = "globe tick"; runIntervals(); pump();
  step = "globe off"; global.document.querySelector(".hero-globe").fire("click", { shiftKey: false }); pump();
  step = "esc"; (docListeners.keydown || []).forEach((fn) => fn({ key: "Escape", preventDefault() {} }));
  console.log("DOM SMOKE PASS — init, tick, add, globe on/off all ran without throwing");
} catch (e) {
  console.log("DOM SMOKE FAIL at step [" + step + "]:", e && e.stack ? e.stack.split("\n").slice(0, 4).join("\n") : e);
  process.exit(1);
}
