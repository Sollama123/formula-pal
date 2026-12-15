/**
 * Isolated-world content script. Bridges chrome.runtime messages (from the popup
 * and background worker) to the MAIN-world the portal DOM bridge via window.postMessage.
 * It never touches MathQuill directly.
 *
 * Idempotent: safe to re-inject.
 */
(function () {
  "use strict";

  if (window.__fpContentInstalled) return;
  window.__fpContentInstalled = true;

  var C = window.__FP__.constants;
  var pending = {};
  var seq = 0;
  // Unique token for THIS bridge. content.js and hud.js both talk to the MAIN
  // world over the same window.postMessage channel and both number requests from
  // 1, so without a token a response meant for one bridge can be consumed by the
  // other (deleting the wrong pending slot) — after which the real reply is
  // dropped and the call times out. The MAIN world echoes `src` back.
  var SRC = "fp-content";

  window.addEventListener("message", function (ev) {
    if (ev.source !== window) return;
    var d = ev.data;
    if (!d || d.__fpRes !== true) return;
    if (d.src !== SRC) return;
    var cb = pending[d.id];
    if (!cb) return;
    delete pending[d.id];
    d.ok ? cb.resolve(d.data) : cb.reject(new Error(d.error || "main-world error"));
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

  chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
    (async function () {
      try {
        switch (msg.type) {
          case C.MSG.PING: return sendResponse({ ok: true, ready: true });
          case C.MSG.DIAG: return sendResponse({ ok: true, data: await callMain("diag") });
          case C.MSG.SCRAPE: return sendResponse({ ok: true, data: await callMain("scrape") });
          case C.MSG.LIST_ITEMS: return sendResponse({ ok: true, data: await callMain("listItems") });
          case C.MSG.GOTO: return sendResponse({ ok: true, data: await callMain("goto", { index: msg.index }, 20000) });
          case C.MSG.FILL_GRADE: return sendResponse({ ok: true, data: await callMain("fillGrade", { answers: msg.answers || [], typing: msg.typing || null }, 60000) });
          case C.MSG.SCORE: return sendResponse({ ok: true, data: await callMain("score") });
          case C.MSG.PROGRESS: return; // broadcast; the in-page HUD renders it
          default: return sendResponse({ ok: false, error: "unknown message: " + msg.type });
        }
      } catch (e) {
        sendResponse({ ok: false, error: String((e && e.message) || e) });
      }
    })();
    return true; // async response
  });
})();
