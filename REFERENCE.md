# CEL Reference

## Type system

| CEL type | Maps to |
|---|---|
| `int` | 64-bit signed integer |
| `uint` | 64-bit unsigned integer |
| `double` | IEEE 754 double |
| `bool` | `true` / `false` |
| `string` | UTF-8 string |
| `bytes` | byte sequence |
| `list` | ordered collection `[1, 2, 3]` |
| `map` | key-value `{"a": 1}` |
| `null_type` | `null` |
| `timestamp` | `google.protobuf.Timestamp` |
| `duration` | `google.protobuf.Duration` |

## Built-in macros

| Macro | Description | Example |
|---|---|---|
| `has(e.f)` | Field presence check | `has(resource.labels.env)` |
| `all(list, x, pred)` | All elements match | `all(roles, r, r.startsWith("viewer"))` |
| `exists(list, x, pred)` | Any element matches | `exists(tags, t, t == "prod")` |
| `exists_one(list, x, pred)` | Exactly one matches | `exists_one(items, i, i.primary == true)` |
| `filter(list, x, pred)` | Returns filtered list | `filter(items, i, i.active == true)` |
| `map(list, x, expr)` | Transform list | `map(names, n, n.lowerAscii())` |

## String methods

```cel
s.contains("sub")
s.startsWith("prefix")
s.endsWith("suffix")
s.matches("regex")          # RE2 syntax
s.size()
s.lowerAscii()
s.upperAscii()
s.replace("old", "new")
s.split(",")                # returns list
s.trim()
```

## Timestamp methods

```cel
ts.getFullYear("UTC")
ts.getMonth("UTC")          # 0–11
ts.getDayOfMonth("UTC")     # 0–30
ts.getDayOfWeek("UTC")      # 0=Sun
ts.getHours("UTC")
ts.getMinutes("UTC")
ts.getSeconds("UTC")
```

Timezone strings: `"UTC"`, `"America/New_York"`, `"Europe/London"`, etc.

## Duration literals

```cel
duration("1h")
duration("30m")
duration("24h") 
request.time - timestamp("2024-01-01T00:00:00Z") < duration("720h")
```

## GCP IAM Conditions — available variables

```
request.time               : timestamp
request.origin.ip          : string
resource.name              : string  (full resource path)
resource.service           : string  (e.g. "storage.googleapis.com")
resource.type              : string  (e.g. "storage.googleapis.com/Bucket")
resource.labels            : map<string,string>
resource.tags.values()     : map<string,string>  (tag key → tag value)
```

## Firebase Security Rules — available variables

```
request.auth               : null | { uid, token: { email, email_verified, roles, ... } }
request.resource.data      : map  (incoming write data)
request.resource.size()    : int
resource.data              : map  (existing document data)
request.time               : timestamp
```

## Kubernetes admission CEL — available variables

```
object                     : incoming object (after defaulting)
oldObject                  : existing object (null for CREATE)
self                       : current field value (in x-kubernetes-validations)
oldSelf                    : old field value
request.userInfo           : { username, uid, groups, extra }
request.operation          : "CREATE" | "UPDATE" | "DELETE" | "CONNECT"
```

## Common mistakes

| Mistake | Fix |
|---|---|
| Accessing field without guard | Wrap with `has()`: `has(x.f) && x.f == "v"` |
| Using `&&` on nullable | Check null first: `x != null && x.field == y` |
| Integer division | CEL int division truncates: `5 / 2 == 2` |
| Regex dialect | CEL uses RE2, not PCRE — no lookaheads |
| Modifying state | CEL is pure — no assignments, no side effects |
| Timestamp string format | Must be RFC 3339: `"2024-01-01T00:00:00Z"` |
