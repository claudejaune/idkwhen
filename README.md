# idkwhen World Clock

A browser-based port of Omarchy's [Elsewhen world clock](https://github.com/omacom/elsewhen/).

I use it mostly to schedule my social media posts based on my global audience's time zones. Others use it for coordinating with their friends and family living in different timezones.

Here's a video for the [Chrome extension](https://github.com/claudejaune/idkwhen-ext) (same feature set): 

https://github.com/user-attachments/assets/444812c4-d92a-4eae-bac2-98000926147f

Also a screenshot, just in case:

<img width="2424" height="2184" alt="image" src="https://github.com/user-attachments/assets/d4b02d54-c354-409d-94a6-31607ecc589c" />

> This is purely a world clock and omits the temperature, weather and currency features of the original.

## Run it

Go to [claudejaune.github.io/idkwhen/](https://claudejaune.github.io/idkwhen/). Use it as-is, or install it as a web app. Look for the "Install" or "Add to home screen" option in your browser.

To run the web app locally, run `git clone https://github.com/claudejaune/idkwhen/` and double click `index.html`

There's also a [Chrome extension](https://github.com/claudejaune/idkwhen-ext) (works with other Chromium-based browsers like Brave, Edge, etc)

## Features

First, here's a gif. Everyone loves gifs:

<img width="585" height="1092" alt="idkwhen-demo" src="https://github.com/user-attachments/assets/e76a4eca-328c-427a-87ad-9b9dd0b7e461" />

- **World clock**: See local times, dates and time differences at a glance.
- **Time travel**: Drag any daylight strip to preview a different time across all cities. Clocks automatically return to live time.
- **Home city**: Set your city and compare every other time zone against it.
- **Custom city list**: Search, add, remove and drag cities into your preferred order.
- **Daylight tracking**: See who's awake, check sunrise and sunset times, and discover tonight's moon phase.
- **Local greetings**: Hover over a city to see a greeting in its language.
- **Flexible formats**: Toggle between 12/24-hour clocks and home/UTC offsets.
- **Interactive globe**: Spin the Earth, select a city or jump straight to one by name.

## Keyboard shortcuts

| Key | Action |
|-----|--------|
| `Space` | toggle globe mode (hold `Shift` for the slow cinematic) |
| `+` / `a` | add a city |
| `j` | jump to a city (in globe mode) |

## Credits & license

**idkwhen** is a browser port of **Elsewhen**, a Quickshell/QML world-clock
overlay for the Omarchy shell, by **Jason Fried**.

- Upstream project: <https://github.com/omacom/elsewhen/>
- Upstream license: <https://github.com/omacom/elsewhen/blob/main/LICENSE>
- A copy of that license is in this repo too: [`LICENSE-elsewhen`](LICENSE-elsewhen).

This port is released under the MIT License ([`LICENSE`](LICENSE)), Copyright (c)
2026 claudejaune.

The original Elsewhen license (also in [`LICENSE-elsewhen`](LICENSE-elsewhen))
