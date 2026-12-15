/**
 * OpenRouter client with model fallback. Runs in the background service worker.
 */
(function (g) {
  "use strict";

  var C = g.__FP__.constants;

  var DEFAULTS = {
    apiKey: "",
    model: C.DEFAULT_MODEL,
    fallbacks: C.DEFAULT_FALLBACKS.slice(),
    visionModel: C.VISION_MODEL,
    temperature: 0,
    // Generous by default: the default model is a *reasoning* model, and a tight
    // budget is spent entirely on hidden reasoning, yielding null content.
    maxTokens: 4096,
    // "", "low", "medium", "high" — sent only when set. "low" cuts reasoning
    // cost/latency and reduces the chance of exhausting max_tokens.
    reasoningEffort: "",
    solveDelayMs: 1200,
    retryOnWrong: true,
    useVision: false
  };

  async function getSettings() {
    var o = await chrome.storage.local.get(C.STORE.SETTINGS);
    return Object.assign({}, DEFAULTS, o[C.STORE.SETTINGS] || {});
  }

  async function saveSettings(patch) {
    var cur = await getSettings();
    var next = Object.assign({}, cur, patch);
    await chrome.storage.local.set({ [C.STORE.SETTINGS]: next });
    return next;
  }

  function buildChain(settings, forced) {
    var chain = (forced && forced.length ? forced : [settings.model].concat(settings.fallbacks || []));
    var seen = {};
    return chain.filter(function (m) { if (!m || seen[m]) return false; seen[m] = 1; return true; });
  }

  // Extract the first JSON object from a possibly chatty completion.
  function extractJson(text) {
    if (!text) return null;
    var s = String(text).trim();
    // Drop a wrapping markdown code fence if the model added one anyway.
    s = s.replace(/^```[a-zA-Z]*\s*/, "").replace(/\s*```$/, "");
    try { return JSON.parse(s); } catch (e) {}
    var start = s.indexOf("{");
    var end = s.lastIndexOf("}");
    if (start >= 0 && end > start) {
      var slice = s.slice(start, end + 1);
      try { return JSON.parse(slice); } catch (e) {}
    }
    return null;
  }

  function parseAnswers(content) {
    var obj = extractJson(content);
    if (!obj || typeof obj !== "object") return null;
    var answers = obj.answers;
    if (typeof answers === "string") answers = [answers];        // {"answers":"x=3"}
    else if (answers != null && !Array.isArray(answers)) answers = [String(answers)];
    if (!Array.isArray(answers)) {
      // tolerate {answer: "..."} or a bare string
      if (typeof obj.answer === "string") answers = [obj.answer];
      else if (typeof obj.answer !== "undefined") answers = [String(obj.answer)];
      else return { answers: null, raw: obj };
    }
    return {
      answers: answers.map(function (a) { return typeof a === "string" ? a : String(a == null ? "" : a); }),
      reasoning: obj.reasoning || ""
    };
  }

  async function chatOnce(model, messages, settings) {
    var body = {
      model: model,
      messages: messages,
      temperature: settings.temperature,
      max_tokens: settings.maxTokens
    };
    if (settings.reasoningEffort) body.reasoning_effort = settings.reasoningEffort;
    var res = await fetch(C.OPENROUTER_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + settings.apiKey,
        "HTTP-Referer": "https://github.com/samckaplan/formula-pal",
        "X-Title": "Formula Pal"
      },
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      var t = await res.text().catch(function () { return ""; });
      throw new Error("OpenRouter " + res.status + ": " + t.slice(0, 240));
    }
    var json = await res.json();
    var choice = (json.choices && json.choices[0]) || null;
    var message = (choice && choice.message) || {};
    var content = message.content;
    if (content == null || (typeof content === "string" && content.trim() === "")) {
      // Reasoning models (deepseek-v4.1-flash, etc.) can spend the entire
      // max_tokens budget on hidden reasoning and hand back null/empty content.
      // Say so plainly: a bare "Empty completion" reads like a bad key when it is
      // really a token-budget/reasoning issue. Throwing also lets the caller's
      // fallback chain move on to the next model.
      var finish = (choice && choice.finish_reason) || "unknown";
      var reasoning = message.reasoning || message.reasoning_content || "";
      var hint = finish === "length"
        ? " — hit max_tokens (" + settings.maxTokens + "); raise it or set reasoning effort to low"
        : "";
      throw new Error("Empty completion from " + model + " (finish_reason=" + finish + ")" + hint +
        (reasoning ? '; reasoning began: "' + String(reasoning).replace(/\s+/g, " ").slice(0, 120) + '\u2026"' : ""));
    }
    return { model: model, content: content, usage: json.usage || null };
  }

  async function chat(messages, opts) {
    opts = opts || {};
    var settings = opts.settings || await getSettings();
    if (!settings.apiKey) throw new Error("No OpenRouter API key set. Open the extension settings and paste your key.");
    var chain = buildChain(settings, opts.forceModels);
    var errors = [];
    for (var i = 0; i < chain.length; i++) {
      try {
        return await chatOnce(chain[i], messages, settings);
      } catch (e) {
        errors.push(chain[i] + ": " + ((e && e.message) || e));
      }
    }
    throw new Error("All models failed:\n" + errors.join("\n"));
  }

  async function listModels() {
    var res = await fetch(C.OPENROUTER_MODELS_URL);
    if (!res.ok) throw new Error("models " + res.status);
    var json = await res.json();
    return (json.data || []).map(function (m) { return { id: m.id, name: m.name }; });
  }

  // Validate a key with a REALISTIC request. Two traps this avoids:
  //  - a tiny max_tokens (e.g. 8) is spent entirely on a reasoning model's hidden
  //    reasoning, so `content` comes back null and the key looks broken;
  //  - an empty fallback list means one flaky model fails the whole test.
  async function testKey(apiKey, opts) {
    var saved = await getSettings();
    var settings = Object.assign({}, saved, (opts && opts.settings) || {}, { apiKey: apiKey });
    if (!settings.maxTokens || settings.maxTokens < 256) settings.maxTokens = 256;
    if (!Array.isArray(settings.fallbacks) || !settings.fallbacks.length) {
      settings.fallbacks = C.DEFAULT_FALLBACKS.slice();
    }
    return chat([{ role: "user", content: "Reply with the single word: ok" }], { settings: settings });
  }

  g.__FP__ = g.__FP__ || {};
  g.__FP__.openrouter = {
    getSettings: getSettings,
    saveSettings: saveSettings,
    chat: chat,
    testKey: testKey,
    parseAnswers: parseAnswers,
    buildChain: buildChain,
    listModels: listModels,
    DEFAULTS: DEFAULTS
  };
})(typeof globalThis !== "undefined" ? globalThis : self);
