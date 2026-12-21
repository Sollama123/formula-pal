/* First run: paste, test and save the key, then try a problem. */
(function () {
  "use strict";
  var OR = window.__FP__.openrouter;
  var $ = function (id) { return document.getElementById(id); };

  function setResult(text, cls) {
    $("testResult").textContent = text;
    $("testResult").className = cls || "";
  }

  async function testAndSave() {
    var key = $("apiKey").value.trim();
    if (!key) return setResult("Paste your key first.", "bad");
    setResult("Testing…");
    $("testKey").disabled = true;
    try {
      await OR.testKey(key);
      await OR.saveSettings({ apiKey: key });
      setResult("Key works and is saved.", "ok");
    } catch (e) {
      setResult(e.message || String(e), "bad");
    } finally {
      $("testKey").disabled = false;
    }
  }

  $("testKey").addEventListener("click", testAndSave);
  $("apiKey").addEventListener("keydown", function (e) { if (e.key === "Enter") testAndSave(); });
  // A pasted key is the whole step: test it straight away.
  $("apiKey").addEventListener("paste", function () { setTimeout(testAndSave, 0); });
  $("toggleKey").addEventListener("click", function () {
    var el = $("apiKey");
    el.type = el.type === "password" ? "text" : "password";
    $("toggleKey").textContent = el.type === "password" ? "Show" : "Hide";
  });
  $("done").addEventListener("click", function () {
    chrome.tabs.create({ url: "https://student.russianschool.com/" });
  });
  $("advanced").addEventListener("click", function () { chrome.runtime.openOptionsPage(); });

  window.__FP__.tutor.mount($("tutor"), async function () { return { text: $("problem").value.trim() }; });

  OR.getSettings().then(function (s) {
    if (!s.apiKey) return;
    $("apiKey").value = s.apiKey;
    setResult("A key is already saved.");
  });
})();
