import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const src = (p) => readFileSync(new URL("../extension/src/" + p, import.meta.url), "utf8");

// Loads the real worker against a fake browser and a fake API.
function worker({ content, problem = {}, settings = {}, status = 200 }) {
  const sent = [];
  let listener;
  const event = { addListener() {} };
  const ctx = {
    console, setTimeout, clearTimeout, setInterval, clearInterval, AbortController, AbortSignal, TextDecoder,
    importScripts() {},
    fetch: async () => status === 200
      ? { ok: true, status, json: async () => ({ choices: [{ message: { content }, finish_reason: "stop" }] }) }
      : { ok: false, status, text: async () => "" },
    chrome: {
      runtime: {
        id: "me", getPlatformInfo() {}, onConnect: event, onInstalled: event,
        onMessage: { addListener(fn) { listener = fn; } }
      },
      storage: { local: { get: async () => ({ fp_settings: { apiKey: "k", entryMode: "fast", solveDelayMs: 0, ...settings } }), setAccessLevel: async () => {} } },
      tabs: {
        query: async () => [{ id: 1 }], get: async () => ({}), update: async () => {},
        sendMessage: async (id, msg) => {
          sent.push(msg);
          if (msg.type === "FP_SCRAPE") return { ok: true, data: { key: "7|0", fieldCount: 1, problemText: "1+1", ...problem } };
          if (msg.type === "FP_LIST_ITEMS") return { ok: true, data: [{ label: "1" }, { label: "2" }, { label: "3" }] };
          if (msg.type === "FP_FILL_GRADE") return { ok: true, data: { ok: true, after: [], allCorrect: true } };
          return { ok: true, data: { ok: true } };
        }
      }
    }
  };
  vm.createContext(ctx);
  for (const f of ["common/constants.js", "background/openrouter.js", "background/prompt.js", "background/index.js"]) vm.runInContext(src(f), ctx);
  return { sent, bg: ctx.__FP__.background, message: (m, sender) => new Promise((r) => { if (listener(m, sender, r) !== true) r(undefined); }) };
}

const fills = (w) => w.sent.filter((m) => m.type === "FP_FILL_GRADE");

test("an answer is entered with the item it was solved for", async () => {
  const w = worker({ content: '{"answers":["2"]}' });
  const r = await w.bg.solveCurrent();
  assert.equal(r.result.allCorrect, true);
  assert.equal(fills(w)[0].expect, "7|0");
});

test("nothing is submitted when the model is unsure or cannot see the figure", async () => {
  for (const opts of [{ content: '{"answers":[""]}' }, { content: "no idea" }, { content: '{"answers":["2"]}', problem: { hasFigure: true, figures: [] } }]) {
    const w = worker(opts);
    await w.bg.solveCurrent();
    assert.equal(fills(w).length, 0);
  }
});

test("only one run at a time, and Stop prevents the pending submission", async () => {
  const w = worker({ content: '{"answers":["2"]}' });
  const first = w.bg.solveCurrent();
  assert.match((await w.bg.solveCurrent()).error, /Already/);
  await w.message({ type: "FP_STOP" }, { id: "me" });
  await first;
  assert.equal(fills(w).length, 0);
});

test("a rejected key ends a whole-page run at the first item", async () => {
  const w = worker({ status: 401 });
  await w.bg.solveAll();
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(w.sent.filter((m) => m.type === "FP_GOTO").length, 1);
  assert.equal(w.bg.snapshot().running, false);
});

test("messages from anyone else are ignored", async () => {
  const w = worker({ content: "" });
  assert.equal(await w.message({ type: "FP_SOLVE_ALL" }, { id: "someone-else" }), undefined);
  assert.equal(w.sent.length, 0);
});
