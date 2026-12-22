---
name: count-export-usage
description: Use when a library, lint rule plugin or other package must record which of its exported functions or rules its callers really call, so that exports nobody uses can be found from real runs, or when the recorded counts must be sent as OpenTelemetry metrics. Covers usageMeter and drainUsage from @r_masseater/node-repo/usage.
---

# count-export-usage

Wrap the exports in `usageMeter(import.meta.url)` where they are defined. The wrapper returns the same objects unless `USAGE_METER_SPOOL` names a file. Then each process counts its calls and adds them to that file when it ends.

## Setup

```sh
vp add @r_masseater/node-repo effect @effect/platform-node-shared @effect/sql-sqlite-node
```

```ts
import { usageMeter } from "@r_masseater/node-repo/usage";

export const rules = usageMeter(import.meta.url).rules({
  "no-foo": { meta: {}, create: () => ({}) },
  "no-bar": { meta: {}, create: () => ({}) },
});
```

## Core Patterns

### Wrap each kind of export

| Method              | Counts                                                                                  |
| ------------------- | --------------------------------------------------------------------------------------- |
| `rules(record)`     | A rule that is a function, or its `create`, `createOnce`, `check`, `linter` and `fixer` |
| `functions(record)` | Every function; other values pass through and are listed with 0 calls                   |
| `plugins(record)`   | The rules of each plugin, named `<plugin>/<rule>`                                       |
| `within(prefix)`    | Nothing by itself; the names of the meter it returns start with `<prefix>/`             |

Every wrapped name is recorded. A name with 0 calls in every run is an export that nobody uses.

### Send the counts

```ts
import { drainUsage } from "@r_masseater/node-repo/usage";
import { Effect } from "effect";
import { HttpBody, HttpClient } from "effect/http";

export const sent = drainUsage({
  spool: "node_modules/.cache/usage.db",
  resource: { "service.name": "ci" },
  send: (metrics) =>
    HttpClient.post("http://localhost:4318/v1/metrics", {
      body: HttpBody.jsonUnsafe(metrics),
    }).pipe(Effect.map(({ status }) => status === 200)),
});
```

`metrics` is the OTLP/HTTP JSON body of the metric `code.usage.calls`, with one data point for each export. `drainUsage` empties the file only when `send` answers `true`, so counts that could not be sent go out the next time.

## Common Mistakes

### HIGH: Passing a name instead of the module URL

`usageMeter("my-rules")` records nothing. The name and the version of the library come from the `package.json` above the file, so pass `import.meta.url`.

### MEDIUM: Ending the process with process.exit

The counts are written when the process ends by itself, or when a command started with `start` ends. `process.exit()` skips both.

## Completion

- With `USAGE_METER_SPOOL` set, a run of a caller followed by `drainUsage` sends every wrapped name with its calls, the library and its version.
- Without it, the exports are the very objects that were passed in.

## 出典

- [usageMeter](../../src/usage/meter.ts) and [its tests](../../src/usage/meter.test.ts)
- [drainUsage](../../src/usage/drain.ts) and [its tests, with the check of this skill](../../src/usage/count-export-usage.boundary.test.ts)
- [the task check](../../tests/skills/count-export-usage/task.md)
