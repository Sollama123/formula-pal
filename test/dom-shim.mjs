/**
 * Minimal DOM subset so extension/content/mathml.js can be unit-tested under
 * Node with zero dependencies. Implements only what the converter touches:
 * nodeType, tagName, className, childNodes, children, textContent and a
 * class-based querySelector/querySelectorAll.
 */

export function text(s) {
  return { nodeType: 3, textContent: String(s) };
}

export function el(tag, opts = {}) {
  const node = {
    nodeType: 1,
    tagName: tag.toUpperCase(),
    className: opts.class || ""
  };
  const seed = opts.children || (opts.text != null ? [text(opts.text)] : []);
  node.childNodes = seed.map((k) => (typeof k === "string" ? text(k) : k));
  Object.defineProperty(node, "children", {
    get() { return this.childNodes.filter((n) => n.nodeType === 1); }
  });
  Object.defineProperty(node, "textContent", {
    get() { return this.childNodes.map((n) => n.textContent).join(""); }
  });
  node.querySelector = (sel) => queryAll(node, sel)[0] || null;
  node.querySelectorAll = (sel) => queryAll(node, sel);
  return node;
}

function matchesClass(n, sel) {
  if (sel[0] !== ".") return false;
  const want = sel.slice(1).split(/\s+/);
  const have = (n.className || "").split(/\s+/);
  return want.every((c) => have.includes(c));
}

function queryAll(root, sel) {
  const out = [];
  (function walk(n) {
    for (const c of n.childNodes || []) {
      if (c.nodeType !== 1) continue;
      if (matchesClass(c, sel)) out.push(c);
      walk(c);
    }
  })(root);
  return out;
}
