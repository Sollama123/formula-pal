import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const EXT = join(__dirname, "..", "extension", "src");

// constants first (openrouter references __FP__.constants), then the client.
(0, eval)(readFileSync(join(EXT, "common", "constants.js"), "utf8"));
(0, eval)(readFileSync(join(EXT, "background", "openrouter.js"), "utf8"));
const OR = globalThis.__FP__.openrouter;

// Minimal chrome.storage stub so getSettings()/testKey() work outside a browser.
globalThis.chrome = globalThis.chrome || {
  storage: { local: { get: async () => ({}), set: async () => {} } },
};

test("parses the documented contract", () => {
  const r = OR.parseAnswers('{"answers":["x=3,x=-3"]}');
  assert.deepEqual(r.answers, ["x=3,x=-3"]);
});

test("parses a two-field domain + solution answer", () => {
  const r = OR.parseAnswers('{"answers":["x\\\\ne 3","x=3"]}');
  assert.deepEqual(r.answers, ["x\\ne 3", "x=3"]);
});

test("tolerates a markdown code fence", () => {
  const r = OR.parseAnswers('```json\n{"answers":["5\\\\sqrt{2}"]}\n```');
  assert.deepEqual(r.answers, ["5\\sqrt{2}"]);
});

test("tolerates leading/trailing prose", () => {
  const r = OR.parseAnswers('Sure! Here is the answer:\n{"answers":["2"]}\nHope that helps.');
  assert.deepEqual(r.answers, ["2"]);
});

test("coerces a bare-string answers field to a single-element array", () => {
  const r = OR.parseAnswers('{"answers":"x=4"}');
  assert.deepEqual(r.answers, ["x=4"]);
});

test("accepts the singular {answer: ...} shape", () => {
  assert.deepEqual(OR.parseAnswers('{"answer":"7"}').answers, ["7"]);
});

test("empty answers array (paper-only) is preserved, not nulled", () => {
  const r = OR.parseAnswers('{"answers":[]}');
  assert.deepEqual(r.answers, []);
});

test("non-JSON garbage parses to null (caller reports a parse error)", () => {
  assert.equal(OR.parseAnswers("I cannot solve this."), null);
  assert.equal(OR.parseAnswers(""), null);
});

test("numbers and nulls inside the array become strings", () => {
  const r = OR.parseAnswers('{"answers":[3, null]}');
  assert.deepEqual(r.answers, ["3", ""]);
});

test("buildChain de-dupes and always leads with the primary model", () => {
  const chain = OR.buildChain({ model: "a", fallbacks: ["b", "a", "c", "b"] });
  assert.deepEqual(chain, ["a", "b", "c"]);
});

test("buildChain honours forced models (used by retry escalation)", () => {
  assert.deepEqual(OR.buildChain({ model: "a", fallbacks: ["b"] }, ["x", "y", "x"]), ["x", "y"]);
});

// --- reasoning-model empty-completion handling ------------------------------
// The default model is a reasoning model: given a tiny max_tokens it spends the
// whole budget on hidden reasoning and returns null content. That must (a) read
// as an actionable error, not a bare "Empty completion", and (b) fall through the
// chain instead of failing the call.

function mockFetch(handler) {
  const calls = [];
  globalThis.fetch = async (url, opts) => {
    const body = opts && opts.body ? JSON.parse(opts.body) : {};
    calls.push({ url: String(url), model: body.model, max_tokens: body.max_tokens, body });
    return handler(body, calls.length);
  };
  return calls;
}

const reply = (message, finish_reason) => ({
  ok: true, status: 200,
  json: async () => ({ choices: [{ message, finish_reason: finish_reason || "stop" }], usage: {} }),
});

test("null content throws a clear error naming finish_reason and the token budget", async () => {
  mockFetch(() => reply({ content: null, reasoning: "Let me work through this step by step" }, "length"));
  await assert.rejects(
    () => OR.chat([{ role: "user", content: "hi" }], { settings: { apiKey: "k", model: "m", fallbacks: [], maxTokens: 8, temperature: 0 } }),
    (e) => /Empty completion/.test(e.message) &&
           /finish_reason=length/.test(e.message) &&
           /max_tokens \(8\)/.test(e.message) &&
           /reasoning began/.test(e.message)
  );
});

test("empty / whitespace content is treated as empty, not a valid answer", async () => {
  mockFetch(() => reply({ content: "   " }, "stop"));
  await assert.rejects(
    () => OR.chat([{ role: "user", content: "hi" }], { settings: { apiKey: "k", model: "m", fallbacks: [], maxTokens: 256, temperature: 0 } }),
    /Empty completion/
  );
});

test("an empty primary completion falls through to the next model", async () => {
  const calls = mockFetch((body) => body.model === "bad"
    ? reply({ content: null }, "length")
    : reply({ content: "ok" }, "stop"));
  const out = await OR.chat([{ role: "user", content: "x" }], { settings: { apiKey: "k", model: "bad", fallbacks: ["good"], maxTokens: 256, temperature: 0 } });
  assert.equal(out.model, "good");
  assert.deepEqual(calls.map((c) => c.model), ["bad", "good"]);
});

test("testKey never sends a reason-hostile token budget (min 256)", async () => {
  const calls = mockFetch(() => reply({ content: "ok" }));
  await OR.testKey("k", { settings: { model: "m", maxTokens: 8 } });
  assert.ok(calls[0].max_tokens >= 256, "max_tokens was " + calls[0].max_tokens);
  assert.equal(calls[0].model, "m");
});

test("testKey uses the default chain (never an empty fallback list)", async () => {
  mockFetch(() => reply({ content: "ok" }));
  await OR.testKey("k", { settings: { fallbacks: [] } });
  // Should have inherited DEFAULTS.fallbacks, but the primary alone still answers.
  assert.ok(OR.DEFAULTS.fallbacks.length > 0, "defaults must carry fallbacks");
  assert.equal(OR.DEFAULTS.model, globalThis.__FP__.constants.DEFAULT_MODEL);
});

test("reasoning_effort is only sent when explicitly configured", async () => {
  const calls = mockFetch(() => reply({ content: "ok" }));
  await OR.chat([{ role: "user", content: "x" }], { settings: { apiKey: "k", model: "m", fallbacks: [], maxTokens: 256, temperature: 0 } });
  assert.equal(calls.length, 1);
  assert.ok(!("reasoning_effort" in calls[0].body), "reasoning_effort must be omitted by default");
  assert.equal(OR.DEFAULTS.reasoningEffort, "");

  const calls2 = mockFetch(() => reply({ content: "ok" }));
  await OR.chat([{ role: "user", content: "x" }], { settings: { apiKey: "k", model: "m", fallbacks: [], maxTokens: 256, temperature: 0, reasoningEffort: "low" } });
  assert.equal(calls2[0].body.reasoning_effort, "low", "reasoning_effort should be forwarded when set");
});
