import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(
  join(__dirname, "..", "extension", "src", "content", "humanize.js"),
  "utf8"
);
// Indirect eval so the IIFE lands on the real global object.
(0, eval)(src);
const H = globalThis.__FP__.humanize;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// A stand-in for a MathQuill editor that mimics the two behaviours we depend on:
// an unbalanced brace silently renders to "" and a command with no argument does
// too. This is what makes "type LaTeX keystroke by keystroke" impossible, and why
// we reveal growing *valid* prefixes instead.
function fakeField() {
  let value = "";
  const render = (s) => {
    s = String(s == null ? "" : s);
    let depth = 0;
    for (const c of s) {
      if (c === "{") depth++;
      else if (c === "}") depth--;
    }
    if (depth !== 0) return "";
    if (/\\(frac|sqrt|left|right)$/.test(s)) return "";
    if (/\^$|_$|\\$/.test(s)) return "";
    return s;
  };
  return {
    calls: [],
    get value() { return value; },
    latex(x) {
      if (x === undefined) return value;
      this.calls.push(x);
      value = render(x);
      return value;
    },
    focus() {}
  };
}

test("safePrefix rejects mid-token positions", () => {
  for (const bad of ["\\", "\\frac", "\\frac{1}{", "x^", "x^{", "\\sqrt{"]) {
    assert.equal(H.safePrefix(bad), false, "should reject " + JSON.stringify(bad));
  }
  for (const good of ["x", "x^{2}", "\\frac{1}{2}", "\\sqrt{3}", "5", "\\le"]) {
    assert.equal(H.safePrefix(good), true, "should accept " + JSON.stringify(good));
  }
});

test("revealSteps grows to the exact latex and never stops mid-token", () => {
  const latex = "\\frac{5^{\\sqrt{3} + 2}}{2}";
  const steps = H.revealSteps(latex);
  assert.ok(steps.length > 1, "there should be several reveal points");
  assert.equal(steps[steps.length - 1], latex, "the last step is the full value");
  for (const s of steps) assert.equal(H.safePrefix(s), true, "every step must be safe");
  // Monotonic growth.
  for (let i = 1; i < steps.length; i++) {
    assert.ok(steps[i].length > steps[i - 1].length);
  }
});

test("revealSteps on empty/odd input is safe", () => {
  assert.deepEqual(H.revealSteps(""), []);
  assert.deepEqual(H.revealSteps(null), []);
  assert.deepEqual(H.revealSteps(undefined), []);
});

test("renderableSteps drops prefixes the editor would render as blank", () => {
  const f = fakeField();
  const steps = H.renderableSteps(f, "\\frac{1}{2}");
  // Every kept step must actually produce non-empty output on the field.
  for (const s of steps) {
    f.latex(s);
    assert.ok(f.value, "step " + JSON.stringify(s) + " should render non-empty");
  }
  f.latex(steps[steps.length - 1]);
  assert.equal(f.value, "\\frac{1}{2}");
});

test("typeField at perChar 0 sets the value instantly (fast mode)", async () => {
  const f = fakeField();
  const before = Date.now();
  await H.typeField(f, "\\sqrt{50}", { perChar: 0 });
  assert.equal(f.value, "\\sqrt{50}");
  assert.ok(Date.now() - before < 60, "fast mode should not animate");
});

test("typeField animates to the identical final value (human mode)", async () => {
  const latex = "\\frac{5^{\\sqrt{3} + 2}}{5^{\\sqrt{3} - 2}}";
  const slow = fakeField();
  const fast = fakeField();
  await H.typeField(fast, latex, { perChar: 0 });
  await H.typeField(slow, latex, { perChar: 1, jitter: 0, pauseChance: 0 });
  // Same end state regardless of mode — that's the whole safety argument.
  assert.equal(slow.value, fast.value);
  assert.equal(slow.value, latex);
  assert.ok(slow.calls.length > 3, "the slow path should have revealed several steps");
});

test("typeField clears then rebuilds (never leaves stale content)", async () => {
  const f = fakeField();
  await H.typeField(f, "\\sqrt{2}", { perChar: 0 });
  await H.typeField(f, "7", { perChar: 0 });
  assert.equal(f.value, "7");
});

test("typeField tolerates a null field", async () => {
  await H.typeField(null, "x", { perChar: 1 });
  assert.ok(true);
});
