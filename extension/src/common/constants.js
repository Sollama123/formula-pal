/**
 * Shared constants. Loaded in BOTH the content-script isolated world and the
 * page MAIN world, and in the background service worker (via importScripts).
 * Must stay a classic script that assigns onto the global object.
 */
(function (g) {
  "use strict";

  g.__FP__ = g.__FP__ || {};

  g.__FP__.constants = {
    NAME: "Formula Pal",
    VERSION: "0.10.0",

    OPENROUTER_URL: "https://openrouter.ai/api/v1/chat/completions",
    OPENROUTER_MODELS_URL: "https://openrouter.ai/api/v1/models",
    OPENROUTER_KEY_URL: "https://openrouter.ai/api/v1/key",

    // Primary model first; the rest are fallbacks tried in order on error.
    // All are cheap "flash"/"mini" tier and strong at math.
    DEFAULT_MODEL: "deepseek/deepseek-v4.1-flash",
    DEFAULT_FALLBACKS: [
      "deepseek/deepseek-v4.1-flash",
      "anthropic/claude-haiku-5.5",
      "google/gemini-2.5-flash-lite"
    ],
    // Vision-capable model used when a problem contains a figure.
    VISION_MODEL: "google/gemini-2.5-flash-lite",

    // How answers are typed into MathQuill. "fast" is instant; the others reveal
    // the (identical) answer at a human cadence so it doesn't look robotic.
    // Numbers live here (ISOLATED/background world); the MAIN-world humanizer is
    // handed the resolved numbers in the FILL_GRADE message.
    DEFAULT_ENTRY_MODE: "human",
    ENTRY_PRESETS: {
      fast:    { label: "Fast",    blurb: "Instant, no animation.",            perChar: 0,   jitter: 0,  pauseChance: 0,    pauseMs: 0,   preGrade: 0 },
      human:   { label: "Human",   blurb: "Types at a natural human pace.",     perChar: 62,  jitter: 32, pauseChance: 0.05, pauseMs: 260, preGrade: 380 },
      careful: { label: "Careful", blurb: "Slower, with thinking pauses.",      perChar: 135, jitter: 65, pauseChance: 0.10, pauseMs: 520, preGrade: 1100 }
    },


    // NOTE: DOM selectors are NOT here. They live in src/content/site-dom.js, which
    // is a MAIN-world content script. Keeping them out of this shared file keeps the
    // MAIN- and ISOLATED-world content-script file sets disjoint — Chrome de-dupes a
    // path listed in more than one content_scripts entry and would otherwise inject
    // this file into only one world.

    MSG: {
      // content <-> background
      PING: "FP_PING",
      LIST_ITEMS: "FP_LIST_ITEMS",
      GOTO: "FP_GOTO",
      SCRAPE: "FP_SCRAPE",
      FILL_GRADE: "FP_FILL_GRADE",
      // panel / popup -> background
      SOLVE_CURRENT: "FP_SOLVE_CURRENT",
      SOLVE_ALL: "FP_SOLVE_ALL",
      STOP: "FP_STOP",
      STATUS: "FP_STATUS",
      SET_COLLAPSED: "FP_SET_COLLAPSED",
      PAGE_PROBLEM: "FP_PAGE_PROBLEM",
      OPEN_OPTIONS: "FP_OPEN_OPTIONS",
      // background -> panel
      PROGRESS: "FP_PROGRESS"
    },

    // Streaming hint / explain / check replies.
    TUTOR_PORT: "fp-tutor",
    PORTAL: "https://student.russianschool.com/*",

    // Files injected on demand when the declared content scripts aren't present
    // (e.g. the extension was reloaded while the portal tab was already open).
    // The two lists must stay disjoint (no shared path) — see the note above.
    CONTENT_MAIN_FILES: [
      "src/content/mathml.js",
      "src/content/humanize.js",
      "src/content/site-dom.js",
      "src/content/main-world.js"
    ],
    CONTENT_ISOLATED_FILES: [
      "src/common/constants.js",
      "src/common/ui.js",
      "src/common/texmath.js",
      "src/common/tutor-ui.js",
      "src/content/content.js",
      "src/content/hud.js"
    ],

    STORE: { SETTINGS: "fp_settings", HUD_COLLAPSED: "fp_hud_collapsed" }
  };
})(typeof globalThis !== "undefined" ? globalThis : self);
