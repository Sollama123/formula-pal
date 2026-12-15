import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(
  join(__dirname, "..", "extension", "src", "content", "hud.js"),
  "utf8"
);

// IDs present in the injected markup template.
const templateIds = new Set([...src.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
// IDs the JS looks up via the $() helper.
const lookedUp = new Set([...src.matchAll(/\$\("([^"]+)"\)/g)].map((m) => m[1]));

test("HUD has the core elements", () => {
  for (const id of ["card", "all", "one", "stop", "status", "score", "fill", "nudge", "pill", "min"]) {
    assert.ok(templateIds.has(id), "missing HUD element: #" + id);
  }
});

test("every id the HUD looks up exists in its template", () => {
  const dangling = [...lookedUp].filter((id) => !templateIds.has(id));
  assert.deepEqual(dangling, [], "HUD looks up non-existent ids: " + dangling.join(", "));
});

test("HUD never touches MathQuill directly (must go through the MAIN-world bridge)", () => {
  assert.ok(!/mathquillField/.test(src), "hud.js must not access mathquillField");
});

test("HUD sends solves via the declared message types", () => {
  for (const t of ["SOLVE_ALL", "SOLVE_CURRENT", "STOP", "GET_STATE", "OPEN_OPTIONS"]) {
    assert.ok(src.includes("C.MSG." + t), "HUD should use C.MSG." + t);
  }
});
