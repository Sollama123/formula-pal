/**
 * the portal DOM operations. Runs in the page MAIN world so it can reach the page's
 * MathQuill objects (el.mathquillField), which are invisible to isolated worlds.
 *
 * The entry path here is deliberate and proven: MathQuill's own `latex()`
 * setter (identical stored content to clicking the on-screen formula sidebar)
 * plus a plain JS `.click()` on GRADE ANSWER — no OS mouse input, ever.
 */
(function (g) {
  "use strict";

  // Selectors live here on purpose. This file is a MAIN-world content script and
  // MUST NOT share a file with the ISOLATED-world entry: Chrome de-duplicates a
  // script path that appears in more than one content_scripts entry and injects it
  // into only ONE world, which silently left the isolated world with no constants
  // (its bridge then threw on load and the HUD never appeared). The two worlds now
  // share zero files, so that can't happen again.
  var S = {
    ITEM_BTN: "[data-qa=assignment-item-selector-btn]",
    SUBPROBLEM: "[data-qa=question-subproblem]",
    ANSWER_FIELD: "[data-qa=formula-answer-input]",
    CLOSE_TOOLBAR: "[data-qa=close-toolbar-button]"
  };

  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function qa(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }

  function items() { return qa(S.ITEM_BTN); }
  function itemLabel(btn) { return (btn.innerText || btn.textContent || "").replace(/\s+/g, " ").trim(); }
  function problemEl() { return document.querySelector(S.SUBPROBLEM); }
  function fields() { return qa(S.ANSWER_FIELD); }

  function currentItemIndex() {
    var btns = items();
    for (var i = 0; i < btns.length; i++) {
      var b = btns[i];
      if (b.getAttribute("aria-selected") === "true") return i;
      if (/\b(active|selected|current)\b/i.test(b.className || "")) return i;
    }
    return -1;
  }

  function fieldLatex(f) {
    try { return f.mathquillField ? f.mathquillField.latex() : ""; } catch (e) { return ""; }
  }

  // Identifies the item on screen, so a reply is never entered into another one.
  function itemKey() {
    var m = location.href.match(/[?&]item=(\d+)/);
    var idx = currentItemIndex();
    if (m || idx >= 0) return (m ? m[1] : "") + "|" + idx;
    var p = problemEl();
    return p ? (p.innerText || p.textContent || "").replace(/\s+/g, " ").slice(0, 80) : "";
  }

  // Images, canvases and drawings that are part of the problem (not icons, and
  // not MathQuill's own glyphs inside the answer boxes).
  function figureEls(p) {
    return Array.prototype.slice.call(p.querySelectorAll("img, canvas, svg")).filter(function (n) {
      if (n.closest && n.closest(S.ANSWER_FIELD)) return false;
      var r = n.getBoundingClientRect();
      return r.width >= 48 && r.height >= 48;
    });
  }

  // Copy a figure out as a PNG data URL. Cross-origin images taint the canvas
  // and throw; they are reported through hasFigure instead.
  async function toPng(n) {
    var r = n.getBoundingClientRect();
    var scale = Math.min(2, 1024 / Math.max(r.width, r.height));
    var src = n;
    if (n.tagName.toLowerCase() === "svg") {
      var copy = n.cloneNode(true);
      copy.setAttribute("width", r.width);
      copy.setAttribute("height", r.height);
      src = new Image();
      src.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(copy));
      await src.decode();
    } else if (n.decode) {
      await n.decode();
    }
    var c = document.createElement("canvas");
    c.width = Math.round(r.width * scale);
    c.height = Math.round(r.height * scale);
    var ctx = c.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(src, 0, 0, c.width, c.height);
    return c.toDataURL("image/png");
  }

  async function scrape() {
    var p = problemEl();
    var fs = fields();
    var m = location.href.match(/[?&]item=(\d+)/);
    var idx = currentItemIndex();
    var btn = idx >= 0 ? items()[idx] : null;
    var figs = p ? figureEls(p) : [];
    var images = [];
    for (var i = 0; i < figs.length && i < 3; i++) {
      try { images.push(await toPng(figs[i])); } catch (e) {}
    }
    return {
      key: itemKey(),
      figures: images,
      hasFigure: figs.length > 0,
      itemId: m ? m[1] : null,
      index: idx,
      label: btn ? itemLabel(btn) : null,
      problemLatex: p ? g.__FP__.mathml.toLatex(p) : "",
      problemText: p ? g.__FP__.mathml.toText(p) : "",
      problemHtml: p ? p.innerHTML : "",
      fieldCount: fs.length,
      fieldLatex: fs.map(fieldLatex)
    };
  }

  // --- entry (the proven fast path) -----------------------------------------
  async function setFieldLatex(f, latex, typing) {
    if (!f.mathquillField) return false;
    try {
      if (f.mathquillField.focus) f.mathquillField.focus();
      var H = g.__FP__.humanize;
      if (H && typing && typing.perChar > 0) {
        await H.typeField(f.mathquillField, latex || "", typing);
      } else {
        f.mathquillField.latex(latex || "");
      }
      var ta = f.querySelector("textarea");
      if (ta) {
        ta.dispatchEvent(new Event("input", { bubbles: true }));
        ta.dispatchEvent(new Event("change", { bubbles: true }));
      }
      return true;
    } catch (e) { return false; }
  }

  function gradeBtn() {
    return qa("button").filter(function (b) { return /GRADE ANSWER/i.test(b.innerText || ""); })[0] || null;
  }

  function resultOf(f) {
    var c = f.className || "";
    if (c.indexOf("answer-correct") >= 0) return "correct";
    if (c.indexOf("answer-wrong") >= 0 || c.indexOf("answer-incorrect") >= 0) return "wrong";
    if (c.indexOf("answer-format-error") >= 0) return "format-error";
    return "unknown";
  }

  function score() {
    var m = (document.body.innerText || "").match(/Your Score\s*\n?\s*(\d+)/);
    return m ? parseInt(m[1], 10) : null;
  }

  function closeToolbar() {
    var b = document.querySelector(S.CLOSE_TOOLBAR);
    if (b) { try { b.click(); } catch (e) {} }
  }

  async function goto(index) {
    var btns = items();
    if (!btns[index]) return { ok: false, error: "no item at index " + index };
    var before = problemEl() ? problemEl().innerText : "";
    btns[index].click();
    for (var i = 0; i < 50; i++) {
      await sleep(140);
      var now = problemEl() ? problemEl().innerText : "";
      if (now && now !== before) { await sleep(650); return { ok: true }; }
    }
    await sleep(650);
    return { ok: true, warning: "problem text did not change" };
  }

  async function fillGrade(answers, opts) {
    opts = opts || {};
    var typing = opts.typing || null;
    closeToolbar();
    var moved = "you moved to another item, so nothing was submitted";
    if (opts.expect != null && itemKey() !== opts.expect) return { ok: false, error: moved };
    var fs = fields();
    if (!fs.length) return { ok: false, error: "no answer fields on this item" };
    if (answers.length !== fs.length) {
      return { ok: false, error: "expected " + fs.length + " answer(s), got " + answers.length };
    }
    var entered = true;
    for (var i = 0; i < fs.length; i++) entered = (await setFieldLatex(fs[i], answers[i], typing)) && entered;
    await sleep(280);
    if (opts.expect != null && itemKey() !== opts.expect) return { ok: false, error: moved };
    var before = fields().map(fieldLatex);
    // Any box that dropped its value means the submission would be graded wrong.
    if (!entered || answers.some(function (a, k) { return a && !before[k]; })) {
      return { ok: false, error: "the answer boxes did not accept the input, so nothing was submitted", before: before };
    }
    var btn = gradeBtn();
    if (!btn) return { ok: false, error: "GRADE ANSWER button not found" };
    // A human pauses a beat before submitting.
    if (typing && typing.preGrade > 0) await sleep(typing.preGrade * (0.7 + Math.random() * 0.6));
    // the portal grades over the network, so waiting a fixed time is fragile. Poll until
    // the per-field result class actually changes from what it was pre-click
    // (handles both first attempts and re-grades), then read the outcome.
    var beforeResults = fields().map(resultOf);
    btn.click();
    await sleep(700);
    for (var t = 0; t < 30; t++) {
      var cur = fields().map(resultOf);
      var changed = cur.length === beforeResults.length && cur.some(function (r, k) { return r !== beforeResults[k]; });
      if (changed) break;
      await sleep(250);
    }
    await sleep(300);
    var fs2 = fields();
    var after = fs2.map(function (f) { return { latex: fieldLatex(f), result: resultOf(f) }; });
    return {
      ok: true,
      before: before,
      after: after,
      score: score(),
      allCorrect: after.length > 0 && after.every(function (r) { return r.result === "correct"; })
    };
  }

  // --- panel status ----------------------------------------------------------
  function diag() {
    var p = problemEl();
    var idx = currentItemIndex();
    var btns = items();
    return {
      itemCount: btns.length,
      label: idx >= 0 && btns[idx] ? itemLabel(btns[idx]) : null,
      fieldCount: fields().length,
      score: score(),
      hasSubproblem: !!p
    };
  }

  g.__FP__ = g.__FP__ || {};
  g.__FP__.dom = {
    items: items, itemLabel: itemLabel, currentItemIndex: currentItemIndex,
    scrape: scrape, goto: goto, fillGrade: fillGrade, score: score,
    fields: fields, resultOf: resultOf, diag: diag
  };
})(typeof globalThis !== "undefined" ? globalThis : self);
