---
name: count-export-usage
description: Use when a library, lint rule plugin or other package must record which of its exported functions or rules its callers really call, so that unused exports can be found from real runs, or when the counts that such a package spooled must be merged and sent as OpenTelemetry metrics. Covers usageMeter from @r_masseater/node-repo/usage-meter and talliesIn, mergeTallies and usageMetricsOf from usage-meter/report.
---

# count-export-usage

Wrap the exported functions or rules in `usageMeter(import.meta.url)` where they are defined. Without the `USAGE_METER_SPOOL` environment variable the wrapper returns the very same objects, so it costs nothing in normal runs. With it, every process counts the calls and, when it ends, writes one row to the SQLite key-value database file that the variable names; `usage-meter/report` turns the rows into OTLP metrics, and `msch usage` sends them.

## Setup

```sh
vp add @r_masseater/node-repo effect @effect/platform-node-shared @effect/sql-sqlite-node
```

`@effect/platform-node-shared` and `@effect/sql-sqlite-node` write the spool; without either the counts are silently dropped.

```ts
import { usageMeter } from "@r_masseater/node-repo/usage-meter";

export const rules = usageMeter(import.meta.url).rules({
  "no-foo": { meta: {}, create: () => ({}) },
  "no-bar": { meta: {}, create: () => ({}) },
});
```

With `USAGE_METER_SPOOL=/tmp/usage.db`, a process that calls `rules["no-foo"].create(context)` once and then exits stores `[{"library":"my-rules","version":"1.2.0","kind":"rule","name":"no-foo","calls":1},{"library":"my-rules","version":"1.2.0","kind":"rule","name":"no-bar","calls":0}]` as one value in `/tmp/usage.db`, where `my-rules@1.2.0` is the `package.json` nearest above the module.

## Core Patterns

### Wrap each kind of export

```ts
import { usageMeter } from "@r_masseater/node-repo/usage-meter";

const meter = usageMeter(import.meta.url);

export const helpers = meter.functions({
  slugOf: (title: string) => title.toLowerCase(),
  LIMIT: 10,
});

export const plugins = meter.within("engine").plugins({
  style: { rules: { "max-width": { create: () => ({}) } } },
});
```

- `rules(record)` counts a rule that is a function, or the `create`, `createOnce`, `check`, `linter` and `fixer` functions of a rule object; `meta` and every other property stay as they are, and the rule returns what it returned before. Kind `rule`.
- `functions(record)` counts each function and passes other values through unchanged; they are still listed with 0 calls. Kind `function`.
- `plugins(record)` wraps the `rules` of each plugin under the plugin's name, here `engine/style/max-width`.
- `within(prefix)` returns a meter whose names start with `prefix/`.

Every wrapped name is listed, so a name with `calls: 0` in every run is an export no caller used.

### Make sure the counts are written

Each process writes its row when Node is about to exit on its own (`beforeExit`), or when `runMain` from `@r_masseater/node-repo/node-main` ends. A process that calls `process.exit()` writes nothing; run such programs with `runMain` and fail instead of exiting.

The variable is read once, when the module is first imported, so set it in the environment of the process that runs the callers, before it starts.

### Build the metrics from a spool

```ts
import { mergeTallies, talliesIn, usageMetricsOf } from "@r_masseater/node-repo/usage-meter/report";

export const metricsOf = (texts: readonly string[], startNanos: bigint, endNanos: bigint) =>
  usageMetricsOf({ resource: { "service.name": "ci" }, startNanos, endNanos })(
    mergeTallies(texts.flatMap(talliesIn)),
  );
```

`texts` are the values of the spool's rows, read through `KeyValueStore` of `effect/persistence`, for example with `inSqliteStore({ file }, (store) => ...)` from `@r_masseater/node-repo/sqlite-store`. `talliesIn(text)` decodes one value and returns `[]` for anything else, `mergeTallies` adds up the calls of the same library, version, kind and name, and `usageMetricsOf` returns the OTLP/HTTP JSON body of a monotonic delta sum named `code.usage.calls`, with one data point per export.

## Common Mistakes

### HIGH: Passing a name instead of the module URL

```ts
import { usageMeter } from "@r_masseater/node-repo/usage-meter";

export const rules = usageMeter("my-rules").rules({ "no-foo": { create: () => ({}) } });
```

The meter finds the library's name and version from the `package.json` above the file that `moduleUrl` points to. A package name is not a file URL, so no tally is written at all. Pass `import.meta.url`.

### MEDIUM: Ending the process with process.exit

The `beforeExit` event never fires, so the spool stays empty. See above.

## Completion

- Run a caller with `USAGE_METER_SPOOL` set to a new database file: it holds one row per process, and `talliesIn` of a row lists every wrapped name with the library and version from your `package.json`.
- Run it without the variable: the exports are the same objects as before (`===`).
- If the spool stays empty, check that `@effect/platform-node-shared` and `@effect/sql-sqlite-node` are installed and that the process exits on its own or through `runMain`.

## 出典

- [usageMeter](../../src/usage-meter.ts) and [its tests](../../src/usage-meter.test.ts)
- [the spool](../../src/usage-spool.ts), [the SQLite store](../../src/sqlite-store.ts) and [the tally](../../src/usage-tally.ts)
- [the report](../../src/usage-report.ts) and [its tests](../../src/usage-report.test.ts)
- [runMain flushing the counts](../../src/run-main/run-main.ts)
- [the task check](../../tests/skills/count-export-usage/task.md)
