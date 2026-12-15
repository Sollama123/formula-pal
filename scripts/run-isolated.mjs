#!/usr/bin/env node
/**
 * Launch an ISOLATED Chrome with Formula Pal loaded — its own profile, nothing
 * shared with your everyday Chrome (no cookies, logins, tabs or extensions of
 * yours). Handy for testing the extension without touching your real browser.
 *
 * The browser is spawned DETACHED and unref'd, so it keeps running after this
 * command exits (the earlier Playwright-based version died with its Node process).
 * A DevTools port is opened so the window can also be driven/inspected remotely.
 *
 * Usage:
 *   node scripts/run-isolated.mjs [url]
 *
 * Env:
 *   FP_ISOLATED_PROFILE  profile dir (default ~/AgentWorkspace/scratch/fp-isolated-profile)
 *   FP_DEBUG_PORT        remote debugging port (default 9444)
 *
 * Requires Playwright's Chrome for Testing build (Chrome 137+ ignores
 * --load-extension on the regular stable channel, but the testing build honours
 * it). Only Playwright's `executablePath()` is used to find the binary.
 */
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));

function resolvePlaywright() {
  const candidates = ["playwright", "playwright-core"];
  for (const c of candidates) {
    try { require.resolve(c); return c; } catch {}
  }
  const globals = [
    process.env.PLAYWRIGHT_PATH,
    join(homedir(), ".local/opt", `node-${process.version}-darwin-arm64`, "lib/node_modules/playwright"),
    "/opt/homebrew/lib/node_modules/playwright",
    "/usr/local/lib/node_modules/playwright",
  ].filter(Boolean);
  for (const g of globals) {
    try { require.resolve(g); return g; } catch {}
  }
  throw new Error("Playwright not found. Run: npm i -g playwright && npx playwright install chromium");
}

const { chromium } = require(resolvePlaywright());

const EXT = join(__dirname, "..", "extension");
const PROFILE = process.env.FP_ISOLATED_PROFILE || join(homedir(), "AgentWorkspace", "scratch", "fp-isolated-profile");
const START_URL = process.argv[2] || process.env.FP_START_URL || "about:blank";
const PORT = process.env.FP_DEBUG_PORT || "9444";

if (!existsSync(join(EXT, "manifest.json"))) {
  console.error("No manifest.json in " + EXT);
  process.exit(1);
}
mkdirSync(PROFILE, { recursive: true });

const bin = chromium.executablePath();
const args = [
  `--user-data-dir=${PROFILE}`,
  `--disable-extensions-except=${EXT}`,
  `--load-extension=${EXT}`,
  "--disable-features=DisableLoadExtensionCommandLineSwitch",
  "--no-first-run",
  "--no-default-browser-check",
  `--remote-debugging-port=${PORT}`,
  START_URL,
];

const child = spawn(bin, args, { detached: true, stdio: "ignore" });
child.unref();

console.log("Isolated Chrome launched (detached) — pid " + child.pid);
console.log("  binary : " + bin);
console.log("  profile: " + PROFILE);
console.log("  CDP    : http://127.0.0.1:" + PORT);
console.log("\nIt keeps running after this command exits. Close the window when you're done.");
console.log("Nothing it does touches your real Chrome.");
