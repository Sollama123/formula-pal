import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (p) => readFileSync(join(__dirname, "..", "extension", "src", p), "utf8");

const dom = read("content/site-dom.js");

// The entry path is the whole ballgame. It must stay EXACTLY this: MathQuill's
// own latex() setter + input/change events + a plain JS .click() on GRADE
// ANSWER. No OS mouse, no sidebar clicking, no clipboard hacks.
test("entry path uses MathQuill's latex() setter", () => {
  assert.match(dom, /\.mathquillField\.latex\(/, "must set the answer via mathquillField.latex()");
});

test("entry path dispatches input and change on the field textarea", () => {
  assert.match(dom, /new Event\("input"/, "must dispatch an input event");
  assert.match(dom, /new Event\("change"/, "must dispatch a change event");
});

test("grading is a plain JS .click() on the GRADE ANSWER button", () => {
  assert.match(dom, /\/GRADE ANSWER\/i/, "must locate the grade button by its label");
  assert.match(dom, /btn\.click\(\)/, "must click the grade button in-page");
});

test("entry path never uses OS-level mouse input or clipboard tricks", () => {
  assert.ok(!/mousemove|screenX|screenY|execCommand|clipboard/i.test(dom), "no OS mouse / clipboard hacks allowed");
});

test("read-back uses the MathQuill latex getter and the portal result classes", () => {
  assert.match(dom, /mathquillField\.latex\(\)/, "read answers back via latex()");
  for (const cls of ["answer-correct", "answer-wrong", "answer-incorrect", "answer-format-error"]) {
    assert.ok(dom.includes(cls), "must recognize result class " + cls);
  }
});

test("grade detection polls for the result class instead of a fixed sleep", () => {
  assert.match(dom, /beforeResults/, "should snapshot pre-grade result classes");
  assert.match(dom, /for \(var t = 0; t < 30; t\+\+\)/, "should poll for the grade outcome");
});

test("site-dom.js is self-contained (no shared-constants dependency)", () => {
  // It must NOT read __FP__.constants. That file is isolated-world only, and a
  // dependency here is exactly what broke the isolated world (CHANGELOG 0.8.2):
  // Chrome de-dupes a script path shared between content_scripts entries.
  assert.ok(!/__FP__\.constants/.test(dom), "site-dom.js must define its own selectors");
  assert.match(dom, /ITEM_BTN/, "site-dom.js should carry the item-selector constant");
  assert.match(dom, /ANSWER_FIELD/, "site-dom.js should carry the answer-field selector");
});

test("entry path keeps the instant latex() setter as the fast mode", () => {
  // Whatever the typing mode, the value still lands via mathquillField.latex().
  // Fast mode must remain a single direct set (no animation), so nothing about
  // correctness depends on the humanizer.
  assert.match(dom, /mathquillField\.latex\(latex \|\| ""\)/, "fast mode sets the value directly");
  assert.match(dom, /mathquillField\.focus\(\)/, "must focus the field before typing");
});

test("human typing is opt-in via a passing typing param, through the humanizer", () => {
  assert.match(dom, /__FP__\.humanize/, "must call the MAIN-world humanizer");
  assert.match(dom, /typing\.perChar > 0/, "should only animate when perChar > 0");
  assert.match(dom, /H\.typeField\(/, "should delegate to humanize.typeField");
  // The pre-grade pause must be driven by the typing preset, not hard-coded.
  assert.match(dom, /typing\.preGrade/, "pre-grade pause comes from the mode");
});
