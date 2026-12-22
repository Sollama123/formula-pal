/**
 * Hint / Explain / Check. One component for the on-page panel, the popup and the
 * setup page. The reply streams over a port; closing the port cancels it.
 */
(function (g) {
  "use strict";

  var C = g.__FP__.constants;
  var T = g.__FP__.tex;

  // getProblem() resolves to { latex, text, figures, hasFigure, mine }.
  function mount(container, getProblem) {
    var doc = g.document;
    function el(tag, props, parent) {
      var n = doc.createElement(tag);
      Object.keys(props || {}).forEach(function (k) { n.setAttribute(k, props[k]); });
      (parent || container).appendChild(n);
      return n;
    }
    function button(label, parent, cls) {
      var b = el("button", { type: "button" }, parent);
      b.textContent = label;
      if (cls) b.className = cls;
      return b;
    }

    var row = el("div", { class: "row" });
    var btns = {
      hint: button("Hint", row, "primary"),
      explain: button("Explain steps", row),
      check: button("Check my answer", row)
    };
    var mine = el("input", { type: "text", class: "hidden", placeholder: "Type your answer, then press Enter", "aria-label": "Your answer" });
    var status = el("div", { class: "muted", role: "status" });
    var out = el("div", { class: "answer", "aria-live": "polite", "aria-atomic": "false", tabindex: "0" });
    var tools = el("div", { class: "row" });
    var stop = button("Stop", tools, "hidden");
    var copy = button("Copy answer", tools, "hidden");

    var port = null, hints = [], hintsFor = "", answer = "", turn = 0;

    function busy(v) {
      Object.keys(btns).forEach(function (k) { btns[k].disabled = v; });
      stop.classList.toggle("hidden", !v);
    }
    function say(text, cls) { status.textContent = text; status.className = cls || "muted"; }
    function finish() { busy(false); if (port) { port.disconnect(); port = null; } }

    async function run(mode) {
      var mineTurn = ++turn; // Stop bumps this while the problem is still being read
      busy(true);
      copy.classList.add("hidden");
      say("Reading the problem…");
      var p;
      try { p = await getProblem(); }
      catch (e) { busy(false); return say("Couldn't read the problem. Reload the page and try again.", "bad"); }
      if (mineTurn !== turn) return;
      if (!p || (!p.latex && !p.text && !(p.figures && p.figures.length))) {
        busy(false);
        return say("No problem found. Open a problem, or type one in.", "bad");
      }
      var key = (p.latex || "") + "|" + (p.text || "");
      if (key !== hintsFor) { // a different problem: forget the last one's hints and answer
        hints = []; hintsFor = key; mine.value = "";
        mine.classList.add("hidden");
        btns.hint.textContent = "Hint";
      }
      var own = mine.value.trim() || p.mine || "";
      if (mode === "check" && !own) {
        busy(false);
        mine.classList.remove("hidden");
        mine.focus();
        return say("What did you get?");
      }
      say("Thinking…");
      out.textContent = "";
      var text = "", frame = 0;
      function paint() { frame = 0; T.renderRich(out, text); out.scrollTop = out.scrollHeight; }
      try {
        port = g.chrome.runtime.connect({ name: C.TUTOR_PORT });
      } catch (e) {
        busy(false);
        return say("Formula Pal was updated. Reload this page.", "bad");
      }
      port.onMessage.addListener(function (m) {
        if (m.delta) {
          text += m.delta;
          say("");
          if (!frame) frame = setTimeout(paint, 60);
          return;
        }
        clearTimeout(frame);
        paint();
        if (m.error) say(m.error, "bad");
        else {
          if (mode === "hint") {
            hints.push(text);
            btns.hint.textContent = "Another hint";
          }
          answer = mode === "explain" ? T.finalAnswer(text) : "";
          copy.classList.toggle("hidden", !answer);
          say(m.truncated ? "The reply was cut off. Try again, or pick another model in Settings." :
            m.figureSkipped ? "The figure was not sent (turned off in Settings)." : "", m.truncated ? "bad" : "");
        }
        finish();
      });
      port.onDisconnect.addListener(function () {
        port = null;
        busy(false);
        say("The connection was lost. Try again.", "bad");
      });
      port.postMessage({ mode: mode, problem: p, mine: own, hints: mode === "hint" ? hints : [] });
    }

    Object.keys(btns).forEach(function (mode) {
      btns[mode].addEventListener("click", function (e) { if (e.isTrusted) run(mode); });
    });
    mine.addEventListener("keydown", function (e) { if (e.isTrusted && e.key === "Enter") run("check"); });
    stop.addEventListener("click", function () { turn++; finish(); say("Stopped."); });
    copy.addEventListener("click", function () {
      g.navigator.clipboard.writeText(answer).then(
        function () { say("Copied " + answer, "ok"); },
        function () { say("Couldn't copy. Select the text instead.", "bad"); });
    });
    return { run: run };
  }

  g.__FP__.tutor = { mount: mount };
})(typeof globalThis !== "undefined" ? globalThis : self);
