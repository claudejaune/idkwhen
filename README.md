# idkwhen — Retro '82 web world clock

A self-contained browser world clock, ported from the **Elsewhen** Quickshell/QML
overlay (an Omarchy shell widget) and restyled in the **Retro '82** palette. No
build step, no bundler, no external dependencies, no web fonts, no network at
runtime: open `index.html` straight from disk and it works.

There are **no settings** — the defaults are the law. The only thing remembered
between visits is your list of cities (in `localStorage`).

```
idkwhen/
  index.html        the page; loads the scripts below in order
  styles.css        the whole look (Retro '82 palette, synthwave backdrop)
  manifest.json       PWA manifest (name, theme colour, icons, standalone)
  sw.js             service worker: precaches the shell for offline use
  icons/            [generated] PWA icons (192, 512, maskable)
  js/
    theme.js        palette + colour helpers (hand-written)
    data.js         [generated] coastlines, cities, zone coords, fallback zones
    model.js        [generated] zones, formatting, overlap, scrub, seeding
    globe.js        [generated] orthographic projection, sun, moon, declutter
    sun.js          [generated] sunrise/sunset, lit spans, event marks
    sky.js          [generated] sky-tint gradient (unused; kept for parity)
    deeptime.js     [generated] Earth's deep-time clock (unused; kept for parity)
    arc.js          [generated] text laid onto a shallow arc
    greet.js        [generated] time-of-day greetings by language
    app.js          the UI controller (hand-written)
  src/              the upstream QML `.js` modules + JSON that gen.js ports from
  tools/
    gen.js          regenerates js/ from src/
    gen_icons.js    regenerates icons/ (hand-rolled PNG encoder, no deps)
  tests/
    checks.js       logic checks (run with `node tests/checks.js`)
    dom_smoke.js    headless DOM smoke test (`node tests/dom_smoke.js`)
```

## Run it

Just open the file in a browser:

```
xdg-open index.html          # or double-click it
```

There is no server and no install. Everything (coastlines, city table, greetings)
is inlined in `js/data.js` and `js/greet.js`.

## Install as an app (PWA)

The app is a Progressive Web App, but browsers only let you *install* a PWA from a
secure origin — `https://` or `http://localhost` — not from `file://`. Opening the
file straight from disk still works perfectly; it just can't be installed. To get
the install prompt and full offline support, serve it over http(s), e.g.:

```
python3 -m http.server 8080        # then open http://localhost:8080
```

Then use the browser's **Install app** entry (the ⊕ / install icon in the address
bar, or the browser menu). `sw.js` precaches the whole shell, so once installed it
launches with no network. The service worker only registers on `http(s)`, so the
`file://` path is untouched. If you edit any shell file, bump `CACHE_VERSION` in
`sw.js` so the cache refreshes.

## What it does

- A slim top bar with the live local clock and date; the city list is a card that
  is **always on screen** (no popover to open).
- One row per city: name, local time (12/24), date, UTC offset, and a **daylight
  strip** showing the real day/night band for that city, with a marker that is a
  gold sun by day and tonight's **moon phase** by night.
- Hover a row to swap its date for a **greeting** in the city's language.
- Hover a row's strip to reveal **sunrise/sunset arrows** at each end of the day
  band; click one to read the exact time. **Shift-click the marker** to name
  tonight's **moon phase**.
- **Drag a row** to reorder; **drag a daylight strip** to scrub every clock to
  that time (it springs back after two seconds).
- Click the time to flip 12/24; click the offset to flip home/UTC.
- **Add a city** with fuzzy search (arrow keys + Enter), remove with the ×.
- The hero line "It's HH:MM here in City" is laid onto a shallow arc and shrinks
  to fit so long city names are never clipped. Click the ✎ beside it to **set
  your city** — pick any city (same search as adding one) and the whole app
  re-anchors to it: the hero time, every row's relative offset, and the globe's
  default focus all key off it. Defaults to your system zone; remembered.
- Click the hero globe (or press **Space**) for **globe mode**: the list falls
  away and a spinnable orthographic Earth grows in — drag to spin, click a city
  to select it, **j** to jump to a city by name.

Temperature, weather and currency from the original are intentionally omitted;
rows are still shaded light/dark by local time.

## Keys

| Key | Action |
|-----|--------|
| `Space` | toggle globe mode (hold `Shift` for the slow cinematic) |
| `+` / `a` | add a city |
| `j` | jump to a city (in globe mode) |
| `r` | refresh |
| `Esc` | back a layer (search → globe mode) |
| `↑ ↓ ↵` | pick a search result |

## Regenerating the logic modules

`js/model.js`, `globe.js`, `sun.js`, `sky.js`, `deeptime.js`, `arc.js`,
`greet.js` and `data.js` are **generated** from the upstream QML `.pragma
library` sources kept in `src/` by `tools/gen.js` (it strips the QML-only lines,
wraps each module in an IIFE on the `window.EW` namespace, and inlines the JSON
data). They are committed so the app runs with no toolchain. To regenerate:

```
node tools/gen.js
```

## Tests

```
node tests/checks.js      # 457 assertions on the ported maths + call shapes
node tests/dom_smoke.js   # runs init/tick/add/globe against a DOM stub
```

## Credits & license

**idkwhen** is a browser port of **Elsewhen**, a Quickshell/QML world-clock
overlay for the Omarchy shell, by **Jason Fried** ([@omacom](https://github.com/omacom)).
It is based on <https://github.com/omacom/elsewhen/> and uses code from it: the
logic modules under `src/` (and the `js/` files generated from them) are derived
from that project and stay under its MIT license.

- Upstream project: <https://github.com/omacom/elsewhen/>
- Upstream license: <https://github.com/omacom/elsewhen/blob/main/LICENSE>
- A copy of that license is kept in this repo as [`LICENSE-elsewhen`](LICENSE-elsewhen).

This port is released under the MIT License ([`LICENSE`](LICENSE)), Copyright (c)
2026 claudejaune.

The original Elsewhen license (also in [`LICENSE-elsewhen`](LICENSE-elsewhen)):

```
MIT License

Copyright (c) 2026 Jason Fried

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
