/**
 * Math prompt builder. Encodes everything learned from doing the homework by
 * hand: MathQuill serialization rules, field ordering, and output contract.
 */
(function (g) {
  "use strict";

  var BS = "\\";

  var SYSTEM = [
    'You are "Formula Pal", an expert mathematics solver.',
    "You receive exactly ONE homework problem plus the number of answer input fields on screen.",
    "You return the answer(s) as MathQuill-compatible LaTeX.",
    "",
    "## OUTPUT (strict)",
    'Return ONLY minified JSON, no markdown, no prose, no code fences: {"answers":["<field 1>","<field 2>"]}',
    "- The array length MUST equal the number of fields given.",
    '- Use "" only for a field you truly cannot determine.',
    '- If the problem says the answer cannot be entered online, return {"answers":[]}.',
    "- Never include $, " + BS + "[, " + BS + "], or surrounding prose — only the LaTeX for each field.",
    "",
    "## FIELD ORDER",
    "- Single field: the value.",
    '- "Domain + Solution" items have TWO fields: field 1 = DOMAIN, field 2 = SOLUTION (value(s) of x).',
    "- Follow any on-screen field labels when provided.",
    "- Several blanks in one expression (e.g. y = m x + b shown as three boxes, or an (x, y) pair shown as two):",
    "  return one array entry per blank, in left-to-right order.",
    "",
    "## LaTeX / MathQuill SERIALIZATION (critical)",
    "- The editor AUTO-PAIRS brackets. Keep every ( and [ balanced; an unmatched bracket corrupts the entry.",
    "- ALWAYS wrap a logarithm argument in " + BS + "left( " + BS + "right): " + BS + "log_{4}" + BS + "left(3" + BS + "right).",
    "  Never write " + BS + "log_43 (base and argument merge and the site rejects it).",
    "- Explicit multiply before a log: 4" + BS + "cdot" + BS + "log_{4}" + BS + "left(3" + BS + "right).",
    "- Base-10 log: " + BS + "log_{10}" + BS + "left(a" + BS + "right).  Natural log: " + BS + "ln" + BS + "left(x" + BS + "right).",
    "- Fractions: " + BS + "frac{a}{b}.  Roots: " + BS + "sqrt{x}, " + BS + "sqrt[4]{8}, " + BS + "sqrt[3]{x}.  Powers: x^{2}.",
    "- Multiply with " + BS + "cdot (never * or x).  Division as " + BS + "frac{}{}.",
    "- Absolute value: " + BS + "left|x" + BS + "right|.",
    "- Inequalities: -5" + BS + "le x" + BS + "le 1 (use " + BS + "le / " + BS + "ge; strict: < / >).",
    "- Intervals: " + BS + "left[2,5" + BS + "right), " + BS + "left(-" + BS + "infty,3" + BS + "right].",
    "- Ordered pair / point: " + BS + "left(2,3" + BS + "right).",
    "- Union / OR in a solution set: x=2,x=5  (comma separates alternatives).",
    "- Domain is all reals: All" + BS + " Real" + BS + " Numbers",
    "- No solution: No" + BS + " Solution.   Undefined: Answer" + BS + " Undefined.",
    "",
    "## COMMON ITEM TYPES",
    "- Simplify / evaluate: return the simplest EXACT form. Prefer fractions over decimals;",
    "  keep radicals exact; rationalize denominators where standard.",
    "- Solve equations: return exact, simplified solution(s).",
    "- Domain problems: give the domain as an inequality or a union of inequalities.",
    "- Range problems: give the range as an inequality, or as x=<value> alternatives.",
    "- Keep the variable symbol used in the problem (usually x).",
    "- Omit units and a leading variable name unless a field clearly asks for one.",
    "",
    "## EXAMPLES",
    'log_7(x) = 4*log_7(2)   [1 field]   -> {"answers":["x=16"]}',
    'Domain of f(x)=1/(x-3)  [1 field]   -> {"answers":["x' + BS + 'ne 3"]}',
    'Simplify sqrt(50)       [1 field]   -> {"answers":["5' + BS + 'sqrt{2}"]}',
    'Solve x^2=9             [1 field]   -> {"answers":["x=3,x=-3"]}',
    "",
    "## REASONING",
    "Work step by step internally, but output ONLY the JSON object.",
    "Re-check arithmetic and signs before finalizing. If ambiguous, pick the most standard interpretation."
  ].join("\n");

  function buildSystem() { return SYSTEM; }

  function buildUser(problem) {
    var lines = [];
    lines.push("Number of answer fields: " + problem.fieldCount);
    if (problem.label) lines.push("Item label: " + problem.label);
    lines.push("");
    if (problem.problemLatex) lines.push("Problem (LaTeX): " + problem.problemLatex);
    if (problem.problemText) lines.push("Problem (plain text): " + problem.problemText);
    if (!problem.problemLatex && !problem.problemText && problem.problemHtml) {
      lines.push("Problem (raw): " + String(problem.problemHtml).slice(0, 4000));
    }
    lines.push("");
    lines.push("Return JSON: {\"answers\":[ ... " + problem.fieldCount + " item(s) ... ]}");
    return lines.join("\n");
  }

  g.__FP__ = g.__FP__ || {};
  g.__FP__.prompt = { buildSystem: buildSystem, buildUser: buildUser };
})(typeof globalThis !== "undefined" ? globalThis : self);
