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

const one = (extra) => ({ settings: { apiKey: "k", model: "m", fallbacks: [], maxTokens: 256, temperature: 0, ...extra } });

test("null content throws a clear error naming finish_reason and the token budget", async () => {
  mockFetch(() => reply({ content: null, reasoning: "Let me work through this" }, "length"));
  await assert.rejects(() => OR.chat([], one({ maxTokens: 8 })), /Empty reply from m \(finish_reason=length\).*all 8 tokens/);
});

test("empty / whitespace content is treated as empty, not a valid answer", async () => {
  mockFetch(() => reply({ content: "   " }, "stop"));
  await assert.rejects(() => OR.chat([], one()), /Empty reply/);
});

test("an empty primary completion falls through to the next model", async () => {
  const calls = mockFetch((body) => body.model === "bad"
    ? reply({ content: null }, "length")
    : reply({ content: "ok" }, "stop"));
  const out = await OR.chat([{ role: "user", content: "x" }], { settings: { apiKey: "k", model: "bad", fallbacks: ["good"], maxTokens: 256, temperature: 0 } });
  assert.equal(out.model, "good");
  assert.deepEqual(calls.map((c) => c.model), ["bad", "good"]);
});

test("testKey checks the key without paying for a completion", async () => {
  const calls = mockFetch(() => ({ ok: true, status: 200, json: async () => ({ data: { limit_remaining: 3 } }) }));
  assert.deepEqual(await OR.testKey("k"), { remaining: 3 });
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /\/api\/v1\/key$/);
});

const httpFail = (status, message) => ({ ok: false, status, text: async () => JSON.stringify({ error: { message } }) });

test("bad key and no credit stop at the first model with a plain message", async () => {
  for (const [status, code] of [[401, "auth"], [402, "credit"]]) {
    const calls = mockFetch(() => httpFail(status, "nope"));
    await assert.rejects(() => OR.chat([], one({ fallbacks: ["b", "c"] })), (e) => e.code === code);
    assert.equal(calls.length, 1);
  }
});

test("rate limits fall through the chain, then report as rate limiting", async () => {
  const calls = mockFetch(() => httpFail(429, "slow down"));
  await assert.rejects(() => OR.chat([], one({ fallbacks: ["b"] })), (e) => e.code === "rate" && /rate limiting/.test(e.message));
  assert.equal(calls.length, 2);
});

test("an error message never repeats a key", async () => {
  mockFetch(() => httpFail(400, "bad header sk-or-v1-abc123"));
  await assert.rejects(() => OR.chat([], one()), (e) => !e.message.includes("abc123"));
});

test("a cut-off reply moves to the next model when the whole reply is needed", async () => {
  const calls = mockFetch((body) => reply({ content: "{" }, body.model === "m" ? "length" : "stop"));
  const out = await OR.chat([], { ...one({ fallbacks: ["b"] }), wholeReply: true });
  assert.equal(out.model, "b");
  assert.equal(calls.length, 2);
});

function sse(chunks) {
  const enc = new TextEncoder();
  const body = new ReadableStream({ start(c) { chunks.forEach((x) => c.enqueue(enc.encode(x))); c.close(); } });
  return { ok: true, status: 200, body };
}
const delta = (content, finish) => "data: " + JSON.stringify({ choices: [{ delta: { content }, finish_reason: finish || null }] }) + "\n\n";

test("streaming survives split lines and keep-alive comments", async () => {
  const whole = ": OPENROUTER PROCESSING\n\n" + delta("Try ") + delta("factoring.", "stop") + "data: [DONE]\n\n";
  mockFetch(() => sse([whole.slice(0, 40), whole.slice(40, 61), whole.slice(61)]));
  const seen = [];
  const out = await OR.chat([], { ...one(), onDelta: (d) => seen.push(d) });
  assert.equal(seen.join(""), "Try factoring.");
  assert.equal(out.truncated, false);
});

test("a stream that drops is marked cut off; a mid-stream error never switches model", async () => {
  mockFetch(() => sse([delta("half")]));
  assert.equal((await OR.chat([], { ...one(), onDelta: () => {} })).truncated, true);
  const calls = mockFetch(() => sse([delta("half"), 'data: {"error":{"code":502,"message":"gone"}}\n\n']));
  await assert.rejects(() => OR.chat([], { ...one({ fallbacks: ["b"] }), onDelta: () => {} }), /gone/);
  assert.equal(calls.length, 1);
});

const hang = () => (url, opts) => new Promise((_, rej) => opts.signal.addEventListener("abort", () => rej(new Error("aborted"))));

test("a silent model times out", async () => {
  globalThis.fetch = hang();
  await assert.rejects(() => OR.chat([], { ...one(), timeoutMs: 10 }), (e) => e.code === "timeout");
});

test("cancel aborts the request and tries nothing else", async () => {
  let n = 0;
  const h = hang();
  globalThis.fetch = (u, o) => { n++; return h(u, o); };
  const ctl = new AbortController();
  setTimeout(() => ctl.abort(), 5);
  await assert.rejects(() => OR.chat([], { ...one({ fallbacks: ["b"] }), signal: ctl.signal }), (e) => e.code === "aborted");
  assert.equal(n, 1);
});

test("LaTeX with single backslashes survives JSON parsing", () => {
  const raw = String.raw`{"answers":["\frac{1}{2}","x\ne 3","\sqrt{2}","\{1\}\underline{a}"]}`;
  assert.deepEqual(OR.parseAnswers(raw).answers, ["\\frac{1}{2}", "x\\ne 3", "\\sqrt{2}", "\\{1\\}\\underline{a}"]);
});

test("braces in prose before the JSON do not break parsing", () => {
  assert.deepEqual(OR.parseAnswers('The set {1, 2} works.\n{"answers":["1,2"]}').answers, ["1,2"]);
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
