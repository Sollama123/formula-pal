/**
 * Background service worker: orchestrates scraping, solving, filling and grading.
 */
importScripts("../common/constants.js", "openrouter.js", "prompt.js", "vision.js");

(function (g) {
  "use strict";
  var C = g.__FP__.constants;
  var OR = g.__FP__.openrouter;
  var P = g.__FP__.prompt;
  var V = g.__FP__.vision;

  var state = { running: false, stop: false, total: 0, done: 0, score: null, log: [], results: [], tabId: null };

  var keepAlive = null;
  function startKeepAlive() {
    if (keepAlive) return;
    keepAlive = setInterval(function () { chrome.runtime.getPlatformInfo(function () {}); }, 20000);
  }
  function stopKeepAlive() { if (keepAlive) { clearInterval(keepAlive); keepAlive = null; } }

  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function broadcast(msg) {
    try { chrome.runtime.sendMessage(msg).catch(function () {}); } catch (e) {}
    // Also push into the portal tab so the in-page HUD updates live.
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

  async function findPortalTab() {
    var tabs = await chrome.tabs.query({ url: "https://student.russianschool.com/*" });
    return tabs[0] || null;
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
    var messages = [
      { role: "system", content: P.buildSystem() },
      { role: "user", content: P.buildUser(problem) }
    ];
    var out = await OR.chat(messages, { settings: settings, forceModels: opts.forceModels });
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

  async function askModelVision(tabId, problem, settings) {
    var tab = await chrome.tabs.get(tabId);
    var dataUrl;
    try { dataUrl = await V.capture(tab.windowId); }
    catch (e) { throw new Error("screenshot failed: " + ((e && e.message) || e)); }
    var messages = V.buildMessages(P, problem, dataUrl);
    var out = await OR.chat(messages, { settings: settings, forceModels: V.visionChain(settings) });
    return { model: out.model, parsed: OR.parseAnswers(out.content), content: out.content };
  }

  async function solveItem(tabId, settings) {
    var scr = await sendToTab(tabId, { type: C.MSG.SCRAPE });
    if (!scr || !scr.ok) return { error: (scr && scr.error) || "scrape failed" };
    var problem = scr.data;

    if (!problem.fieldCount) {
      return { label: problem.label, skipped: true, reason: "no online answer field (paper-only?)" };
    }

    // Vision is used only when enabled AND the DOM gave us nothing to read.
    var needVision = settings.useVision && !problem.problemLatex && !problem.problemText;
    var out = needVision ? await askModelVision(tabId, problem, settings) : await askModel(problem, settings);

    if (!out.parsed || !out.parsed.answers) {
      return { label: problem.label, error: "could not parse model output", raw: String(out.content).slice(0, 200) };
    }
    var answers = out.parsed.answers;

    if (answers.length !== problem.fieldCount) {
      var corrected = await askModel(
        Object.assign({}, problem, { problemText: (problem.problemText || "") + "\n\n(You MUST return exactly " + problem.fieldCount + " answer(s).)" }),
        settings, { forceModels: [settings.model] }
      );
      if (corrected.parsed && corrected.parsed.answers && corrected.parsed.answers.length === problem.fieldCount) {
        answers = corrected.parsed.answers;
        out = corrected;
      } else {
        return { label: problem.label, error: "field-count mismatch (" + answers.length + " vs " + problem.fieldCount + ")", answers: answers };
      }
    }

    var res = await sendToTab(tabId, { type: C.MSG.FILL_GRADE, answers: answers, typing: typingParams(settings) });
    var filled = res && res.data ? res.data : res;
    var result = {
      label: problem.label,
      model: out.model,
      vision: needVision,
      answers: answers,
      grade: filled && filled.after,
      score: filled && filled.score,
      allCorrect: !!(filled && filled.allCorrect)
    };
    if (filled && filled.error) result.error = filled.error;

    // Retry once on wrong/format-error, escalating to the strongest fallbacks.
    if (settings.retryOnWrong && !result.allCorrect) {
      var strong = OR.buildChain(settings).slice(-2);
      log("↻ " + (problem.label || "item") + " not correct — retrying with " + strong.join(", "));
      var out2 = await askModel(problem, settings, { forceModels: strong });
      var a2 = out2.parsed && out2.parsed.answers;
      if (a2 && a2.length === problem.fieldCount) {
        var res2 = await sendToTab(tabId, { type: C.MSG.FILL_GRADE, answers: a2 });
        var f2 = res2 && res2.data ? res2.data : res2;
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

  async function solveCurrent() {
    var tab = await findPortalTab();
    if (!tab) return { ok: false, error: "No portal tab found. Open your homework first." };
    state.tabId = tab.id;
    await focusTab(tab.id);
    var settings = await OR.getSettings();
    var r = await solveItem(tab.id, settings);
    if (r.score != null) state.score = r.score;
    return { ok: true, result: r };
  }

  async function runLoop(tabId, items, settings) {
    for (var i = 0; i < items.length; i++) {
      if (state.stop) { log("Stopped by user."); break; }
      var alive = true;
      try { await chrome.tabs.get(tabId); } catch (e) { alive = false; }
      if (!alive) { log("portal tab was closed - stopping."); break; }
      var label = items[i].label || ("item " + (i + 1));
      log("→ " + label);
      try {
        var go = await sendToTab(tabId, { type: C.MSG.GOTO, index: i });
        if (!go || !go.ok) {
          log("  ! could not open " + label);
          state.done++;
          broadcast({ type: C.MSG.PROGRESS, state: snapshot() });
          continue;
        }
        var r = await solveItem(tabId, settings);
        state.results.push(Object.assign({ index: i, label: label }, r));
        state.done++;
        if (r.skipped) log("  · " + label + ": skipped (" + r.reason + ")");
        else if (r.error) log("  ✗ " + label + ": " + r.error);
        else log((r.allCorrect ? "  ✓ " : "  ✗ ") + label + (r.score != null ? "  (score " + r.score + ")" : ""));
        if (r.score != null) state.score = r.score;
      } catch (e) {
        state.done++;
        log("  ✗ " + label + ": " + String((e && e.message) || e));
      }
      broadcast({ type: C.MSG.PROGRESS, state: snapshot() });
      await sleep(settings.solveDelayMs);
    }
    state.running = false;
    stopKeepAlive();
    log("Done. " + state.done + "/" + state.total + " items processed." + (state.score != null ? " Final score: " + state.score : ""));
    broadcast({ type: C.MSG.PROGRESS, state: snapshot() });
  }

  async function solveAll() {
    var tab = await findPortalTab();
    if (!tab) return { ok: false, error: "No portal tab found. Open your homework first." };
    state.tabId = tab.id;
    await focusTab(tab.id);
    var settings = await OR.getSettings();
    var list = await sendToTab(tab.id, { type: C.MSG.LIST_ITEMS });
    var items = (list && list.data) || [];
    if (!items.length) return { ok: false, error: "No homework items found on this page." };
    if (state.running) return { ok: false, error: "Already running." };

    state.running = true; state.stop = false; state.total = items.length;
    state.done = 0; state.log = []; state.results = [];
    startKeepAlive();
    log("Found " + items.length + " items. Starting…");
    runLoop(tab.id, items, settings); // fire and forget; progress streams over events
    return { ok: true, started: true, total: items.length };
  }

  async function diagnostics() {
    var tab = await findPortalTab();
    if (!tab) return { ok: false, error: "No portal tab is open." };
    var reachable = await pingTab(tab.id);
    var injected = reachable;
    if (!reachable) injected = await ensureContentScript(tab.id);
    var data = null, err = null;
    if (injected) {
      try {
        var r = await chrome.tabs.sendMessage(tab.id, { type: C.MSG.DIAG });
        if (r && r.ok) data = r.data; else err = (r && r.error) || "diag failed";
      } catch (e) { err = String((e && e.message) || e); }
    } else {
      err = "content script could not be reached or injected";
    }
    var settings = await OR.getSettings();
    return {
      ok: true,
      tabId: tab.id,
      tabUrl: tab.url,
      contentScriptPresent: reachable,
      injected,
      apiKeySet: !!settings.apiKey,
      model: settings.model,
      error: err,
      page: data
    };
  }

  chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
    (async function () {
      try {
        switch (msg.type) {
          case C.MSG.GET_STATE:
            return sendResponse({ ok: true, state: snapshot() });
          case C.MSG.DIAG:
            return sendResponse(await diagnostics());
          case C.MSG.SOLVE_CURRENT:
            return sendResponse(await solveCurrent());
          case C.MSG.SOLVE_ALL:
            return sendResponse(await solveAll());
          case C.MSG.STOP:
            state.stop = true;
            return sendResponse({ ok: true });
          case C.MSG.OPEN_OPTIONS:
            try { await chrome.runtime.openOptionsPage(); } catch (e) {}
            return sendResponse({ ok: true });
          case C.MSG.SCORE: {
            var tab = await findPortalTab();
            if (!tab) return sendResponse({ ok: false, error: "no tab" });
            var s = await sendToTab(tab.id, { type: C.MSG.SCORE });
            return sendResponse(s);
          }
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
  g.__FP__.background = { solveAll: solveAll, solveCurrent: solveCurrent, diagnostics: diagnostics, snapshot: snapshot };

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
      if (cmd === "solve-current") solveCurrent();
      else if (cmd === "solve-all") solveAll();
    });
  }
})(typeof globalThis !== "undefined" ? globalThis : self);
