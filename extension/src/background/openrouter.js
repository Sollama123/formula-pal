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
    useVision: true // send a problem's own figures, never a screenshot of the tab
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

  // Models write LaTeX into JSON strings with single backslashes: "\frac" then
  // parses as form-feed + "rac" and "\sqrt" not at all. Double every backslash
  // that is not already a deliberate escape.
  function fixEscapes(s) {
    return s.replace(/\\\\|\\"|\\\/|\\u[0-9a-fA-F]{4}|\\/g, function (m) { return m === "\\" ? "\\\\" : m; });
  }

  // Extract the first JSON object from a possibly chatty completion.
  function extractJson(text) {
    if (!text) return null;
    var s = fixEscapes(String(text));
    var end = s.lastIndexOf("}");
    // Earlier braces may belong to prose such as "the set {1, 2}".
    for (var start = s.indexOf("{"), tries = 0; start >= 0 && start < end && tries < 20; start = s.indexOf("{", start + 1), tries++) {
      try { return JSON.parse(s.slice(start, end + 1)); } catch (e) {}
    }
    return null;
  }

  function parseAnswers(content) {
    var obj = extractJson(content);
    if (!obj || typeof obj !== "object") return null;
    var answers = obj.answers != null ? obj.answers : obj.answer; // tolerate {answer: "..."}
    if (answers == null) return { answers: null, raw: obj };
    if (!Array.isArray(answers)) answers = [answers];             // {"answers":"x=3"}
    return {
      answers: answers.map(function (a) { return String(a == null ? "" : a).trim().slice(0, 500); }),
      reasoning: obj.reasoning || ""
    };
  }

  function fail(code, message) {
    var e = new Error(message);
    e.code = code;
    return e;
  }

  // Codes where trying another model cannot help.
  var FATAL = { no_key: 1, auth: 1, credit: 1, aborted: 1 };

  function httpError(status, body) {
    var detail = "";
    try { detail = JSON.parse(body).error.message; } catch (e) { detail = String(body || ""); }
    detail = String(detail || "").replace(/sk-or-[\w-]+/g, "sk-or-…").replace(/\s+/g, " ").slice(0, 160);
    if (status === 401) return fail("auth", "OpenRouter rejected the API key. Check it in Settings.");
    if (status === 402) return fail("credit", "Your OpenRouter account is out of credit. Add credit at openrouter.ai, then try again.");
    if (status === 429) return fail("rate", "OpenRouter is rate limiting requests. Wait a minute and try again.");
    return fail("model", "OpenRouter error " + status + (detail ? ": " + detail : ""));
  }

  var TIMEOUT_MS = 60000; // silence, not total time: reset by every streamed chunk

  // Reads a server-sent-events body, calling onData for each JSON chunk.
  async function readStream(res, onData) {
    var reader = res.body.getReader();
    var decoder = new TextDecoder();
    var buf = "";
    for (;;) {
      var part = await reader.read();
      buf += part.done ? "\n" : decoder.decode(part.value, { stream: true });
      var lines = buf.split("\n");
      buf = lines.pop();
      for (var i = 0; i < lines.length; i++) {
        var line = lines[i].trim();
        if (line.indexOf("data:") !== 0) continue; // blank lines and ": keep-alive" comments
        var data = line.slice(5).trim();
        if (data === "[DONE]") return true;
        var json;
        try { json = JSON.parse(data); } catch (e) { continue; }
        onData(json);
      }
      if (part.done) return false;
    }
  }

  async function chatOnce(model, messages, settings, opts) {
    var ctl = new AbortController();
    var timedOut = false, timer = null;
    function arm() {
      clearTimeout(timer);
      timer = setTimeout(function () { timedOut = true; ctl.abort(); }, opts.timeoutMs || TIMEOUT_MS);
    }
    function cancel() { ctl.abort(); }
    if (opts.signal) {
      if (opts.signal.aborted) throw fail("aborted", "Stopped.");
      opts.signal.addEventListener("abort", cancel);
    }
    var body = {
      model: model,
      messages: messages,
      temperature: settings.temperature,
      max_tokens: settings.maxTokens
    };
    if (settings.reasoningEffort) body.reasoning_effort = settings.reasoningEffort;
    if (opts.onDelta) body.stream = true;
    try {
      arm();
      var res = await fetch(C.OPENROUTER_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer " + settings.apiKey,
          "HTTP-Referer": "https://github.com/Sollama123/formula-pal",
          "X-Title": "Formula Pal"
        },
        body: JSON.stringify(body),
        signal: ctl.signal
      });
      if (!res.ok) throw httpError(res.status, await res.text().catch(function () { return ""; }));

      var content = "", finish = null, reasoning = "";
      function take(json, key) {
        // OpenRouter can report a provider failure inside a 200 response.
        if (json.error) throw httpError(json.error.code || 502, JSON.stringify(json));
        var choice = (json.choices && json.choices[0]) || {};
        var msg = choice[key] || {};
        if (choice.finish_reason) finish = choice.finish_reason;
        reasoning += msg.reasoning || msg.reasoning_content || "";
        if (typeof msg.content === "string" && msg.content) {
          content += msg.content;
          if (opts.onDelta) opts.onDelta(msg.content);
        }
      }
      if (opts.onDelta) {
        var done = await readStream(res, function (json) { arm(); take(json, "delta"); });
        if (!done && !finish) finish = "length"; // connection closed mid-reply
      } else {
        take(await res.json(), "message");
      }
      if (!content.trim()) {
        // Reasoning models can spend all of max_tokens before writing anything.
        throw fail("model", "Empty reply from " + model + " (finish_reason=" + (finish || "unknown") + ")" +
          (finish === "length" ? ": it used all " + settings.maxTokens + " tokens on reasoning. Try another model." :
            reasoning ? ": only reasoning came back." : "."));
      }
      return { model: model, content: content, truncated: finish === "length" };
    } catch (e) {
      if (opts.signal && opts.signal.aborted) throw fail("aborted", "Stopped.");
      if (timedOut) throw fail("timeout", model + " did not answer in time.");
      if (e.code && typeof e.code === "string") throw e;
      throw fail("network", "Couldn't reach OpenRouter. Check your internet connection.");
    } finally {
      clearTimeout(timer);
      if (opts.signal) opts.signal.removeEventListener("abort", cancel);
    }
  }

  async function chat(messages, opts) {
    opts = opts || {};
    var settings = opts.settings || await getSettings();
    if (!settings.apiKey) throw fail("no_key", "No OpenRouter API key yet. Add it in Settings.");
    var chain = buildChain(settings, opts.forceModels);
    var last = fail("model", "No model is set. Pick one in Settings.");
    var streamed = false;
    var inner = Object.assign({}, opts);
    if (opts.onDelta) inner.onDelta = function (d) { streamed = true; opts.onDelta(d); };
    for (var i = 0; i < chain.length; i++) {
      try {
        var out = await chatOnce(chain[i], messages, settings, inner);
        // A cut-off JSON reply is useless; a later model may finish it.
        if (opts.wholeReply && out.truncated) { last = fail("model", "The reply from " + chain[i] + " was cut off."); continue; }
        return out;
      } catch (e) {
        // Once text is on screen, switching models would splice two replies.
        if (FATAL[e.code] || streamed) throw e;
        last = e;
      }
    }
    throw last;
  }

  async function listModels() {
    var res = await fetch(C.OPENROUTER_MODELS_URL);
    if (!res.ok) throw new Error("models " + res.status);
    var json = await res.json();
    return (json.data || []).map(function (m) { return { id: m.id, name: m.name }; });
  }

  // Validate a key without paying for a completion.
  async function testKey(apiKey) {
    var res;
    try {
      res = await fetch(C.OPENROUTER_KEY_URL, {
        headers: { "Authorization": "Bearer " + apiKey },
        signal: AbortSignal.timeout(15000)
      });
    } catch (e) { throw fail("network", "Couldn't reach OpenRouter. Check your internet connection."); }
    if (!res.ok) throw httpError(res.status, await res.text().catch(function () { return ""; }));
    var data = ((await res.json()) || {}).data || {};
    if (data.limit_remaining != null && data.limit_remaining <= 0) {
      throw fail("credit", "This key has reached its spending limit.");
    }
    return { remaining: data.limit_remaining == null ? null : data.limit_remaining };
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
