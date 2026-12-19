# GBM Present

Free presentation app for Grace Bible Mission media teams, in the spirit of EasyWorship:
build the order of service before church, then put hymns, Bible readings, choir songs,
announcements, pictures and videos on the projector during the service.

Live at **https://present.gbmfamily.org** (GitHub Pages). It installs as an app from Chrome
or Edge and works without internet once the hymn book and Bibles are saved.

## What it does

- **Order of service**: hymns, Bible readings, songs, text, pictures and videos,
  announcements from the church calendar, countdowns, cues, logo and blank screens.
  Drag to reorder. Several services can be kept; share one as a file.
- **Live control**: click a slide or use the keyboard (→ / Space next, ← back, 1–9 jump,
  B black, L logo, C clear, / search). Presenter clickers work (Page Up / Page Down).
- **Search during service**: hymn number or words, song title or words, Bible references
  in English or Yorùbá (`Jn 3 16`, `1 Cor 13:4-7`, `Johanu 3:16`).
- **Hymns** come from [hymns.gbmfamily.org](https://hymns.gbmfamily.org) (`/api/all.json`),
  saved on the computer and refreshed once a day when online.
- **Bibles**: 13 free texts from eBible.org, installed one by one (see below).
- **Projector, stage and livestream windows**. The projector window is placed on the second
  screen with the Window Management API (Chrome/Edge). Stage shows the words, what is next,
  the time and a message from the operator. Livestream shows a lower third on green for OBS.
- **Look**: navy, black, a colour or a picture behind the words; font, colour, size; per-item
  background pictures; custom logo.
- **Backup and restore** of services, songs and settings.

## How it is built

Plain HTML, CSS and JavaScript modules, no build step and no dependencies.

| Path | What |
|---|---|
| `index.html`, `js/app.js` | Control screen |
| `output.html`, `js/output.js` | Projector, stage, livestream and preview windows (`?mode=main|stage|lower|preview`) |
| `js/render.js` | Draws a slide and fits the text |
| `js/items.js` | Item types and how each becomes slides; lyrics parser |
| `js/hymns.js`, `js/bible.js`, `js/calendar.js` | Hymn book, Bibles and reference reader, church calendar feed |
| `js/dialogs.js`, `js/settings.js` | Dialogs and settings |
| `js/db.js` | IndexedDB (everything is stored in the browser on that computer) |
| `js/bus.js` | BroadcastChannel between the control screen and output windows |
| `sw.js` | Service worker: keeps the app itself offline |
| `bibles/` | Bible packs (`index.json` + one JSON per Bible), built by `tools/build-bibles.py` |
| `fonts/` | Inter, Barlow Condensed, Literata (latin, latin-ext and vietnamese subsets, which carry ẹ ọ ṣ and tone marks) |

| `admin/` | Console: installs `.gbmp` update files into the repository (GitHub Git Data API, key in localStorage `gbmpadmin.`) |
| `tools/make-update.js` | Makes `.gbmp` update files |

Updates reach the site through the console, like the church site and hymns site: see
`docs/RELEASING.md` (developer) and `docs/UPDATES.md` (owner). First install: `docs/SETUP.md`.

## Bibles

| Pack | Text | Licence |
|---|---|---|
| kjv | King James Version (eBible `eng-kjv2006`) | Public domain |
| bsb | Berean Standard Bible | Public domain |
| web | World English Bible | Public domain |
| bbe | Bible in Basic English | Public domain |
| lsv | Literal Standard Version | CC BY-SA 4.0, © 2020 Covenant Press |
| fbv | Free Bible Version | CC BY-SA 4.0, © 2018 Dr. Jonathan Gallagher |
| ylt | Young's Literal Translation | Public domain |
| dby | Darby Translation | Public domain |
| wbs | Noah Webster Bible | Public domain |
| oycb | Biblica® Open Yoruba Contemporary Bible | CC BY-SA 4.0, © 2009, 2017 Biblica, Inc. |
| ohcb | Biblica® Open Hausa Contemporary Bible | CC BY-SA 4.0, © 2009, 2020 Biblica, Inc. |
| oicb | Biblica® Open Igbo Contemporary Bible | CC BY-SA 4.0, © 2020 Biblica, Inc. |
| lsg | Louis Segond 1910 (French) | Public domain |

The CC BY-SA texts are shown unchanged, with their credit line on screen. The public-domain
English texts have the translators' [supplied-word] brackets removed for the screen.
Not included: NKJV, NIV, ESV, AMP (copyright) and the traditional Bíbélì Mímọ́ (Bible Society
of Nigeria). To add a Bible the church has permission for, add it to `PACKS` in
`tools/build-bibles.py` and rebuild.

To rebuild: download `https://ebible.org/Scriptures/<id>_vpl.zip` for each id in `PACKS`,
unzip each into `<folder>/<id>/`, then `python3 tools/build-bibles.py <folder>`.
