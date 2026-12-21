/**
 * Background service worker: orchestrates scraping, solving, filling and grading.
 */
importScripts("../common/constants.js", "openrouter.js", "prompt.js");

(function (g) {
  "use strict";
  var C = g.__FP__.constants;
  var OR = g.__FP__.openrouter;
  var P = g.__FP__.prompt;

  var state = { running: false, total: 0, done: 0, score: null, log: [], results: [], tabId: null };
  var job = null; // AbortController of the one answering run in progress

  // Content scripts never need the key, so they cannot read storage at all.
  try { chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" }).catch(function () {}); } catch (e) {}

  var keepAlive = null, holds = 0;
  // Returns the release function. The worker must outlive slow model replies.
  function hold() {
    if (!holds++) keepAlive = setInterval(function () { chrome.runtime.getPlatformInfo(function () {}); }, 20000);
    return function () { if (!--holds) clearInterval(keepAlive); };
  }

  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function broadcast(msg) {
    if (state.tabId != null) {
      try { chrome.tabs.sendMessage(state.tabId, msg).catch(function () {}); } catch (e) {}
    }
  }
  function log(line) {
    state.log.push(line);
    if (state.log.length > 200) state.log.shift();
    broadcast({ type: C.MSG.PROGRESS, state: snapshot(), line: line });
  }
  function snapshot() {
    return {
      running: state.running, total: state.total, done: state.done,
      score: state.score, log: state.log.slice(-60), results: state.results || []
    };
  }

  // The tab that asked, else the portal tab in front, else any portal tab.
  async function findPortalTab(asking) {
    if (asking) return asking;
    var tabs = await chrome.tabs.query({ url: C.PORTAL });
    return tabs.find(function (t) { return t.active; }) || tabs[0] || null;
  }
  async function focusTab(tabId) {
    try { await chrome.tabs.update(tabId, { active: true }); } catch (e) {}
  }

  async function pingTab(tabId) {
    try {
      var r = await chrome.tabs.sendMessage(tabId, { type: C.MSG.PING });
      return !!(r && r.ok);
    } catch (e) { return false; }
  }

  // Inject the content scripts on demand (idempotent) when they aren't present,
  // e.g. the extension was reloaded while the portal tab was already open.
  async function ensureContentScript(tabId) {
    try {
      await chrome.scripting.executeScript({ target: { tabId: tabId }, files: C.CONTENT_MAIN_FILES, world: "MAIN" });
      await chrome.scripting.executeScript({ target: { tabId: tabId }, files: C.CONTENT_ISOLATED_FILES, world: "ISOLATED" });
    } catch (e) { return false; }
    for (var i = 0; i < 20; i++) {
      if (await pingTab(tabId)) return true;
      await sleep(120);
    }
    return false;
  }

  // Send to the tab, self-healing if the content script isn't there.
  async function sendToTab(tabId, msg) {
    try {
      return await chrome.tabs.sendMessage(tabId, msg);
    } catch (e) {
      var ok = await ensureContentScript(tabId);
      if (!ok) throw e;
      return chrome.tabs.sendMessage(tabId, msg);
    }
  }

  async function askModel(problem, settings, opts) {
    opts = opts || {};
    var figures = settings.useVision ? problem.figures || [] : [];
    var messages = [
      { role: "system", content: P.buildSystem() },
      { role: "user", content: P.withFigures(P.buildUser(problem), figures) }
    ];
    var models = opts.forceModels;
    if (!models && figures.length) models = [settings.visionModel].concat(settings.fallbacks || []);
    var out = await OR.chat(messages, { settings: settings, forceModels: models, signal: opts.signal, wholeReply: true });
    return { model: out.model, parsed: OR.parseAnswers(out.content), content: out.content };
  }

  // Resolve the user's answer-entry mode into the concrete numbers the MAIN-world
  // humanizer needs. All of it travels in the FILL_GRADE message so the MAIN world
  // never has to read settings (it can't — it has no chrome.* access).
  function typingParams(settings) {
    var presets = C.ENTRY_PRESETS || {};
    var mode = settings.entryMode || C.DEFAULT_ENTRY_MODE;
    var p = presets[mode] || presets.human || {};
    var perChar = (settings.typeSpeedMs != null && settings.typeSpeedMs >= 0)
      ? settings.typeSpeedMs : (p.perChar || 0);
    return {
      mode: mode,
      perChar: perChar || 0,
      jitter: p.jitter || 0,
      pauseChance: p.pauseChance || 0,
      pauseMs: p.pauseMs || 0,
      preGrade: (mode === "fast" ? 0 : (p.preGrade || 0))
    };
  }

  // Why a reply must not be submitted for grading, or "".
  function unusable(answers, problem) {
    if (!answers) return "could not parse the model's reply";
    if (answers.length !== problem.fieldCount) return "field-count mismatch (" + answers.length + " vs " + problem.fieldCount + ")";
    if (answers.some(function (a) { return !a; })) return "the model was not sure, so nothing was submitted";
    return "";
  }

  async function solveItem(tabId, settings, signal) {
    var scr = await sendToTab(tabId, { type: C.MSG.SCRAPE });
    if (!scr || !scr.ok) return { error: (scr && scr.error) || "couldn't read the page" };
    var problem = scr.data;

    if (!problem.fieldCount) {
      return { label: problem.label, skipped: true, reason: "no online answer field (paper only?)" };
    }
    var sent = settings.useVision && (problem.figures || []).length;
    if (problem.hasFigure && !sent) {
      return { label: problem.label, skipped: true, reason: "it has a figure that can't be sent to the model" };
    }

    var out = await askModel(problem, settings, { signal: signal });
    var answers = out.parsed && out.parsed.answers;
    if (!answers || answers.length !== problem.fieldCount) {
      out = await askModel(
        Object.assign({}, problem, { problemText: (problem.problemText || "") + "\n\n(You MUST return exactly " + problem.fieldCount + " answer(s).)" }),
        settings, { signal: signal }
      );
      answers = out.parsed && out.parsed.answers;
    }
    var why = unusable(answers, problem);
    if (why) return { label: problem.label, error: why };

    async function submit(values, typing) {
      // Stop must also cover the moment between the reply and the submission.
      if (signal.aborted) throw Object.assign(new Error("Stopped."), { code: "aborted" });
      var res = await sendToTab(tabId, { type: C.MSG.FILL_GRADE, answers: values, typing: typing, expect: problem.key });
      return res && res.data ? res.data : res;
    }
    var filled = await submit(answers, typingParams(settings));
    var result = {
      label: problem.label,
      model: out.model,
      answers: answers,
      grade: filled && filled.after,
      score: filled && filled.score,
      allCorrect: !!(filled && filled.allCorrect)
    };
    if (!filled || filled.ok === false) {
      result.error = (filled && filled.error) || "couldn't enter the answer";
      return result;
    }

    // Retry once on wrong/format-error, escalating to the strongest fallbacks.
    if (settings.retryOnWrong && !result.allCorrect) {
      var strong = OR.buildChain(settings).slice(-2);
      log("↻ " + (problem.label || "item") + " not correct, retrying with " + strong.join(", "));
      var out2 = await askModel(problem, settings, { forceModels: strong, signal: signal });
      var a2 = out2.parsed && out2.parsed.answers;
      if (!unusable(a2, problem)) {
        var f2 = await submit(a2);
        if (f2 && f2.error) result.error = f2.error;
        result.answers = a2;
        result.grade = f2 && f2.after;
        result.score = f2 && f2.score;
        result.allCorrect = !!(f2 && f2.allCorrect);
        result.retried = true;
        result.model = out2.model;
      }
    }
    return result;
  }

  // Errors that would repeat on every remaining item.
  var STOPS_RUN = { no_key: 1, auth: 1, credit: 1, aborted: 1, network: 1, rate: 1 };

  // Claims the single answering slot synchronously, so two clicks can't race.
  async function withJob(asking, body) {
    if (job) return { ok: false, error: "Already working on it." };
    var ctl = job = new AbortController();
    var release = hold();
    state.running = true;
    state.total = 0; state.done = 0; state.log = []; state.results = [];
    function finish() {
      release();
      job = null;
      state.running = false;
      broadcast({ type: C.MSG.PROGRESS, state: snapshot() });
    }
    var handedOff = false;
    try {
      var tab = await findPortalTab(asking);
      if (!tab) return { ok: false, error: "Open your homework page first." };
      state.tabId = tab.id;
      await focusTab(tab.id);
      var res = await body(tab.id, await OR.getSettings(), ctl.signal, function (work) {
        handedOff = true;
        work.finally(finish);
      });
      return res;
    } catch (e) {
      return { ok: false, error: String((e && e.message) || e) };
    } finally {
      if (!handedOff) finish();
    }
  }

  function solveCurrent(asking) {
    return withJob(asking, async function (tabId, settings, signal) {
      broadcast({ type: C.MSG.PROGRESS, state: snapshot() });
      var r = await solveItem(tabId, settings, signal);
      if (r.score != null) state.score = r.score;
      return { ok: true, result: r };
    });
  }

  async function runLoop(tabId, items, settings, signal) {
    for (var i = 0; i < items.length && !signal.aborted; i++) {
      var alive = true;
      try { await chrome.tabs.get(tabId); } catch (e) { alive = false; }
      if (!alive) { log("The homework tab was closed, stopping."); break; }
      var label = items[i].label || ("item " + (i + 1));
      log("→ " + label);
      try {
        var go = await sendToTab(tabId, { type: C.MSG.GOTO, index: i });
        if (!go || !go.ok || (go.data && go.data.ok === false)) throw new Error("could not open it");
        var r = await solveItem(tabId, settings, signal);
        state.results.push(Object.assign({ index: i }, r, { label: label }));
        if (r.score != null) state.score = r.score;
        state.done++;
        if (r.skipped) log("  · " + label + ": skipped (" + r.reason + ")");
        else if (r.error) log("  ✗ " + label + ": " + r.error);
        else log((r.allCorrect ? "  ✓ " : "  ✗ ") + label + (r.score != null ? "  (score " + r.score + ")" : ""));
      } catch (e) {
        if (e.code === "aborted") break;
        state.done++;
        log("  ✗ " + label + ": " + String((e && e.message) || e));
        if (STOPS_RUN[e.code]) break;
      }
      broadcast({ type: C.MSG.PROGRESS, state: snapshot() });
      if (!signal.aborted) await sleep(settings.solveDelayMs);
    }
    log((signal.aborted ? "Stopped. " : "Finished. ") + state.done + "/" + state.total + " items processed.");
  }

  function solveAll(asking) {
    return withJob(asking, async function (tabId, settings, signal, handOff) {
      if (!settings.apiKey) return { ok: false, error: "Add your OpenRouter API key in Settings first." };
      var list = await sendToTab(tabId, { type: C.MSG.LIST_ITEMS });
      var items = (list && list.data) || [];
      if (!items.length) return { ok: false, error: "No homework items found on this page." };
      state.total = items.length;
      log("Found " + items.length + " items. Starting…");
      handOff(runLoop(tabId, items, settings, signal)); // progress streams as events
      return { ok: true, started: true, total: items.length };
    });
  }

  // Streaming hint / explain / check. Closing the port cancels the request.
  chrome.runtime.onConnect.addListener(function (port) {
    if (port.name !== C.TUTOR_PORT || !port.sender || port.sender.id !== chrome.runtime.id) return;
    var ctl = new AbortController();
    var release = hold();
    var open = true;
    function send(m) { if (open) try { port.postMessage(m); } catch (e) {} }
    port.onDisconnect.addListener(function () { open = false; ctl.abort(); });
    port.onMessage.addListener(async function (req) {
      try {
        var settings = await OR.getSettings();
        var problem = Object.assign({}, req.problem);
        var figureSkipped = false;
        if (!settings.useVision) { figureSkipped = !!problem.hasFigure; problem.figures = []; }
        var opts = { settings: settings, signal: ctl.signal, onDelta: function (d) { send({ delta: d }); } };
        if (problem.figures && problem.figures.length) opts.forceModels = [settings.visionModel].concat(settings.fallbacks || []);
        var out = await OR.chat(P.buildTutor(req.mode, problem, req.mine, req.hints), opts);
        send({ done: true, truncated: out.truncated, figureSkipped: figureSkipped });
      } catch (e) {
        send({ error: String((e && e.message) || e) });
      } finally {
        release();
      }
    });
  });

  // What the popup uses to pull the on-screen problem into its text box.
  async function pageProblem() {
    var tab = await findPortalTab();
    if (!tab) return { ok: false, error: "Open your homework page first." };
    return sendToTab(tab.id, { type: C.MSG.SCRAPE });
  }

  async function status() {
    var settings = await OR.getSettings();
    var stored = await chrome.storage.local.get(C.STORE.HUD_COLLAPSED);
    return { ok: true, hasKey: !!settings.apiKey, collapsed: !!stored[C.STORE.HUD_COLLAPSED], state: snapshot() };
  }

  chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
    if (!msg || !sender || sender.id !== chrome.runtime.id) return;
    // A tab that is not one of our own pages is the panel on the portal.
    var asking = sender.tab && String(sender.tab.url || sender.url || "").indexOf(C.PORTAL.slice(0, -1)) === 0 ? sender.tab : null;
    (async function () {
      try {
        switch (msg.type) {
          case C.MSG.STATUS:
            if (asking && state.tabId == null) state.tabId = asking.id;
            return sendResponse(await status());
          case C.MSG.SET_COLLAPSED:
            await chrome.storage.local.set({ [C.STORE.HUD_COLLAPSED]: !!msg.collapsed });
            return sendResponse({ ok: true });
          case C.MSG.PAGE_PROBLEM:
            return sendResponse(await pageProblem());
          case C.MSG.SOLVE_CURRENT:
            return sendResponse(await solveCurrent(asking));
          case C.MSG.SOLVE_ALL:
            return sendResponse(await solveAll(asking));
          case C.MSG.STOP:
            if (job) job.abort();
            return sendResponse({ ok: true });
          case C.MSG.OPEN_OPTIONS:
            await chrome.runtime.openOptionsPage();
            return sendResponse({ ok: true });
          default:
            return sendResponse({ ok: false, error: "unknown message: " + msg.type });
        }
      } catch (e) {
        sendResponse({ ok: false, error: String((e && e.message) || e) });
      }
    })();
    return true;
  });

  g.__FP__ = g.__FP__ || {};
  g.__FP__.background = { solveAll: solveAll, solveCurrent: solveCurrent, snapshot: snapshot };
  // First run: open a friendly setup page if there's no API key yet.
  chrome.runtime.onInstalled.addListener(function (details) {
    (async function () {
      if (details.reason !== "install") return;
      try {
        var settings = await OR.getSettings();
        if (settings.apiKey) return;
        await chrome.tabs.create({ url: chrome.runtime.getURL("src/onboarding/onboarding.html") });
      } catch (e) {}
    })();
  });

  // Keyboard shortcuts (see "commands" in manifest.json).
  if (chrome.commands && chrome.commands.onCommand) {
    chrome.commands.onCommand.addListener(function (cmd) {
      // The panel shows progress; a refused run is reported there too.
      var run = cmd === "solve-current" ? solveCurrent : cmd === "solve-all" ? solveAll : null;
      if (run) run().then(function (r) {
        var res = r && r.result;
        if (r && r.error) log(r.error);
        else if (res) log((res.label || "Item") + ": " + (res.error || res.reason || (res.allCorrect ? "correct" : "not marked correct")));
      });
    });
  }
})(typeof globalThis !== "undefined" ? globalThis : self);
