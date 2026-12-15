/**
 * In-page floating panel ("HUD").
 *
 * The whole point: you should be able to use Formula Pal WITHOUT opening the
 * toolbar popup. One obvious button, live progress, the score, and a nudge to add
 * your API key — all inside a shadow root so the portal's stylesheet can't touch it and
 * ours can't leak out.
 *
 * Runs in the ISOLATED world (it needs chrome.runtime). Idempotent: safe to
 * re-inject after an extension reload.
 */
(function () {
  "use strict";

  if (window.__fpHudInstalled) return;
  window.__fpHudInstalled = true;

  var C = window.__FP__.constants;

  // --- main-world bridge (same window.postMessage protocol content.js uses) ---
  var seq = 0;
  var pending = {};
  // Distinct token so the HUD's requests can't be confused with content.js's
  // (both number from 1 on the same channel). The MAIN world echoes `src`.
  var SRC = "fp-hud";
  window.addEventListener("message", function (ev) {
    if (ev.source !== window) return;
    var d = ev.data;
    if (!d || d.__fpRes !== true) return;
    if (d.src !== SRC) return;
    var cb = pending[d.id];
    if (!cb) return;
    delete pending[d.id];
    if (d.ok) cb.resolve(d.data);
    else cb.reject(new Error(d.error || "main-world error"));
  });
  function callMain(op, payload, timeoutMs) {
    timeoutMs = timeoutMs || 15000;
    return new Promise(function (resolve, reject) {
      var id = ++seq;
      pending[id] = { resolve: resolve, reject: reject };
      window.postMessage({ __fpReq: true, id: id, op: op, payload: payload || {}, src: SRC }, "*");
      setTimeout(function () {
        if (pending[id]) { delete pending[id]; reject(new Error("timeout: " + op)); }
      }, timeoutMs);
    });
  }

  // --- shadow DOM scaffolding -------------------------------------------------
  var host = document.createElement("div");
  host.id = "formula-pal-hud-host";
  host.setAttribute("data-fp-hud", "1");
  host.style.cssText =
    "position:fixed;right:18px;bottom:18px;z-index:2147483647;margin:0;padding:0;border:0;";
  var root = host.attachShadow({ mode: "open" });

  var CSS = [
    ":host{all:initial}",
    "*{box-sizing:border-box}",
    ".wrap{font:13px/1.45 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#e8edf7}",
    ".card{width:266px;background:#0f1420;border:1px solid #26304a;border-radius:14px;box-shadow:0 12px 40px rgba(0,0,0,.45);overflow:hidden}",
    ".head{display:flex;align-items:center;gap:8px;padding:11px 12px;background:linear-gradient(180deg,#171e2e,#141a28);border-bottom:1px solid #26304a;cursor:default}",
    ".logo{width:11px;height:11px;border-radius:50%;background:linear-gradient(135deg,#4f8cff,#9d7bff);box-shadow:0 0 10px #4f8cff;flex:0 0 auto}",
    ".title{font-weight:700;letter-spacing:.2px;flex:1 1 auto}",
    ".icon{all:unset;cursor:pointer;color:#8b97b0;font-size:16px;line-height:1;padding:2px 6px;border-radius:6px}",
    ".icon:hover{color:#e8edf7;background:#1e2740}",
    ".body{padding:12px}",
    ".hidden{display:none!important}",
    ".nudge{display:flex;align-items:center;gap:6px;background:rgba(251,191,36,.12);border:1px solid rgba(251,191,36,.4);color:#fbbf24;border-radius:9px;padding:7px 9px;margin-bottom:10px;font-size:12px}",
    ".nudge span{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
    ".nudge button{all:unset;cursor:pointer;color:#fbbf24;font-weight:700;margin-left:auto;white-space:nowrap}",
    ".statusrow{display:flex;align-items:center;gap:7px;margin-bottom:9px;min-height:18px}",
    ".statusdot{width:8px;height:8px;border-radius:50%;background:#8b97b0;flex:0 0 auto}",
    ".statusdot.busy{background:#4f8cff;animation:pulse 1s infinite}",
    ".statusdot.ok{background:#34d399}",
    ".statusdot.bad{background:#f87171}",
    "@keyframes pulse{0%{opacity:1}50%{opacity:.35}100%{opacity:1}}",
    ".status{flex:1 1 auto;color:#c6d2ea;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
    ".score{font-weight:700;color:#34d399;background:rgba(52,211,153,.12);border:1px solid rgba(52,211,153,.35);border-radius:99px;padding:1px 8px;font-size:12px;flex:0 0 auto}",
    ".bar{height:6px;background:#171e2e;border:1px solid #26304a;border-radius:99px;overflow:hidden;margin-bottom:11px}",
    ".fill{height:100%;width:0%;background:linear-gradient(90deg,#4f8cff,#9d7bff);transition:width .3s ease}",
    ".btns{display:grid;gap:8px}",
    ".btn{all:unset;cursor:pointer;text-align:center;border:1px solid #26304a;border-radius:10px;padding:10px 12px;font-weight:600;color:#e8edf7;background:#1e2740;transition:border-color .15s,transform .05s}",
    ".btn:hover{border-color:#4f8cff}",
    ".btn:active{transform:translateY(1px)}",
    ".btn[disabled]{opacity:.5;cursor:default}",
    ".btn.primary{background:linear-gradient(135deg,#4f8cff,#2f6bdb);border-color:transparent}",
    ".btn.stop{background:transparent;color:#f87171;border-color:rgba(248,113,113,.4)}",
    ".log{margin-top:9px;max-height:96px;overflow:auto;background:#0b0f18;border:1px solid #26304a;border-radius:8px;padding:7px 8px;font:11px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;color:#8b97b0;white-space:pre-wrap}",
    ".log:empty{display:none}",
    ".foot{margin-top:9px;display:flex;justify-content:space-between;align-items:center;font-size:11px;color:#8b97b0}",
    ".foot a{all:unset;cursor:pointer;color:#8b97b0}",
    ".foot a:hover{color:#e8edf7}",
    // typing-mode segmented control
    ".modes{display:flex;align-items:center;gap:5px;margin-top:9px}",
    ".modes .lbl{font-size:11px;color:#8b97b0;margin-right:auto}",
    ".mode{all:unset;cursor:pointer;font-size:11px;font-weight:600;color:#8b97b0;border:1px solid #26304a;border-radius:999px;padding:4px 10px;transition:color .15s,border-color .15s,background .15s}",
    ".mode:hover{color:#e8edf7;border-color:#4f8cff}",
    ".mode.on{color:#fff;background:linear-gradient(135deg,#4f8cff,#2f6bdb);border-color:transparent}",
    ".mode[disabled]{opacity:.45;cursor:default}",
    // collapsed pill
    ".pill{all:unset;cursor:pointer;display:flex;align-items:center;gap:8px;background:#0f1420;border:1px solid #26304a;border-radius:99px;padding:9px 14px 9px 10px;box-shadow:0 10px 30px rgba(0,0,0,.45);font:700 13px/1 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#e8edf7}",
    ".pill .logo{width:12px;height:12px}",
    ".pill .pill-status{font-weight:600;color:#8b97b0;max-width:120px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}"
  ].join("\n");

  root.innerHTML =
    '<div class="wrap">' +
    '  <div class="card" id="card">' +
    '    <div class="head">' +
    '      <span class="logo"></span>' +
    '      <span class="title">Formula Pal</span>' +
    '      <button class="icon" id="min" title="Hide">&#8211;</button>' +
    "    </div>" +
    '    <div class="body">' +
    '      <div class="nudge hidden" id="nudge">' +
    "        <span>Add your API key to start</span>" +
    '        <button id="setkey">Settings&nbsp;&rarr;</button>' +
    "      </div>" +
    '      <div class="statusrow">' +
    '        <span class="statusdot" id="dot"></span>' +
    '        <span class="status" id="status">Ready</span>' +
    '        <span class="score hidden" id="score"></span>' +
    "      </div>" +
    '      <div class="bar"><div class="fill" id="fill"></div></div>' +
    '      <div class="btns">' +
    '        <button class="btn primary" id="all">&#10024;&nbsp; Solve whole homework</button>' +
    '        <button class="btn" id="one">Solve this item</button>' +
    '        <button class="btn stop hidden" id="stop">Stop</button>' +
    "      </div>" +
    '      <div class="modes" id="modes" role="group" aria-label="Typing mode">' +
    '        <span class="lbl">Typing</span>' +
    "      </div>" +
    '      <div class="log" id="log"></div>' +
    '      <div class="foot"><span id="ver"></span><a id="settings">Settings</a></div>' +
    "    </div>" +
    "  </div>" +
    '  <button class="pill hidden" id="pill" title="Show Formula Pal">' +
    '    <span class="logo"></span><span>Formula Pal</span>' +
    '    <span class="pill-status" id="pstatus"></span>' +
    "  </button>" +
    "</div>";

  var $ = function (id) { return root.getElementById(id); };

  // Apply styles via a constructed stylesheet — adopted stylesheets are exempt
  // from the page's Content-Security-Policy (inline <style> can be blocked).
  try {
    var sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS);
    root.adoptedStyleSheets = [sheet];
  } catch (e) {
    var st = document.createElement("style");
    st.textContent = CSS;
    root.appendChild(st);
  }

  var el = {
    card: $("card"), pill: $("pill"), min: $("min"),
    nudge: $("nudge"), setkey: $("setkey"),
    dot: $("dot"), status: $("status"), score: $("score"),
    fill: $("fill"), all: $("all"), one: $("one"), stop: $("stop"),
    log: $("log"), ver: $("ver"), settings: $("settings"), pstatus: $("pstatus"),
    modes: $("modes")
  };

  // --- typing mode segmented control -----------------------------------------
  // Presets live in constants.js (name/blurb/numbers). We only render labels and
  // persist the chosen key; the background resolves it into concrete timings.
  var modeBtns = {};
  (function buildModes() {
    var presets = C.ENTRY_PRESETS || {};
    Object.keys(presets).forEach(function (key) {
      var b = document.createElement("button");
      b.className = "mode";
      b.type = "button";
      b.textContent = presets[key].label || key;
      b.title = presets[key].blurb || "";
      b.dataset.mode = key;
      b.addEventListener("click", function () { chooseMode(key); });
      el.modes.appendChild(b);
      modeBtns[key] = b;
    });
  })();

  function paintMode(mode) {
    mode = mode || C.DEFAULT_ENTRY_MODE;
    Object.keys(modeBtns).forEach(function (k) {
      modeBtns[k].classList.toggle("on", k === mode);
    });
    el.modes.dataset.current = mode;
  }

  function chooseMode(mode) {
    paintMode(mode);
    readSettings(function (s) {
      s.entryMode = mode;
      try { chrome.storage.local.set({ [C.STORE.SETTINGS]: s }); } catch (e) {}
    });
  }

  // Read the stored settings object, then hand back a copy the caller can patch.
  function readSettings(cb) {
    try {
      chrome.storage.local.get(C.STORE.SETTINGS).then(function (got) {
        cb(Object.assign({}, (got && got[C.STORE.SETTINGS]) || {}));
      }, function () { cb({}); });
    } catch (e) { cb({}); }
  }

  var last = { total: 0, done: 0, running: false };
  var collapsed = false;

  function setCollapsed(v) {
    collapsed = v;
    el.card.classList.toggle("hidden", v);
    el.pill.classList.toggle("hidden", !v);
    try {
      var o = {}; o[C.STORE.HUD_COLLAPSED] = v;
      chrome.storage.local.set(o);
    } catch (e) {}
  }

  function setDot(kind, text) {
    el.dot.className = "statusdot" + (kind ? " " + kind : "");
    if (text != null) { el.status.textContent = text; el.pstatus.textContent = text; }
  }
  function showScore(score) {
    if (score == null) { el.score.classList.add("hidden"); return; }
    el.score.textContent = "Score " + score;
    el.score.classList.remove("hidden");
  }
  function renderProgress(state) {
    if (!state) return;
    last.running = !!state.running;
    last.total = state.total || 0;
    last.done = state.done || 0;
    var pct = last.total ? Math.round((last.done / last.total) * 100) : 0;
    el.fill.style.width = pct + "%";
    el.all.disabled = last.running;
    el.one.disabled = last.running;
    el.stop.classList.toggle("hidden", !last.running);
    if (last.running) setDot("busy", "Working\u2026 " + last.done + "/" + last.total);
    else if (last.total && last.done >= last.total) setDot("ok", "Done \u2014 " + last.done + "/" + last.total);
    if (state.score != null) showScore(state.score);
    if (state.log && state.log.length) {
      el.log.textContent = state.log.slice(-8).join("\n");
      el.log.scrollTop = el.log.scrollHeight;
    }
  }

  // --- actions ---------------------------------------------------------------
  function showReload() {
    if (el.all.dataset.reload) return;
    el.all.dataset.reload = "1";
    setDot("bad", "Extension updated - reload the page");
    el.pstatus.textContent = "Reload";
    var fresh = el.all.cloneNode(true);
    fresh.classList.remove("primary");
    fresh.textContent = "\u21bb  Reload page";
    el.all.replaceWith(fresh);
    el.all = fresh;
    fresh.addEventListener("click", function () { location.reload(); });
  }

  function send(type) {
    try {
      return chrome.runtime.sendMessage({ type: type }).catch(function (e) {
        var m = String((e && e.message) || e);
        if (/context invalidated|extension context/i.test(m)) showReload();
        return { ok: false, error: m };
      });
    } catch (e) {
      // sendMessage throws synchronously once the extension context is gone.
      showReload();
      return Promise.resolve({ ok: false, error: String((e && e.message) || e) });
    }
  }

  el.all.addEventListener("click", async function () {
    setDot("busy", "Starting\u2026");
    var r = await send(C.MSG.SOLVE_ALL);
    if (el.all.dataset.reload) return; // extension context is gone; reload prompt is showing
    if (!r || !r.ok) setDot("bad", (r && r.error) || "Could not start");
  });
  el.one.addEventListener("click", async function () {
    setDot("busy", "Solving this item\u2026");
    el.all.disabled = true; el.one.disabled = true;
    var r = await send(C.MSG.SOLVE_CURRENT);
    if (el.all.dataset.reload) return; // extension context is gone; reload prompt is showing
    el.all.disabled = false; el.one.disabled = false;
    if (r && r.result) {
      var res = r.result;
      if (res.skipped) setDot("bad", "Skipped \u2014 " + (res.reason || "paper-only"));
      else if (res.error) setDot("bad", res.error);
      else if (res.allCorrect) setDot("ok", "\u2713 " + (res.label || "item") + " correct");
      else setDot("bad", (res.label || "item") + " \u2014 check the page");
      if (res.score != null) showScore(res.score);
    } else if (r && r.error) {
      setDot("bad", r.error);
    }
  });
  el.stop.addEventListener("click", function () { send(C.MSG.STOP); setDot(null, "Stopping\u2026"); });

  el.min.addEventListener("click", function () { setCollapsed(true); });
  el.pill.addEventListener("click", function () { setCollapsed(false); });
  function openOptions(e) { e.preventDefault(); send(C.MSG.OPEN_OPTIONS); }
  el.setkey.addEventListener("click", openOptions);
  el.settings.addEventListener("click", openOptions);

  // --- boot ------------------------------------------------------------------
  chrome.runtime.onMessage.addListener(function (msg) {
    if (msg && msg.type === C.MSG.PROGRESS) renderProgress(msg.state);
  });

  // Ask the page where we are and update the idle status line.
  async function probeReady() {
    if (last.running) return; // don't stomp progress
    try {
      var d = await callMain("diag", {}, 4000);
      if (d && d.itemCount) {
        setDot(null, "Ready \u2014 " + d.itemCount + " items" + (d.label ? " \u00b7 on " + d.label : ""));
      } else {
        setDot(null, "Open today's homework to begin");
      }
      if (d && d.score != null) showScore(d.score);
    } catch (e) {
      setDot(null, "Ready");
    }
  }

  (async function boot() {
    el.ver.textContent = "v" + C.VERSION;

    // Restore the collapsed state the user last chose.
    try {
      var got = await chrome.storage.local.get(C.STORE.HUD_COLLAPSED);
      if (got && got[C.STORE.HUD_COLLAPSED]) setCollapsed(true);
    } catch (e) {}

    await probeReady();

    // Already running (e.g. the HUD was re-injected mid-run)?
    try {
      var r = await send(C.MSG.GET_STATE);
      if (r && r.state) renderProgress(r.state);
    } catch (e) {}

    // Show/hide the API-key nudge and reflect the saved typing mode.
    try {
      var s = await chrome.storage.local.get(C.STORE.SETTINGS);
      var settings = s[C.STORE.SETTINGS] || {};
      el.nudge.classList.toggle("hidden", !!settings.apiKey);
      paintMode(settings.entryMode || C.DEFAULT_ENTRY_MODE);
    } catch (e) {
      paintMode(C.DEFAULT_ENTRY_MODE);
    }

    // the portal is a single-page app: re-probe when the URL changes (item/homework nav).
    var lastUrl = location.href;
    setInterval(function () {
      if (location.href !== lastUrl) {
        lastUrl = location.href;
        probeReady();
      }
    }, 1500);
  })();

  document.documentElement.appendChild(host);
})();
