/**
 * The one stylesheet, shared by the extension pages and the on-page panel.
 * Kept as a string so the panel can adopt it inside its shadow root without a
 * web-accessible resource (which any page could probe).
 */
(function (g) {
  "use strict";

  var CSS = [
    ":host,:root{--bg:#f7f8fa;--card:#fff;--sunk:#eef0f4;--text:#1b1f2a;--muted:#575e70;--line:#d5d9e2;--accent:#2457d6;--on-accent:#fff;--ok:#0f7a4f;--bad:#b3261e;--warn:#8a5300;color-scheme:light dark}",
    "@media (prefers-color-scheme:dark){:host,:root{--bg:#12151c;--card:#1a1e28;--sunk:#0e1117;--text:#e7eaf2;--muted:#a2a9ba;--line:#30374a;--accent:#8aabff;--on-accent:#0b1430;--ok:#4cd39b;--bad:#ff8f86;--warn:#f5c15c}}",
    ":host{all:initial}",
    "*{box-sizing:border-box}",
    ".hidden{display:none!important}",
    ".ui{font:14px/1.5 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:var(--text);text-align:left;letter-spacing:normal}",
    "body.ui{margin:0;background:var(--bg)}",
    "body.popup{width:380px;padding:14px}",
    ".page{max-width:640px;margin:0 auto;padding:32px 20px 60px}",
    "h1{font-size:22px;margin:0 0 6px}h2{font-size:15px;margin:0 0 8px}h3{font-size:14px;margin:12px 0 4px}.head h1{font-size:16px;margin:0}",
    "p{margin:0 0 10px}",
    "a{color:var(--accent)}",
    ".muted{color:var(--muted);font-size:12.5px}",
    ".card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:16px;margin-bottom:14px}",
    "button,input,textarea{font:inherit;color:inherit}",
    "button,.button{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:7px 12px;font-weight:600;cursor:pointer;color:var(--text);text-decoration:none;display:inline-block}",
    "button:hover,.button:hover{border-color:var(--accent)}",
    "button:disabled{opacity:.5;cursor:default}",
    "button.primary,.button.primary{background:var(--accent);border-color:var(--accent);color:var(--on-accent)}",
    "button.link{border:0;background:none;padding:2px 4px;color:var(--accent);font-weight:500}",
    "button[aria-pressed=true]{border-color:var(--accent);box-shadow:inset 0 0 0 1px var(--accent)}",
    ":focus-visible{outline:2px solid var(--accent);outline-offset:2px}",
    "input[type=text],input[type=password],input[type=number],textarea{width:100%;background:var(--sunk);border:1px solid var(--line);border-radius:8px;padding:8px 10px}",
    "textarea{resize:vertical}",
    "label{display:block;font-size:12.5px;color:var(--muted);margin:10px 0 4px}",
    "label.check{display:flex;gap:8px;align-items:flex-start;font-size:14px;color:var(--text)}",
    ".row{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:8px}",
    ".field{display:flex;gap:8px}",
    ".ok{color:var(--ok)}.bad{color:var(--bad)}",
    ".notice{border:1px solid var(--warn);color:var(--warn);border-radius:8px;padding:8px 10px;margin-bottom:10px}",
    ".answer{background:var(--sunk);border-radius:8px;padding:10px 12px;margin-top:8px;max-height:260px;overflow:auto;overflow-wrap:anywhere}",
    ".answer:empty{display:none}",
    ".answer>div{min-height:.6em}",
    "math{font-size:1.08em}",
    "math[display=block]{margin:6px 0;overflow-x:auto}",
    ".bar{height:4px;background:var(--sunk);border-radius:9px;overflow:hidden;margin-top:8px}",
    ".bar>div{height:100%;width:0;background:var(--accent);transition:width .3s}",
    "pre.log{font:11px/1.5 ui-monospace,Menlo,monospace;color:var(--muted);max-height:90px;overflow:auto;white-space:pre-wrap;margin:8px 0 0}",
    "pre.log:empty{display:none}",
    "kbd{border:1px solid var(--line);border-radius:5px;padding:1px 6px;font:12px ui-monospace,Menlo,monospace;background:var(--sunk)}",
    // on-page panel
    ".panel{position:fixed;right:16px;bottom:16px;width:min(340px,calc(100vw - 24px));max-height:calc(100vh - 32px);overflow:auto;background:var(--card);border:1px solid var(--line);border-radius:14px;box-shadow:0 10px 32px rgba(0,0,0,.25);padding:12px 14px}",
    ".head{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;font-weight:700}",
    ".pill{position:fixed;right:16px;bottom:16px;border-radius:99px;box-shadow:0 8px 24px rgba(0,0,0,.25)}",
    "details{border-top:1px solid var(--line);margin-top:12px;padding-top:8px}",
    "summary{cursor:pointer;font-weight:600}",
    "@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}"
  ].join("\n");

  // Constructed stylesheets are not subject to the page's or our CSP.
  function adopt(target) {
    var sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS);
    target.adoptedStyleSheets = [sheet];
  }

  g.__FP__ = g.__FP__ || {};
  g.__FP__.ui = { css: CSS, adopt: adopt };
  if (g.document && g.location && g.location.protocol === "chrome-extension:" && g.document.body) adopt(g.document);
})(typeof globalThis !== "undefined" ? globalThis : self);
