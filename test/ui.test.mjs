import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const SRC = join(__dirname, "..", "extension", "src");
const read = (p) => readFileSync(join(SRC, p), "utf8");

const idsInHtml = (html) => new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
const idsInJs = (js) => {
  const ids = new Set();
  for (const m of js.matchAll(/\$\("([^"]+)"\)/g)) ids.add(m[1]);
  for (const m of js.matchAll(/getElementById\("([^"]+)"\)/g)) ids.add(m[1]);
  return ids;
};

const pages = [
  { name: "popup", html: "popup/popup.html", js: "popup/popup.js" },
  { name: "options", html: "options/options.html", js: "options/options.js" },
  { name: "onboarding", html: "onboarding/onboarding.html", js: "onboarding/onboarding.js" }
];

for (const p of pages) {
  test(`${p.name}: every element the JS looks up exists in the HTML`, () => {
    const present = idsInHtml(read(p.html));
    const wanted = [...idsInJs(read(p.js))];
    const missing = wanted.filter((id) => !present.has(id));
    assert.deepEqual(missing, [], `${p.js} references missing ids: ${missing.join(", ")}`);
  });

  test(`${p.name}: page loads its stylesheet and scripts by relative path`, () => {
    const html = read(p.html);
    assert.match(html, /<link[^>]+stylesheet/);
    assert.match(html, /constants\.js/, "should load shared constants");
  });
}

test("popup and HUD share the same message vocabulary", () => {
  const popup = read("popup/popup.js");
  const hud = read("content/hud.js");
  for (const t of ["SOLVE_ALL", "SOLVE_CURRENT", "STOP", "GET_STATE"]) {
    assert.ok(popup.includes("C.MSG." + t), "popup should use " + t);
    assert.ok(hud.includes("C.MSG." + t), "hud should use " + t);
  }
});

test("no stray characters break the popup markup", () => {
  const html = read("popup/popup.html");
  // Guard against the "etra"/"reward" class of typo that silently breaks layout.
  assert.ok(!/\betra\b/.test(html), "stray token in popup.html");
  assert.ok(!/\breward\b/.test(html), "stray token in popup.html");
});

test("options page documents the keyboard shortcuts and can reset", () => {
  const html = read("options/options.html");
  assert.match(html, /class="keys"/, "options should show a shortcuts table");
  assert.match(html, /data-other="Ctrl"/, "⌘ badge should carry a Ctrl fallback label");
  assert.match(html, /id="reset"/, "options should offer Reset to defaults");
  assert.match(html, /chrome:\/\/extensions\/shortcuts/, "should point at the shortcuts page");
});
