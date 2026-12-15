import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const EXT = join(ROOT, "extension");

const manifest = JSON.parse(readFileSync(join(EXT, "manifest.json"), "utf8"));
(0, eval)(readFileSync(join(EXT, "src", "common", "constants.js"), "utf8"));
const C = globalThis.__FP__.constants;

const extPath = (p) => join(EXT, p);
const exists = (p) => existsSync(extPath(p));

test("manifest is valid MV3", () => {
  assert.equal(manifest.manifest_version, 3);
  assert.ok(manifest.name && manifest.description);
  assert.ok(Number(manifest.minimum_chrome_version) >= 102, "MAIN world content scripts need Chrome 102+");
});

test("manifest version matches constants.VERSION", () => {
  assert.equal(manifest.version, C.VERSION, "bump both manifest.json and constants.js together");
});

test("manifest name matches constants.NAME", () => {
  assert.equal(manifest.name, C.NAME, "bump both manifest.json and constants.js together");
});

test("the visible name is a generic product name", () => {
  // The toolbar card and shortcut labels must read as a generic study tool,
  // not advertise which site or subject it targets.
  const visible = [manifest.name, C.NAME, manifest.description]
    .concat(Object.values(manifest.commands || {}).map((c) => c.description || ""));
  for (const s of visible) {
    assert.ok(!/school|homework|portal/i.test(s), "visible string is too specific: " + s);
  }
});

test("package.json version matches the extension version", () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  assert.equal(pkg.version, manifest.version, "keep package.json in step with manifest.json");
});

test("permissions cover what the code uses", () => {
  const perms = manifest.permissions || [];
  for (const need of ["storage", "tabs", "scripting"]) {
    assert.ok(perms.includes(need), `missing permission: ${need}`);
  }
  // If scripting is used for on-demand injection, the declared page host must be granted.
  const pageHosts = new Set((manifest.content_scripts || []).flatMap((cs) => cs.matches || []));
  const granted = manifest.host_permissions || [];
  for (const h of pageHosts) {
    assert.ok(granted.includes(h), `host permission required for ${h} (tabs.sendMessage / executeScript)`);
  }
});

test("every declared file exists on disk", () => {
  const refs = [];
  refs.push(manifest.background.service_worker);
  refs.push(manifest.action.default_popup);
  refs.push(manifest.options_page);
  refs.push(...Object.values(manifest.action.default_icon));
  refs.push(...Object.values(manifest.icons));
  for (const cs of manifest.content_scripts) refs.push(...cs.js);
  const missing = refs.filter((p) => !exists(p));
  assert.deepEqual(missing, [], "manifest references missing files: " + missing.join(", "));
});

test("background importScripts targets all exist", () => {
  const src = readFileSync(extPath(manifest.background.service_worker), "utf8");
  const m = src.match(/importScripts\(([^)]*)\)/);
  assert.ok(m, "background worker should importScripts its deps");
  const files = m[1].match(/"([^"]+)"/g).map((s) => s.slice(1, -1));
  const missing = files.filter((f) => !exists(join("src", "background", f)));
  assert.deepEqual(missing, [], "importScripts missing: " + missing.join(", "));
});

test("content-script file lists in manifest and constants agree", () => {
  const main = manifest.content_scripts.find((c) => c.world === "MAIN");
  const iso = manifest.content_scripts.find((c) => c.world === "ISOLATED");
  assert.deepEqual(main.js, C.CONTENT_MAIN_FILES, "MAIN file list drift");
  assert.deepEqual(iso.js, C.CONTENT_ISOLATED_FILES, "ISOLATED file list drift");
  for (const f of C.CONTENT_MAIN_FILES.concat(C.CONTENT_ISOLATED_FILES)) {
    assert.ok(exists(f), "injected file missing: " + f);
  }
});

test("the two content-script worlds share no file (Chrome de-dupes shared paths)", () => {
  // Chrome injects a script path listed in MORE THAN ONE content_scripts entry into
  // only ONE world. A shared file silently starved the isolated world of constants:
  // its bridge threw on load ("Cannot read properties of undefined (reading
  // 'constants')") and the HUD never appeared. Keep the two file sets disjoint.
  const overlap = C.CONTENT_MAIN_FILES.filter((f) => C.CONTENT_ISOLATED_FILES.includes(f));
  assert.deepEqual(overlap, [], "MAIN and ISOLATED file lists must not overlap: " + overlap.join(", "));

  const main = manifest.content_scripts.find((c) => c.world === "MAIN");
  const iso = manifest.content_scripts.find((c) => c.world === "ISOLATED");
  const manifestOverlap = main.js.filter((f) => iso.js.includes(f));
  assert.deepEqual(manifestOverlap, [], "manifest content_scripts share files: " + manifestOverlap.join(", "));
});

test("each world lists its own bootstrap before dependents", () => {
  // The isolated world keeps the shared constants; the MAIN world is self-contained
  // (its selectors live in site-dom.js) so the two worlds never share a path.
  assert.equal(C.CONTENT_ISOLATED_FILES[0], "src/common/constants.js");
  assert.ok(C.CONTENT_ISOLATED_FILES.includes("src/content/content.js"), "content bridge must be injected");
  assert.ok(C.CONTENT_ISOLATED_FILES.includes("src/content/hud.js"), "HUD must be injected");
  assert.equal(C.CONTENT_MAIN_FILES[0], "src/content/mathml.js");
  assert.ok(C.CONTENT_MAIN_FILES.includes("src/content/site-dom.js"), "DOM bridge must be injected");
});

test("message types are non-empty, unique FP_* strings", () => {
  const values = Object.values(C.MSG);
  for (const v of values) assert.match(v, /^FP_[A-Z_]+$/);
  assert.equal(new Set(values).size, values.length, "duplicate message type");
});

test("popup/options/HUD message types are all declared in constants", () => {
  const declared = new Set(Object.values(C.MSG));
  const files = [
    "src/popup/popup.js",
    "src/options/options.js",
    "src/content/hud.js",
    "src/content/content.js",
    "src/background/index.js"
  ];
  const used = new Set();
  for (const f of files) {
    const src = readFileSync(extPath(f), "utf8");
    for (const m of src.matchAll(/C\.MSG\.([A-Z_]+)/g)) used.add(m[1]);
  }
  const unknown = [...used].filter((k) => !(k in C.MSG));
  assert.deepEqual(unknown, [], "messages used but not declared: " + unknown.join(", "));
});

test("declared keyboard commands are handled by the background", () => {
  const commands = manifest.commands || {};
  const names = Object.keys(commands);
  assert.ok(names.length > 0, "expected at least one command");
  const bg = readFileSync(extPath("src/background/index.js"), "utf8");
  assert.ok(/chrome\.commands\.onCommand\.addListener/.test(bg), "background must listen for commands");
  for (const name of names) {
    assert.ok(commands[name].description, `command "${name}" needs a description`);
    assert.ok(bg.includes(`"${name}"`), `background does not handle command "${name}"`);
  }
});

test("each command declares both a default and a mac key", () => {
  for (const [name, cmd] of Object.entries(manifest.commands || {})) {
    const key = cmd.suggested_key || {};
    assert.match(key.default || "", /^(Ctrl|Alt|Command|MacCtrl)/, `${name} needs a default key`);
    assert.match(key.mac || "", /^(Command|MacCtrl)/, `${name} needs a Mac key`);
  }
});

test("HUD persists its collapsed state through a declared store key", () => {
  const src = readFileSync(extPath("src/content/hud.js"), "utf8");
  assert.ok(/C\.STORE\.HUD_COLLAPSED/.test(src), "HUD should remember collapsed state");
  assert.ok(C.STORE.HUD_COLLAPSED, "constants must declare STORE.HUD_COLLAPSED");
});

test("the key-test path uses OR.testKey, never a reason-hostile token budget", () => {
  // A reasoning model given maxTokens: 8 spends it all on hidden reasoning and
  // returns null content — the key looks broken. Both test buttons must go through
  // OR.testKey, which enforces a sane budget and the fallback chain.
  for (const f of ["src/onboarding/onboarding.js", "src/options/options.js"]) {
    const src = readFileSync(extPath(f), "utf8");
    assert.ok(/OR\.testKey\(/.test(src), f + " should validate the key via OR.testKey");
    assert.ok(!/maxTokens:\s*8\b/.test(src), f + " must not test with maxTokens: 8");
    assert.ok(!/fallbacks:\s*\[\s*\]/.test(src), f + " must not test with an empty fallback list");
  }
});

test("the two postMessage bridges use distinct channels (no id collisions)", () => {
  // content.js and hud.js both drive the MAIN world over window.postMessage and
  // both number requests from 1. Without a per-bridge token, one bridge's response
  // can be consumed by the other's pending map, after which the real reply is
  // dropped and the call times out ("timeout: fillGrade").
  const content = readFileSync(extPath("src/content/content.js"), "utf8");
  const hud = readFileSync(extPath("src/content/hud.js"), "utf8");
  const mw = readFileSync(extPath("src/content/main-world.js"), "utf8");

  const tokenOf = (s) => (s.match(/var SRC = "([^"]+)"/) || [])[1];
  const cTok = tokenOf(content), hTok = tokenOf(hud);
  assert.ok(cTok && hTok, "both bridges must declare a SRC token");
  assert.notEqual(cTok, hTok, "the two bridges must not share a channel token");

  for (const [name, s] of [["content.js", content], ["hud.js", hud]]) {
    assert.ok(/src: SRC/.test(s), name + " must send its SRC token");
    assert.ok(/d\.src !== SRC/.test(s), name + " must ignore responses for another channel");
  }
  assert.ok(/src: d\.src/.test(mw), "main-world.js must echo the caller's SRC token");
});

test("the DOM converter understands the portal's HTML fraction/sqrt tables", () => {
  // the portal renders most math as nested <table class="fraction|sqrt">, not MathML.
  // A generic <table> branch silently turned every fraction into "\log".
  const src = readFileSync(extPath("src/content/mathml.js"), "utf8");
  assert.ok(/fraction-top/.test(src) && /fraction-bottom/.test(src), "must read fraction rows");
  assert.ok(/sqrt-body/.test(src), "must read the radical body");
  assert.ok(/\\bfraction\\b/.test(src), "must dispatch on the fraction class");
  assert.ok(/\\bsqrt\\b/.test(src), "must dispatch on the sqrt class");
  assert.ok(!/case "table": return logTable/.test(src), "a bare <table> must not become \\log");
});

test("typing modes are well-formed presets with a valid default", () => {
  const P = C.ENTRY_PRESETS;
  assert.ok(P && typeof P === "object", "ENTRY_PRESETS must exist");
  for (const k of ["fast", "human", "careful"]) {
    assert.ok(P[k], "missing preset " + k);
    assert.equal(typeof P[k].label, "string");
    assert.equal(typeof P[k].perChar, "number");
  }
  assert.equal(P.fast.perChar, 0, "fast mode must be instant");
  assert.ok(P.human.perChar > 0, "human mode must animate");
  assert.ok(P.careful.perChar > P.human.perChar, "careful is slower than human");
  assert.ok(C.ENTRY_PRESETS[C.DEFAULT_ENTRY_MODE], "DEFAULT_ENTRY_MODE must name a real preset");
});

test("the background resolves the mode into concrete timings and forwards them", () => {
  const bg = readFileSync(extPath("src/background/index.js"), "utf8");
  assert.match(bg, /function typingParams\(settings\)/, "background owns mode → timing resolution");
  assert.match(bg, /C\.ENTRY_PRESETS/, "resolution must come from the shared presets");
  assert.match(bg, /typing:\s*typingParams\(settings\)/, "FILL_GRADE must carry the resolved timings");
  // Fast mode must zero the pre-grade pause so it stays instant.
  assert.match(bg, /mode === "fast" \? 0/, "fast mode must skip the pre-grade pause");
});

test("the FILL_GRADE bridge allows time for animated entry and forwards typing", () => {
  const content = readFileSync(extPath("src/content/content.js"), "utf8");
  assert.match(content, /typing:\s*msg\.typing/, "content.js must pass typing to the MAIN world");
  // Human/careful modes can take many seconds for a long answer; 60s of headroom.
  assert.match(content, /"fillGrade",\s*\{[^}]*typing[^}]*\},\s*60000\)/, "fillGrade needs a generous timeout");
});

test("the manifest loads humanize.js into the MAIN world only", () => {
  const main = manifest.content_scripts.find((cs) => cs.world === "MAIN");
  assert.ok(main, "a MAIN-world content script entry must exist");
  assert.ok(main.js.includes("src/content/humanize.js"), "MAIN world must load the humanizer");
  const iso = manifest.content_scripts.filter((cs) => cs.world !== "MAIN");
  for (const cs of iso) {
    assert.ok(!cs.js.includes("src/content/humanize.js"), "humanizer must not leak into the isolated world");
  }
});
