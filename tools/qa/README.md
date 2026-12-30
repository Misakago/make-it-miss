# Browser regression test

[The lab test](browser.mjs) launches an isolated headless Chrome profile with Playwright, an English US locale and `?lang=en&tour=0`. It runs the actual WebGL renderer, physics worker and Material controls. The only mocked response is a Chat Completions message carrying the [archived controller](../../experiments/learning.json).

[The onboarding test](welcome.mjs) starts from a new profile, exercises the interactive throw in desktop and touch layouts, checks skip and replay, and continues into the hardest two-ball challenge. All seven scripts support the same `PAGE_URL` setting.

[The fixed wait test](fixed-wait.mjs) checks the two controllers sent to the real worker, the timing comparison in five languages, mobile and desktop controls, shared links, and the path back to the one-miss lesson. It checks a trial where the fixed wait succeeds and the learned rule misses, as well as a trial without a red throw.

[The throw lesson test](learn.mjs) disconnects the browser after the initial page load. It checks English desktop and Chinese touch layouts, both synchronized views, fitted values, six paired checks and both catches. It inspects the shared controller to make sure only the mission steps changed and replays it in a new document.

[The results test](results.mjs) opens all four sections in all five languages at widths of 320, 390 and 1440 pixels. It compares the tables and bars with [the local archive summary](../summary.ts), checks stress and post hoc labels, and tests scrolling, text clipping and dismissal. Use a build from the same revision as the archives.

[The trial table test](records.mjs) independently checks 360 links and result labels against the raw log at the same 15 language and size combinations. It filters down to the fitted rule's misses and checks the outcome, events and timing of a fresh run.

[The film test](film.mjs) follows release links, checks a two-view recovery in English and Simplified Chinese, and checks what happens when both programs fail. It loads the filmed mission, compares both catch times and follows the button to the one-miss lesson. Use `--screenshots` for a local visual check.

## Run locally

Use Node.js 22 and an installed Google Chrome with WebGL 2 support. From the repository root, start the app in one terminal.

```sh
npm ci
npm run dev
```

Run the test in another terminal. Keep the app sources unchanged during the run, since a Vite reload resets a trial.

```sh
node tools/qa/browser.mjs
node tools/qa/welcome.mjs
node tools/qa/learn.mjs
node tools/qa/results.mjs
node tools/qa/records.mjs
node tools/qa/film.mjs
node tools/qa/fixed-wait.mjs
```

The default target is `http://127.0.0.1:38905/`. To test a production build, run `npm run build` followed by `npm run preview -- --host 127.0.0.1 --port 4173 --strictPort`. Then use the applicable command below.

```sh
PAGE_URL=http://127.0.0.1:4173/ node tools/qa/browser.mjs
```

```powershell
$env:PAGE_URL = 'http://127.0.0.1:4173/'
node tools/qa/browser.mjs
```

`PAGE_URL` can also point at a deployed copy of this app. Use the final page URL without credentials. The runner replaces the query and fragment. A remote target loads its own assets over the network. The default run needs only the loopback server after installation.

## What the lab test covers

- The starter misses by 108.6 mm. The saved program passes all six validation cases. The split replay runs at quarter speed and ends with a miss beside a catch.
- The speed intervention at 2.82 s produces a 112.9 mm miss. A local repair adds an acceleration check, passes six replays and catches the ball.
- Chrome follows a real challenge URL from the share dialog. The decoded fragment preserves the speed event and controller. The new document catches the ball and produces the same share link.
- Changing among the five languages preserves a custom draft and updates the primary action.
- Connection, typing, Enter in the task field and the transport button send no model request. An explicit **Generate & run** permits exactly one simulated POST. The controller runs, the share payload excludes the task and provider settings, and disconnecting restores a local run.

The runner registers network interception before opening the page. Unexpected cross-origin requests and sockets fail the test. The only simulated endpoint is `https://example.invalid/v1/chat/completions`. Playwright handles it locally with a fixed fake credential. No real API key or provider account is needed. The test watches Web Storage mutations and compares cookies, local storage, session storage and IndexedDB across the model workflow, after the language preference has been set.

A failing assertion exits with a nonzero code. The test covers this desktop Chrome flow. It does not test real provider availability, billing, cross-origin configuration, mobile layouts or the full [240-scene experiment](../../docs/experiment.md).
