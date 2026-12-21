# Architecture

```
extension/src/
  common/constants.js   message types, defaults
  common/ui.js          the one stylesheet (adopted, CSP-safe)
  common/texmath.js     model text + LaTeX -> DOM + MathML (no innerHTML)
  common/tutor-ui.js    Hint / Explain / Check component (panel, popup, setup)
  content/mathml.js     page MathML and portal tables -> LaTeX        (MAIN world)
  content/site-dom.js   scrape, figures, fill, grade                  (MAIN world)
  content/main-world.js postMessage bridge                            (MAIN world)
  content/humanize.js   answer-entry animation                        (MAIN world)
  content/content.js    bridge to the worker                          (isolated)
  content/hud.js        on-page panel in a closed shadow root         (isolated)
  background/           worker: index.js, openrouter.js, prompt.js
  popup/ options/ onboarding/
```

## Trust boundaries

- **Page content** is data. It is quoted between `<problem>` tags in prompts, and page scripts can at most feed false problem text.
- **Model output** is data. It is rendered with `createElement` and `textContent`; answers are length-capped strings.
- **The API key** lives in `chrome.storage.local`, restricted to trusted contexts. Content scripts ask the worker for status and never see it.
- The worker ignores messages from other extensions. Panel buttons require trusted (real) events.

## Tutor replies

The UI opens a `fp-tutor` port and posts `{mode, problem, mine, hints}`. The worker answers with `{delta}` messages, then `{done}` or `{error}`. Closing the port aborts the request.

## Entering answers

`SCRAPE` returns the problem and a `key` for the item. `FILL_GRADE` carries that key back, and nothing is submitted if the item changed, an answer is blank or a field dropped its value. One run at a time; Stop aborts the request and blocks the submission.

## OpenRouter errors

A rejected key or empty balance ends at once. Other failures try the next model, unless part of a reply is already on screen. Sixty seconds of silence counts as a timeout.

## Tests

`npm test` uses a small DOM shim and a fake browser and API. Nothing calls OpenRouter.
