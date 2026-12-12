# FieldLog

> **Everything in this repository is AI-generated.** The application code, the build steps, the data model and this README were written by an AI assistant (Claude, made by Anthropic) in conversation with the repository owner, who directed the work and tried it on a phone. The code has had no independent security or quality review. Read it before you rely on it, and keep your own backups.

- Live app: https://gonber.github.io/fieldlog/
- Repository: https://github.com/gonber/fieldlog

## What it is

A single-user, offline-first field notebook for a small regenerative agroforestry plot. It runs entirely in the browser as an installable web app (PWA): no server, no account and no build step to run it. Records live on the device. It captures what you see (notes, photos, videos), where you saw it (GPS), and, automatically, the conditions around it (moon, sun, weather, terrain, soil, chill hours), so patterns can be found later.

## Screens

| Screen | What it does |
| --- | --- |
| New Note | Text note with optional site, photos or videos and a follow-up action. Saving needs a GPS fix within 5 m. Suggests sentences from earlier notes after 3 characters, to keep wording consistent. Recent notes are listed underneath and can be edited or deleted. |
| Plants | Nearest plants first. Create a plant from a bundled species list (or add a new species), with GPS, optional site and photos. A plant profile holds its observation history; any observation photo can become the display photo. |
| Sites | Nearest sites first. Create a site on its own (name, GPS, photos). A site profile shows its observations, notes, pending tasks and plants. Deleting a site keeps its notes, tasks and plants and detaches them. |
| Scheduler | Follow-up actions with an estimated duration. A workday is 5 hours, Monday to Friday. "Finish by" tasks are scheduled backwards from the due date, "Start on" tasks stay fixed, and Auto-balance spreads the load so every task finishes on time where possible. Tasks can be edited, postponed, completed or archived. |
| Analysis | A chat with Claude that can see all records and, on request, photos. Needs your own Anthropic API key. |
| Data | Monthly backups (ZIP) and restore. |

Notes and plants do not have to belong to a site.

## Architecture

- **Static site.** `index.html` (CSS and JavaScript inlined, minified), `sw.js`, a web manifest, icons and a few vendored libraries, served by GitHub Pages.
- **Storage.** IndexedDB through idb-keyval. Each collection is one key (`fl_sites`, `fl_notes`, `fl_actions`, `fl_plants`, `fl_logs`, `fl_sp` for species added by hand). Photos and videos are blobs under `b_<id>`, with a 640 px thumbnail under `t_<id>` that lists load lazily. Images are shrunk to 1600 px JPEG before saving. `fl_geo` caches terrain, soil and chill lookups per roughly 100 m cell, `fl_global` holds the global environment and `fl_key` the API key.
- **Offline.** A service worker precaches the app, asks the network first (3 s timeout) and falls back to the cache. The page shows "new version ready" and has a "Check for updates" button.
- **Position.** The Geolocation API is watched at high accuracy; saving is enabled at 5 m or better.
- **Data model.** Sites, notes, actions, plants and logs (observations of a plant or a site). Records link by id. Species come from a bundled list (`species.js`).
- **Environment data**, added automatically after saving, retried later if offline, and backfilled for older records:
  - Computed on the device (SunCalc, astronomy-engine): moon phase, illumination, declination, ascending or descending, constellation and distance; day length and sun elevation.
  - Open-Meteo (no key; weather is model data on a 10-25 km grid): conditions at the time, rain over the previous 24 h, 7, 30 and 60 days, frost days, evapotranspiration, growing degree days, soil temperature and moisture, chill hours (0-7.2 C, 1 Nov to 31 Mar), plus elevation, slope and aspect from a 90 m terrain model.
  - ISRIC SoilGrids (250 m): soil class, pH, texture, organic carbon, bulk density, CEC, coarse fragments.
  - **Global values.** Terrain and soil do not change over time or across a hectare, so they are stored once (`global_environment`). A record stores a terrain or soil value only when it differs from the global one.
  - Positions are rounded before being sent (about 1 km for weather, about 100 m for terrain and soil).
- **Backups.** Export one month at a time (notes, observations and their media) or everything without media. ZIP contents: `data.json` with readable field names and units, `media/`, `media-index.json` and a `README.txt` that explains the fields. A very large month is split into parts of about 200 MB. Restore merges by id and never overwrites.
- **Analysis.** The browser calls the Anthropic Messages API directly with your key. The first message carries all records as JSON (cached between turns, oldest records dropped if it gets too large). Claude can call a `view_photos` tool to look at up to 8 photo thumbnails at a time. Videos cannot be viewed. The chat lives in memory only.

## Repository layout

- Root: the served app (minified build) and its minified vendor files.
- `src/`: the readable, un-minified version of the same app. It also runs on its own (`index.html`, `styles.css`, `app.js`, `sw.js`, un-minified libraries in `vendor/`).

There is no build script. To rebuild the root from `src/`, inline `styles.css` and `app.js` into `index.html`, point the script tags at the minified vendor files and minify the result (for example with html-minifier-terser).

Libraries: idb-keyval, JSZip, SunCalc, astronomy-engine, marked and DOMPurify, each under its own open-source license.

## Usage

1. Open the live app in Safari on iPhone, allow location, then Share, then Add to Home Screen. Use only the Home Screen icon afterwards: Safari tabs and the Home Screen app keep separate data.
2. Log notes in the field. Create sites and plants when you first meet them, then add observations over time.
3. Plan follow-up work in the Scheduler.
4. Export a backup regularly from Data. Data lives only in the browser storage of that device.
5. Optional: add your Anthropic API key in Analysis and ask questions about your records.
6. To update, upload the new files to the repository and use "Check for updates"; on iOS you may need to close and reopen the app.

## Use cases

- A daily field log with a position, photos and consistent wording.
- Tracking each plant over time: planting, growth, damage, recovery, with a photo history.
- Monitoring areas of the plot as sites with their own observations.
- Planning work around a realistic working day.
- Finding patterns: how rain, dry spells, frost, chill hours and warmth relate to what you saw, season by season.
- Asking an AI to review a month or a season and point out what you may have missed.

## Privacy and limits

- Records stay on your device. Weather, terrain and soil lookups send rounded coordinates and dates to Open-Meteo and ISRIC. Analysis sends your records and any photos Claude asks to see to Anthropic, and the API key is stored unencrypted in the browser.
- Weather and soil values come from models, not sensors on your land, and terrain comes from a 90 m model, so they describe the surroundings rather than a single terrace.
- SoilGrids may not accept requests from a web page; if the soil block stays empty, that is why.
- Single user, single device. Use backups to move or protect data.
- AI-generated and untested beyond basic checks. No warranty.
