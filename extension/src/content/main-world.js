/**
 * MAIN-world bridge. Exposes the portal DOM operations over window.postMessage so the
 * isolated content script can drive MathQuill without leaving its sandbox.
 *
 * Idempotent: safe to re-inject (the background worker does, when the tab was
 * already open at install/reload time).
 */
(function (g) {
  "use strict";

  g.__FP__ = g.__FP__ || {};
  if (g.__FP__.__mwInstalled) return;
  g.__FP__.__mwInstalled = true;

  var dom = g.__FP__.dom;
  if (!dom) return;

  var ops = {
    ping: function () { return { ok: true, world: "MAIN" }; },
    diag: function () { return dom.diag(); },
    scrape: function () { return dom.scrape(); },
    listItems: function () {
      return dom.items().map(function (b, i) { return { index: i, label: dom.itemLabel(b) }; });
    },
    goto: function (p) { return dom.goto(p.index); },
    fillGrade: function (p) { return dom.fillGrade(p.answers || [], p); },
    score: function () { return dom.score(); }
  };

  window.addEventListener("message", function (ev) {
    if (ev.source !== window) return;
    var d = ev.data;
    if (!d || d.__fpReq !== true) return;
    var fn = ops[d.op];
    Promise.resolve()
      .then(function () { return fn ? fn(d.payload || {}) : Promise.reject(new Error("unknown op: " + d.op)); })
      .then(function (res) { window.postMessage({ __fpRes: true, id: d.id, src: d.src, ok: true, data: res }, "*"); })
      .catch(function (err) { window.postMessage({ __fpRes: true, id: d.id, src: d.src, ok: false, error: String((err && err.message) || err) }, "*"); });
  });

  window.postMessage({ __fpReady: true }, "*");
})(typeof globalThis !== "undefined" ? globalThis : self);
