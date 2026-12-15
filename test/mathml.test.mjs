import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { el, text } from "./dom-shim.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(
  join(__dirname, "..", "extension", "src", "content", "mathml.js"),
  "utf8"
);
// Indirect eval runs in the global scope, where mathml.js assigns __FP__.
(0, eval)(src);
const { toLatex } = globalThis.__FP__.mathml;

// Tiny MathML builders.
const mi = (t) => el("mi", { text: t });
const mn = (t) => el("mn", { text: t });
const mo = (t) => el("mo", { text: t });
const mrow = (...k) => el("mrow", { children: k });
const msup = (b, e) => el("msup", { children: [b, e] });
const msubsup = (b, s, e) => el("msubsup", { children: [b, s, e] });
const mfrac = (a, b) => el("mfrac", { children: [a, b] });
const msqrt = (...k) => el("msqrt", { children: k });
const mroot = (rad, idx) => el("mroot", { children: [rad, idx] });
const math = (...k) => el("math", { children: k });

const norm = (s) => s.replace(/\s+/g, " ").trim();

const cases = [
  ["fraction", math(mfrac(mn("1"), mn("2"))), "\\frac{1}{2}"],
  [
    "sqrt of x^2 + 1",
    math(msqrt(msup(mi("x"), mn("2")), mo("+"), mn("1"))),
    "\\sqrt{x^{2} + 1}"
  ],
  [
    "4th root + sqrt",
    math(mroot(mn("8"), mn("4")), mo("+"), msqrt(mn("2"))),
    "\\sqrt[4]{8} + \\sqrt{2}"
  ],
  [
    "inequality (-5 <= x <= 1)",
    math(mrow(mo("\u2212"), mn("5"), mo("\u2264"), mi("x"), mo("\u2264"), mn("1"))),
    "- 5 \\le x \\le 1"
  ],
  [
    "log with base, no dangling script",
    math(
      msubsup(mi("log"), mn("7"), mrow()),
      mi("x"),
      mo("="),
      mn("4"),
      msubsup(mi("log"), mn("7"), mrow()),
      mn("2")
    ),
    "\\log_{7}x = 4\\log_{7}2"
  ]
];

for (const [name, node, expected] of cases) {
  test(name, () => {
    assert.equal(norm(toLatex(node)), expected);
  });
}

test("empty exponent/base emits no dangling ^{} or _{}", () => {
  const out = toLatex(math(msubsup(mi("log"), mn("7"), mrow()), mi("x")));
  assert.ok(!out.includes("^{}"), "must not contain empty superscript");
  assert.ok(!out.includes("_{}"), "must not contain empty subscript");
  assert.equal(out, "\\log_{7}x");
});

test("the portal HTML logarithm table", () => {
  const table = el("table", {
    class: "logarithm element",
    children: [
      el("tbody", {
        children: [
          el("tr", {
            children: [
              el("td", { class: "logarithm-log", text: "log" }),
              el("td", { class: "logarithm-exponent container" }),
              el("td", {
                class: "logarithm-argument container",
                children: [text("4 "), math(msup(mi("x"), mn("2")))]
              })
            ]
          }),
          el("tr", {
            children: [el("td", { class: "logarithm-base container", text: "3" })]
          })
        ]
      })
    ]
  });
  assert.equal(
    norm(toLatex(el("div", { children: [table] }))),
    "\\log_{3}\\left(4 x^{2}\\right)"
  );
});

// --- the portal HTML layout tables -------------------------------------------------
// the portal renders fractions and radicals as nested <table>s with semantic classes,
// NOT MathML. Captured verbatim from a live "Lesson 7 - Radicals" item:
//   (5^(√3+2)) / (5^(√3−2))
const nbsp = "\u00a0";

const sqrtTable = (rad, idx) =>
  el("table", {
    class: "sqrt element",
    children: [
      el("tbody", {
        children: [
          el("tr", {
            children: [
              el("td", { class: "sqrt-sign", text: idx ? idx : nbsp + nbsp }),
              el("td", { class: "sqrt-body container", text: rad })
            ]
          })
        ]
      })
    ]
  });

const fracTable = (top, bottom) =>
  el("table", {
    class: "fraction element",
    children: [
      el("tbody", {
        children: [
          el("tr", { children: [el("td", { class: "fraction-top container", children: [top] })] }),
          el("tr", { children: [el("td", { class: "fraction-bottom container", children: [bottom] })] })
        ]
      })
    ]
  });

test("the portal HTML fraction of superscripted radicals (the \\log bug)", () => {
  // <span>5<sup>√3 + 2</sup></span> over <span>5<sup>√3 − 2</sup></span>
  const top = el("span", {
    children: [text("5"), el("sup", { children: [sqrtTable("3"), text(nbsp + "+" + nbsp + "2")] })]
  });
  const bottom = el("span", {
    children: [text("5"), el("sup", { children: [sqrtTable("3"), text(nbsp + "\u2212" + nbsp + "2")] })]
  });
  const out = toLatex(el("div", { children: [el("output", { children: [fracTable(top, bottom)] })] }));
  assert.equal(norm(out), "\\frac{5^{\\sqrt{3} + 2}}{5^{\\sqrt{3} - 2}}");
  assert.ok(!/\\log/.test(out), "a fraction table must never become \\log");
});

test("the portal HTML radical alone (with the sign cell full of &nbsp;)", () => {
  const node = el("div", { children: [sqrtTable("x + 1")] });
  assert.equal(norm(toLatex(node)), "\\sqrt{x + 1}");
});

test("the portal HTML nth root uses the index cell", () => {
  const node = el("div", { children: [sqrtTable("8", "3")] });
  assert.equal(norm(toLatex(node)), "\\sqrt[3]{8}");
});

test("an unrecognised layout table degrades to its text, never a bogus \\log", () => {
  const t = el("table", { class: "mystery element", children: [el("td", { text: "abc" })] });
  const out = toLatex(el("div", { children: [t] }));
  assert.equal(norm(out), "abc");
  assert.ok(!/\\log/.test(out));
});

test("nbsp and the Unicode minus are normalised inside text nodes", () => {
  const out = toLatex(el("div", { children: [text("x" + nbsp + "\u2212" + nbsp + "3")] }));
  assert.equal(norm(out), "x - 3");
});

const mover = (b, a) => el("mover", { children: [b, a] });
const munderover = (b, u, o) => el("munderover", { children: [b, u, o] });

test("over/under scripts compose correctly", () => {
  assert.equal(norm(toLatex(math(munderover(mi("x"), mn("1"), mn("2"))))), "x_{1}^{2}");
  assert.equal(norm(toLatex(math(mover(mi("x"), mo("^"))))), "\\hat{x}");
  assert.equal(norm(toLatex(math(mover(mi("v"), mo("\u2192"))))), "\\vec{v}");
  assert.equal(norm(toLatex(math(mover(mrow(mi("A"), mi("B")), mo("\u00af"))))), "\\overline{AB}");
});

test("mult-letter identifiers become operators", () => {
  assert.equal(norm(toLatex(math(mi("det")))), "\\operatorname{det}");
});

