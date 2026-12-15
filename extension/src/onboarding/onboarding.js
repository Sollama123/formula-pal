/* First-run onboarding: paste + test + save the OpenRouter key, then go to the portal. */
(function () {
  "use strict";
  var C = window.__FP__.constants;
  var OR = window.__FP__.openrouter;
  var $ = function (id) { return document.getElementById(id); };

  function setResult(el, text, cls) {
    el.textContent = text;
    el.className = "result" + (cls ? " " + cls : "");
  }

  async function testAndSave() {
    var key = $("apiKey").value.trim();
    if (!key) { setResult($("testResult"), "Paste your key first.", "bad"); return; }
    setResult($("testResult"), "Testing…");
    var btn = $("testKey");
    btn.disabled = true;
    try {
      await OR.saveSettings({ apiKey: key });
      var out = await OR.testKey(key);
      setResult($("testResult"), "Works ✓ (" + out.model + ")", "ok");
    } catch (e) {
      setResult($("testResult"), "Failed: " + (e.message || e), "bad");
    } finally {
      btn.disabled = false;
    }
  }

  $("testKey").addEventListener("click", testAndSave);
  $("apiKey").addEventListener("keydown", function (e) { if (e.key === "Enter") testAndSave(); });

  // If a key is already stored, pre-fill it so "Test & save" is a single click
  // on return visits.
  (async function prefill() {
    try {
      var s = await OR.getSettings();
      if (s && s.apiKey) {
        $("apiKey").value = s.apiKey;
        setResult($("testResult"), "Key already saved — Test & save to re-check.", "");
      }
    } catch (e) { /* first run: nothing stored */ }
  })();
  $("toggleKey").addEventListener("click", function () {
    var el = $("apiKey");
    el.type = el.type === "password" ? "text" : "password";
    $("toggleKey").textContent = el.type === "password" ? "Show" : "Hide";
  });
  $("done").addEventListener("click", function () {
    chrome.tabs.create({ url: "https://student.russianschool.com/" });
    window.close();
  });
  $("advanced").addEventListener("click", function () { chrome.runtime.openOptionsPage(); });
})();
