---
name: cel
description: Write, review, and validate CEL (Common Expression Language) expressions for GCP IAM Conditions, Firebase Rules, Kubernetes admission policies, Envoy auth, and custom CEL evaluators. Use when user mentions CEL, IAM conditions, Firebase security rules, Kyverno/OPA policies, or asks to write attribute-based access expressions.
trigger: /cel
---

# CEL (Common Expression Language)

## Quick start

```cel
# IAM condition: restrict to prod resources during business hours
resource.name.startsWith("projects/my-project/") &&
request.time.getHours("Europe/London") >= 9 &&
request.time.getHours("Europe/London") < 18
```

Validate locally: `node scripts/validate.js "<expression>"`

## Workflows

### 1. Write an expression

1. Identify the **context object** available (each platform exposes different variables)
2. Build the predicate — CEL always returns a single typed value
3. Use `has()` before accessing optional fields: `has(resource.labels.env) && resource.labels.env == "prod"`
4. Run the validator script to catch syntax errors before deploying

### 2. Common patterns

```cel
# String match
resource.name.startsWith("projects/acme/")
resource.name.matches("^projects/[a-z]+/.*$")

# List membership
"viewer" in request.auth.token.roles

# Null / field existence guard
request.auth != null && request.auth.token.email_verified == true

# Timestamp window
request.time >= timestamp("2025-01-01T00:00:00Z") &&
request.time <  timestamp("2026-01-01T00:00:00Z")

# Map label access
resource.labels["team"] == "platform"

# Size guard
request.resource.data.size() <= 1048576

# Type check
type(value) == int
```

### 3. Platform-specific notes

| Platform | Entry point | Key variables |
|---|---|---|
| GCP IAM Conditions | Boolean must be `true` to allow | `request.time`, `resource.name`, `resource.service`, `resource.type` |
| Firebase Rules | `allow read: if <expr>` | `request.auth`, `request.resource`, `resource`, `request.time` |
| Kubernetes (CEL admission) | `x-kubernetes-validations` rule | `self`, `oldSelf`, `object`, `oldObject` |
| Kyverno | `cel-expressions` policy | `object`, `request`, `namespaceObject` |

### 4. Validate

```bash
node scripts/validate.js 'request.auth != null && "admin" in request.auth.token.roles'
```

See [REFERENCE.md](REFERENCE.md) for full type system, macros, string/timestamp methods, and platform variable schemas.

### 5. Common mistakes

- Accessing optional field without `has()` guard → runtime error
- Comparing `null` with `==` on missing field instead of using `has()`
- Using `&&` short-circuit on left side that may error — put existence check first
- Forgetting CEL strings use `"` not backticks
- `matches()` uses RE2 syntax, not PCRE — no lookaheads

### 6. Type system quick ref

| CEL type | Notes |
|---|---|
| `int` | 64-bit signed |
| `uint` | 64-bit unsigned, suffix `u`: `42u` |
| `double` | IEEE 754 |
| `string` | UTF-8 |
| `bytes` | `b"..."` |
| `bool` | `true` / `false` |
| `timestamp` | RFC 3339 via `timestamp()` |
| `duration` | `duration("1h30m")` |
| `list` | `[a, b, c]` |
| `map` | `{"key": value}` |
| `null_type` | `null` |
