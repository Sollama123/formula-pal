/**
 * Human-like answer entry. Runs in the page MAIN world (needs MathQuill).
 *
 * Why we don't "type" LaTeX keystroke-by-keystroke: MathQuill's own keystroke API
 * does NOT understand LaTeX source. `typedText("\\frac{1}{2}")` produces
 * `\frac{\left\{1\right\}\left\{2\right\}}{ }` (braces become literal set
 * notation), and a partial value like `\frac{1` silently parses to "" — so we
 * cannot press keys and still land on the right value.
 *
 * Instead we reveal the *proven-good* answer progressively: the field is set to
 * growing, individually-renderable prefixes of the exact LaTeX that "fast" mode
 * would insert, at a human cadence. The final state is identical to fast mode, so
 * grading is unaffected — only the visible animation differs.
 */
(function (g) {
  "use strict";

  // Commands that only become valid once their argument brace(s) exist. A prefix
  // ending in one of these — or in "\", "^", "_" or "{" — is mid-token and is not
  // a safe place to pause, because MathQuill would render it empty.
  var NEEDS_ARG = {
    frac: 1, dfrac: 1, tfrac: 1, sqrt: 1, left: 1, right: 1,
    overline: 1, underline: 1, hat: 1, vec: 1, dot: 1, bar: 1, tilde: 1,
    operatorname: 1, mathrm: 1, mathbb: 1, mathcal: 1, mathbf: 1, text: 1, root: 1
  };

  function braceDepth(s) {
    var d = 0;
    for (var i = 0; i < s.length; i++) {
      if (s[i] === "{") d++;
      else if (s[i] === "}") { d--; if (d < 0) return -1; }
    }
    return d;
  }

  // A "safe" reveal point: braces balanced and not sitting mid-command.
  function safePrefix(p) {
    if (!p) return false;
    if (braceDepth(p) !== 0) return false;
    var last = p.charAt(p.length - 1);
    if (last === "\\" || last === "^" || last === "_" || last === "{") return false;
    var m = p.match(/\\([a-zA-Z]+)$/);
    if (m && NEEDS_ARG[m[1]]) return false;
    return true;
  }

  // Growing, individually-valid prefixes of `latex`, ending with `latex` itself.
  function revealSteps(latex) {
    latex = String(latex == null ? "" : latex);
    if (!latex) return [];
    var out = [];
    for (var i = 1; i <= latex.length; i++) {
      var p = latex.slice(0, i);
      if (safePrefix(p) && p !== out[out.length - 1]) out.push(p);
    }
    if (out[out.length - 1] !== latex) out.push(latex);
    return out;
  }

  function rand(spread) { return (Math.random() * 2 - 1) * spread; }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  // Drop steps that MathQuill renders as "" (e.g. a \frac{...} with one argument).
  // We probe against the live field so this stays exactly in step with the editor.
  function renderableSteps(field, latex) {
    var steps = revealSteps(latex);
    var keep = "";
    try { keep = field.latex(); } catch (e) {}
    var ok = [];
    for (var i = 0; i < steps.length; i++) {
      try { field.latex(steps[i]); } catch (e) { continue; }
      var back = "";
      try { back = field.latex(); } catch (e) {}
      if (back) ok.push(steps[i]);
    }
    try { field.latex(keep); } catch (e) {}
    if (!ok.length || ok[ok.length - 1] !== latex) ok.push(latex);
    return ok;
  }

  /**
   * Animate `latex` into a MathQuill field at a human cadence.
   * @param field  the MathQuill field object (f.mathquillField)
   * @param latex  the exact final LaTeX (same value fast mode would set)
   * @param typing { perChar, jitter, pauseChance, pauseMs } — zero perChar = instant
   */
  async function typeField(field, latex, typing) {
    typing = typing || {};
    var perChar = typing.perChar || 0;
    if (!field) return;
    if (perChar <= 0) { field.latex(latex || ""); return; }

    var steps = renderableSteps(field, latex);
    field.latex("");
    var prevLen = 0;
    for (var i = 0; i < steps.length; i++) {
      var step = steps[i];
      try { field.latex(step); } catch (e) { continue; }
      var grew = Math.max(1, step.length - prevLen);
      prevLen = step.length;
      var d = perChar * grew + rand(typing.jitter || 0);
      if (d < 12) d = 12;
      if ((typing.pauseChance || 0) > 0 && Math.random() < typing.pauseChance) {
        d += (typing.pauseMs || 0) * (0.6 + Math.random() * 0.8);
      }
      await sleep(d);
    }
    try { field.latex(latex || ""); } catch (e) {}
  }

  g.__FP__ = g.__FP__ || {};
  g.__FP__.humanize = {
    revealSteps: revealSteps,
    renderableSteps: renderableSteps,
    typeField: typeField,
    safePrefix: safePrefix
  };
})(typeof globalThis !== "undefined" ? globalThis : self);
