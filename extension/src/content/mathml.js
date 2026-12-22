/**
 * MathML / the portal-DOM  ->  LaTeX converter. Runs in the page MAIN world.
 * Handles standard MathML plus the portal's HTML "logarithm" tables.
 *
 * Pure and dependency-free: `toLatex` takes any DOM node, so it is unit-tested
 * offline (see test/mathml.test.mjs).
 */
(function (g) {
  "use strict";

  var BS = "\\";
  var FN = {
    log: BS + "log", ln: BS + "ln", lg: BS + "lg",
    sin: BS + "sin", cos: BS + "cos", tan: BS + "tan", cot: BS + "cot",
    sec: BS + "sec", csc: BS + "csc", exp: BS + "exp",
    lim: BS + "lim", max: BS + "max", min: BS + "min"
  };
  var OP = {
    "\u2212": "-",            // minus sign
    "\u00d7": BS + "times",
    "\u22c5": BS + "cdot",
    "\u00b7": BS + "cdot",
    "\u00f7": BS + "div",
    "\u2264": BS + "le",
    "\u2265": BS + "ge",
    "\u2260": BS + "ne",
    "\u221e": BS + "infty",
    "\u2211": BS + "sum",
    "\u220f": BS + "prod",
    "\u222b": BS + "int",
    "\u2192": BS + "to",
    "\u21d2": BS + "Rightarrow",
    "\u21d4": BS + "Leftrightarrow",
    "\u2208": BS + "in",
    "\u2209": BS + "notin",
    "\u222a": BS + "cup",
    "\u2229": BS + "cap",
    "\u00b1": BS + "pm",
    "\u221d": BS + "propto",
    "\u2248": BS + "approx",
    "\u03c0": BS + "pi",
    "\u03b1": BS + "alpha",
    "\u03b2": BS + "beta",
    "\u03b8": BS + "theta",
    "\u03b3": BS + "gamma",
    "\u03b4": BS + "delta",
    "\u0394": BS + "Delta",
    "\u03bb": BS + "lambda",
    "\u03bc": BS + "mu",
    "\u03c3": BS + "sigma",
    "\u03c6": BS + "phi",
    "\u03c9": BS + "omega",
    "\u2061": "" // invisible "apply function"
  };

  var NBSP = /\u00a0/g;
  var MINUS = /[\u2212\u2013]/g; // true minus, en dash (the portal uses both for "-")

  function tagOf(n) { return n.tagName.toLowerCase().replace(/^[a-z0-9]+:/, ""); }

  // `className` is a string for HTML elements but an SVGAnimatedString for MathML,
  // so fall back to getAttribute for the (rare) namespaced case.
  function classOf(n) {
    var c = n.className;
    if (typeof c === "string") return c;
    if (n.getAttribute) return n.getAttribute("class") || "";
    return "";
  }

  // Normalise the things the portal bakes into *text* nodes (it renders operators as
  // literal characters, not <mo>): non-breaking spaces and the Unicode minus.
  function fixText(s) {
    return String(s == null ? "" : s).replace(NBSP, " ").replace(MINUS, "-");
  }

  function kids(n) {
    var s = "";
    for (var i = 0; i < n.childNodes.length; i++) s += conv(n.childNodes[i]);
    return s;
  }

  function op(s) { s = fixText((s || "").trim()); return OP[s] || s; }

  // the portal does not emit MathML for most constructs. It lays math out with nested
  // HTML tables carrying semantic classes:
  //   fraction -> a rationale in two rows (.fraction-top / .fraction-bottom)
  //   sqrt     -> a radical (.sqrt-sign + .sqrt-body)
  //   logarithm-> log/base/exponent/argument cells
  // These MUST be recognised before the generic <table> case, which otherwise
  // collapses everything to a bare "\log".
  function fracOf(t) {
    var top = t.querySelector(".fraction-top");
    var bot = t.querySelector(".fraction-bottom");
    return BS + "frac{" + conv(top) + "}{" + conv(bot) + "}";
  }

  function sqrtOf(t) {
    var body = t.querySelector(".sqrt-body");
    var idxEl = t.querySelector(".sqrt-index") || t.querySelector(".sqrt-sign");
    var idx = idxEl ? fixText(idxEl.textContent || "").replace(/\u221a/g, "").replace(/\s+/g, " ").trim() : "";
    var inner = conv(body);
    return idx ? BS + "sqrt[" + idx + "]{" + inner + "}" : BS + "sqrt{" + inner + "}";
  }

  // Build base^{sup} and/or base_{sub}, omitting an empty script entirely so we
  // never emit a dangling "^{}" / "_{}" that MathQuill would reject.
  function script(base, subv, supv) {
    return base + (subv ? "_{" + subv + "}" : "") + (supv ? "^{" + supv + "}" : "");
  }

  // A plain data table: keep its rows and cells apart.
  function dataTable(n) {
    var rows = n.querySelectorAll ? n.querySelectorAll("tr") : [];
    if (!rows.length) return kids(n);
    return Array.prototype.map.call(rows, function (tr) {
      return Array.prototype.map.call(tr.children, function (td) { return conv(td).trim(); }).join(" | ");
    }).join("; ");
  }

  // Rows of cells as a LaTeX environment (matrices, piecewise functions).
  function mtable(n, env) {
    var rows = Array.prototype.map.call(n.children, function (tr) {
      return Array.prototype.map.call(tr.children, function (td) { return kids(td).trim(); }).join(" & ");
    });
    return BS + "begin{" + env + "} " + rows.join(" " + BS + BS + " ") + " " + BS + "end{" + env + "}";
  }

  function attr(n, name, fallback) {
    var v = n.getAttribute ? n.getAttribute(name) : null;
    return v == null ? fallback : v;
  }

  // An <mrow> of "{" + table is a piecewise function; other brackets a matrix.
  function fencedTable(n) {
    var c = Array.prototype.filter.call(n.childNodes, function (k) { return k.nodeType === 1; });
    if (c.length < 2 || c.length > 3 || tagOf(c[0]) !== "mo" || tagOf(c[1]) !== "mtable") return null;
    var open = (c[0].textContent || "").trim();
    var env = { "{": c.length === 2 ? "cases" : "Bmatrix", "(": "pmatrix", "[": "bmatrix", "|": "vmatrix" }[open];
    return env ? mtable(c[1], env) : null;
  }

  function conv(n) {
    if (!n) return "";
    if (n.nodeType === 3) return fixText(n.textContent);
    if (n.nodeType !== 1) return "";
    var t = tagOf(n);

    // the portal's HTML layout tables come first: a fraction/sqrt/logarithm <table> must
    // never be treated as a generic table (that produced a bogus "\log").
    if (t === "table") {
      var cls = classOf(n);
      if (/\bfraction\b/.test(cls)) return fracOf(n);
      if (/\bsqrt\b/.test(cls)) return sqrtOf(n);
      if (/\blogarithm\b/.test(cls)) return logTable(n);
      return dataTable(n);
    }

    switch (t) {
      case "annotation": case "annotation-xml": case "script": case "style": return "";
      case "mtable": return mtable(n, "matrix");
      case "mfenced": {
        var parts = Array.prototype.map.call(n.children, conv);
        var open = attr(n, "open", "("), close = attr(n, "close", ")");
        if (n.children.length === 1 && tagOf(n.children[0]) === "mtable") {
          var env = { "(": "pmatrix", "[": "bmatrix", "|": "vmatrix", "{": close ? "Bmatrix" : "cases" }[open];
          if (env) return mtable(n.children[0], env);
        }
        return open + parts.join(attr(n, "separators", ",").charAt(0)) + close;
      }
      case "img": return attr(n, "alt", "") ? " " + attr(n, "alt", "") + " " : "";
      case "br": return " ";
      case "mrow": return fencedTable(n) || kids(n);
      case "math": case "mstyle": case "semantics":
      case "mphantom": case "mpadded": case "menclose":
        return kids(n);
      case "mi": {
        var s = (n.textContent || "").trim();
        if (OP[s]) return OP[s];
        if (FN[s]) return FN[s];
        if (s.length > 1) return BS + "operatorname{" + s + "}";
        return s;
      }
      case "mn": return (n.textContent || "").trim();
      case "mo": return " " + op(n.textContent) + " ";
      case "mtext": return BS + "text{" + (n.textContent || "").trim() + "}";
      case "msup": return script(conv(n.children[0]), "", conv(n.children[1]));
      case "msub": return script(conv(n.children[0]), conv(n.children[1]), "");
      case "msubsup": return script(conv(n.children[0]), conv(n.children[1]), conv(n.children[2]));
      case "munder": return script(conv(n.children[0]), conv(n.children[1]), "");
      case "munderover": return script(conv(n.children[0]), conv(n.children[1]), conv(n.children[2]));
      case "mover": {
        var acc = ((n.children[1] && n.children[1].textContent) || "").trim();
        if (acc === "\u00af" || acc === "\u0304") return BS + "overline{" + conv(n.children[0]) + "}";
        if (acc === "\u02c6" || acc === "\u0302" || acc === "^") return BS + "hat{" + conv(n.children[0]) + "}";
        if (acc === "\u02d9" || acc === "\u0307" || acc === ".") return BS + "dot{" + conv(n.children[0]) + "}";
        if (acc === "\u2192") return BS + "vec{" + conv(n.children[0]) + "}";
        return script(conv(n.children[0]), "", conv(n.children[1]));
      }
      case "mfrac": return BS + "frac{" + conv(n.children[0]) + "}{" + conv(n.children[1]) + "}";
      case "msqrt": return BS + "sqrt{" + kids(n) + "}";
      case "mroot": return BS + "sqrt[" + conv(n.children[1]) + "]{" + conv(n.children[0]) + "}";
      case "mspace": return " ";
      case "sup": return (n.textContent || "").trim() ? "^{" + kids(n) + "}" : "";
      case "sub": return (n.textContent || "").trim() ? "_{" + kids(n) + "}" : "";
      case "output": case "span": case "div": case "p": case "font": case "i": case "b":
        return kids(n);
      case "td": case "th": case "tr": case "tbody": case "thead":
        return kids(n);
      default:
        return kids(n);
    }
  }

  // the portal renders some logarithms as an HTML table instead of MathML.
  function logTable(table) {
    var q = function (cls) { return table.querySelector("." + cls); };
    var logEl = q("logarithm-log");
    var baseEl = q("logarithm-base");
    var expEl = q("logarithm-exponent");
    var argEl = q("logarithm-argument");
    var word = logEl ? (logEl.textContent || "log").trim() : "log";
    var sym = { log: BS + "log", ln: BS + "ln", lg: BS + "lg" }[word] || BS + "log";
    var out = sym;
    if (baseEl && (baseEl.textContent || "").trim()) out += "_{" + kids(baseEl).trim() + "}";
    if (expEl && (expEl.textContent || "").trim()) out += "^{" + kids(expEl).trim() + "}";
    var arg = argEl ? kids(argEl).trim() : "";
    if (arg) out += BS + "left(" + arg + BS + "right)";
    return out;
  }

  function toLatex(node) {
    try { return conv(node).replace(/[ \t]{2,}/g, " ").trim(); }
    catch (e) { return ""; }
  }

  function toText(node) {
    try { return (node.innerText || node.textContent || "").replace(/\s+/g, " ").trim(); }
    catch (e) { return ""; }
  }

  g.__FP__ = g.__FP__ || {};
  g.__FP__.mathml = { toLatex: toLatex, toText: toText };
})(typeof globalThis !== "undefined" ? globalThis : self);
