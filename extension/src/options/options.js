/* Options page logic. */
(function () {
  "use strict";
  var C = window.__FP__.constants;
  var OR = window.__FP__.openrouter;
  var $ = function (id) { return document.getElementById(id); };

  function setResult(el, text, cls) {
    el.textContent = text;
    el.className = "test-result" + (cls ? " " + cls : "");
  }

  // --- typing-mode picker -----------------------------------------------------
  // Presets come from constants.js. The chosen key is the only thing we store;
  // the background resolves it into concrete timings at solve time.
  var modeKey = C.DEFAULT_ENTRY_MODE;
  function buildModes() {
    var grid = $("modegrid");
    var presets = C.ENTRY_PRESETS || {};
    Object.keys(presets).forEach(function (key) {
      var p = presets[key];
      var b = document.createElement("button");
      b.type = "button";
      b.className = "modeopt";
      b.dataset.mode = key;
      var t = document.createElement("b"); t.textContent = p.label || key;
      var s = document.createElement("span"); s.textContent = p.blurb || "";
      b.appendChild(t); b.appendChild(s);
      b.addEventListener("click", function () { selectMode(key); });
      grid.appendChild(b);
    });
  }
  function selectMode(key) {
    modeKey = key;
    document.querySelectorAll("#modegrid .modeopt").forEach(function (b) {
      b.classList.toggle("on", b.dataset.mode === key);
    });
  }

  async function load() {
    var s = await OR.getSettings();
    $("apiKey").value = s.apiKey || "";
    $("model").value = s.model || C.DEFAULT_MODEL;
    $("fallbacks").value = (s.fallbacks || C.DEFAULT_FALLBACKS).join("\n");
    $("visionModel").value = s.visionModel || C.VISION_MODEL;
    $("retryOnWrong").checked = !!s.retryOnWrong;
    $("useVision").checked = !!s.useVision;
    $("solveDelayMs").value = s.solveDelayMs != null ? s.solveDelayMs : 1200;
    selectMode(s.entryMode || C.DEFAULT_ENTRY_MODE);
    $("version").textContent = "v" + C.VERSION;
  }

  async function save() {
    var patch = {
      apiKey: $("apiKey").value.trim(),
      model: $("model").value.trim() || C.DEFAULT_MODEL,
      fallbacks: $("fallbacks").value.split("\n").map(function (x) { return x.trim(); }).filter(Boolean),
      visionModel: $("visionModel").value.trim() || C.VISION_MODEL,
      retryOnWrong: $("retryOnWrong").checked,
      useVision: $("useVision").checked,
      entryMode: modeKey,
      solveDelayMs: parseInt($("solveDelayMs").value, 10) || 0
    };
    await OR.saveSettings(patch);
    setResult($("saveResult"), "Saved ✓", "ok");
    setTimeout(function () { $("saveResult").textContent = ""; }, 2000);
  }

  async function testKey() {
    var key = $("apiKey").value.trim();
    if (!key) { setResult($("testResult"), "Enter a key first.", "bad"); return; }
    setResult($("testResult"), "Testing…");
    try {
      await OR.saveSettings({ apiKey: key });
      var typed = $("model").value.trim();
      var out = await OR.testKey(key, typed ? { settings: { model: typed } } : undefined);
      setResult($("testResult"), "Works ✓ (" + out.model + ")", "ok");
    } catch (e) {
      setResult($("testResult"), "Failed: " + (e.message || e), "bad");
    }
  }

  async function reset() {
    if (!window.confirm("Reset model, fallbacks and behavior settings to their defaults?\n\nYour API key is kept.")) return;
    var patch = {
      model: C.DEFAULT_MODEL,
      fallbacks: C.DEFAULT_FALLBACKS.slice(),
      visionModel: C.VISION_MODEL,
      retryOnWrong: true,
      useVision: false,
      entryMode: C.DEFAULT_ENTRY_MODE,
      solveDelayMs: 1200
    };
    await OR.saveSettings(patch);
    await load();
    setResult($("saveResult"), "Restored defaults ✓", "ok");
    setTimeout(function () { $("saveResult").textContent = ""; }, 2000);
  }

  async function fillModelList() {
    try {
      var models = await OR.listModels();
      var dl = $("modelList");
      models.slice(0, 400).forEach(function (m) {
        var o = document.createElement("option");
        o.value = m.id; o.label = m.name;
        dl.appendChild(o);
      });
    } catch (e) { /* offline is fine */ }
  }

  $("save").addEventListener("click", save);
  $("reset").addEventListener("click", reset);
  $("testKey").addEventListener("click", testKey);
  $("shortcutsLink").addEventListener("click", function (e) {
    e.preventDefault();
    try { chrome.tabs.create({ url: "chrome://extensions/shortcuts" }); }
    catch (err) { /* ignore */ }
  });

  // Show Ctrl instead of ⌘ on Windows/Linux.
  (function fixKeyLabels() {
    var isMac = /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);
    if (isMac) return;
    document.querySelectorAll("kbd[data-other]").forEach(function (k) {
      k.textContent = k.getAttribute("data-other");
    });
  })();
  $("toggleKey").addEventListener("click", function () {
    var el = $("apiKey");
    el.type = el.type === "password" ? "text" : "password";
    $("toggleKey").textContent = el.type === "password" ? "Show" : "Hide";
  });
  document.querySelectorAll(".chip").forEach(function (ch) {
    ch.addEventListener("click", function () { $("model").value = ch.dataset.model; });
  });

  buildModes();
  load();
  fillModelList();
})();
