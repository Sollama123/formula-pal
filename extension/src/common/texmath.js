/**
 * Renders model output ("text with $LaTeX$") as DOM + native MathML.
 * Model output is untrusted: nodes are only ever built with createElement and
 * textContent, never parsed as HTML.
 */
(function (g) {
  "use strict";

  var MML = "http://www.w3.org/1998/Math/MathML";
  var SYM = {
    times: "×", cdot: "⋅", div: "÷", pm: "±", mp: "∓", le: "≤", leq: "≤", ge: "≥", geq: "≥", ne: "≠", neq: "≠",
    approx: "≈", infty: "∞", to: "→", rightarrow: "→", Rightarrow: "⇒", implies: "⇒", Leftrightarrow: "⇔", iff: "⇔",
    in: "∈", notin: "∉", cup: "∪", cap: "∩", emptyset: "∅", varnothing: "∅", subset: "⊂", subseteq: "⊆",
    forall: "∀", exists: "∃", propto: "∝", sum: "∑", prod: "∏", int: "∫", partial: "∂", nabla: "∇",
    circ: "∘", degree: "°", angle: "∠", perp: "⊥", parallel: "∥", triangle: "△", cong: "≅", sim: "∼",
    ldots: "…", cdots: "⋯", dots: "…", mid: "|", vert: "|", lvert: "|", rvert: "|", langle: "⟨", rangle: "⟩",
    lfloor: "⌊", rfloor: "⌋", lceil: "⌈", rceil: "⌉", "{": "{", "}": "}", "%": "%", "$": "$", "#": "#", "&": "&", _: "_", "|": "‖"
  };
  var GREEK = {
    alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", varepsilon: "ε", zeta: "ζ", eta: "η", theta: "θ",
    iota: "ι", kappa: "κ", lambda: "λ", mu: "μ", nu: "ν", xi: "ξ", pi: "π", rho: "ρ", sigma: "σ", tau: "τ",
    phi: "φ", varphi: "φ", chi: "χ", psi: "ψ", omega: "ω", Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ",
    Pi: "Π", Sigma: "Σ", Phi: "Φ", Psi: "Ψ", Omega: "Ω"
  };
  var FN = /^(log|ln|lg|sin|cos|tan|cot|sec|csc|arcsin|arccos|arctan|sinh|cosh|tanh|exp|lim|max|min|det|gcd)$/;
  var ACCENT = { overline: "¯", bar: "¯", hat: "^", vec: "→", dot: "˙", tilde: "~" };
  var FENCE = { pmatrix: ["(", ")"], bmatrix: ["[", "]"], Bmatrix: ["{", "}"], vmatrix: ["|", "|"], cases: ["{", ""] };
  var SPACE = { ",": 1, ";": 1, ":": 1, " ": 1, quad: 1, qquad: 1, "!": 1 };

  function render(tex, block) {
    var doc = g.document;
    var toks = String(tex).match(/\\[a-zA-Z]+|\\[\s\S]|\d+(?:\.\d+)?|\s+|[\s\S]/g) || [];
    var i = 0, depth = 0;

    function m(tag, kids, text) {
      var n = doc.createElementNS(MML, tag);
      if (text != null) n.textContent = text;
      (kids || []).forEach(function (k) { n.appendChild(k); });
      return n;
    }
    function skip() { while (i < toks.length && /^\s/.test(toks[i])) i++; }
    // The literal text of a {...} group, for \text and environment names.
    function raw() {
      skip();
      if (toks[i] !== "{") return toks[i++] || "";
      var out = "", d = 0;
      do {
        var t = toks[i++];
        if (t === "{") { if (d++) out += t; }
        else if (t === "}") { if (--d) out += t; }
        else out += t;
      } while (d > 0 && i < toks.length);
      return out;
    }
    function row(stop) {
      var out = [];
      while (i < toks.length) {
        var t = toks[i];
        if (stop && stop(t)) break;
        if (/^\s/.test(t)) { i++; continue; }
        if (t === "^" || t === "_") {
          i++;
          var base = out.pop() || m("mrow");
          var arg = atom();
          var kind = base.nodeName;
          if (kind === "msub" && t === "^") out.push(m("msubsup", [base.firstChild, base.lastChild, arg]));
          else if (kind === "msup" && t === "_") out.push(m("msubsup", [base.firstChild, arg, base.lastChild]));
          else out.push(m(t === "^" ? "msup" : "msub", [base, arg]));
          continue;
        }
        out.push(atom());
      }
      return out;
    }
    function group() {
      var kids = row(function (t) { return t === "}"; });
      i++;
      return kids.length === 1 ? kids[0] : m("mrow", kids);
    }
    function delim() {
      skip();
      var t = toks[i++] || "";
      if (t === ".") return "";
      if (t.charAt(0) === "\\") return SYM[t.slice(1)] || "";
      return t;
    }
    function table(env) {
      var rows = [], cells = [];
      var stop = function (t) { return t === "&" || t === "\\\\" || t === "\\end"; };
      while (i < toks.length) {
        cells.push(m("mtd", row(stop)));
        var t = toks[i++];
        if (t === "&") continue;
        rows.push(m("mtr", cells));
        cells = [];
        if (t !== "\\\\") { raw(); break; }
        skip();
        if (toks[i] === "\\end") { i++; raw(); break; }
      }
      var out = m("mtable", rows);
      if (env === "cases" || env === "aligned") out.setAttribute("columnalign", "left");
      var f = FENCE[env];
      return f ? m("mrow", [m("mo", null, f[0]), out, m("mo", null, f[1])]) : out;
    }
    function atom() {
      skip();
      var t = toks[i++];
      if (t == null) return m("mrow");
      // shortcut: absurdly deep nesting is shown as text instead of overflowing the stack.
      if (depth > 40) return m("mtext", null, t);
      depth++;
      var node = inner(t);
      depth--;
      return node;
    }
    function inner(t) {
      if (/^\d/.test(t)) return m("mn", null, t);
      if (t === "{") return group();
      if (t === "}") return m("mrow");
      if (t.charAt(0) !== "\\" || t.length === 1) {
        if (/^[a-zA-Z]$/.test(t)) return m("mi", null, t);
        return m("mo", null, t === "-" ? "−" : t);
      }
      var c = t.slice(1);
      if (c === "frac" || c === "dfrac" || c === "tfrac") { var a = atom(); return m("mfrac", [a, atom()]); }
      if (c === "sqrt") {
        skip();
        if (toks[i] === "[") {
          i++;
          var idx = row(function (x) { return x === "]"; });
          i++;
          var body = atom();
          return m("mroot", [body, m("mrow", idx)]);
        }
        return m("msqrt", [atom()]);
      }
      if (c === "left") {
        var open = delim();
        var kids = row(function (x) { return x === "\\right"; });
        i++;
        var close = delim();
        return m("mrow", [m("mo", null, open)].concat(kids, [m("mo", null, close)]));
      }
      if (c === "begin") return table(raw());
      if (c === "text" || c === "mathrm" || c === "textbf" || c === "mathbf") return m("mtext", null, raw());
      if (c === "operatorname") return m("mi", null, raw());
      if (c === "mathbb") { var s = raw(); return m("mi", null, { R: "ℝ", Z: "ℤ", N: "ℕ", Q: "ℚ", C: "ℂ" }[s] || s); }
      if (ACCENT[c]) return m("mover", [atom(), m("mo", null, ACCENT[c])]);
      if (FN.test(c)) return m("mi", null, c);
      if (GREEK[c]) return m("mi", null, GREEK[c]);
      if (SPACE[c]) { var sp = m("mspace"); sp.setAttribute("width", "0.3em"); return sp; }
      if (SYM[c]) return m("mo", null, SYM[c]);
      return m("mtext", null, t);
    }

    var math = m("math", row());
    if (block) math.setAttribute("display", "block");
    return math;
  }

  // Splits a line into plain text and math. "$5 and $10" stays text: inline math
  // may not start or end with a space, nor be followed by a digit.
  var MATH = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$(?!\s)((?:\\[\s\S]|[^$\\])+?)(?<!\s)\$(?!\d)/g;

  function split(text) {
    var out = [], last = 0, found;
    MATH.lastIndex = 0;
    while ((found = MATH.exec(text))) {
      if (found.index > last) out.push({ text: text.slice(last, found.index) });
      var block = found[1] != null || found[2] != null;
      out.push({ tex: found[1] || found[2] || found[3] || found[4], block: block });
      last = MATH.lastIndex;
    }
    if (last < text.length) out.push({ text: text.slice(last) });
    return out;
  }

  function plain(el, text) {
    String(text).replace(/^#{1,6}\s+/, "").split(/\*\*([^*]+)\*\*/).forEach(function (part, i) {
      if (!part) return;
      var n = g.document.createElement(i % 2 ? "strong" : "span");
      n.textContent = part;
      el.appendChild(n);
    });
  }

  function renderRich(container, text) {
    // Keep display math that spans lines on one line.
    var joined = String(text).replace(/\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]/g, function (s) { return s.replace(/\n/g, " "); });
    container.textContent = "";
    joined.split("\n").forEach(function (line) {
      var div = g.document.createElement("div");
      split(line).forEach(function (part) {
        if (part.tex != null) div.appendChild(render(part.tex, part.block));
        else plain(div, part.text);
      });
      container.appendChild(div);
    });
  }

  // The LaTeX (or text) after the last "Answer:" line, for the copy button.
  function finalAnswer(text) {
    var all = String(text).match(/^[\s*#>]*(?:final )?answer\s*:.*$/gim);
    if (!all) return "";
    var tail = all[all.length - 1].replace(/^[\s*#>]*(?:final )?answer\s*:[\s*]*/i, "").trim();
    var maths = split(tail).filter(function (p) { return p.tex != null; });
    return maths.length ? maths.map(function (p) { return p.tex.trim(); }).join(", ") : tail.replace(/\*+$/, "").trim();
  }

  g.__FP__ = g.__FP__ || {};
  g.__FP__.tex = { render: render, renderRich: renderRich, split: split, finalAnswer: finalAnswer };
})(typeof globalThis !== "undefined" ? globalThis : self);
