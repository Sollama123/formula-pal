# Changelog

All notable changes to Formula Pal are recorded here. This project follows
[Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.10.0]

### Added
- **Hint, Explain steps and Check my answer**, in the on-page panel, the toolbar
  popup and the setup page. Replies stream in, render math (fractions, roots,
  matrices, piecewise functions) and can be stopped. Explanations have a
  **Copy answer** button.
- Help with any problem you type or paste into the popup.
- Problem figures are sent to the model (on by default, replaces the screenshot
  option, which needed a permission the extension did not have).
- A light theme, keyboard focus styles and screen reader status messages.

### Changed
- Answer entry moved under **Enter answers** in the panel; answering every item
  asks for a second click. The popup no longer has its own solve buttons.
- Typing mode is now only in Settings. Diagnostics were removed from the popup.
- Testing a key is instant and free.
- The `tabs` permission was dropped. A strict content security policy was added.

### Fixed
- LaTeX in model replies (such as `\frac` or `\ne`) could be corrupted or
  unreadable when the reply was parsed.
- Nothing is submitted for grading if you changed item while the model was
  working, if an answer is blank, or if a box rejected the input.
- Stop now also cancels the request in flight and prevents its submission.
- Two runs can no longer overlap. A bad key or empty balance stops the run.
- Requests time out instead of hanging, with plain error messages.
- Matrices, piecewise functions and data tables are read correctly; TeX
  annotations are no longer read twice.
- The API key is no longer readable from content scripts, and page scripts can
  no longer click the panel's buttons.

## [0.9.3] — 2026-12-15

**Moved to a new GitHub account.** Every link, the OpenRouter `HTTP-Referer`,
and the published artifact now point at the project's new home. No behaviour
change — the extension solves and grades exactly as before.

### Changed
- Repository links updated to the new account in the README, install guide,
  package metadata, and the release notes.
- The built extension's OpenRouter free-tier attribution header now references
  the new repository URL.

## [0.9.2] — 2026-12-14

**Fully de-branded.** The repository, the built extension, and the page-facing
identifiers no longer name the school anywhere.

### Changed
- Page-facing identifiers renamed: `__FP__` globals, `formula-pal-hud-host`,
  `FP_*` message types, `fp_settings` / `fp_hud_collapsed` storage keys.
- The page-DOM module was renamed to `src/content/site-dom.js`.
- README, docs, and every user-visible string now describe the tool generically.
- Git history rewritten so no commit message names the school.

### Unchanged
- The host permission for the student portal. Chrome requires the literal
  domain in the manifest; the extension cannot read the page without it.

### Verified
- **89 tests pass**; syntax check clean.

## [0.9.1] — 2026-12-14

**Renamed to "Formula Pal".** The extension was previously branded with the
school's name, which made it obvious on the toolbar and easy to spot. The visible
name and description are now generic; the repo and download are renamed to match.

### Changed
- Extension **name** → `Formula Pal`, and the **description** no longer names the
  school (it now reads as a generic AI math helper).
- The GitHub repository and release assets were renamed to match.
- The OpenRouter request headers (`X-Title`, `HTTP-Referer`) and the model's
  persona name were updated to match.

### Deferred
- Page-facing identifiers were left alone in 0.9.1; they were renamed in 0.9.2.

### Verified
- **89 tests pass** (added name-sync and de-branding guards).

## [0.9.0] — 2026-12-14

**New: typing modes.** The answer no longer appears instantly — pick how human you
want it to look.

### Added
- **Fast / Human / Careful entry modes.** Chosen from the floating panel, the
  toolbar popup, or Settings → Behavior. The value entered is *identical* in
  every mode (same MathQuill content, same grading outcome) — only the visible
  speed and cadence differ, so correctness never depends on the mode.
  - **Fast** — instant, no animation (the original behaviour).
  - **Human** — reveals the answer at a natural human pace (~62 ms/char, slight
    jitter, occasional thinking pause, a beat before grading). Default.
  - **Careful** — slower (~135 ms/char) with longer pauses.
- `src/content/humanize.js`, a MAIN-world module that animates the *proven-good*
  answer progressively at safe syntax boundaries.

### Why not literal keystrokes?
MathQuill's own keystroke API does not understand LaTeX source — `typedText("\\frac{1}{2}")`
renders literal set-notation braces, and a partial value like `\\frac{1` silently
parses to `""`. Verified live against the running editor. So instead of faking
keystrokes we reveal growing, individually-renderable prefixes of the exact LaTeX
"Fast" mode would insert, then land on it. The end state is byte-for-byte the
Fast-mode value.

### Changed
- `FILL_GRADE` now carries resolved timings from the background (the MAIN world
  has no `chrome.*` access), and its bridge timeout is 60 s to allow for animated
  entry of long answers.

### Verified
- **87 tests pass** (added humanizer unit tests and mode-plumbing guards).

## [0.8.4] — 2026-12-14

**Fixed: items were scraped as garbage and grading hung.** Found by probing a real
"Lesson 7 - Radicals" homework in a live browser. Two independent bugs.

### Fixed
- **The MathML converter didn't understand the portal's HTML layout tables.** the portal renders
  most math with nested `<table class="fraction|sqrt|logarithm">`, *not* MathML. The
  converter's only `<table>` branch was the logarithm handler, so every fraction
  and radical collapsed to a bare `\log` — e.g. `(5^√3+2)/(5^√3−2)` scraped as
  `\log` and the model had nothing to solve. Fractions, radicals (incl. nth roots)
  and logarithms are now recognised by class, and a non-breaking space / Unicode
  minus inside a text node is normalised.
- **The two postMessage bridges shared a channel and collided.** `content.js` and
  `hud.js` both drive the MAIN world over `window.postMessage` and both number
  requests from 1 with a `pending` map keyed by id, so one bridge's response could
  be consumed by the other — deleting the wrong pending slot, after which the real
  reply was dropped and the call died with `timeout: fillGrade`. Each bridge now
  sends a unique `src` token that the MAIN world echoes back.

### Verified
- Live scrape of the radicals item now yields
  `\frac{5^{\sqrt{3} + 2}}{5^{\sqrt{3} - 2}}` instead of `\log`.
- **73 tests pass** (added portal-table conversion cases and a bridge-namespacing guard).

## [0.8.3] — 2026-12-14

**Fixed the "Empty completion from deepseek/deepseek-v4.1-flash" key test.**
Found by driving the extension in a real browser with a real key: the onboarding
and options "Test key" buttons reported failure even though the key was fine.

### Fixed
- **The key test used `maxTokens: 8` and `fallbacks: []`.** The default model
  (`deepseek/deepseek-v4.1-flash`) is a *reasoning* model: with an 8-token budget
  it spends everything on hidden reasoning and returns `null` content, so the test
  failed and — with no fallbacks — never recovered. The test now goes through a
  single `OpenRouter.testKey()` helper that enforces a ≥256-token budget and the
  real fallback chain.
- **`chatOnce` now reports empty completions clearly**: it names the
  `finish_reason`, explains a `length` cutoff (raise `max_tokens` / lower
  reasoning effort) and echoes the start of the model's reasoning, instead of a
  bare "Empty completion". Empty *and* whitespace-only content is treated as empty.
- Default `maxTokens` raised 1600 → 4096 for reasoning headroom; added a
  `reasoningEffort` setting (sent only when set).
- Onboarding pre-fills an already-stored key so re-testing is one click.

### Verified live
- Reloaded the unpacked extension into Chrome 159, opened Options (key
  pre-filled), clicked **Test key** → `Works ✓ (deepseek/deepseek-v4.1-flash)`.
  **66 tests pass.**

## [0.8.2] — 2026-12-14

**Critical fix** found by loading the extension into a real Chrome and watching
the page console: the on-page panel never appeared and every page logged
`Cannot read properties of undefined (reading 'constants')` four times.

### Fixed
- **The isolated world had no constants.** `src/common/constants.js` was listed
  in *both* the MAIN-world and ISOLATED-world `content_scripts` entries. Chrome
  de-duplicates a script path that appears in more than one entry and injects it
  into only one world (MAIN won), so the isolated-world bridge (`content.js`,
  `hud.js`) threw on load — no HUD, and the extension could not talk to the page
  at all. The two worlds now share **zero** files: the DOM selectors moved out of
  the shared constants into `src/content/site-dom.js` (the only MAIN-world file
  that needed them), and `constants.js` is isolated-world only.
- `test/wiring.test.mjs` gains a regression test asserting the MAIN and ISOLATED
  content-script file sets are disjoint (both in `constants` and in the manifest).

### Verified
- Loaded the unpacked extension into Chrome 159 (Chrome for Testing) and confirmed
  in a live browser: HUD host present with its shadow root, status line rendering,
  `FP_PING` → `{ok:true,ready:true}`, and `FP_DIAG` round-tripping through the
  MAIN world. **58 tests pass.**

## [0.8.1] — 2026-12-14

HUD polish (found by rendering the panel in a real browser).

### Fixed
- The API-key nudge now fits on one line instead of wrapping to three.
- After an extension update invalidates the context, the panel keeps its
  friendly "Extension updated — reload the page" message rather than
  overwriting it with a raw error string.

## [0.8.0] — 2026-12-14

Reliability of the two steps that matter most: grading and parsing.

### Fixed
- **Grade detection no longer uses a fixed wait.** After clicking GRADE ANSWER
  the extension polls until the per-field result class actually changes
  (handles slow networks and re-grades), then reads the outcome.
- **Answer parsing hardened** (`background/openrouter.js`): tolerates markdown
  code fences, leading/trailing prose, a bare-string `{"answers":"x=3"}`, and
  numeric/null entries — the messy shapes models really produce.

### Added
- `test/dom-entry.test.mjs` — locks the proven entry path (MathQuill
  `latex()` + `input`/`change` + JS `.click()`; no OS mouse / clipboard).
- `test/openrouter.test.mjs` — parses ten real-world completion shapes and
  covers the fallback-chain builder. **56 tests total.**

## [0.7.0] — 2026-12-14

Robustness pass: the run survives a closed tab, the panel survives an extension
update, and Settings gains shortcuts + reset.

### Added
- **Settings → "Shortcuts & panel"** card listing `⌘/Ctrl+Shift+E` (solve item)
  and `⌘/Ctrl+Shift+Y` (solve whole homework), with a button that opens
  `chrome://extensions/shortcuts`. The ⌘ badge shows **Ctrl** on Windows/Linux.
- **Reset to defaults** button in Settings (keeps your API key).

### Fixed
- **Closed portal tab no longer wedges the run.** The solve loop checks the tab is
  still alive between items and stops cleanly if you close it.
- **Extension update mid-run.** If Chrome invalidates the extension context
  (you reload the extension while the portal is open), the panel now detects it and
  turns the main button into **↻ Reload page** instead of failing silently.

## [0.6.0] — 2026-12-14

Solver-quality work: better prompt, sturdier converter, docs.

### Added
- **Prompt upgrades** (`background/prompt.js`): balanced-bracket warning
  (MathQuill auto-pairs brackets), absolute values, interval notation
  (`\left[2,5\right)`), ordered pairs, a rule to omit units, and four worked
  examples that anchor the output format.
- **Converter upgrades** (`content/mathml.js`): correct accent handling —
  `\hat{}`, `\dot{}`, `\vec{}`, `\overline{}` — and `munderover` scripts.
- `test/prompt.test.mjs` (pins every LaTeX serialization rule) and converter
  accent/script tests. **37 tests total.**
- `docs/FAQ.md` — install, cost, privacy, troubleshooting.

## [0.5.0] — 2026-12-14

UI polish — everything rendered and checked in a real browser.

### Added
- **Popup rework:** a new **Page** status row with a connection dot
  (green = reading your homework, blue = solving, red = no/failed portal tab),
  a friendlier idle state, and an inline help line for Diagnostics.
- `test/ui.test.mjs`: verifies every element id the popup/options/onboarding JS
  looks up actually exists in its HTML (30 tests total).

### Fixed
- Popup no longer shows “Done 0/22” when idle — it says “Idle” until a run.
- Empty log boxes are hidden instead of rendering as blank borders.
- Removed two stray tokens that had slipped into the popup markup.

### Verified
- Rendered the popup, options, onboarding and the on-page HUD in a real browser
  (populated and running states) — correct layout, **zero console errors**.

## [0.4.0] — 2026-12-14

Polish on the 0.3.0 easy-UI.

### Added
- **Keyboard shortcuts:** `⌘/Ctrl+Shift+E` solves the current item,
  `⌘/Ctrl+Shift+Y` solves the whole homework.
- The HUD **remembers whether you collapsed it**, and re-detects items as you
  move around the portal's single-page app (URL-change watcher).

## [0.3.0] — 2026-12-14

Phase 3 — an easy UI you can use without the popup.

### Added
- **In-page floating panel ("HUD").** A small card that appears in the corner of
  every portal page with one obvious **Solve whole homework** button, live status,
  progress bar, score, a scrollback log, and a "Stop" button. It collapses to a
  compact pill. Built in a **shadow root** so the portal's CSS can't touch it, with
  styles applied via an **adopted stylesheet** (immune to the page's CSP).
- **First-run onboarding.** On install (if no key is set) a friendly three-step
  page opens: get a key → paste & test → open the portal.
- **Live progress in the tab.** The background worker now pushes progress
  straight into the portal tab, so the HUD updates in real time.
- **`OPEN_OPTIONS`** message so the HUD/onboarding can open Settings.
- Two new test files: `test/wiring.test.mjs` (manifest ⇄ constants contract,
  permissions, file existence, message-type integrity) and `test/hud.test.mjs`
  (HUD element-ID integrity, no direct MathQuill access).

### Changed
- The popup now points users at the on-page panel.

### Fixed
- Content script no longer replies "unknown message" to streamed progress
  broadcasts.

## [0.2.0] — 2026-12-14

Phase 2 — hardening, vision, diagnostics, packaging.

### Added
- **Self-healing content script injection.** If the content script isn't present
  (extensions reloaded while an portal tab was already open), the background worker
  injects it on demand instead of failing. (`ensureContentScript`, `sendToTab`)
- **Diagnostics panel** in the popup ("Check page") and a `FP_DIAG` message that
  reports the portal tab, content-script presence, item count, field count, problem
  LaTeX/text, grade-button and MathQuill detection, and score.
- **Vision fallback.** Optional screenshot capture (`chrome.tabs.captureVisibleTab`)
  fed to a vision model when the page's math markup yields no readable text.
  Configurable vision model in Settings.
- **Unit tests** for the MathML → LaTeX converter (`test/`), dependency-free,
  runnable with `npm test`.
- **Packaging script** `scripts/package.sh` → `dist/formula-pal-<version>.zip`.
- `package.json` with `test` / `check` / `package` scripts.

### Fixed
- **Dangling empty scripts.** `msubsup`/`msup`/`msub` with an empty exponent or
  base no longer emit `^{}` / `_{}` (e.g. `\log_{7}^{}`), which MathQuill rejects.
- **"Solve whole homework" reported `total: 0`** — the item count is now returned
  correctly.
- **`{answer: "..."}`** single-answer (non-array) completions are now parsed.
- Content scripts are idempotent, so re-injection can't create duplicate handlers.

### Changed
- Options page exposes the **vision model** and clarifies the vision toggle.
- README documents the entry mechanism (MathQuill `latex()` / JS `.click()` —
  no OS mouse input) and the new tooling.

## [0.1.0] — 2026-12-14

Initial release.

- MV3 extension with a MAIN-world MathQuill bridge and an isolated content relay.
- MathML / portal-table → LaTeX converter.
- OpenRouter client with a model fallback chain (DeepSeek V4.1 Flash default).
- Math system prompt encoding portal/MathQuill serialization rules.
- Popup (solve current / solve all / stop) and options (key, model, behavior).
- Self-correcting grade loop with retry on wrong/format-error.
- Icon generator, README, install + architecture docs, MIT license.
