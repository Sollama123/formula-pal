import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { el, text } from "./dom-shim.mjs";

const read = (p) => readFileSync(new URL("../extension/src/" + p, import.meta.url), "utf8");

// Just enough DOM for the renderer: createElement / appendChild / textContent.
function node(name) {
  const n = {
    nodeName: name, childNodes: [], attrs: {}, own: "",
    appendChild(c) { this.childNodes.push(c); return c; },
    setAttribute(k, v) { this.attrs[k] = v; },
    get firstChild() { return this.childNodes[0]; },
    get lastChild() { return this.childNodes.at(-1); },
    get textContent() { return this.own + this.childNodes.map((c) => c.textContent).join(""); },
    set textContent(v) { this.own = String(v); this.childNodes = []; }
  };
  return n;
}
globalThis.document = { createElement: node, createElementNS: (_, t) => node(t) };
(0, eval)(read("common/texmath.js"));
(0, eval)(read("content/mathml.js"));
const { tex: T, mathml: M } = globalThis.__FP__;

const shape = (n) => n.childNodes.length
  ? n.nodeName + "(" + n.childNodes.map(shape).join(",") + ")"
  : n.nodeName + ":" + n.textContent;

test("fractions, roots and scripts become MathML", () => {
  assert.equal(shape(T.render("\\frac{1}{2}")), "math(mfrac(mn:1,mn:2))");
  assert.equal(shape(T.render("x_1^2")), "math(msubsup(mi:x,mn:1,mn:2))");
  assert.equal(shape(T.render("\\sqrt[3]{x}")), "math(mroot(mi:x,mrow(mn:3)))");
});

test("piecewise functions and matrices become tables", () => {
  const cases = shape(T.render("\\begin{cases} 1 & x<0 \\\\ 2 & x \\ge 0 \\end{cases}"));
  assert.match(cases, /^math\(mrow\(mo:\{,mtable\(mtr\(mtd\(mn:1\),mtd\(mi:x,mo:<,mn:0\)\),mtr\(/);
  assert.match(shape(T.render("\\begin{pmatrix}a&b\\\\c&d\\end{pmatrix}")), /mtr\(mtd\(mi:c\),mtd\(mi:d\)\)\),mo:\)\)/);
});

test("malformed or hostile LaTeX neither throws nor becomes markup", () => {
  for (const s of ["\\frac{", "^", "}}}", "\\begin{cases} 1 &", "\\left(", "{".repeat(5000), "\\sqrt["]) T.render(s);
  const out = node("div");
  T.renderRich(out, "<img src=x onerror=alert(1)> $<script>$");
  assert.ok(!JSON.stringify(shape(out)).includes("img("));
  assert.match(out.textContent, /<img src=x onerror=alert\(1\)>/);
});

test("prices are not math", () => {
  assert.equal(T.split("It costs $5 and $10 today").filter((p) => p.tex).length, 0);
  assert.equal(T.split("Solve $x+1$ now")[1].tex, "x+1");
});

test("the copy button gets the final answer only", () => {
  assert.equal(T.finalAnswer("1. Factor.\n**Answer:** $x=2$ or $x=3$"), "x=2, x=3");
  assert.equal(T.finalAnswer("Answer: 42"), "42");
  assert.equal(T.finalAnswer("Try factoring."), "");
});

test("extraction keeps matrices, piecewise functions and skips TeX annotations", () => {
  const cell = (s) => el("mtd", { children: [el("mn", { text: s })] });
  const table = el("mtable", { children: [el("mtr", { children: [cell("1"), cell("2")] })] });
  assert.equal(M.toLatex(el("math", { children: [el("mrow", { children: [el("mo", { text: "{" }), table] })] })), "\\begin{cases} 1 & 2 \\end{cases}");
  assert.equal(M.toLatex(el("math", { children: [el("mrow", { children: [el("mo", { text: "[" }), table, el("mo", { text: "]" })] })] })), "\\begin{bmatrix} 1 & 2 \\end{bmatrix}");
  const sem = el("semantics", { children: [el("mi", { text: "x" }), el("annotation", { children: [text("x_{tex}")] })] });
  assert.equal(M.toLatex(sem), "x");
});
