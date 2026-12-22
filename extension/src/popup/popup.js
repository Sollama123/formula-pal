/* Popup: help with a typed, pasted or on-page problem. */
(function () {
  "use strict";
  var C = window.__FP__.constants;
  var $ = function (id) { return document.getElementById(id); };
  var fromPage = null; // the scraped problem, while the box still shows it

  window.__FP__.tutor.mount($("tutor"), async function () {
    var text = $("problem").value.trim();
    chrome.storage.session.set({ draft: text });
    if (fromPage && text === fromPage.shown) return fromPage;
    return { text: text };
  });

  $("fromPage").addEventListener("click", async function () {
    $("pageStatus").textContent = "Reading…";
    var r = await chrome.runtime.sendMessage({ type: C.MSG.PAGE_PROBLEM });
    var p = r && r.ok && r.data;
    if (!p || (!p.problemText && !p.problemLatex && !p.hasFigure)) {
      $("pageStatus").textContent = (r && r.error) || "No problem on that page.";
      return;
    }
    var shown = p.problemLatex || p.problemText || "(a figure)";
    $("problem").value = shown;
    fromPage = {
      shown: shown, latex: p.problemLatex, text: p.problemText, figures: p.figures, hasFigure: p.hasFigure,
      mine: (p.fieldLatex || []).filter(Boolean).join(", ")
    };
    $("pageStatus").textContent = "Loaded.";
  });

  function openOptions() { chrome.runtime.openOptionsPage(); }
  $("openOptions").addEventListener("click", openOptions);
  $("warnLink").addEventListener("click", function () {
    chrome.tabs.create({ url: chrome.runtime.getURL("src/onboarding/onboarding.html") });
  });

  chrome.storage.local.get(C.STORE.SETTINGS).then(function (s) {
    $("warn").classList.toggle("hidden", !!(s[C.STORE.SETTINGS] || {}).apiKey);
  });
  // Closing the popup by accident should not lose what was typed.
  chrome.storage.session.get("draft").then(function (s) { if (s.draft && !$("problem").value) $("problem").value = s.draft; });
  $("problem").focus();
})();
