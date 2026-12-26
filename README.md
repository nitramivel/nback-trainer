# N-Back Trainer

An n-back working memory trainer for phones and desktop. It installs as an app, works offline, and keeps all data on
your device.

Practice improves n-back performance. Evidence for wider benefits is mixed, and the app makes no medical or IQ claims.

## Setup

Needs Node 22.12 or newer.

```bash
npm install
npm run dev        # development server (no service worker)
npm run build      # type-check, build to dist/, and enforce the 200 KB JavaScript budget
npm run preview    # serve the production build, including offline support
```

Checks:

```bash
npm test           # unit tests, including one full simulated round saved to IndexedDB
npm run lint
npx playwright install chromium   # once, if you don't have a browser for the tests
npm run build && npm run test:e2e # layout, accessibility, offline and real-time round tests
```

### Hosting on Cloudflare

Cloudflare builds the app from GitHub and serves it, so no machine of yours is involved. In the
[Cloudflare dashboard](https://dash.cloudflare.com):

1. Workers & Pages → Create → import a Git repository, and choose this one.
2. Keep the name `nback-trainer` (it must match `wrangler.jsonc`) and the production branch `main`.
3. Build command: `npm run build`. Deploy command: `npx wrangler deploy`.
4. Deploy, then open the `workers.dev` address it gives you. A custom domain can be added in the Worker's settings.

After that, every push to `main` goes live. Installed apps show "A new version is ready" next time they are opened.

Only the app's files are on Cloudflare. Training data stays in each browser, tied to the web address, so to keep progress
made at another address (such as `localhost`), export a JSON backup there and import it at the new one.

`npm run preview:cloudflare` serves the last build on Cloudflare's runtime locally, and `npm run deploy` deploys by hand.
Any other static host works too: upload `dist/` and serve it over **HTTPS**, which browsers require for offline use,
installation and the screen wake lock.

### Installing on a phone

- Android: Chrome menu → Install app
- iPhone and iPad: Share → Add to Home Screen

## How it works

| Folder | What's in it |
| --- | --- |
| `src/engine` | Pure rules: sequences, matching, scoring, levels, round state. No browser APIs; lint enforces this. |
| `src/app/roundRunner.ts` | Drives the engine from an injected clock, frame loop and audio player. |
| `src/platform` | Web Audio, wake lock, vibration, interruption detection, file saving. |
| `src/storage` | IndexedDB, settings, backup and CSV formats, statistics. |
| `src/screens`, `src/ui` | React screens and shared components. |

**Timing.** Trial *i* starts at `start + i × interval` on `performance.now()`, so late frames never add up. Letters are
queued on the Web Audio clock up to 500 ms early and shifted by the output latency the browser reports.

### Rules the spec left open

- **Overlap.** Any mode with exactly two modalities has 2 shared matches. With three or four, each still has exactly 6
  matches, but overlaps are left to chance.
- **First n trials.** A press there is a false alarm; no press is a correct rejection. Every trial is counted.
- **Lures.** When on, 4 trials per modality become near-misses where possible. When off, near-misses occur only by chance.
- **Pausing.** Pausing yourself allows a resume, which replays the current trial after a countdown. Interruptions only
  allow a restart. Neither a quit nor an interrupted round is saved.
- **Levels** are kept separately for each mode and each custom mix, all starting at 2.
- **Round count** is a daily goal. It fills the Home counter and calendar but never stops you playing.
- **Reaction time** is the median over hits.

### Audio clips

`public/audio` holds eight 16 kHz WAV clips made with SVOX Pico, an Apache-2.0 speech synthesizer, by
`scripts/make-audio.py`. To use recorded voices, replace the files and keep the names.

## Known gaps

- Automated browser tests run in Chromium only. Firefox is untested, and Safari was only smoke-tested through WebKitGTK
  on Linux, which shares its engine but not iOS behavior.
- The tutorial covers position and audio, not color and shape.
- Screen-reader users can use every menu and play Audio mode, but position, color and shape are visual only.
- English only. No sync between devices; use the JSON backup to move data.
- `npm audit` reports moderate issues in `glob`/`minimatch`, pulled in by the service worker build tool. They are not in
  the shipped app.

## To check on a real phone

1. **Sound on iPhone:** the first round after opening the app plays letters; with the silent switch on; after a phone
   call or a lock, then Restart round.
2. **Letter clarity:** C, T and K are easy to tell apart on the phone's own speaker.
3. **Bluetooth headphones:** letters and squares still feel simultaneous.
4. **Interruptions:** an incoming call, the lock button and switching apps each show "Round interrupted".
5. **Gestures during a round:** no zoom on double tap, no pull to refresh, no long-press menu, two thumbs together both
   register, and an edge swipe pauses.
6. **Notch and home bar:** buttons clear both, in portrait and landscape, in the browser and installed.
7. **Install and airplane mode:** open the installed app offline and play a round with sound.
8. **Screen stays on** for a whole round with a 30-second auto-lock. Low Power Mode may refuse this.
9. **Export and import** from the installed app on iOS and Android.
10. **Vibration** on Android (iPhones have no web vibration, so the setting is hidden there).
