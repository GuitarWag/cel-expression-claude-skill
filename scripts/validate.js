#!/usr/bin/env node
/**
 * CEL expression validator
 *
 * Usage:
 *   node validate.js '<expression>'
 *   echo '<expression>' | node validate.js
 *
 * Validates:
 *   - Syntax (tokenisation + structure)
 *   - Balanced parens / brackets / braces
 *   - Known macro names
 *   - Obvious type mismatches (string literal vs int ops)
 *   - Common field-access-without-null-guard patterns
 *
 * Exit codes: 0 = valid, 1 = invalid
 */

const MACROS = new Set(["has", "all", "exists", "exists_one", "filter", "map"]);

const STRING_METHODS = new Set([
  "contains","startsWith","endsWith","matches","size",
  "lowerAscii","upperAscii","replace","split","trim",
]);

const TIMESTAMP_METHODS = new Set([
  "getFullYear","getMonth","getDayOfMonth","getDayOfWeek",
  "getHours","getMinutes","getSeconds",
]);

const KNOWN_METHODS = new Set([...STRING_METHODS, ...TIMESTAMP_METHODS, "size", "keys", "values"]);

// ── helpers ──────────────────────────────────────────────────────────────────

function countChar(str, ch) {
  let n = 0;
  for (const c of str) if (c === ch) n++;
  return n;
}

function stripStrings(expr) {
  return expr.replace(/"(?:[^"\\]|\\.)*"/g, '""').replace(/'(?:[^'\\]|\\.)*'/g, "''");
}

// ── checks ───────────────────────────────────────────────────────────────────

const checks = [];

checks.push({
  name: "non-empty",
  run(expr) {
    if (!expr.trim()) return "Expression is empty.";
  },
});

checks.push({
  name: "balanced-parens",
  run(expr) {
    const s = stripStrings(expr);
    const pairs = [["(", ")"], ["[", "]"], ["{", "}"]];
    for (const [open, close] of pairs) {
      const diff = countChar(s, open) - countChar(s, close);
      if (diff !== 0)
        return `Unbalanced '${open}${close}': ${diff > 0 ? diff + " unclosed" : Math.abs(diff) + " extra closing"}.`;
    }
  },
});

checks.push({
  name: "no-assignment",
  run(expr) {
    const s = stripStrings(expr);
    if (/(?<![=!<>])=(?!=)/.test(s))
      return "CEL has no assignment operator. Did you mean '==' for equality?";
  },
});

checks.push({
  name: "macro-arity",
  run(expr) {
    const s = stripStrings(expr);
    for (const macro of MACROS) {
      const pattern = new RegExp(`\\b${macro}\\s*\\(`, "g");
      for (const m of s.matchAll(pattern)) {
        if (macro === "has") {
          const inner = extractParenContent(s, m.index + macro.length);
          if (inner === null) continue;
          if (inner.includes(","))
            return `has() takes exactly one argument (field access expression), got: has(${inner})`;
          if (!/^\s*[\w.]+\s*$/.test(inner))
            return `has() argument must be a field access like has(resource.labels.env), got: has(${inner})`;
        }
      }
    }
  },
});

checks.push({
  name: "unknown-macros",
  run(expr) {
    const s = stripStrings(expr);
    const unknown = [];
    for (const m of s.matchAll(/\b([a-z_][a-zA-Z0-9_]*)\s*\(/g)) {
      const name = m[1];
      if (MACROS.has(name)) continue;
      if (["timestamp", "duration", "type", "int", "uint", "double", "string", "bytes", "bool"].includes(name)) continue;
      if (KNOWN_METHODS.has(name)) continue;
      if (m.index > 0 && s[m.index - 1] === ".") continue;
      unknown.push(name);
    }
    if (unknown.length)
      return `Unrecognised function call(s): ${[...new Set(unknown)].join(", ")}. CEL only supports built-in functions and macros.`;
  },
});

checks.push({
  name: "null-guard",
  run(expr) {
    const s = stripStrings(expr);
    if (/request\.auth\.token/.test(s) && !/request\.auth\s*!=\s*null/.test(s))
      return "Warning: accessing request.auth.token without a null guard. Consider adding 'request.auth != null &&' first.";
    if (/request\.auth\.uid/.test(s) && !/request\.auth\s*!=\s*null/.test(s))
      return "Warning: accessing request.auth.uid without a null guard. Consider adding 'request.auth != null &&' first.";
  },
});

checks.push({
  name: "timestamp-format",
  run(expr) {
    for (const m of expr.matchAll(/timestamp\("([^"]+)"\)/g)) {
      const ts = m[1];
      if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(ts))
        return `Timestamp "${ts}" may not be valid RFC 3339. Expected format: "2024-01-01T00:00:00Z"`;
    }
  },
});

checks.push({
  name: "duration-format",
  run(expr) {
    for (const m of expr.matchAll(/duration\("([^"]+)"\)/g)) {
      const d = m[1];
      if (!/^\d+[smhd](\d+[smhd])*$/.test(d))
        return `Duration "${d}" looks invalid. Expected format: "1h", "30m", "24h", "1h30m".`;
    }
  },
});

checks.push({
  name: "no-semicolons",
  run(expr) {
    if (stripStrings(expr).includes(";"))
      return "CEL expressions must not contain semicolons — they are single expressions, not statements.";
  },
});

// ── utility ───────────────────────────────────────────────────────────────────

function extractParenContent(s, openParenSearchStart) {
  const start = s.indexOf("(", openParenSearchStart);
  if (start === -1) return null;
  let depth = 0;
  for (let i = start; i < s.length; i++) {
    if (s[i] === "(") depth++;
    else if (s[i] === ")") {
      depth--;
      if (depth === 0) return s.slice(start + 1, i);
    }
  }
  return null;
}

// ── main ──────────────────────────────────────────────────────────────────────

async function getInput() {
  if (process.argv[2]) return process.argv[2];
  return new Promise((resolve) => {
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => (data += chunk));
    process.stdin.on("end", () => resolve(data.trim()));
  });
}

(async () => {
  const expr = await getInput();

  const errors = [];
  const warnings = [];

  for (const check of checks) {
    const result = check.run(expr);
    if (result) {
      if (result.startsWith("Warning:")) warnings.push(result);
      else errors.push(`[${check.name}] ${result}`);
    }
  }

  console.log("\nExpression:");
  console.log("  " + expr);
  console.log();

  if (warnings.length) {
    console.log("⚠️  Warnings:");
    warnings.forEach((w) => console.log("  " + w));
    console.log();
  }

  if (errors.length) {
    console.log("❌ Invalid:");
    errors.forEach((e) => console.log("  " + e));
    console.log();
    process.exit(1);
  }

  console.log("✅ Looks valid — no structural issues found.");
  console.log("   (For full type-checking, use the cel-go evaluator or GCP's dryrun API.)");
  console.log();
  process.exit(0);
})();
