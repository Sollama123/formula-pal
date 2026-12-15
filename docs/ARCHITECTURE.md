# Architecture

## Worlds

Chrome content scripts run in an **isolated world** by default. That sandbox can read the DOM but **cannot** see JavaScript properties that the page set on DOM elements — including the portal's `element.mathquillField` (MathQuill). To drive the math fields we must run code in the page's **MAIN world**.

Formula Pal therefore ships two content scripts:

| World | Files | Job |
|---|---|---|
| `MAIN` | `content/mathml.js`, `content/site-dom.js`, `content/main-world.js` | Read/solve the DOM, write MathQuill fields, click **Grade** |
| `ISOLATED` | `content/content.js`, `content/hud.js` | Own the `chrome.*` APIs and relay messages |

They communicate with `window.postMessage`:

```
isolated world                         MAIN world
──────────────                         ──────────
chrome.runtime.onMessage  ──post──►    main-world.js listener
       ▲                                   │
       └──────────  postReply  ◄───────────┘
```

Message shapes:

```js
// request  (isolated -> MAIN)
{ __fpReq: true, id, op, payload }
// response (MAIN -> isolated)
{ __fpRes: true, id, ok, data | error }
```

`op` is one of `ping | diag | scrape | listItems | goto | fillGrade | score`.

Both content scripts are **idempotent** (`__mwInstalled` / `__fpContentInstalled`
guards) so the background worker can safely inject them on demand — see below.

## Answer entry (how the field is written)

The extension never moves the OS mouse or posts synthetic input events. It uses
MathQuill's own API, which stores identical content to clicking the on-screen
formula sidebar:

```js
f.mathquillField.focus();
f.mathquillField.latex("\\frac{1}{2}");        // set the value
ta.dispatchEvent(new Event("input",  { bubbles: true }));   // let the page notice
ta.dispatchEvent(new Event("change", { bubbles: true }));
gradeButton.click();                            // plain JS click on GRADE ANSWER
```

This is the exact path that scored 100/100 on a full homework and is what
`site-dom.js` implements. The only failure mode of the API path (vs. the sidebar)
is *serialization ambiguity* — e.g. `\log_43` parses "43" as the base — which the
system prompt guards against.

## Auto-injection (self-healing)

Declared content scripts only run on pages loaded *after* the extension is
installed/reloaded. If a portal tab was already open, the worker's `sendMessage`
would throw. `sendToTab` catches that, calls `ensureContentScript` (which runs
`chrome.scripting.executeScript` for both worlds with `world: "MAIN"` /
`"ISOLATED"`), waits for the `ping` to succeed, and retries.

## On-page panel (HUD)

`content/hud.js` (ISOLATED world) mounts a floating panel into the page so the
extension is usable **without the popup**. Notes:

- It lives in a **shadow root** so the portal's stylesheet can't reach it and ours can't
  leak out. Styles are applied with an **adopted `CSSStyleSheet`**, which — unlike
  an inline `<style>` — is exempt from the page's Content-Security-Policy.
- It talks to the background with `chrome.runtime.sendMessage` (`SOLVE_ALL`,
  `SOLVE_CURRENT`, `STOP`, `GET_STATE`, `OPEN_OPTIONS`) and listens for streamed
  `PROGRESS` messages.
- For a quick "where am I?" probe it uses the same `window.postMessage`
  main-world bridge that `content.js` uses, calling `diag`.

Because the background pushes progress to **both** the runtime (popup) and the
portal tab (`chrome.tabs.sendMessage`, via `state.tabId`), the HUD stays live even
though it never polls.

## Onboarding

`src/onboarding/` is a plain extension page. `chrome.runtime.onInstalled` opens
it on a fresh install when no API key is stored. It reuses
`background/openrouter.js` (`getSettings` / `saveSettings` / `chat`) to test and
save the key.

## Message protocol (popup/background ⇄ content)

| Type | Direction | Meaning |
|---|---|---|
| `FP_PING` | bg → content | liveness check |
| `FP_DIAG` | bg → content | rich diagnostics snapshot |
| `FP_LIST_ITEMS` | bg → content | list item-selector buttons |
| `FP_GOTO` | bg → content | open item by index, wait for load |
| `FP_SCRAPE` | bg → content | return current problem + field count |
| `FP_FILL_GRADE` | bg → content | fill fields, click Grade, read result |
| `FP_SCORE` | bg → content | current "Your Score" |
| `FP_SOLVE_CURRENT` / `FP_SOLVE_ALL` | popup → bg | start solving |
| `FP_DIAG` | popup → bg | tab + content-script diagnostics |
| `FP_STOP` | popup → bg | stop the run |
| `FP_GET_STATE` | popup → bg | current run state |
| `FP_OPEN_OPTIONS` | popup/HUD → bg | open the Settings page |
| `FP_PROGRESS` | bg → popup + tab | streamed progress updates |

## Solving loop

```
for each item:
  GOTO item
  SCRAPE  ──► { problemLatex, problemText, fieldCount, label }
  if useVision and no readable text:  capture tab  ──►  vision message
  build messages = [ systemPrompt, userPrompt(problem[, screenshot]) ]
  OpenRouter.chat(messages)          # primary model, then fallbacks
  parse JSON { answers: [...] }
  if answer count ≠ fieldCount: one corrective retry
  FILL_GRADE answers
  if not allCorrect and retryOnWrong: re-solve with stronger fallback, FILL_GRADE again
```

## Vision fallback

`background/vision.js` wraps `chrome.tabs.captureVisibleTab` and builds a
multimodal message (`{type:"text"}` + `{type:"image_url"}`). It's used when
`useVision` is on **and** the DOM gave no readable `problemLatex`/`problemText`.
The image is sent only to OpenRouter, with the chosen vision model.

## Failure handling

- **Content script missing** → injected on demand, then retried.
- **Model error** → next model in the fallback chain.
- **Malformed JSON** → extract the first `{…}` object; if still unparseable, report.
- **Field-count mismatch** → one corrective retry, then report rather than submit garbage.
- **Format error / wrong grade** → optional retry with a stronger model.
- **Fields didn't accept input** → aborts the item instead of grading an empty answer.
- **Screenshot failure** → the item is reported with the capture error.

## Tests

`test/` runs the MathML → LaTeX converter under Node with a tiny DOM shim
(`test/dom-shim.mjs`) — no dependencies. `npm test`. Covers fractions, roots,
inequalities, log bases (including the empty-script regression) and the portal HTML
logarithm table.

## Adding a model

Edit the fallback list in the Options page, or change `DEFAULT_MODEL` /
`DEFAULT_FALLBACKS` / `VISION_MODEL` in `src/common/constants.js`.

## If the portal changes its DOM

All selectors live in `src/common/constants.js` under `SEL`:

```js
ITEM_BTN:    "[data-qa=assignment-item-selector-btn]"
SUBPROBLEM:  "[data-qa=question-subproblem]"
ANSWER_FIELD:"[data-qa=formula-answer-input]"
```

Update those and the rest keeps working.
