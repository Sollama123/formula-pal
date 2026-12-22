/**
 * In-page panel: hint / explain / check for the problem on screen, plus the
 * answering actions. Closed shadow root, so page scripts can neither restyle it
 * nor click its buttons. Runs in the ISOLATED world. Safe to re-inject.
 */
(function () {
  "use strict";

  if (window.__fpHudInstalled) return;
  window.__fpHudInstalled = true;

  var C = window.__FP__.constants;
  var callMain = window.__FP__.callMain;

  var old = document.getElementById("formula-pal-hud-host");
  if (old) old.remove(); // left behind by a previous install of the extension

  var host = document.createElement("div");
  host.id = "formula-pal-hud-host";
  host.style.cssText = "position:fixed;right:0;bottom:0;z-index:2147483647;";
  var root = host.attachShadow({ mode: "closed" });
  window.__FP__.ui.adopt(root);
  // Typing in the panel must not trigger the page's keyboard shortcuts.
  ["keydown", "keyup", "keypress"].forEach(function (t) {
    host.addEventListener(t, function (e) { e.stopPropagation(); });
  });

  root.innerHTML =
    '<div class="ui">' +
    '  <section class="panel" id="card" aria-label="Formula Pal">' +
    '    <div class="head"><span>Formula Pal</span><button type="button" class="link" id="min">Hide</button></div>' +
    '    <div class="notice hidden" id="nudge">Add your OpenRouter API key to start. <button type="button" class="link" id="setkey">Open Settings</button></div>' +
    '    <div class="muted" id="where"></div>' +
    '    <div id="tutor"></div>' +
    "    <details>" +
    "      <summary>Enter answers</summary>" +
    '      <p class="muted">These type the model\'s answers into the page and press Grade. Models make mistakes, and using them on graded work may break your school\'s rules.</p>' +
    '      <div class="row">' +
    '        <button type="button" id="one">Answer this item</button>' +
    '        <button type="button" id="all">Answer every item</button>' +
    '        <button type="button" id="stop" class="hidden">Stop</button>' +
    "      </div>" +
    "    </details>" +
    '    <div class="muted" id="status" role="status"></div>' +
    '    <div class="bar hidden" id="bar"><div id="fill"></div></div>' +
    '    <pre class="log" id="log"></pre>' +
    '    <div class="row"><button type="button" class="link" id="settings">Settings</button></div>' +
    "  </section>" +
    '  <button type="button" class="pill hidden" id="pill">Formula Pal</button>' +
    "</div>";

  var $ = function (id) { return root.getElementById(id); };
  var running = false;

  function setStatus(text, cls) {
    $("status").textContent = text;
    $("status").className = cls || "muted";
  }

  function send(msg) {
    var gone = function (e) {
      var m = String((e && e.message) || e);
      if (/context invalidated|extension context/i.test(m)) m = "Formula Pal was updated. Reload this page.";
      return { ok: false, error: m };
    };
    try { return chrome.runtime.sendMessage(msg).catch(gone); }
    catch (e) { return Promise.resolve(gone(e)); } // thrown once the extension context is gone
  }

  window.__FP__.tutor.mount($("tutor"), async function () {
    var p = await callMain("scrape", {}, 15000);
    return {
      latex: p.problemLatex, text: p.problemText, figures: p.figures, hasFigure: p.hasFigure,
      mine: (p.fieldLatex || []).filter(Boolean).join(", ")
    };
  });

  function setRunning(v) {
    running = v;
    $("one").disabled = v;
    $("all").disabled = v;
    $("stop").classList.toggle("hidden", !v);
  }

  function renderProgress(state) {
    if (!state) return;
    setRunning(!!state.running);
    var whole = state.total > 0;
    $("bar").classList.toggle("hidden", !whole);
    if (whole) $("fill").style.width = Math.round((state.done / state.total) * 100) + "%";
    if (state.running) setStatus(whole ? "Working… " + state.done + "/" + state.total : "Working…");
    else if (whole) setStatus("Processed " + state.done + "/" + state.total + (state.score != null ? ". Score " + state.score : ""));
    $("log").textContent = (state.log || []).slice(-8).join("\n");
    $("log").scrollTop = $("log").scrollHeight;
  }

  function report(res) {
    var name = res.label || "This item";
    if (res.skipped) setStatus(name + " skipped: " + res.reason, "bad");
    else if (res.error) setStatus(name + ": " + res.error, "bad");
    else if (res.allCorrect) setStatus(name + " is correct.", "ok");
    else setStatus(name + " was not marked correct. Check the page.", "bad");
  }

  async function answer(type) {
    setRunning(true);
    setStatus("Working…");
    var r = await send({ type: type });
    if (r && r.started) return; // progress events take over
    setRunning(false);
    if (r && r.result) report(r.result);
    else setStatus((r && r.error) || "Could not start.", "bad");
  }

  // isTrusted: only real clicks may spend credit or submit answers.
  $("one").addEventListener("click", function (e) { if (e.isTrusted) answer(C.MSG.SOLVE_CURRENT); });
  var armed = 0;
  $("all").addEventListener("click", function (e) {
    if (!e.isTrusted) return;
    if (!armed) { // submitting a whole homework can't be undone: ask once
      $("all").textContent = "Submit all? Click again";
      armed = setTimeout(function () { armed = 0; $("all").textContent = "Answer every item"; }, 4000);
      return;
    }
    clearTimeout(armed);
    armed = 0;
    $("all").textContent = "Answer every item";
    answer(C.MSG.SOLVE_ALL);
  });
  $("stop").addEventListener("click", function () { setStatus("Stopping…"); send({ type: C.MSG.STOP }); });

  function setCollapsed(v) {
    $("card").classList.toggle("hidden", v);
    $("pill").classList.toggle("hidden", !v);
  }
  function choose(v) {
    setCollapsed(v);
    $(v ? "pill" : "min").focus();
    send({ type: C.MSG.SET_COLLAPSED, collapsed: v });
  }
  $("min").addEventListener("click", function () { choose(true); });
  $("pill").addEventListener("click", function () { choose(false); });
  host.addEventListener("keydown", function (e) { if (e.key === "Escape") choose(true); });
  function openOptions() { send({ type: C.MSG.OPEN_OPTIONS }); }
  $("setkey").addEventListener("click", openOptions);
  $("settings").addEventListener("click", openOptions);

  chrome.runtime.onMessage.addListener(function (msg) {
    if (msg && msg.type === C.MSG.PROGRESS) renderProgress(msg.state);
  });

  async function probe() {
    try {
      var d = await callMain("diag", {}, 4000);
      $("where").textContent = d.hasSubproblem
        ? "Working on " + (d.label || "the problem on screen")
        : "Open a problem to get help with it.";
    } catch (e) { $("where").textContent = ""; }
  }

  async function sync() {
    var s = await send({ type: C.MSG.STATUS });
    if (!s || !s.ok) return;
    $("nudge").classList.toggle("hidden", s.hasKey);
    setCollapsed(s.collapsed);
    if (s.state.running) renderProgress(s.state);
    probe();
  }

  // No polling: the portal is a single-page app, so follow its history changes,
  // and refresh when the student comes back to the panel or the tab.
  if (window.navigation) {
    window.navigation.addEventListener("currententrychange", function () { setTimeout(probe, 800); });
  }
  $("card").addEventListener("pointerenter", probe);
  document.addEventListener("visibilitychange", function () { if (!document.hidden && !running) sync(); });

  document.documentElement.appendChild(host);
  sync();
  setTimeout(probe, 2000); // the app may render its problem after document_idle
})();
