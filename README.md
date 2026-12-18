# Formula Pal

An AI homework assistant for **your school's math portal**, packaged as a Chrome/Edge/Brave extension.

It reads each homework item, solves it with a large language model, types the answer into the portal's math input field, grades it, and — if it's wrong or malformed — retries with a stronger model. It runs in **your own logged-in browser**, using **your own OpenRouter API key**. There is no server and nothing to deploy.

> **Disclaimer.** Formula Pal is an independent project and is **not affiliated with or endorsed by any school**. Automating graded homework may violate your school's academic-integrity policy. Use it responsibly and at your own risk.

---

## ⬇️ Download & install

**→ [Download formula-pal.zip](https://sollama123.github.io/formula-pal/formula-pal.zip)** · **→ [Step-by-step guide with pictures](https://sollama123.github.io/formula-pal/)** · [All releases](https://github.com/Sollama123/formula-pal/releases/latest)

Takes about 3 minutes, once:

1. Click the download above and unzip it (double-click the file).
2. In Chrome (or Edge / Brave / Arc), open `chrome://extensions` and turn on **Developer mode** (top-right).
3. Click **Load unpacked** and select the folder you unzipped — the one containing `manifest.json`.
4. Pin **Formula Pal** to the toolbar, open it, and paste an [OpenRouter API key](https://openrouter.ai/keys) in Settings (`Test key` → `Save`).

Full walkthrough: **[visual guide](https://sollama123.github.io/formula-pal/)** · [`docs/INSTALL.md`](docs/INSTALL.md) · Common questions: [`docs/FAQ.md`](docs/FAQ.md)

---

## Why a browser extension?

The portal requires a per-student login. A hosted service would need your password and would break on MFA. An extension sidesteps all of that: it lives inside the session **you** already signed into.

## How it works

```
┌──────────────────────────────┐        ┌───────────────────────────────┐
│ portal page (student portal) │        │      Background worker         │
│                              │        │                                │
│  MAIN-world script           │        │  • reads settings (your key)   │
│   • reads the problem (MathML)│──┐    │  • calls OpenRouter            │
│   • writes the math field     │  │    │  • picks model + fallbacks     │
│   • clicks GRADE ANSWER       │  │    │  • orchestrates the whole run  │
│                              │  │    └───────────────┬───────────────┘
│  ISOLATED content script     │  │                    │ messages
│   • relays chrome messages   │◄─┼────────────────────┘
└──────────────────────────────┘  │
        ▲ postMessage bridge      │
        └─────────────────────────┘
```

The **content script runs in two worlds**:

- A **MAIN-world** script (`src/content/mathml.js`, `site-dom.js`, `main-world.js`) that can reach the page's `mathquillField` objects (invisible to sandboxed scripts).
- An **ISOLATED-world** script (`src/content/content.js`) that owns the privileged `chrome.*` APIs.

They talk over `window.postMessage`.

### A note on how answers are entered

The extension does **not** move your mouse, warp the cursor, or synthesize OS input. It calls **MathQuill's own `latex()` setter** — the same stored value you get from clicking the on-screen formula sidebar — fires the `input`/`change` events, then clicks **GRADE ANSWER** with a plain JavaScript `.click()`. No screen coordinates are ever involved.

## Features

- **On-page panel.** A small floating card appears on every portal page — one
  obvious **Solve whole homework** button, live progress, the score, and a log.
  No need to open the toolbar popup. Collapses to a pill if it's in your way
  (and remembers your choice).
- **Keyboard shortcuts.** `⌘/Ctrl+Shift+E` solves the current item;
  `⌘/Ctrl+Shift+Y` solves the whole homework.
- **First-run setup.** Installing opens a three-step guide (get a key → paste &
  test → open the portal).
- **Solve this item** or **Solve whole homework** — from the on-page panel *or*
  the popup. The popup shows a live **Page** status dot so you can see at a
  glance whether it's reading your homework.
- **Self-correcting:** grades each answer and retries failures with a fallback model.
- **Math-aware prompt** encoding portal/MathQuill serialization rules (`\log_{b}\left(x\right)`, `\cdot`, domain-vs-solution fields, "All Real Numbers", inequalities, union/OR).
- **Self-healing:** if the content script isn't loaded (e.g. you reloaded the extension with the tab already open), it's injected on demand.
- **Diagnostics panel** in the popup: see exactly what the scraper sees — field count, LaTeX, item label, score.
- **Vision fallback** (optional): if a problem's markup can't be read as text, a screenshot is sent to a vision model.
- **Cheap by default:** designed around flash/mini-tier models (~1¢ per homework).
- **Typing modes (Fast / Human / Careful):** choose how the answer is entered — instantly, or at a natural human pace with pauses. The value is identical in every mode, so it never affects grading. Switch any time from the on-page panel, the popup, or Settings.
- **Your key, your machine:** the API key is stored only in `chrome.storage.local`.
- **Skips paper-only items** and reports them instead of guessing.

## Install (load unpacked)

1. Download and unzip **`formula-pal-<version>.zip`** from the [latest release](https://github.com/Sollama123/formula-pal/releases/latest).
2. Open `chrome://extensions` and turn on **Developer mode** (top-right).
3. Click **Load unpacked** and select the unzipped folder (the one containing `manifest.json`).
4. Pin the extension to the toolbar.

Working from source instead? Load the **`extension/`** folder of the repo — same thing.

See [`docs/INSTALL.md`](docs/INSTALL.md) for a friendlier walkthrough, and
[`docs/FAQ.md`](docs/FAQ.md) for common questions.

## Setup

1. Get an OpenRouter API key at <https://openrouter.ai/keys>.
2. Open the extension's **Settings** (gear icon in the popup).
3. Paste the key and click **Test key**.
4. Pick a model. The default is **`deepseek/deepseek-v4.1-flash`** (~1¢ per 22-problem homework), with Gemini Flash Lite and Claude Haiku as automatic fallbacks.

## Usage

1. Open your homework in the math portal and make sure you're logged in.
2. A small **Formula Pal** panel appears in the corner of the page — click
   **Solve whole homework** (or **Solve this item**). Prefer the toolbar popup?
   It works too.
3. Watch the progress bar and log; hit **Stop** any time.

If something looks off, open the popup → **Diagnostics → Check page** to see what
the extension can read on the current tab.

## Cost

| Model | ~Per 22-problem homework |
|---|---|
| `deepseek/deepseek-v4.1-flash` (default) | ~$0.01 |
| `google/gemini-2.5-flash-lite` | ~$0.01 |
| `anthropic/claude-haiku-5.5` | ~$0.012 |

A full school year of nightly homework is typically a few dollars.

## Project layout

```
extension/
  manifest.json
  icons/
  src/
    common/constants.js        shared config (selectors, message types, defaults)
    content/
      mathml.js                MathML / portal-table  ->  LaTeX converter
      site-dom.js              scrape, fill, grade (page MAIN world)
      main-world.js            postMessage bridge (MAIN world)
      content.js               chrome <-> page bridge (ISOLATED world)
      hud.js                   floating on-page panel (ISOLATED world)
    background/
      index.js                 orchestrator (solve-all, auto-inject, diagnostics)
      openrouter.js            OpenRouter client + fallback
      prompt.js                the math system prompt
      vision.js                screenshot capture + multimodal message builder
    popup/                     toolbar UI (+ diagnostics panel)
    options/                   settings page
    onboarding/                first-run setup page
scripts/make_icons.py          regenerates the icons
scripts/package.sh             builds dist/formula-pal-<version>.zip
test/                          dependency-free unit tests
docs/INSTALL.md                install guide for friends
docs/FAQ.md                    frequently asked questions
docs/ARCHITECTURE.md           internals
```

## Development

```bash
npm run check     # node --check every extension JS file
npm test          # run the unit tests (no dependencies)
npm run package   # build dist/formula-pal-<version>.zip for sharing
```

## Limitations

- Requires a **Chrome-family** browser (Manifest V3). Not Safari/Firefox.
- The background worker can be suspended if Chrome idles it; a keep-alive is used during runs, but very long runs are best left in a focused tab.
- Reads the problem as **MathML/text**, with an optional screenshot + vision fallback.
- The portal occasionally changes its DOM; the selectors live in `src/common/constants.js` and are easy to update.

## License

MIT — see [LICENSE](LICENSE).
