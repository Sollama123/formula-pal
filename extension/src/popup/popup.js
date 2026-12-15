/* Popup logic: talks to the background worker. */
(function () {
  "use strict";
  var C = window.__FP__.constants;
  var $ = function (id) { return document.getElementById(id); };

  function setConn(kind, text) {
    $("cdot").className = "cdot" + (kind ? " " + kind : "");
    $("pageText").textContent = text;
  }

  // --- typing-mode picker -----------------------------------------------------
  var modeBtns = {};
  (function buildModes() {
    var presets = C.ENTRY_PRESETS || {};
    Object.keys(presets).forEach(function (key) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "mode";
      b.textContent = presets[key].label || key;
      b.title = presets[key].blurb || "";
      b.dataset.mode = key;
      b.addEventListener("click", function () { saveMode(key); });
      $("modes").appendChild(b);
      modeBtns[key] = b;
    });
  })();

  function paintMode(mode) {
    mode = mode || C.DEFAULT_ENTRY_MODE;
    Object.keys(modeBtns).forEach(function (k) { modeBtns[k].classList.toggle("on", k === mode); });
  }

  async function saveMode(mode) {
    paintMode(mode);
    var s = await chrome.storage.local.get(C.STORE.SETTINGS);
    var settings = Object.assign({}, s[C.STORE.SETTINGS] || {});
    settings.entryMode = mode;
    await chrome.storage.local.set({ [C.STORE.SETTINGS]: settings });
  }

  function render(state) {
    if (!state) return;
    var total = state.total || 0, done = state.done || 0;
    var pct = total ? Math.round((done / total) * 100) : 0;
    $("barFill").style.width = pct + "%";
    $("progressText").textContent = state.running
      ? "Working\u2026 " + done + "/" + total
      : (done > 0 && total ? "Done " + done + "/" + total : "Idle");
    $("score").textContent = state.score != null ? state.score : "\u2014";
    if (state.log && state.log.length) {
      $("log").textContent = state.log.join("\n");
      $("log").scrollTop = $("log").scrollHeight;
    }
    $("solveAll").disabled = !!state.running;
    $("solveCurrent").disabled = !!state.running;
    $("stop").classList.toggle("hidden", !state.running);
    if (state.running) setConn("busy", "Solving\u2026");
  }

  async function refresh() {
    var s = await chrome.storage.local.get(C.STORE.SETTINGS);
    var settings = s[C.STORE.SETTINGS] || {};
    $("model").textContent = settings.model || C.DEFAULT_MODEL;
    $("warn").classList.toggle("hidden", !!settings.apiKey);
    paintMode(settings.entryMode || C.DEFAULT_ENTRY_MODE);

    var r = await chrome.runtime.sendMessage({ type: C.MSG.GET_STATE });
    if (r && r.state) render(r.state);

    // Is there a usable portal tab? (this also self-heals the content script)
    try {
      var d = await chrome.runtime.sendMessage({ type: C.MSG.DIAG });
      if (d && d.ok && d.page) {
        var p = d.page;
        var label = p.itemCount ? (p.itemCount + " items" + (p.label ? " \u00b7 " + p.label : "")) : "portal tab open";
        setConn("ok", label);
        if (p.score != null && !(r && r.state && r.state.score != null)) $("score").textContent = p.score;
      } else if (d && d.ok) {
        setConn("bad", (d.error || "Content script not reachable"));
      } else {
        setConn("bad", (d && d.error) || "No portal tab");
      }
    } catch (e) {
      setConn("bad", "No portal tab");
    }
  }

  chrome.runtime.onMessage.addListener(function (msg) {
    if (msg && msg.type === C.MSG.PROGRESS) {
      chrome.storage.local.get(C.STORE.SETTINGS).then(function (s) {
        s = s[C.STORE.SETTINGS] || {};
        $("model").textContent = s.model || C.DEFAULT_MODEL;
        render(msg.state);
      });
    }
  });

  $("solveAll").addEventListener("click", async function () {
    $("log").textContent = "";
    $("progressText").textContent = "Starting\u2026";
    setConn("busy", "Starting\u2026");
    var r = await chrome.runtime.sendMessage({ type: C.MSG.SOLVE_ALL });
    if (r && r.error) { $("progressText").textContent = r.error; setConn("bad", r.error); }
  });

  $("solveCurrent").addEventListener("click", async function () {
    $("progressText").textContent = "Solving current item\u2026";
    setConn("busy", "Solving\u2026");
    var r = await chrome.runtime.sendMessage({ type: C.MSG.SOLVE_CURRENT });
    if (r && r.result) {
      var res = r.result;
      if (res.allCorrect) { $("progressText").textContent = "\u2713 " + (res.label || "item") + " correct"; setConn("ok", "Correct"); }
      else if (res.skipped) { $("progressText").textContent = "Skipped: " + (res.reason || "paper-only"); setConn("bad", "Skipped"); }
      else { $("progressText").textContent = res.error || "Done \u2014 check the page"; setConn("bad", "Check the page"); }
      if (res.score != null) $("score").textContent = res.score;
    } else if (r && r.error) {
      $("progressText").textContent = r.error;
      setConn("bad", r.error);
    }
  });

  $("stop").addEventListener("click", function () {
    chrome.runtime.sendMessage({ type: C.MSG.STOP });
    $("progressText").textContent = "Stopping\u2026";
  });

  $("diagBtn").addEventListener("click", async function () {
    $("diagOut").textContent = "Checking\u2026";
    try {
      var r = await chrome.runtime.sendMessage({ type: C.MSG.DIAG });
      $("diagOut").textContent = JSON.stringify(r, null, 2);
    } catch (e) {
      $("diagOut").textContent = "Error: " + (e.message || e);
    }
  });

  function openOptions(e) { e.preventDefault(); chrome.runtime.openOptionsPage(); }
  $("openOptions").addEventListener("click", openOptions);
  $("openOptions2").addEventListener("click", openOptions);
  $("warnLink").addEventListener("click", openOptions);

  $("version").textContent = C.NAME + " v" + C.VERSION;
  refresh();
})();
