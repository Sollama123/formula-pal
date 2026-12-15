/**
 * Vision helper: capture the visible portal tab and build a multimodal message so
 * a vision model can read a problem the DOM scraper couldn't express as text.
 */
(function (g) {
  "use strict";

  var C = g.__FP__.constants;

  // captureVisibleTab is callback-based in every Chrome version; wrap it.
  function capture(windowId) {
    return new Promise(function (resolve, reject) {
      try {
        chrome.tabs.captureVisibleTab(windowId, { format: "png" }, function (dataUrl) {
          if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
          if (!dataUrl) return reject(new Error("captureVisibleTab returned nothing"));
          resolve(dataUrl);
        });
      } catch (e) { reject(e); }
    });
  }

  function buildMessages(prompt, problem, dataUrl) {
    var text = prompt.buildUser(problem) +
      "\n\nA screenshot of the on-screen problem is attached. Read the mathematics from the image.";
    return [
      { role: "system", content: prompt.buildSystem() },
      {
        role: "user",
        content: [
          { type: "text", text: text },
          { type: "image_url", image_url: { url: dataUrl } }
        ]
      }
    ];
  }

  function visionChain(settings) {
    var chain = [settings.visionModel || C.VISION_MODEL].concat(settings.fallbacks || []);
    var seen = {};
    return chain.filter(function (m) { if (!m || seen[m]) return false; seen[m] = 1; return true; });
  }

  g.__FP__ = g.__FP__ || {};
  g.__FP__.vision = { capture: capture, buildMessages: buildMessages, visionChain: visionChain };
})(typeof globalThis !== "undefined" ? globalThis : self);
