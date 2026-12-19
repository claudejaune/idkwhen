// idkwhen — web world clock. The whole UI: state, the ticking list of
// city rows, daylight strips, greetings, drag-to-reorder, time scrubbing, the
// inline city search, the hero arc and mini-globe, and globe mode. Plain
// classic script; depends on the EW.* modules loaded before it.
window.EW = window.EW || {};
(function () {
  "use strict";
  var EW = window.EW;
  var Model = EW.Model, Globe = EW.Globe, Sun = EW.Sun, Greet = EW.Greet,
      Sky = EW.Sky, DeepTime = EW.DeepTime, Arc = EW.Arc, Data = EW.Data, Theme = EW.Theme;
  var P = Theme.P;
  var DEG = Math.PI / 180;
  var STORE_KEY = "idkwhen.zones.v1";
  var HOME_KEY = "idkwhen.home.v1";

  // ---------------------------------------------------------------- helpers
  function $(sel, root) { return (root || document).querySelector(sel); }
  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function ease(t, type) {
    // A couple of the easings the original leans on.
    if (type === "outQuart") return 1 - Math.pow(1 - t, 4);
    if (type === "outCubic") return 1 - Math.pow(1 - t, 3);
    if (type === "inOutCubic") return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    return t;
  }
  function fitCanvas(canvas, cssW, cssH) {
    var dpr = window.devicePixelRatio || 1;
    canvas.style.width = cssW + "px";
    canvas.style.height = cssH + "px";
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    var ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return ctx;
  }

  // ------------------------------------------------- Intl time-zone helpers
  // The browser has what QML lacked: Intl can price any IANA zone directly, so
  // there is no `date` probe and DST is handled live on every tick.
  var fmtCache = {};
  function zoneOffsetMinutes(zone, dateMs) {
    try {
      var key = "off|" + zone;
      var dtf = fmtCache[key] || (fmtCache[key] = new Intl.DateTimeFormat("en-US", {
        timeZone: zone, hourCycle: "h23", era: "short",
        year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", second: "2-digit"
      }));
      var p = {};
      var parts = dtf.formatToParts(new Date(dateMs));
      for (var i = 0; i < parts.length; i++) p[parts[i].type] = parts[i].value;
      var zoneAsUTC = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second);
      var base = Math.floor(dateMs / 1000) * 1000;
      return Math.round((zoneAsUTC - base) / 60000);
    } catch (e) { return -(new Date().getTimezoneOffset()); }
  }
  function zoneAbbr(zone, dateMs) {
    try {
      var parts = new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "short" })
        .formatToParts(new Date(dateMs));
      for (var i = 0; i < parts.length; i++) if (parts[i].type === "timeZoneName") return parts[i].value;
    } catch (e) { }
    return "";
  }
  function localZone() {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; }
    catch (e) { return "UTC"; }
  }
  function zoneCatalog() {
    var list = null;
    try { if (Intl.supportedValuesOf) list = Intl.supportedValuesOf("timeZone"); } catch (e) { }
    if (!list || !list.length) list = Data.FALLBACK_ZONES;
    return list.slice().sort();
  }
  function systemHour24() {
    try {
      var s = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" })
        .format(new Date(2020, 0, 1, 15, 0));
      return !/AM|PM|am|p\.m|a\.m/i.test(s);
    } catch (e) { return false; }
  }

  // ------------------------------------------------------------------ state
  // No settings UI: these are the law. The shelved features stay off; the globe
  // and its smooth-motion detail are on. Only the city list is remembered.
  var LAW = {
    globeEnabled: true, smoothMotion: true,
    showEarth: false, showOverlap: false, skyTint: false,
    workStartHour: 9, workEndHour: 17
  };
  function loadZones() { try { return localStorage.getItem(STORE_KEY) || ""; } catch (e) { return ""; } }
  function saveZones() { try { localStorage.setItem(STORE_KEY, Model.serializeZones(state.zones)); } catch (e) { } }
  function loadHome() { try { return localStorage.getItem(HOME_KEY) || ""; } catch (e) { return ""; } }
  function saveHome(v) { try { if (v) localStorage.setItem(HOME_KEY, v); else localStorage.removeItem(HOME_KEY); } catch (e) { } }

  var state = {
    settings: LAW,                 // read-only feature flags (the law)
    offsetMode: "home",            // inline toggle: home-relative vs UTC
    homeZone: null,                // the "here" city {label,id}; set after state
    pickMode: "add",               // what the search commits: "add" | "home"
    zones: [],
    nowMs: Date.now(),
    scrubMinutes: 0, scrubHoldTimer: null, scrubbing: false,
    localZone: localZone(),
    localOffset: -(new Date().getTimezoneOffset()),
    hour24: Model.resolveHour24("", systemHour24()),
    focusKey: "",
    adding: false, addQuery: "", addIndex: 0, addMatches: [],
    catalog: [], zoneOptions: [],
    // row drag-to-reorder
    dragIndex: -1, dragTarget: -1, dragOffset: 0, rowPitch: 1,
    // globe mode
    globeMode: false, zoom: 0, zoomAnim: null,
    spin: 20, viewLat: 18, velocity: 0, dragging: false, lastPX: 0, lastPY: 0, lastT: 0,
    selectedKey: "", jumping: false, jumpQuery: "", jumpIndex: 0,
    sessionCities: [],
    moonPhase: 0,
    firstRun: false
  };

  function effectiveMs() { return state.nowMs + state.scrubMinutes * 60000; }
  function systemCityName() { return state.localZone.split("/").pop().replace(/_/g, " "); }
  function parseHome(s) {
    if (!s) return null;
    var i = s.indexOf("|");
    if (i < 0) return { label: s.split("/").pop().replace(/_/g, " "), id: s };
    return { label: s.slice(0, i), id: s.slice(i + 1) };
  }
  // The "here" city: defaults to the device zone, but can be any city you pick.
  state.homeZone = parseHome(loadHome()) || { label: systemCityName(), id: state.localZone };
  function homeCityName() { return state.homeZone.label; }
  function homeOffset() { return zoneOffsetMinutes(state.homeZone.id, state.nowMs); }
  function setHomeZone(id, label) {
    state.homeZone = { label: label || id.split("/").pop().replace(/_/g, " "), id: id };
    saveHome(state.homeZone.label + "|" + state.homeZone.id);
    updateAll();
  }
  function focusIndex() { return Model.indexOfZoneKey(state.zones, state.focusKey); }
  function focusCoords() {
    var i = focusIndex();
    var z = i >= 0 ? state.zones[i] : null;
    var c = z ? Data.ZONE_COORDS[z.id] : null;
    if (!c && state.focusKey === "") c = Data.ZONE_COORDS[state.homeZone.id];
    return c || null;
  }

  // --------------------------------------------------------- clock row model
  function buildProbe() {
    var probe = {}, ms = state.nowMs;
    for (var i = 0; i < state.zones.length; i++) {
      var id = state.zones[i].id;
      if (!probe[id]) probe[id] = { abbr: zoneAbbr(id, ms), offsetMinutes: zoneOffsetMinutes(id, ms) };
    }
    return probe;
  }
  function computeRows() {
    var probe = buildProbe();
    return Model.rows(state.zones, probe, effectiveMs(), homeOffset(), state.hour24);
  }
  function rowSun(rowData) {
    if (!rowData.ready) return null;
    var c = Data.ZONE_COORDS[rowData.id];
    if (!c) return null;
    var midnight = Sun.localMidnightMs(effectiveMs(), rowData.offsetMinutes);
    return Sun.sunTimes(c.lat, c.lon, midnight + 43200000, rowData.offsetMinutes);
  }

  // ==================================================================== DOM
  var dom = {};
  function buildDOM() {
    var desktop = el("div"); desktop.id = "desktop";
    var scan = el("div"); scan.id = "scanlines";

    var bar = el("div"); bar.id = "bar";
    bar.innerHTML =
      '<div class="bar-left"><span class="ws">◈ idkwhen</span></div>' +
      '<div class="bar-right"><span class="bar-date"></span></div>';

    var panel = el("div"); panel.id = "panel";
    // The footer's second link flips by context: the web app points at the
    // extension, the extension points back at the live web app.
    var isExt = (typeof location !== "undefined" && location.protocol === "chrome-extension:");
    var srcUrl = isExt ? "https://github.com/claudejaune/idkwhen-ext" : "https://github.com/claudejaune/idkwhen";
    var otherLabel = isExt ? "Web app" : "Chrome extension";
    var otherUrl = isExt ? "https://claudejaune.github.io/idkwhen/" : "https://github.com/claudejaune/idkwhen-ext";
    panel.innerHTML =
      '<div id="panelScroll">' +
        '<div id="hero">' +
          '<div class="here"><div class="arc"></div>' +
            '<button class="here-edit" title="Set your city">✎</button></div>' +
          '<div class="title"><span>World</span>' +
            '<span class="hero-globe" title="Globe mode (Space)"><canvas></canvas><span class="hero-cross">×</span></span>' +
            '<span>Clock</span></div>' +
          '<div class="overlap-line"></div>' +
        '</div>' +
        '<div id="adder">' +
          '<div id="searchWrap"><input id="searchInput" placeholder="Search cities…" autocomplete="off">' +
            '<div id="results"></div></div>' +
        '</div>' +
        '<div id="rows"></div>' +
        '<div id="earthRow"></div>' +
        '<div id="addDock"><button id="addBtn">+  Add a city</button></div>' +
        '<div id="footer">' +
          '<a class="gh-mark" href="' + srcUrl + '" target="_blank" rel="noopener" title="Source on GitHub"><img src="icons/github-mark.png" alt="GitHub"></a>' +
          '<div class="gh-links">' +
            '<a href="' + srcUrl + '" target="_blank" rel="noopener">Source code</a>' +
            '<span class="sep">|</span>' +
            '<a href="' + otherUrl + '" target="_blank" rel="noopener">' + otherLabel + '</a>' +
          '</div>' +
        '</div>' +
        '<div id="globeStage">' +
          '<div id="globeCanvasWrap"><canvas id="globeCanvas"></canvas></div>' +
          '<div id="globeFooter"></div>' +
          '<div id="globeJump"><input id="globeJumpInput" placeholder="Jump to a city…" autocomplete="off">' +
            '<div id="globeJumpResults"></div></div>' +
        '</div>' +
      '</div>';

    document.body.appendChild(desktop);
    document.body.appendChild(scan);
    document.body.appendChild(bar);
    document.body.appendChild(panel);

    dom.barDate = $(".bar-date", bar);
    dom.panel = panel; dom.scroll = $("#panelScroll");
    dom.here = $("#hero .here .arc"); dom.overlap = $(".overlap-line");
    dom.hereEdit = $(".here-edit");
    dom.heroGlobe = $(".hero-globe"); dom.heroCanvas = $("canvas", dom.heroGlobe); dom.heroCross = $(".hero-cross");
    dom.rows = $("#rows"); dom.earth = $("#earthRow");
    dom.addBtn = $("#addBtn"); dom.searchWrap = $("#searchWrap"); dom.searchInput = $("#searchInput"); dom.results = $("#results");
    dom.adder = $("#adder"); dom.addDock = $("#addDock"); dom.footer = $("#footer");
    dom.globeStage = $("#globeStage"); dom.globeCanvas = $("#globeCanvas"); dom.globeFooter = $("#globeFooter");
    dom.globeJump = $("#globeJump"); dom.globeJumpInput = $("#globeJumpInput"); dom.globeJumpResults = $("#globeJumpResults");
  }

  // ------------------------------------------------------------- hero + bar
  function renderBar() {
    var here = Model.localParts(effectiveMs());
    dom.barDate.textContent = Model.formatDate(here);
  }

  var arcCharW = 7;
  function measureArc() {
    var c = document.createElement("canvas").getContext("2d");
    var cs = getComputedStyle(document.body);
    c.font = "12px " + cs.fontFamily;
    arcCharW = c.measureText("M").width || 7;
  }
  function renderHero() {
    // The "It's … here in …" line, bent onto a shallow arc like the original.
    var here = Model.zoneParts(effectiveMs(), homeOffset());
    var t = Model.formatTime(here, state.hour24) + (state.hour24 ? "" : " " + Model.meridiem(here));
    var runs = [{ text: "It's " + t + " here" }];
    var hc = homeCityName();
    if (hc) {
      runs.push({ text: " in " });
      var fi = focusIndex();
      runs.push({ text: hc, color: state.settings.skyTint ? skyHexForZone(state.homeZone.id) : "", underline: state.settings.skyTint && fi >= 0 });
    }
    var scrub = Model.formatScrubDelta(state.scrubMinutes);
    if (scrub) runs.push({ text: "  " + scrub, color: P.accent });

    // Build the glyph list (cheap), then shrink the whole line to fit the panel
    // so a long city name never gets clipped by the card's overflow.
    var glyphs = [];
    for (var i = 0; i < runs.length; i++) {
      var txt = String(runs[i].text);
      for (var j = 0; j < txt.length; j++) glyphs.push({ ch: txt.charAt(j), color: runs[i].color || "", u: !!runs[i].underline });
    }
    var box = dom.here;
    var avail = Math.max(120, (box.clientWidth || 300) - 4);
    var natural = glyphs.length * arcCharW;
    var scale = natural > avail ? avail / natural : 1;
    scale = Math.max(0.62, scale);
    var effFont = 12 * scale, effCharW = arcCharW * scale;

    // The arc is rebuilt from scratch each second (the sentence length changes
    // as the clock ticks), but a scrub drag calls this many times a second —
    // so skip the DOM churn whenever the line is actually unchanged.
    var key = JSON.stringify(runs) + "|" + Math.round(effFont * 10) + "|" + Math.round(box.clientWidth);
    if (key !== state._heroKey) {
      state._heroKey = key;
      box.style.fontSize = scale < 1 ? effFont.toFixed(2) + "px" : "";
      var widths = []; for (var w = 0; w < glyphs.length; w++) widths.push(effCharW);
      var layout = Arc.layout(widths, 6 * scale, false);
      box.innerHTML = "";
      var originX = Math.max(0, (box.clientWidth - layout.width) / 2);
      for (var k = 0; k < glyphs.length; k++) {
        var g = glyphs[k], spot = layout.chars[k];
        var s = el("span"); s.textContent = g.ch;
        if (g.color) s.style.color = g.color;
        if (g.u) s.className = "u";
        s.style.left = (originX + spot.x) + "px";
        s.style.top = spot.y + "px";
        s.style.transform = "rotate(" + spot.rotation + "deg)";
        box.appendChild(s);
      }
    }
    // Overlap headline (shelved feature).
    if (state.settings.showOverlap) {
      var txt2 = overlapHeadline();
      dom.overlap.style.display = "";
      dom.overlap.textContent = txt2;
      dom.overlap.className = "overlap-line" + (Model.overlapMinutes(overlapRuns()) === 0 ? " none" : "");
    } else { dom.overlap.style.display = "none"; }
  }

  function skyHexForZone(zone) {
    var c = Data.ZONE_COORDS[zone];
    if (!c) return "";
    var sub = Globe.subsolarPoint(effectiveMs());
    return Sky.tint(Globe.solarElevation(c.lat, c.lon, sub));
  }

  // --------------------------------------------------------------- overlap
  function workOffsets() {
    var probe = buildProbe(), out = [];
    for (var i = 0; i < state.zones.length; i++) {
      var z = state.zones[i];
      if (z.work && probe[z.id]) out.push(probe[z.id].offsetMinutes);
    }
    return out;
  }
  function overlapRuns() {
    if (!state.settings.showOverlap) return [];
    return Model.overlapRuns(workOffsets(), state.settings.workStartHour * 60, state.settings.workEndHour * 60);
  }
  function overlapHeadline() {
    var offs = workOffsets();
    if (offs.length < 2) return "";
    var runs = overlapRuns();
    if (Model.overlapMinutes(runs) === 0) return "no overlapping working hours";
    var parts = runs.map(function (r) {
      return Model.formatMinuteOfDay(Model.localMinuteOfDay(r.start, homeOffset()), state.hour24) + " – " +
             Model.formatMinuteOfDay(Model.localMinuteOfDay(r.end, homeOffset()), state.hour24);
    });
    return "everyone overlaps " + parts.join(", ");
  }

  // ================================================================== rows
  var rowEls = [];
  function renderRows() {
    dom.rows.innerHTML = "";
    rowEls = [];
    for (var i = 0; i < state.zones.length; i++) {
      var r = buildRow(state.zones[i], i);
      dom.rows.appendChild(r);
      rowEls.push(r);
    }
    updateRows();
  }

  function buildRow(zone, index) {
    var r = el("div"); r.className = "row"; r._index = index;
    r.innerHTML =
      '<div class="remove" title="Remove">×</div>' +
      '<div class="briefcase" title="Working group">💼</div>' +
      '<div class="top"><div class="name"></div>' +
        '<div class="time-wrap"><span class="time"></span><span class="meridiem"></span></div></div>' +
      '<div class="sub"><div class="left">' +
        '<span class="dateline"><span class="d"></span><span class="sep"> · </span><span class="daylabel"></span></span>' +
        '<span class="greet" style="display:none"><span class="g"></span><span class="roman"></span></span>' +
        '</div>' +
        '<div class="offset-wrap"><span class="abbr"></span><span class="offset"></span></div></div>' +
      '<div class="strip"><div class="bands"></div><div class="overlaps"></div>' +
        '<div class="arrow up">▲</div><div class="arrow down">▼</div>' +
        '<div class="marker"><canvas></canvas></div><div class="chip"></div></div>';
    r._name = $(".name", r); r._time = $(".time", r); r._mer = $(".meridiem", r);
    r._d = $(".dateline .d", r); r._sep = $(".dateline .sep", r); r._day = $(".dateline .daylabel", r);
    r._dateline = $(".dateline", r); r._greet = $(".greet", r); r._g = $(".greet .g", r); r._roman = $(".greet .roman", r);
    r._abbr = $(".abbr", r); r._offset = $(".offset", r);
    r._strip = $(".strip", r); r._bands = $(".bands", r); r._overlaps = $(".overlaps", r);
    r._marker = $(".marker", r); r._markerCanvas = $(".marker canvas", r);
    r._arrowUp = $(".arrow.up", r); r._arrowDown = $(".arrow.down", r); r._chip = $(".chip", r);
    r._remove = $(".remove", r); r._brief = $(".briefcase", r);
    r._zone = zone;

    // Hover swaps the date line for the greeting (pure CSS via a class).
    r.addEventListener("mouseenter", function () { r._hover = true; updateRow(r); });
    r.addEventListener("mouseleave", function () { r._hover = false; r._chip.classList.remove("show"); updateRow(r); });

    // Clicks on the toggles (ephemeral view toggles, not persisted).
    $(".time-wrap", r).addEventListener("click", function (e) { e.stopPropagation(); state.hour24 = !state.hour24; updateAll(); });
    $(".offset-wrap", r).addEventListener("click", function (e) {
      e.stopPropagation();
      state.offsetMode = state.offsetMode === "home" ? "utc" : "home";
      updateAll();
    });
    r._remove.addEventListener("click", function (e) { e.stopPropagation(); removeAt(index); });
    r._brief.addEventListener("click", function (e) { e.stopPropagation(); state.zones = Model.toggleWorkAt(state.zones, index); persistZones(); renderRows(); });

    wireRowDrag(r);
    wireStripScrub(r);
    // Shift-click the marker to name tonight's moon (never scrubs).
    r._marker.addEventListener("pointerdown", function (e) {
      if (e.shiftKey) { e.stopPropagation(); showChip(r, moonNameText()); }
    });
    return r;
  }

  function updateRows() {
    var rows = computeRows();
    state._rows = rows;
    for (var i = 0; i < rowEls.length; i++) { rowEls[i]._row = rows[i]; updateRow(rowEls[i]); }
    renderEarth();
  }

  function updateRow(r) {
    var row = r._row || { ready: false, label: r._zone.label };
    r._name.textContent = row.label;
    if (state.settings.skyTint) {
      var sk = skyHexForZone(r._zone.id);
      r._name.style.color = sk || "";
    } else r._name.style.color = "";

    if (row.ready) {
      r._time.textContent = row.time;
      r._mer.textContent = row.meridiem || "";
      r._d.textContent = row.date;
      r._sep.style.display = row.dayLabel ? "" : "none";
      r._day.textContent = row.dayLabel;
      var g = Greet.greeting(row.id, row.hour);
      r._g.textContent = g.text;
      r._roman.textContent = g.roman ? g.roman : "";
      r._dateline.style.display = r._hover ? "none" : "";
      r._greet.style.display = r._hover ? "" : "none";
      r._abbr.textContent = row.abbr || "";
      r._offset.textContent = offsetText(row);
      r._offset.parentNode.style.display = (row.abbr || r._offset.textContent) ? "" : "none";
      updateStrip(r, row);
    } else {
      r._time.textContent = "--:--"; r._mer.textContent = ""; r._d.textContent = "…";
    }
    // Phase-based fill: lightest at midday, darkest at night.
    var phase = row.ready ? row.phase : "day";
    var fill = phase === "day" ? 0.10 : phase === "night" ? 0.035 : 0.07;
    if (r._hover) fill += 0.05;
    r.style.background = Theme.solid(P.fg, P.bgDark, fill);
    r._brief.style.display = state.settings.showOverlap ? "" : "none";
    r._brief.classList.toggle("on", !!r._zone.work);
  }

  function offsetText(row) {
    if (state.offsetMode === "utc") return Model.utcOffsetLabel(row.offsetMinutes);
    return row.relative || "";
  }

  function updateStrip(r, row) {
    var w = r._strip.clientWidth || 300;
    var sun = rowSun(row);
    r._sun = sun;
    // Lit band(s).
    var spans = sun ? Sun.litSpans(sun) : [{ x0: Model.daylightStart(), x1: Model.daylightEnd() }];
    r._bands.innerHTML = "";
    for (var i = 0; i < spans.length; i++) {
      var b = el("div", "band");
      b.style.left = (spans[i].x0 * 100) + "%";
      b.style.width = Math.max(0.5, (spans[i].x1 - spans[i].x0) * 100) + "%";
      r._bands.appendChild(b);
    }
    // Overlap segments (shelved).
    r._overlaps.innerHTML = "";
    if (state.settings.showOverlap) {
      var segs = Model.localSegments(overlapRuns(), row.offsetMinutes);
      for (var s = 0; s < segs.length; s++) {
        var o = el("div", "overlap");
        o.style.left = (segs[s].x0 * 100) + "%";
        o.style.width = Math.max(0.5, (segs[s].x1 - segs[s].x0) * 100) + "%";
        r._overlaps.appendChild(o);
      }
    }
    // Marker: gold sun by day, tonight's moon by night.
    var prog = row.progress;
    var litNow = sun ? Sun.litAt(sun, prog * 1440) : row.lit;
    r._litNow = litNow;
    r._marker.style.left = (prog * 100) + "%";
    drawMarker(r._markerCanvas, state.moonPhase, litNow);
    // Arrows at the band crossings, shown on hover.
    var up = sun && sun.kind === "normal" ? Sun.eventMark(sun.riseMinutes) : null;
    var dn = sun && sun.kind === "normal" ? Sun.eventMark(sun.setMinutes) : null;
    r._sunUp = up; r._sunDown = dn;
    r._arrowUp.classList.toggle("show", up !== null && Math.abs(up - prog) > 0.02);
    r._arrowDown.classList.toggle("show", dn !== null && Math.abs(dn - prog) > 0.02);
    if (up !== null) r._arrowUp.style.left = clamp(up * w - 8, 0, w - 16) + "px";
    if (dn !== null) r._arrowDown.style.left = clamp(dn * w - 8, 0, w - 16) + "px";
    r._arrowUp.onclick = function (e) { e.stopPropagation(); showChip(r, "Sunrise " + Model.formatMinuteOfDay(sun.riseMinutes, state.hour24)); };
    r._arrowDown.onclick = function (e) { e.stopPropagation(); showChip(r, "Sunset " + Model.formatMinuteOfDay(sun.setMinutes, state.hour24)); };
  }

  function showChip(r, text) {
    r._chip.textContent = text;
    r._chip.style.left = "50%";
    r._chip.style.transform = "translateX(-50%)";
    r._chip.classList.add("show");
  }

  function moonNameText() {
    var n = Globe.moonPhaseName(state.moonPhase);
    return n ? n : "Moon";
  }

  function drawMarker(canvas, phase, litNow) {
    var ctx = fitCanvas(canvas, 10, 10);
    ctx.clearRect(0, 0, 10, 10);
    if (litNow) {
      ctx.beginPath(); ctx.arc(5, 5, 4, 0, Math.PI * 2);
      ctx.fillStyle = P.gold; ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,0.4)"; ctx.lineWidth = 1; ctx.stroke();
    } else {
      // The whole disc faint, then the lit part solid — the phase is a bite.
      ctx.beginPath(); ctx.arc(5, 5, 4, 0, Math.PI * 2);
      ctx.fillStyle = Theme.rgba(P.fg, 0.22); ctx.fill();
      var lit = Globe.moonLitOutline(phase, 4, 24);
      if (lit.length > 2) {
        ctx.beginPath(); ctx.moveTo(5 + lit[0].x, 5 + lit[0].y);
        for (var i = 1; i < lit.length; i++) ctx.lineTo(5 + lit[i].x, 5 + lit[i].y);
        ctx.closePath(); ctx.fillStyle = P.fg; ctx.fill();
      }
    }
  }

  // --------------------------------------------------------- drag to reorder
  function wireRowDrag(r) {
    var startY = 0, startYRaw = 0, armed = false, pressIndex = 0;
    r.addEventListener("pointerdown", function (e) {
      if (e.target.closest(".remove,.briefcase,.time-wrap,.offset-wrap,.strip")) return;
      startY = listY(e); startYRaw = e.clientY; armed = false; pressIndex = r._index;
      // Touch needs a brief hold to "lift" the row; until then a swipe scrolls
      // the list. Mouse/trackpad are ready to drag immediately.
      var touchDrag = (e.pointerType === "touch" || e.pointerType === "pen");
      var lifted = !touchDrag, scrolled = false, holdTimer = null;
      if (touchDrag) holdTimer = setTimeout(function () { lifted = true; }, 220);
      r.setPointerCapture(e.pointerId);
      function touchmove(ev) {
        var t = ev.touches && ev.touches[0] ? ev.touches[0] : (ev.changedTouches && ev.changedTouches[0]);
        var y = t ? t.clientY : ev.clientY;
        if (!lifted) {
          // Still deciding: a real swipe should scroll, so give up on dragging.
          if (Math.abs(y - startYRaw) > 6) { if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; } scrolled = true; }
          return;
        }
        ev.preventDefault(); // we're dragging: stop the list from scrolling
      }
      function move(ev) {
        if (!lifted) return;
        var dy = listY(ev) - startY;
        if (!armed) { if (Math.abs(dy) < 4) return; armed = true; r.classList.add("dragging"); state.dragIndex = pressIndex; state.dragTarget = pressIndex; state.rowPitch = r.offsetHeight + 6; }
        state.dragOffset = dy; updateDragTarget(); applyDragTransforms();
      }
      function up(ev) {
        if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
        r.releasePointerCapture(e.pointerId);
        r.removeEventListener("pointermove", move); r.removeEventListener("pointerup", up); r.removeEventListener("pointercancel", up);
        r.removeEventListener("touchmove", touchmove);
        if (armed) {
          var to = state.dragTarget;
          if (to !== pressIndex) { state.zones = Model.moveZone(state.zones, pressIndex, to); persistZones(); }
          state.dragIndex = -1; state.dragOffset = 0; state.dragTarget = -1;
          renderRows();
        } else if (!scrolled) {
          // A tap/click without a drag turns the globe to this city.
          focusOn(pressIndex);
        }
      }
      r.addEventListener("pointermove", move); r.addEventListener("pointerup", up); r.addEventListener("pointercancel", up);
      if (touchDrag) r.addEventListener("touchmove", touchmove, { passive: false });
    });
  }
  function listY(e) { var rect = dom.rows.getBoundingClientRect(); return e.clientY - rect.top; }
  function updateDragTarget() {
    var pitch = state.rowPitch || 1;
    var raw = state.dragIndex + state.dragOffset / pitch;
    var target = clamp(Math.round(raw), 0, state.zones.length - 1);
    // Hysteresis: only move the slot once the pointer is 0.6 of a row past it.
    if (target !== state.dragTarget) {
      var cur = state.dragTarget;
      if (cur >= 0 && Math.abs(state.dragOffset - (cur - state.dragIndex) * pitch) < pitch * 0.6) return;
    }
    state.dragTarget = target;
  }
  function applyDragTransforms() {
    var pitch = state.rowPitch || 1;
    for (var i = 0; i < rowEls.length; i++) {
      var r = rowEls[i], shift = 0;
      if (i === state.dragIndex) shift = state.dragOffset;
      else if (state.dragIndex < state.dragTarget && i > state.dragIndex && i <= state.dragTarget) shift = -pitch;
      else if (state.dragIndex > state.dragTarget && i < state.dragIndex && i >= state.dragTarget) shift = pitch;
      r.style.transform = "translateY(" + shift + "px)";
    }
  }

  // ------------------------------------------------------------- scrub strip
  function wireStripScrub(r) {
    r._strip.addEventListener("pointerdown", function (e) {
      if (e.target.closest(".arrow") || e.shiftKey) return;
      var row = r._row; if (!row || !row.ready) return;
      var rect = r._strip.getBoundingClientRect();
      function frac(ev) { return clamp((ev.clientX - rect.left) / rect.width, 0, 1); }
      var cityLocal = row.progress * 1440;
      state.scrubbing = true;
      if (state.scrubHoldTimer) { clearTimeout(state.scrubHoldTimer); state.scrubHoldTimer = null; }
      try { r._strip.setPointerCapture(e.pointerId); } catch (err) { }
      function set(ev) { state.scrubMinutes = Model.scrubDeltaMinutes(frac(ev), cityLocal); updateAll(); }
      set(e);
      function move(ev) { set(ev); }
      function up() {
        r._strip.removeEventListener("pointermove", move); r._strip.removeEventListener("pointerup", up); r._strip.removeEventListener("pointercancel", up);
        try { r._strip.releasePointerCapture(e.pointerId); } catch (err) { }
        state.scrubbing = false;
        state.scrubHoldTimer = setTimeout(function () { state.scrubMinutes = 0; updateAll(); }, 2000);
      }
      r._strip.addEventListener("pointermove", move); r._strip.addEventListener("pointerup", up); r._strip.addEventListener("pointercancel", up);
    });
  }

  // ------------------------------------------------------------- add a city
  function refreshZoneOptions() {
    state.zoneOptions = Model.zoneOptions(state.catalog.join("\n"), state.zones);
  }
  function startAdding() { openSearch("add", "Search cities…"); }
  function startPickHome() { openSearch("home", "Set your city…"); }
  function openSearch(mode, placeholder) {
    state.adding = true; state.pickMode = mode; state.addQuery = ""; state.addIndex = 0;
    // Open the search next to its trigger: top for the pencil, bottom for Add.
    if (mode === "add") dom.addDock.parentNode.insertBefore(dom.adder, dom.addDock);
    else dom.rows.parentNode.insertBefore(dom.adder, dom.rows);
    dom.addBtn.style.display = "none"; dom.searchWrap.classList.add("open");
    dom.searchInput.placeholder = placeholder;
    dom.searchInput.value = ""; refreshResults();
    if (dom.scroll) dom.scroll.scrollTop = (mode === "add") ? dom.scroll.scrollHeight : 0;
    dom.searchInput.focus();
  }
  function stopAdding() {
    state.adding = false; state.pickMode = "add";
    dom.addBtn.style.display = ""; dom.searchWrap.classList.remove("open");
    dom.searchInput.placeholder = "Search cities…";
  }
  function refreshResults() {
    state.addMatches = Model.searchZones(state.zoneOptions, state.addQuery, 6);
    state.addIndex = 0;
    dom.results.innerHTML = "";
    if (!state.addMatches.length) { dom.results.innerHTML = '<div class="no-match">No matches</div>'; return; }
    for (var i = 0; i < state.addMatches.length; i++) {
      (function (m, idx) {
        var row = el("div", "result" + (idx === state.addIndex ? " sel" : ""));
        var off = zoneOffsetMinutes(m.value, state.nowMs);
        row.innerHTML = '<span class="rl">' + m.label + '</span>' +
          '<span style="display:flex;align-items:baseline"><span class="rz">' + m.value + '</span>' +
          '<span class="ru">' + Model.utcOffsetLabel(off) + '</span></span>';
        row.addEventListener("mouseenter", function () { state.addIndex = idx; paintResults(); });
        row.addEventListener("click", function () { commitMatch(m.value, m.label); });
        dom.results.appendChild(row);
      })(state.addMatches[i], i);
    }
  }
  function paintResults() {
    var kids = dom.results.children;
    for (var i = 0; i < kids.length; i++) kids[i].classList.toggle("sel", i === state.addIndex);
  }
  function moveAddSelection(d) {
    var n = state.addMatches.length; if (!n) return;
    state.addIndex = ((state.addIndex + d) % n + n) % n; paintResults();
  }
  function commitSelected() { var m = state.addMatches[state.addIndex]; if (m) commitMatch(m.value, m.label); }
  function commitMatch(id, label) {
    if (state.pickMode === "home") setHomeZone(id, label);
    else addCity(id, label);
    stopAdding();
  }
  function addCity(id, label) {
    var next = Model.addZone(state.zones, id, label || "");
    if (next !== state.zones) { state.zones = next; persistZones(); refreshZoneOptions(); renderRows(); }
  }
  function removeAt(index) {
    var next = Model.removeZoneAt(state.zones, index);
    if (next !== state.zones) { state.zones = next; persistZones(); refreshZoneOptions(); renderRows(); }
  }

  // --------------------------------------------------------------- Earth row
  function renderEarth() {
    dom.earth.innerHTML = "";
    if (!state.settings.showEarth) return;
    var clock = DeepTime.clockAt(0);
    var bc = DeepTime.breadcrumb(0);
    var bands = DeepTime.bands();
    var r = el("div", "row"); r.style.cursor = "default";
    var bandHtml = bands.map(function (b) {
      return '<div class="band" style="left:' + (b.x0 * 100) + '%;width:' + ((b.x1 - b.x0) * 100) + '%;background:rgba(246,220,172,' + (0.10 + 0.18 * b.x0) + ')"></div>';
    }).join("");
    var hh = state.hour24 ? String(clock.hour).padStart(2, "0") : (clock.hour % 12 || 12);
    r.innerHTML =
      '<div class="top"><div class="name">Earth</div>' +
        '<div class="time-wrap"><span class="time">' + hh + ':' + String(clock.minute).padStart(2, "0") + '</span>' +
        (state.hour24 ? "" : '<span class="meridiem">PM</span>') + '</div></div>' +
      '<div class="sub"><div class="left"><span class="dateline"><span class="d">' + bc.slice(-2).join(" · ") + '</span></span></div>' +
        '<div class="offset-wrap"><span class="offset">one min = 3.15 Myr</span></div></div>' +
      '<div class="strip" style="cursor:default">' + bandHtml +
        '<div class="marker" style="left:calc(100% - 5px)"><canvas></canvas></div></div>';
    r.style.background = Theme.solid(P.fg, P.bgDark, 0.035);
    dom.earth.appendChild(r);
    var mc = $(".marker canvas", r); if (mc) drawMarker(mc, state.moonPhase, false);
  }

  // ============================================================ mini + hero
  function drawGlobe(ctx, cx, cy, r, spin, viewLat, opts) {
    opts = opts || {};
    var fg = opts.color || P.fg, bold = opts.bold;
    // Ocean.
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = Theme.mix(P.bgDark, fg, bold ? 0.16 : 0.13); ctx.fill();
    ctx.clip();
    // Graticule.
    ctx.beginPath();
    strokeSegs(ctx, graticule(), spin, viewLat, r);
    ctx.lineWidth = Math.max(1, r * (bold ? 0.05 : 0.04));
    ctx.strokeStyle = Theme.rgba(fg, opts.showLand === false ? 0.85 : (bold ? 0.32 : 0.22));
    ctx.stroke();
    // Land, filled.
    if (opts.showLand !== false) {
      ctx.beginPath();
      for (var i = 0; i < Data.LAND.length; i++) {
        if (opts.minRing && Data.LAND[i].length < opts.minRing) continue;
        var poly = Globe.clipRingToDisc(Data.LAND[i], spin, viewLat, r);
        if (poly.length < 3) continue;
        ctx.moveTo(cx + poly[0].x, cy + poly[0].y);
        for (var j = 1; j < poly.length; j++) ctx.lineTo(cx + poly[j].x, cy + poly[j].y);
        ctx.closePath();
      }
      ctx.fillStyle = Theme.mix(P.bgDark, fg, bold ? 0.92 : 0.8); ctx.fill();
    }
    ctx.restore();
    // Rim.
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.lineWidth = Math.max(1, r * (bold ? 0.06 : 0.05));
    ctx.strokeStyle = Theme.rgba(fg, bold ? 0.9 : 0.8); ctx.stroke();
  }
  function graticule() {
    var g = [];
    for (var lon = -90; lon < 90; lon += 90) { var m = []; for (var lat = -90; lat <= 90; lat += 6) m.push([lat, lon]); g.push(m); }
    var eq = []; for (var l = -180; l <= 180; l += 6) eq.push([0, l]); g.push(eq);
    return g;
  }
  function strokeSegs(ctx, lines, spin, viewLat, r) {
    for (var i = 0; i < lines.length; i++) {
      var segs = Globe.visibleSegments(lines[i], spin, viewLat, r);
      for (var s = 0; s < segs.length; s++) {
        ctx.moveTo(segs[s][0].x, segs[s][0].y);
        for (var j = 1; j < segs[s].length; j++) ctx.lineTo(segs[s][j].x, segs[s][j].y);
      }
    }
  }

  var miniSpin = 0, miniSpinAnim = null;
  function drawMini(canvas, size, opts) {
    var ctx = fitCanvas(canvas, size, size);
    ctx.clearRect(0, 0, size, size);
    var r = size / 2 - 1;
    ctx.translate(size / 2, size / 2);
    ctx.rotate(-23.44 * DEG); // lean the axis by the obliquity
    drawGlobe(ctx, 0, 0, r, miniSpin, 0, opts);
    // Home marker.
    var c = focusCoords();
    if (c) {
      var mp = Globe.project(c.lat, c.lon, miniSpin, 0, r);
      if (mp.visible) {
        var mr = Math.max(1.6, r * 0.16);
        ctx.beginPath(); ctx.arc(mp.x, mp.y, mr, 0, Math.PI * 2);
        ctx.fillStyle = state.settings.skyTint && skyHexForZone(state.homeZone.id) ? skyHexForZone(state.homeZone.id) : P.accent;
        ctx.fill(); ctx.lineWidth = Math.max(1, r * 0.05); ctx.strokeStyle = "rgba(0,0,0,0.5)"; ctx.stroke();
      }
    }
  }
  function homeLon() { var c = focusCoords(); return c ? c.lon : 0; }
  function spinMiniToHome() {
    // Three whole turns that land on the home meridian.
    var from = miniSpin, to = homeLon();
    while (to < from) to += 360; to += 720;
    animate(miniSpin, to, 1250, "outQuart", function (v) { miniSpin = v; });
  }

  function animate(from, to, dur, easing, cb, done) {
    var t0 = performance.now();
    function step(t) {
      var k = clamp((t - t0) / dur, 0, 1);
      cb(from + (to - from) * ease(k, easing));
      if (k < 1) requestAnimationFrame(step); else if (done) done();
    }
    requestAnimationFrame(step);
  }

  // ============================================================ globe mode
  var globeSize = 300;
  function sizeGlobe() {
    var w = dom.scroll.clientWidth - 4;
    globeSize = clamp(w, 200, 320);
    fitCanvas(dom.globeCanvas, globeSize, globeSize);
  }
  function setGlobeMode(on, slow) {
    if (!state.settings.globeEnabled) return;
    if (on === state.globeMode) return;
    state.globeMode = on;
    var dur = (on ? 800 : 500) * (slow ? 3 : 1);
    var easing = on ? "outQuart" : "inOutCubic";
    var from = state.zoom, to = on ? 1 : 0;
    if (on) {
      dom.globeStage.classList.add("open"); sizeGlobe();
      // Focus the selected city, or fall back to "here".
      state.selectedKey = state.focusKey ? state.focusKey.split("|").pop() : state.homeZone.id;
    }
    if (state.zoomAnim) cancelAnimationFrame(state.zoomAnim);
    var t0 = performance.now();
    // Lock the card's height for the transition so the list falling away and the
    // globe growing in never resize the panel mid-animation.
    dom.panel.style.height = dom.panel.offsetHeight + "px";
    dom.scroll.style.overflow = "hidden";
    function step(t) {
      var k = clamp((t - t0) / dur, 0, 1);
      state.zoom = from + (to - from) * ease(k, easing);
      applyZoom();
      if (k < 1) state.zoomAnim = requestAnimationFrame(step);
      else {
        state.zoomAnim = null; state.zoom = to; applyZoom();
        dom.scroll.style.overflow = "";
        dom.panel.style.height = "";
        if (!on) dom.globeStage.classList.remove("open");
      }
    }
    state.zoomAnim = requestAnimationFrame(step);
    if (on) { state.spin = homeLon(); state.viewLat = clamp((focusCoords() || { lat: 20 }).lat, -60, 60); }
  }
  function applyZoom() {
    var z = state.zoom;
    var inList = z < 0.999;
    // The list leaves the flow only once the globe has fully taken over.
    dom.rows.style.display = inList ? "" : "none";
    dom.earth.style.display = inList ? "" : "none";
    $("#adder").style.display = inList ? "" : "none";
    if (dom.footer) dom.footer.style.display = inList ? "" : "none";
    dom.here.parentNode.style.opacity = 1 - z;
    $("#hero .title .hero-globe canvas").style.opacity = 1 - z;
    dom.heroCross.style.opacity = clamp((z - 0.2) / 0.35, 0, 1);
    var h = dom.scroll.clientHeight;
    for (var i = 0; i < rowEls.length; i++) {
      var r = rowEls[i];
      var fall = (h + r.offsetHeight) * z * z;
      var tilt = (i % 2 === 0 ? -14 : 14) * z;
      var sc = 1 - 0.18 * z;
      var kx = (i % 2 === 0 ? -95 : 95) * z;
      r.style.transform = "translate(" + kx + "px," + fall + "px) rotate(" + tilt + "deg) scale(" + sc + ")";
    }
    // The globe grows out of the header circle.
    var gscale = 0.15 + 0.85 * z;
    dom.globeCanvas.style.transform = "scale(" + gscale + ")";
    dom.globeCanvas.style.opacity = clamp((z - 0.15) / 0.4, 0, 1);
    dom.globeFooter.style.opacity = clamp((z - 0.5) / 0.4, 0, 1);
    dom.globeJump.style.opacity = clamp((z - 0.5) / 0.4, 0, 1);
    if (z > 0) drawBigGlobe();
  }

  function globeCities() {
    // Built-ins plus any tracked/session city we have coordinates for.
    var out = Data.CITIES.map(function (c) { return { name: c[0], zone: c[1], lat: c[2], lon: c[3], rank: c[4] }; });
    var seen = {}; out.forEach(function (c) { seen[c.zone] = 1; });
    for (var i = 0; i < state.zones.length; i++) {
      var z = state.zones[i], c = Data.ZONE_COORDS[z.id];
      if (c && !seen[z.id]) { out.push({ name: z.label, zone: z.id, lat: c.lat, lon: c.lon, rank: 1 }); seen[z.id] = 1; }
    }
    return out;
  }
  function drawBigGlobe() {
    var ctx = fitCanvas(dom.globeCanvas, globeSize, globeSize);
    ctx.clearRect(0, 0, globeSize, globeSize);
    var r = globeSize / 2 - 2, cx = globeSize / 2, cy = globeSize / 2;
    var moving = state.dragging || Math.abs(state.velocity) > 0.05;
    var sub = Globe.subsolarPoint(effectiveMs());
    ctx.save(); ctx.translate(cx, cy);
    drawGlobe(ctx, 0, 0, r, state.spin, state.viewLat, { color: P.fg, bold: true, minRing: 0 });
    // Night shading: a soft radial darkening away from the subsolar point.
    var sp = Globe.project(sub.lat, sub.lon, state.spin, state.viewLat, r);
    ctx.save(); ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.clip();
    var gx = sp.visible ? sp.x : -sp.x, gy = sp.visible ? sp.y : -sp.y;
    var grad = ctx.createRadialGradient(gx, gy, r * 0.1, gx, gy, r * 2.1);
    grad.addColorStop(0, "rgba(2,12,23,0)"); grad.addColorStop(0.55, "rgba(2,12,23,0)");
    grad.addColorStop(1, "rgba(2,12,23,0.62)");
    ctx.fillStyle = grad; ctx.fillRect(-r, -r, 2 * r, 2 * r);
    ctx.restore();
    // Terminator line.
    if (!moving || !state.settings.smoothMotion) {
      ctx.beginPath();
      var term = Globe.terminator(sub, 180).map(function (p) { return [p[0], p[1]]; });
      strokeSegs(ctx, [term], state.spin, state.viewLat, r);
      ctx.lineWidth = 1; ctx.strokeStyle = Theme.rgba(P.gold, 0.55); ctx.stroke();
    }
    // Cities: declutter, then dots (gold by day, dark by night), then labels.
    var cities = globeCities();
    var plotted = [];
    for (var i = 0; i < cities.length; i++) {
      var c = cities[i], pr = Globe.project(c.lat, c.lon, state.spin, state.viewLat, r);
      if (!pr.visible) continue;
      var day = Globe.isDaylight(c.lat, c.lon, sub);
      var tracked = state.zones.some(function (z) { return z.label === c.name; });
      plotted.push({ i: i, x: pr.x, y: pr.y, cosc: pr.cosc, day: day, tracked: tracked, rank: c.rank, name: c.name, zone: c.zone, lat: c.lat, lon: c.lon });
    }
    var kept = Globe.declutter(plotted.map(function (p) { return { x: p.x, y: p.y, keep: p.tracked || p.zone === state.selectedKey, _p: p }; }), 16)
      .map(function (k) { return k._p; });
    state._plotted = kept;
    for (var k = 0; k < kept.length; k++) {
      var p = kept[k], sel = p.zone === state.selectedKey;
      ctx.beginPath(); ctx.arc(p.x, p.y, sel ? 4 : 2.4, 0, Math.PI * 2);
      ctx.fillStyle = p.day ? P.gold : Theme.mix(P.bgDark, P.fg, 0.25);
      ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = p.day ? "rgba(0,0,0,0.6)" : Theme.rgba(P.fg, 0.8); ctx.stroke();
      if (sel) { ctx.beginPath(); ctx.arc(p.x, p.y, 7, 0, Math.PI * 2); ctx.strokeStyle = Theme.rgba(P.accent, 0.8); ctx.lineWidth = 1.4; ctx.stroke(); }
    }
    // Labels (skip while moving under smoothMotion).
    if (!moving || !state.settings.smoothMotion) {
      var cands = kept.map(function (p, idx) { return { x: p.x, y: p.y, name: p.name, rank: p.tracked ? 0 : p.rank, cosc: p.cosc, index: idx }; });
      var placed = Globe.layoutLabels(cands, 6.2, 11, 14, r, 7);
      ctx.font = "10px " + getComputedStyle(document.body).fontFamily;
      ctx.textBaseline = "middle";
      for (var L = 0; L < placed.length; L++) {
        var pl = placed[L], cp = kept[pl.index];
        var w = cp.name.length * 6.2, lx = cp.x + 7; if (lx + w > r) lx = cp.x - 7 - w;
        ctx.fillStyle = "rgba(2,12,23,0.55)"; ctx.fillText(cp.name, lx + 0.6, cp.y + 0.6);
        ctx.fillStyle = Theme.mix(P.bgDark, P.fg, 0.9); ctx.fillText(cp.name, lx, cp.y);
      }
    }
    ctx.restore();
    renderGlobeFooter();
  }
  function renderGlobeFooter() {
    var sel = (state._plotted || []).filter(function (p) { return p.zone === state.selectedKey; })[0];
    if (!sel) {
      // Fall back to a tracked/known selection by zone.
      var c = Data.ZONE_COORDS[state.selectedKey];
      if (c) { var zrow = state.zones.filter(function (z) { return z.id === state.selectedKey; })[0]; sel = { name: zrow ? zrow.label : state.selectedKey.split("/").pop(), zone: state.selectedKey, lat: c.lat, lon: c.lon }; }
    }
    if (!sel) { dom.globeFooter.innerHTML = ""; return; }
    var off = zoneOffsetMinutes(sel.zone, effectiveMs());
    var parts = Model.zoneParts(effectiveMs(), off);
    var time = Model.formatTime(parts, state.hour24) + (state.hour24 ? "" : " " + Model.meridiem(parts));
    var sub = Globe.subsolarPoint(effectiveMs());
    var day = Globe.isDaylight(sel.lat, sel.lon, sub);
    var offTxt = state.offsetMode === "utc" ? Model.utcOffsetLabel(off) : Model.relativeOffsetLabel(off, homeOffset());
    dom.globeFooter.innerHTML =
      '<div class="gf-city"><span class="dot" style="background:' + (day ? P.gold : Theme.mix(P.bgDark, P.fg, 0.3)) + '"></span>' +
      '<span>' + sel.name + '</span><span style="color:var(--fg-light);font-size:13px">' + time + '</span></div>' +
      '<div class="gf-zone">' + sel.zone + (offTxt ? "  " + offTxt : "") + '</div>';
    $(".gf-zone", dom.globeFooter).onclick = function () { state.offsetMode = state.offsetMode === "home" ? "utc" : "home"; updateAll(); };
  }
  function pickAt(x, y) {
    var r = globeSize / 2 - 2, cx = globeSize / 2, cy = globeSize / 2;
    var best = null, bd = 1e9;
    (state._plotted || []).forEach(function (p) {
      var d = Math.hypot(p.x + cx - x, p.y + cy - y);
      if (d < bd) { bd = d; best = p; }
    });
    return best && bd < 14 ? best : null;
  }
  function flyTo(lat, lon) {
    var from = state.spin, to = lon;
    var d = ((to - from) % 360 + 540) % 360 - 180; to = from + d;
    animate(from, to, 600, "outCubic", function (v) { state.spin = v; drawBigGlobe(); });
    var vf = state.viewLat, vt = clamp(lat, -70, 70);
    animate(vf, vt, 600, "outCubic", function (v) { state.viewLat = v; });
  }

  function wireGlobeCanvas() {
    var c = dom.globeCanvas;
    c.addEventListener("pointerdown", function (e) {
      var rect = c.getBoundingClientRect();
      state.dragging = true; c.classList.add("dragging"); c.setPointerCapture(e.pointerId);
      state.lastPX = e.clientX; state.lastPY = e.clientY; state.lastT = performance.now(); state.velocity = 0;
      var moved = 0;
      function move(ev) {
        var dx = ev.clientX - state.lastPX, dy = ev.clientY - state.lastPY;
        moved += Math.abs(dx) + Math.abs(dy);
        state.spin -= dx * 0.4; state.viewLat = clamp(state.viewLat + dy * 0.3, -85, 85);
        var now = performance.now(), dt = now - state.lastT || 16;
        state.velocity = -dx * 0.4 / dt * 16;
        state.lastPX = ev.clientX; state.lastPY = ev.clientY; state.lastT = now;
        drawBigGlobe();
      }
      function up(ev) {
        c.removeEventListener("pointermove", move); c.removeEventListener("pointerup", up);
        state.dragging = false; c.classList.remove("dragging");
        if (moved < 4) {
          var rect2 = c.getBoundingClientRect();
          var hit = pickAt(ev.clientX - rect2.left, ev.clientY - rect2.top);
          if (hit) { state.selectedKey = hit.zone; state.focusKey = hit.name + "|" + hit.zone; flyTo(hit.lat, hit.lon); }
          else state.selectedKey = "";
          drawBigGlobe();
        } else coast();
      }
      c.addEventListener("pointermove", move); c.addEventListener("pointerup", up);
    });
  }
  function coast() {
    if (Math.abs(state.velocity) < 0.05) { state.velocity = 0; return; }
    state.spin += state.velocity; state.velocity *= 0.94;
    drawBigGlobe();
    requestAnimationFrame(coast);
  }

  // ---- globe jump box ----
  function startJump() {
    state.jumping = true; state.jumpQuery = ""; state.jumpIndex = 0;
    dom.globeJumpInput.value = ""; paintJumpResults(); dom.globeJumpInput.focus();
    dom.globeJumpResults.classList.add("open");
  }
  function stopJump() { state.jumping = false; dom.globeJumpResults.classList.remove("open"); }
  function jumpMatches() {
    var opts = Model.zoneOptions(state.catalog.join("\n"), []).filter(function (o) { return Data.ZONE_COORDS[o.value]; });
    return Model.searchZones(opts, state.jumpQuery, 5);
  }
  function paintJumpResults() {
    var ms = jumpMatches(); state._jumpMatches = ms; state.jumpIndex = 0;
    dom.globeJumpResults.innerHTML = "";
    ms.forEach(function (m, idx) {
      var row = el("div", "result" + (idx === 0 ? " sel" : ""));
      row.innerHTML = '<span class="rl">' + m.label + '</span><span class="ru">' + Model.utcOffsetLabel(zoneOffsetMinutes(m.value, state.nowMs)) + '</span>';
      row.onmouseenter = function () { state.jumpIndex = idx; paintJumpSel(); };
      row.onclick = function () { doJump(m); };
      dom.globeJumpResults.appendChild(row);
    });
  }
  function paintJumpSel() { var k = dom.globeJumpResults.children; for (var i = 0; i < k.length; i++) k[i].classList.toggle("sel", i === state.jumpIndex); }
  function doJump(m) {
    var c = Data.ZONE_COORDS[m.value];
    state.selectedKey = m.value; state.focusKey = m.label + "|" + m.value;
    if (c) flyTo(c.lat, c.lon);
    stopJump(); drawBigGlobe();
  }

  // ==================================================================== keys
  function wireKeys() {
    document.addEventListener("keydown", function (e) {
      var typing = document.activeElement === dom.searchInput || document.activeElement === dom.globeJumpInput;
      if (e.key === "Escape") {
        if (state.adding) { stopAdding(); return; }
        if (state.jumping) { stopJump(); return; }
        if (state.globeMode) { setGlobeMode(false); return; }
        return;
      }
      if (typing) {
        if (document.activeElement === dom.searchInput) {
          if (e.key === "ArrowDown") { e.preventDefault(); moveAddSelection(1); }
          else if (e.key === "ArrowUp") { e.preventDefault(); moveAddSelection(-1); }
          else if (e.key === "Enter") { e.preventDefault(); commitSelected(); }
        } else if (document.activeElement === dom.globeJumpInput) {
          var n = (state._jumpMatches || []).length;
          if (e.key === "ArrowDown") { e.preventDefault(); state.jumpIndex = (state.jumpIndex + 1) % n; paintJumpSel(); }
          else if (e.key === "ArrowUp") { e.preventDefault(); state.jumpIndex = (state.jumpIndex - 1 + n) % n; paintJumpSel(); }
          else if (e.key === "Enter") { e.preventDefault(); var m = state._jumpMatches[state.jumpIndex]; if (m) doJump(m); }
        }
        return;
      }
      if (e.key === " ") { e.preventDefault(); setGlobeMode(!state.globeMode, e.shiftKey); }
      else if (e.key === "+" || e.key === "a" || e.key === "A") { if (!state.globeMode) startAdding(); }
      else if ((e.key === "j" || e.key === "J") && state.globeMode) startJump();
      else if (e.key === "r" || e.key === "R") refresh();
    });
  }

  // ==================================================================== init
  function persistZones() { saveZones(); }
  function refresh() { state.nowMs = Date.now(); state.localOffset = -(new Date().getTimezoneOffset()); updateAll(); }
  function focusOn(index) {
    if (index < 0) { state.focusKey = ""; }
    else { var z = state.zones[index]; if (z) state.focusKey = z.label + "|" + z.id; }
    renderHero();
    if (state.globeMode) { var c = focusCoords(); if (c) flyTo(c.lat, c.lon); }
  }
  function openPanel() {
    // The panel is always on screen now, so this is just the first paint.
    measureArc(); refreshZoneOptions(); renderRows(); renderHero(); renderBar();
    spinMiniToHome();
  }

  function updateAll() { renderBar(); renderHero(); updateRows(); if (state.globeMode) drawBigGlobe(); }

  function seedIfFresh() {
    var stored = loadZones();
    if (stored.trim() !== "") {
      state.zones = Model.parseZones(stored);
      return;
    }
    // First run: a fixed starter list, in this order.
    state.firstRun = true;
    state.zones = Model.parseZones(
      "Tokyo|Asia/Tokyo,Shanghai|Asia/Shanghai,Paris|Europe/Paris," +
      "New York|America/New_York,San Francisco|America/Los_Angeles");
    if (!state.zones.length) state.zones = Model.parseZones(Model.DEFAULT_ZONES);
    persistZones();
  }

  function init() {
    buildDOM();
    state.catalog = zoneCatalog();
    state.moonPhase = Globe.moonPhase(state.nowMs);
    seedIfFresh();
    refreshZoneOptions();
    measureArc();
    wireKeys();
    wireGlobeCanvas();

    // The hero globe is the only way in/out of globe mode now.
    dom.heroGlobe.addEventListener("click", function (e) { setGlobeMode(!state.globeMode, e.shiftKey); });
    dom.addBtn.addEventListener("click", startAdding);
    dom.hereEdit.addEventListener("click", function (e) { e.stopPropagation(); startPickHome(); });
    dom.searchInput.addEventListener("input", function () { state.addQuery = dom.searchInput.value; refreshResults(); });
    dom.globeJumpInput.addEventListener("input", function () { state.jumpQuery = dom.globeJumpInput.value; paintJumpResults(); });
    dom.scroll.addEventListener("wheel", function () { }, { passive: true });

    // The hero mini-globe, ticking.
    function paintMinis() { drawMini(dom.heroCanvas, 34, { color: P.fg, bold: true, minRing: 40 }); }
    // Idle drift so the hero globe always looks alive.
    setInterval(function () { if (!state.dragging) { miniSpin += 0.15; } }, 50);
    setInterval(paintMinis, 60);
    paintMinis();

    // The clock: one tick a second drives everything time-dependent.
    setInterval(function () {
      state.nowMs = Date.now();
      state.localOffset = -(new Date().getTimezoneOffset());
      state.moonPhase = Globe.moonPhase(effectiveMs());
      updateAll();
    }, 1000);

    window.addEventListener("resize", function () { if (state.globeMode) sizeGlobe(), drawBigGlobe(); renderHero(); });

    // Open on load so there is something to look at.
    openPanel();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
